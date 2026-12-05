import { PerspectiveCamera, Vector3 } from 'three';
import { PLAYER, SYSTEM } from '../config';
import { POINT_RANGE, type Input } from '../input';
import type { Settings } from '../settings';
import type { World } from '../sim/world';

const $ = (id: string) => document.getElementById(id)!;

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(0, Math.round(m))} m`;
  if (m < 100000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m / 1000)} km`;
}

interface Target {
  id: string;
  label: string;
  kind: 'station' | 'planet' | 'ship';
  position: Vector3;
  distance: number;
}

interface Message {
  el: HTMLElement;
  until: number;
}

const tmp = new Vector3();

/** The heads-up display: gauges, target markers, steering reticle and messages. */
export class Hud {
  private readonly markers = new Map<string, HTMLElement>();
  private readonly messages: Message[] = [];
  private readonly lastShown = new Map<string, number>();
  private now = 0;

  show(): void {
    $('hud').classList.remove('hidden');
  }

  /**
   * Show a message. With a key, the same message is not repeated within
   * `cooldown` seconds.
   */
  message(text: string, seconds = 4, key?: string, cooldown = 6): void {
    if (key) {
      const last = this.lastShown.get(key);
      if (last !== undefined && this.now - last < cooldown) return;
      this.lastShown.set(key, this.now);
    }
    const el = document.createElement('div');
    el.className = 'message';
    el.textContent = text;
    $('messages').appendChild(el);
    this.messages.push({ el, until: this.now + seconds });
  }

  update(world: World, camera: PerspectiveCamera, input: Input, settings: Settings, dt: number): void {
    this.now += dt;
    const p = world.player;

    // Gauges.
    const speed = p.vel.length();
    $('speed-bar').style.width = `${Math.min(100, (speed / PLAYER.maxSpeed) * 100)}%`;
    $('speed-value').textContent = `${Math.round(speed)} m/s`;
    $('throttle-bar').style.width = `${p.throttle * 100}%`;
    $('throttle-value').textContent = `${Math.round(p.throttle * 100)}%`;
    $('location').textContent = `${SYSTEM.starName} system · ${formatDistance(world.distanceToStation())} to ${SYSTEM.station.name}`;

    this.updateReticle(input, settings);
    this.updateMarkers(world, camera);
    this.updateMessages();

    if (world.collision === 'station') this.message('Bump! Careful around the station.', 2.5, 'bump-station', 4);
    if (world.collision === 'planet') this.message(`Too low! Pull away from ${SYSTEM.planet.name}.`, 2.5, 'bump-planet', 4);
  }

  private updateReticle(input: Input, settings: Settings): void {
    const reticle = $('reticle');
    const short = Math.min(window.innerWidth, window.innerHeight);
    let x = 0;
    let y = 0;
    let visible = false;
    if (input.usingTouch) {
      visible = false; // The on-screen joystick already shows the steering.
    } else if (input.pointerLocked) {
      x = input.stick.x;
      y = input.stick.y;
      visible = true;
    } else if (settings.steering === 'point' && input.pointer.active) {
      x = Math.max(-1, Math.min(1, input.pointer.x));
      y = Math.max(-1, Math.min(1, input.pointer.y));
      visible = true;
    }
    reticle.style.display = visible ? 'block' : 'none';
    const range = input.pointerLocked ? short * 0.3 : short * POINT_RANGE;
    reticle.style.transform = `translate(${x * range}px, ${y * range}px)`;
  }

  private targets(world: World): Target[] {
    const p = world.player.pos;
    const list: Target[] = [
      {
        id: 'station',
        label: SYSTEM.station.name,
        kind: 'station',
        position: world.stationPos,
        distance: p.distanceTo(world.stationPos),
      },
      {
        id: 'planet',
        label: SYSTEM.planet.name,
        kind: 'planet',
        position: world.planetCenter,
        distance: world.altitude(),
      },
    ];
    for (const n of world.npcs) {
      const d = p.distanceTo(n.pos);
      if (d < 12000) list.push({ id: n.id, label: n.label, kind: 'ship', position: n.pos, distance: d });
    }
    return list;
  }

  private updateMarkers(world: World, camera: PerspectiveCamera): void {
    const container = $('markers');
    const w = window.innerWidth;
    const h = window.innerHeight;
    const seen = new Set<string>();
    const placed: { x: number; y: number }[] = [];
    camera.updateMatrixWorld();

    for (const t of this.targets(world)) {
      seen.add(t.id);
      let el = this.markers.get(t.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `marker ${t.kind}`;
        el.innerHTML = '<div class="shape"></div><div class="text"></div>';
        container.appendChild(el);
        this.markers.set(t.id, el);
      }
      (el.querySelector('.text') as HTMLElement).textContent = `${t.label}  ${formatDistance(t.distance)}`;

      // Camera space: x right, y up, -z forward.
      tmp.copy(t.position).applyMatrix4(camera.matrixWorldInverse);
      const inFront = tmp.z < 0;
      const ndc = t.position.clone().project(camera);
      const margin = 0.9;
      const onScreen = inFront && Math.abs(ndc.x) < margin && Math.abs(ndc.y) < margin;

      let sx: number;
      let sy: number;
      if (onScreen) {
        sx = ((ndc.x + 1) / 2) * w;
        sy = ((1 - ndc.y) / 2) * h;
        el.classList.remove('edge');
        el.style.removeProperty('--angle');
      } else {
        // Off screen: an arrow on the screen edge, pointing the way to turn.
        let dx = tmp.x;
        let dy = tmp.y;
        if (Math.abs(dx) + Math.abs(dy) < 1e-6) dy = -1;
        const len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;
        const insetX = w / 2 - 60;
        const insetY = h / 2 - 70;
        const scale = Math.min(insetX / Math.abs(dx || 1e-6), insetY / Math.abs(dy || 1e-6));
        sx = w / 2 + dx * scale;
        // Keep clear of the message area at the top.
        sy = Math.min(h - 160, Math.max(130, h / 2 - dy * scale));
        el.classList.add('edge');
        el.style.setProperty('--angle', `${Math.atan2(-dy, dx)}rad`);
      }
      // Stack labels of markers that sit close together so they stay readable.
      const stack = placed.filter((q) => Math.abs(q.x - sx) < 140 && Math.abs(q.y - sy) < 40).length;
      placed.push({ x: sx, y: sy });
      el.style.setProperty('--stack', String(stack));
      el.style.transform = `translate(${sx}px, ${sy}px)`;
    }

    for (const [id, el] of this.markers) {
      if (!seen.has(id)) {
        el.remove();
        this.markers.delete(id);
      }
    }
  }

  private updateMessages(): void {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      const left = m.until - this.now;
      if (left <= 0) {
        m.el.remove();
        this.messages.splice(i, 1);
      } else if (left < 0.8) {
        m.el.style.opacity = String(left / 0.8);
      }
    }
  }
}
