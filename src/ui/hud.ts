import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { COMBAT, PLAYER, SYSTEM } from '../config';
import { POINT_RANGE, type Input } from '../input';
import type { Settings } from '../settings';
import type { GameEvent } from '../sim/types';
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
  kind: 'station' | 'planet' | 'ship' | 'pirate';
  position: Vector3;
  distance: number;
  /** 0..1, for pirates. */
  health?: number;
}

const RADAR_RANGE = 4000;
const RADAR_COLORS = {
  station: '#ffd27a',
  pirate: '#ff6f6a',
  lark: '#9dffb0',
  hauler: '#ffb86b',
};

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
  private flash = 0;
  private flashColor = '';
  private readonly radar = $('radar') as HTMLCanvasElement;
  private readonly radarCtx = this.radar.getContext('2d')!;
  private readonly invOrient = new Quaternion();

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

  /** Messages and flashes for things that happened in the game. */
  handleEvents(events: GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'pirates':
          this.message(e.count === 1 ? 'Pirate spotted! It is coming for you.' : `${e.count} pirates spotted! They are coming for you.`, 4);
          this.message(`Fight them, or fly back to ${SYSTEM.station.name} where it is safe.`, 4, 'pirate-tip', 120);
          break;
        case 'playerHit':
          this.flash = Math.min(1, this.flash + (e.shieldOnly ? 0.35 : 0.7));
          this.flashColor = e.shieldOnly ? 'rgba(120, 220, 255, 0.45)' : 'rgba(255, 90, 70, 0.6)';
          break;
        case 'kill':
          this.message('Pirate destroyed!', 2.5);
          break;
        case 'overheat':
          this.message('Lasers overheated! Let them cool down.', 2.5, 'overheat', 5);
          break;
        case 'safeZone':
          this.message(`Safe near ${SYSTEM.station.name}. The pirates are turning away.`, 4, 'safe', 10);
          break;
        case 'destroyed':
          this.message('Your ship was destroyed!', 3.5);
          setTimeout(() => this.message(`Rescue drones are towing you back to ${SYSTEM.station.name}...`, 3), 1200);
          break;
        case 'respawned':
          this.message(`Back at ${SYSTEM.station.name}, repaired and ready. (Later on, a rescue will cost a little money.)`, 6);
          break;
        default:
          break;
      }
    }
  }

  update(world: World, camera: PerspectiveCamera, input: Input, _settings: Settings, dt: number): void {
    this.now += dt;
    const p = world.player;

    // Combat gauges.
    const shield = p.shield / COMBAT.player.shieldMax;
    const hull = p.hull / COMBAT.player.hullMax;
    $('shield-bar').style.width = `${shield * 100}%`;
    $('shield-value').textContent = `${Math.round(shield * 100)}`;
    $('hull-bar').style.width = `${hull * 100}%`;
    $('hull-bar').classList.toggle('low', hull < 0.35);
    $('hull-value').textContent = `${Math.round(hull * 100)}`;
    $('heat-bar').style.width = `${p.heat * 100}%`;
    $('heat-bar').classList.toggle('hot', p.overheated || p.heat > 0.8);
    $('heat-value').textContent = p.overheated ? 'COOLING' : p.heat > 0.8 ? 'HOT' : 'READY';

    // Red (or blue, on shields) flash at the screen edges after a hit.
    const flashEl = $('damage-flash');
    flashEl.style.opacity = String(this.flash);
    if (this.flashColor) flashEl.style.setProperty('--flash', this.flashColor);
    this.flash *= Math.exp(-4 * dt);

    // Gauges.
    const speed = p.vel.length();
    $('speed-bar').style.width = `${Math.min(100, (speed / PLAYER.maxSpeed) * 100)}%`;
    $('speed-value').textContent = `${Math.round(speed)} m/s`;
    $('throttle-bar').style.width = `${p.throttle * 100}%`;
    $('throttle-value').textContent = `${Math.round(p.throttle * 100)}%`;
    $('location').textContent = `${SYSTEM.starName} system · ${formatDistance(world.distanceToStation())} to ${SYSTEM.station.name}`;

    this.updateReticle(input);
    $('crosshair').style.display = world.playerAlive ? '' : 'none';
    if (!world.playerAlive) $('reticle').style.display = 'none';
    this.updateMarkers(world, camera);
    this.updateMessages();
    this.drawRadar(world);

    if (world.collision === 'station') this.message('Bump! Careful around the station.', 2.5, 'bump-station', 4);
    if (world.collision === 'planet') this.message(`Too low! Pull away from ${SYSTEM.planet.name}.`, 2.5, 'bump-planet', 4);
  }

  private updateReticle(input: Input): void {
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
    } else if (input.pointer.active) {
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
      ...world.moons.map((m) => ({
        id: `moon-${m.name}`,
        label: m.name,
        kind: 'planet' as const,
        position: m.center,
        distance: p.distanceTo(m.center) - m.radius,
      })),
    ];
    for (const n of world.npcs) {
      const d = p.distanceTo(n.pos);
      if (d < 12000) list.push({ id: n.id, label: n.label, kind: 'ship', position: n.pos, distance: d });
    }
    if (world.playerAlive) {
      for (const pirate of world.pirates) {
        list.push({
          id: pirate.id,
          label: 'Raider',
          kind: 'pirate',
          position: pirate.pos,
          distance: p.distanceTo(pirate.pos),
          health: (pirate.shield + pirate.hull) / (COMBAT.pirate.shieldMax + COMBAT.pirate.hullMax),
        });
      }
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
        el.innerHTML =
          t.kind === 'pirate'
            ? '<div class="shape"></div><div class="text"></div><div class="health"><div></div></div>'
            : '<div class="shape"></div><div class="text"></div>';
        container.appendChild(el);
        this.markers.set(t.id, el);
      }
      (el.querySelector('.text') as HTMLElement).textContent = `${t.label}  ${formatDistance(t.distance)}`;
      if (t.health !== undefined) {
        (el.querySelector('.health div') as HTMLElement).style.width = `${Math.max(0, t.health) * 100}%`;
      }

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

  /**
   * Radar: a top-down disc around the ship, forward is up. Each contact shows
   * whether it is above (▲), below (▼) or about level (●) with the ship.
   */
  private drawRadar(world: World): void {
    const canvas = this.radar;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const css = canvas.clientWidth || 160;
    if (canvas.width !== Math.round(css * ratio)) {
      canvas.width = canvas.height = Math.round(css * ratio);
    }
    const ctx = this.radarCtx;
    const size = canvas.width;
    const c = size / 2;
    const r = c - 6 * ratio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // Disc, range rings and the forward line.
    ctx.fillStyle = 'rgba(4, 12, 24, 0.55)';
    ctx.strokeStyle = 'rgba(127, 240, 255, 0.35)';
    ctx.lineWidth = ratio;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(127, 240, 255, 0.15)';
    ctx.beginPath();
    ctx.arc(c, c, r / 2, 0, Math.PI * 2);
    ctx.moveTo(c, c - r);
    ctx.lineTo(c, c + r);
    ctx.moveTo(c - r, c);
    ctx.lineTo(c + r, c);
    ctx.stroke();
    // A small wedge in the centre: the player's ship, nose up.
    ctx.fillStyle = 'rgba(127, 240, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(c, c - 6 * ratio);
    ctx.lineTo(c + 4 * ratio, c + 4 * ratio);
    ctx.lineTo(c - 4 * ratio, c + 4 * ratio);
    ctx.closePath();
    ctx.fill();

    if (!world.playerAlive) return;
    const player = world.player;
    this.invOrient.copy(player.orient).invert();
    const contacts: { pos: Vector3; color: string }[] = [{ pos: world.stationPos, color: RADAR_COLORS.station }];
    for (const n of world.npcs) contacts.push({ pos: n.pos, color: RADAR_COLORS[n.model] });
    for (const p of world.pirates) contacts.push({ pos: p.pos, color: RADAR_COLORS.pirate });

    ctx.font = `${10 * ratio}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const k of contacts) {
      // In the ship's frame: x right, y up, -z forward.
      tmp.copy(k.pos).sub(player.pos).applyQuaternion(this.invOrient);
      const flat = Math.hypot(tmp.x, tmp.z);
      let scale = r / RADAR_RANGE;
      const beyond = flat > RADAR_RANGE;
      if (beyond) scale = r / flat; // Out of range: pinned to the rim.
      const x = c + tmp.x * scale;
      const y = c + tmp.z * scale;
      ctx.fillStyle = k.color;
      ctx.globalAlpha = beyond ? 0.5 : 1;
      const level = Math.abs(tmp.y) < Math.max(150, flat * 0.15);
      ctx.fillText(level ? '●' : tmp.y > 0 ? '▲' : '▼', x, y);
    }
    ctx.globalAlpha = 1;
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
