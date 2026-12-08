import './style.css';
import { Vector3 } from 'three';
import { SIM_DT } from './config';
import { Input } from './input';
import { View } from './render/view';
import { loadSettings, saveSettings, type Settings } from './settings';
import { World } from './sim/world';
import { Hud } from './ui/hud';

type Mode = 'title' | 'playing' | 'paused' | 'settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const settings: Settings = loadSettings();
const world = new World();
const view = new View($('app'), world);
const input = new Input(view.renderer.domElement, () => settings);
const hud = new Hud();

let mode: Mode = 'title';
let modeBeforeSettings: Mode = 'title';
let started = false;

function setOverlay(id: string, visible: boolean): void {
  $(id).classList.toggle('hidden', !visible);
}

function setMode(next: Mode): void {
  mode = next;
  setOverlay('title-screen', next === 'title');
  setOverlay('pause-screen', next === 'paused');
  setOverlay('settings-screen', next === 'settings');
  document.body.classList.toggle('playing', next === 'playing');
  if (next !== 'playing') input.exitPointerLock();
}

function play(): void {
  if (!started) {
    started = true;
    hud.show();
    $('btn-start').textContent = 'Resume';
    hud.message('Earth is below you. Point the mouse where you want to fly; W / S or the wheel to change speed.', 7);
    setTimeout(() => hud.message('To travel: T picks a target, J jumps there. C turns the cruise drive on and off.', 8), 7500);
  }
  setMode('playing');
  if (settings.steering === 'stick' && !input.usingTouch) input.requestPointerLock();
}

function pause(): void {
  if (mode === 'playing') setMode('paused');
  else if (mode === 'paused') play();
}

// Buttons. Blur afterwards so Space and other keys don't "click" them again.
function onClick(id: string, fn: () => void): void {
  $(id).addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).blur();
    fn();
  });
}

onClick('btn-start', play);
onClick('btn-resume', play);
onClick('btn-help', () => setMode('title'));
onClick('btn-pause-help', () => setMode('title'));
function showSettings(): void {
  modeBeforeSettings = mode === 'settings' ? modeBeforeSettings : mode === 'playing' ? 'paused' : mode;
  openSettings();
}
onClick('btn-settings', showSettings);
onClick('btn-title-settings', showSettings);
onClick('btn-pause-settings', showSettings);
onClick('btn-settings-close', () => {
  if (modeBeforeSettings === 'paused' || modeBeforeSettings === 'playing') play();
  else setMode(modeBeforeSettings);
});

input.onPauseKey = () => {
  if (mode === 'settings') return;
  if (mode === 'title' && started) play();
  else pause();
};
input.onHelpKey = () => {
  if (mode === 'playing') setMode('title');
  else if (mode === 'title' && started) play();
};

// Leaving pointer lock (Esc in flight-stick mode) pauses the game.
document.addEventListener('pointerlockchange', () => {
  if (!input.pointerLocked && mode === 'playing' && settings.steering === 'stick' && !input.usingTouch) {
    setMode('paused');
  }
});
// Clicking the game while in flight-stick mode re-captures the mouse.
view.renderer.domElement.addEventListener('click', () => {
  if (mode === 'playing' && settings.steering === 'stick' && !input.pointerLocked) input.requestPointerLock();
});
window.addEventListener('blur', () => {
  if (mode === 'playing') setMode('paused');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'playing') setMode('paused');
});

// Settings screen.
const steeringHints: Record<Settings['steering'], string> = {
  point: 'The ship turns towards the mouse pointer. The further from the centre, the faster it turns.',
  stick:
    'The mouse works like a flight stick: move it up or down from the centre to pitch, left or right to roll. Q and E turn. On a Mac you can click the game to capture the mouse (Esc releases it).',
};

function openSettings(): void {
  $<HTMLSelectElement>('set-steering').value = settings.steering;
  $<HTMLInputElement>('set-invert').checked = settings.invertPitch;
  $<HTMLInputElement>('set-sensitivity').value = String(settings.sensitivity);
  $<HTMLInputElement>('set-glow').value = String(settings.glow);
  $<HTMLInputElement>('set-haze').value = String(settings.haze);
  $('steering-hint').textContent = steeringHints[settings.steering];
  setMode('settings');
}

function applySettings(): void {
  settings.steering = $<HTMLSelectElement>('set-steering').value as Settings['steering'];
  settings.invertPitch = $<HTMLInputElement>('set-invert').checked;
  settings.sensitivity = Number($<HTMLInputElement>('set-sensitivity').value);
  settings.glow = Number($<HTMLInputElement>('set-glow').value);
  settings.haze = Number($<HTMLInputElement>('set-haze').value);
  view.setHaze(settings.haze);
  $('steering-hint').textContent = steeringHints[settings.steering];
  view.setGlow(settings.glow);
  saveSettings(settings);
}
for (const id of ['set-steering', 'set-invert', 'set-sensitivity', 'set-glow', 'set-haze']) {
  $(id).addEventListener('input', applySettings);
  $(id).addEventListener('change', applySettings);
}
view.setGlow(settings.glow);
view.setHaze(settings.haze);

// A friendly note when the player reaches the docking slot.
let dockingHintShown = false;
function checkDockingHint(): void {
  if (dockingHintShown) return;
  const p = world.player.pos;
  if (p.z > 140 && p.z < 700 && Math.hypot(p.x, p.y) < 120) {
    dockingHintShown = true;
    hud.message('This is the docking slot. Docking arrives in step 3: for now, enjoy the view!', 6);
  }
}

// Main loop: the simulation runs in fixed steps; drawing happens every frame.
let last = performance.now();
const aimDir = new Vector3();
let accumulator = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;

  if (mode === 'playing') {
    accumulator += dt;
    const controls = input.sample(dt);
    // Point-to-fly: shoot towards the pointer (the game limits how far off-centre).
    const aimPoint = input.aimPoint();
    if (aimPoint) {
      aimDir.set(aimPoint.x, aimPoint.y, 0.5).unproject(view.camera).sub(view.camera.position).normalize();
      controls.aim.copy(aimDir.applyQuaternion(view.camera.quaternion.clone().invert()));
    }
    let steps = 0;
    while (accumulator >= SIM_DT && steps < 6) {
      world.step(controls, SIM_DT);
      controls.throttleImpulse = 0;
      controls.fullStop = false;
      controls.toggleCruise = controls.nextTarget = controls.jump = false;
      if (!world.playerAlive) controls.fire = false;
      accumulator -= SIM_DT;
      steps++;
    }
    if (steps === 6) accumulator = 0;
    checkDockingHint();
    const events = world.takeEvents();
    view.handleEvents(events);
    hud.handleEvents(events);
  }

  view.render(world, mode === 'playing' ? accumulator / SIM_DT : 1, mode === 'playing' ? dt : 0);
  hud.update(world, view.camera, view.camPos, input, settings, mode === 'playing' ? dt : 0);
}

$('build-label').textContent = __BUILD__;

setMode('title');
requestAnimationFrame(frame);

// Expose a little state for automated checks and debugging.
(window as unknown as { starwake: unknown }).starwake = { world, settings, view };
