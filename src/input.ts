import { PLAYER } from './config';
import type { Settings } from './settings';
import { Vector3 } from 'three';
import type { Controls } from './sim/types';

const GAME_KEYS = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyX',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
]);

/**
 * The physical key, as a code like "KeyW". Some keyboards and browsers leave
 * `code` empty, so fall back to the character typed.
 */
function keyCode(e: KeyboardEvent): string {
  if (e.code) return e.code;
  const k = e.key;
  if (k.length === 1 && /[a-z]/i.test(k)) return `Key${k.toUpperCase()}`;
  if (k === ' ') return 'Space';
  if (k === 'Esc') return 'Escape';
  return k;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Turn a pointer offset into a steering amount, with a dead zone and a gentle curve. */
function shape(v: number, deadZone: number, curve = 1.4): number {
  const a = Math.abs(v);
  if (a <= deadZone) return 0;
  const t = Math.min(1, (a - deadZone) / (1 - deadZone));
  return Math.sign(v) * Math.pow(t, curve);
}

/**
 * Point-to-fly: how far from the centre (as a share of the screen's shorter
 * side) the pointer must be for the fastest turn.
 */
export const POINT_RANGE = 0.32;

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
  /** One-press commands, handed over once in the next Controls. */
  private toggleCruise = false;
  private nextTarget = false;
  private jump = false;
  private touchStickId: number | null = null;
  private touchOrigin = { x: 0, y: 0 };
  private touchThrottle = 0;
  private mouseFire = false;
  private touchFire = false;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly settings: () => Settings,
  ) {
    // Listen on the document in the capture phase, so no button or other
    // element (for example one just tapped on a touch screen) can swallow keys.
    document.addEventListener('keydown', (e) => this.keyDown(e), true);
    document.addEventListener('keyup', (e) => this.keys.delete(keyCode(e)), true);
    window.addEventListener('blur', () => this.keys.clear());

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (document.pointerLockElement === this.canvas) {
        const s = this.settings().sensitivity * 0.006;
        this.stick.x = clamp(this.stick.x + e.movementX * s, -1, 1);
        this.stick.y = clamp(this.stick.y + e.movementY * s, -1, 1);
      } else {
        // Moving the mouse switches back from touch controls.
        if (e.pointerType === 'mouse' && this.usingTouch) this.setTouchMode(false);
        const half = Math.min(window.innerWidth, window.innerHeight) * POINT_RANGE;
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

    // Fire: hold the main mouse button over the game.
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) this.mouseFire = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) this.mouseFire = false;
    });
    window.addEventListener('blur', () => (this.mouseFire = this.touchFire = false));

    this.setupTouch();
  }

  private keyDown(e: KeyboardEvent): void {
    if ((e.target as HTMLElement)?.tagName === 'SELECT' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return; // Leave browser shortcuts alone.
    const code = keyCode(e);
    if (GAME_KEYS.has(code)) e.preventDefault();
    if (e.repeat) return;
    if (code === 'Escape' || code === 'KeyP') this.onPauseKey();
    if (code === 'KeyH') this.onHelpKey();
    if (code === 'KeyX') this.fullStop = true;
    if (code === 'KeyC') this.toggleCruise = true;
    if (code === 'KeyT') this.nextTarget = true;
    if (code === 'KeyJ') this.jump = true;
    this.keys.add(code);
  }

  private setupTouch(): void {
    const zone = document.getElementById('touch-stick-zone')!;
    const knob = document.getElementById('touch-stick-knob')!;
    const base = document.getElementById('touch-stick-base')!;
    const radius = 60;

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.usingTouch) this.setTouchMode(true);
      if (e.pointerType === 'mouse' && this.usingTouch) this.setTouchMode(false);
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

    const fire = document.getElementById('touch-fire')!;
    fire.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touchFire = true;
      fire.classList.add('active');
    });
    const stopFire = () => {
      this.touchFire = false;
      fire.classList.remove('active');
    };
    fire.addEventListener('pointerup', stopFire);
    fire.addEventListener('pointercancel', stopFire);
    fire.addEventListener('pointerleave', stopFire);

    const tap = (id: string, fn: () => void) => {
      document.getElementById(id)!.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
      });
    };
    tap('touch-cruise', () => (this.toggleCruise = true));
    tap('touch-target', () => (this.nextTarget = true));
    tap('touch-jump', () => (this.jump = true));
  }

  private setTouchMode(on: boolean): void {
    this.usingTouch = on;
    document.getElementById('touch-ui')!.classList.toggle('hidden', !on);
    if (on) this.pointer.active = false;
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

  /**
   * In point-to-fly with the mouse, shots go towards the pointer: its
   * position in -1..1 screen coordinates (x right, y up), or null.
   */
  aimPoint(): { x: number; y: number } | null {
    if (this.settings().steering !== 'point' || this.usingTouch || this.pointerLocked || !this.pointer.active) return null;
    const half = Math.min(window.innerWidth, window.innerHeight) * POINT_RANGE;
    return {
      x: (this.pointer.x * half) / (window.innerWidth / 2),
      y: -(this.pointer.y * half) / (window.innerHeight / 2),
    };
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
    } else if (s.steering === 'stick' && this.pointer.active && !this.usingTouch) {
      // Flight stick without mouse capture (for example on iPad): the pointer's
      // offset from the centre is the stick. Up/down pitches, left/right rolls.
      const sens = s.sensitivity;
      pitch = clamp(-shape(this.pointer.y, 0.05, 1.2) * sens, -1, 1) * invert;
      roll = clamp(shape(this.pointer.x, 0.05, 1.2) * sens, -1, 1);
    } else if (s.steering === 'point' && this.pointer.active && !this.usingTouch) {
      const sens = s.sensitivity;
      pitch = clamp(-shape(this.pointer.y, 0.035, 1.1) * sens, -1, 1) * invert;
      yaw = clamp(shape(this.pointer.x, 0.035, 1.1) * sens, -1, 1);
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
      fire: this.mouseFire || this.touchFire || this.keys.has('Space'),
      // Straight ahead; the game aims at the pointer instead in point-to-fly.
      aim: new Vector3(0, 0, -1),
      toggleCruise: this.toggleCruise,
      nextTarget: this.nextTarget,
      jump: this.jump,
    };
    this.wheel = 0;
    this.fullStop = false;
    this.toggleCruise = this.nextTarget = this.jump = false;
    return controls;
  }
}
