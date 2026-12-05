import { PLAYER } from './config';
import type { Settings } from './settings';
import type { Controls } from './sim/types';

const GAME_KEYS = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyX',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
]);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Turn a pointer offset into a steering amount, with a dead zone and a gentle curve. */
function shape(v: number, deadZone: number): number {
  const a = Math.abs(v);
  if (a <= deadZone) return 0;
  const t = Math.min(1, (a - deadZone) / (1 - deadZone));
  return Math.sign(v) * Math.pow(t, 1.4);
}

/**
 * Collects mouse, keyboard and touch input and turns it into Controls.
 *
 * Point-to-fly: the ship turns towards the pointer; the further from the
 * centre, the faster it turns. Flight stick: mouse movement pushes a virtual
 * stick (pitch and roll) that springs back to centre.
 */
export class Input {
  /** Pointer position in -1..1 around the screen centre (point-to-fly). */
  readonly pointer = { x: 0, y: 0, active: false };
  /** Virtual stick position in -1..1 (flight stick mode and touch). */
  readonly stick = { x: 0, y: 0 };
  usingTouch = false;
  onPauseKey: () => void = () => {};
  onHelpKey: () => void = () => {};

  private readonly keys = new Set<string>();
  private wheel = 0;
  private fullStop = false;
  private touchStickId: number | null = null;
  private touchOrigin = { x: 0, y: 0 };
  private touchThrottle = 0;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly settings: () => Settings,
  ) {
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (document.pointerLockElement === this.canvas) {
        const s = this.settings().sensitivity * 0.006;
        this.stick.x = clamp(this.stick.x + e.movementX * s, -1, 1);
        this.stick.y = clamp(this.stick.y + e.movementY * s, -1, 1);
      } else {
        const half = Math.min(window.innerWidth, window.innerHeight) * 0.45;
        this.pointer.x = clamp((e.clientX - window.innerWidth / 2) / half, -1.5, 1.5);
        this.pointer.y = clamp((e.clientY - window.innerHeight / 2) / half, -1.5, 1.5);
        this.pointer.active = true;
      }
    });
    document.addEventListener('pointerleave', () => (this.pointer.active = false));
    document.documentElement.addEventListener('mouseleave', () => (this.pointer.active = false));

    window.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // Scrolling up (negative deltaY) speeds up.
        this.wheel += e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
      },
      { passive: false },
    );

    this.setupTouch();
  }

  private keyDown(e: KeyboardEvent): void {
    if ((e.target as HTMLElement)?.tagName === 'SELECT' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') this.onPauseKey();
    if (e.code === 'KeyH') this.onHelpKey();
    if (e.code === 'KeyX') this.fullStop = true;
    this.keys.add(e.code);
  }

  private setupTouch(): void {
    const zone = document.getElementById('touch-stick-zone')!;
    const knob = document.getElementById('touch-stick-knob')!;
    const base = document.getElementById('touch-stick-base')!;
    const ui = document.getElementById('touch-ui')!;
    const radius = 60;

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.usingTouch) {
        this.usingTouch = true;
        ui.classList.remove('hidden');
      }
    });

    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.touchStickId = e.pointerId;
      this.touchOrigin = { x: e.clientX, y: e.clientY };
      base.style.left = `${e.clientX}px`;
      base.style.top = `${e.clientY}px`;
      base.classList.add('active');
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchStickId) return;
      const dx = clamp((e.clientX - this.touchOrigin.x) / radius, -1, 1);
      const dy = clamp((e.clientY - this.touchOrigin.y) / radius, -1, 1);
      this.stick.x = dx;
      this.stick.y = dy;
      knob.style.transform = `translate(${dx * radius}px, ${dy * radius}px)`;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.touchStickId) return;
      this.touchStickId = null;
      this.stick.x = this.stick.y = 0;
      knob.style.transform = '';
      base.classList.remove('active');
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    const hold = (id: string, value: number) => {
      const b = document.getElementById(id)!;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.touchThrottle = value;
      });
      const stop = () => (this.touchThrottle = 0);
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointercancel', stop);
      b.addEventListener('pointerleave', stop);
    };
    hold('touch-thr-up', 1);
    hold('touch-thr-down', -1);
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  requestPointerLock(): void {
    const req = this.canvas.requestPointerLock?.bind(this.canvas);
    if (!req) return;
    try {
      const result = req() as unknown;
      if (result instanceof Promise) result.catch(() => {});
    } catch {
      // Not supported: point-to-fly still works.
    }
  }

  exitPointerLock(): void {
    if (this.pointerLocked) document.exitPointerLock();
  }

  /** Read the current input as Controls. Call once per frame. */
  sample(dt: number): Controls {
    const s = this.settings();
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    const invert = s.invertPitch ? -1 : 1;

    let pitch = 0;
    let yaw = 0;
    let roll = 0;

    const touchStickActive = this.touchStickId !== null;
    if (touchStickActive) {
      // Touch: drag like point-to-fly, relative to where the finger went down.
      pitch = -shape(this.stick.y, 0.08) * invert;
      yaw = shape(this.stick.x, 0.08);
    } else if (this.pointerLocked) {
      // Flight stick: up/down pitches, left/right rolls; springs back to centre.
      pitch = -shape(this.stick.y, 0.04) * invert;
      roll = shape(this.stick.x, 0.04);
      const spring = Math.exp(-2.5 * dt);
      this.stick.x *= spring;
      this.stick.y *= spring;
    } else if (s.steering === 'point' && this.pointer.active && !this.usingTouch) {
      const sens = s.sensitivity;
      pitch = clamp(-shape(this.pointer.y, 0.06) * sens, -1, 1) * invert;
      yaw = clamp(shape(this.pointer.x, 0.06) * sens, -1, 1);
    }

    pitch = clamp(pitch + (k('ArrowUp') - k('ArrowDown')) * invert, -1, 1);
    yaw = clamp(yaw + k('ArrowRight') - k('ArrowLeft') + k('KeyE') - k('KeyQ'), -1, 1);
    roll = clamp(roll + k('KeyD') - k('KeyA'), -1, 1);

    const controls: Controls = {
      pitch,
      yaw,
      roll,
      throttleRate: clamp(k('KeyW') - k('KeyS') + this.touchThrottle, -1, 1),
      throttleImpulse: this.wheel * PLAYER.throttleStep,
      fullStop: this.fullStop,
    };
    this.wheel = 0;
    this.fullStop = false;
    return controls;
  }
}
