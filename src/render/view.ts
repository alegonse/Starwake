import {
  FogExp2,
  Group,
  HalfFloatType,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Body, GameEvent } from '../sim/types';
import type { World } from '../sim/world';
import { Bodies } from './bodies';
import { EFFECT_COLORS, Effects } from './effects';
import { COLORS, makeCourier, makeFreighter, makePlayerShip, makeRaider, makeStation } from './models';
import { Dust, Starfield } from './space';
import { setLineResolution, updateSilhouettes } from './wire';

/**
 * The haze of space, which makes distant things fade. Its colour is the
 * background's (black). Wireframe objects turn see-through with distance
 * (see fadeWithHaze). With the default strength a ship has lost about a
 * sixth of its strength at 1 km, half at 2 km, and is a faint ghost at
 * 3.5-4 km. (A non-black background colour gets brightened a second
 * time by the glow pipeline, so keep it black.)
 */
const HAZE_COLOR = 0x000000;
const HAZE_DENSITY = 4e-4;

const tmpQ = new Quaternion();
const tmpV = new Vector3();
const ORIGIN = new Vector3();

/** Free a model's GPU memory once it is no longer drawn. */
function disposeModel(model: Group): void {
  model.traverse((obj) => {
    if (obj instanceof Mesh) obj.geometry.dispose();
    if ((obj as { isLineSegments2?: boolean }).isLineSegments2) (obj as Mesh).geometry.dispose();
  });
}

function placeInterpolated(obj: Group | PerspectiveCamera, b: Body, alpha: number): void {
  obj.position.lerpVectors(b.prevPos, b.pos, alpha);
  obj.quaternion.slerpQuaternions(b.prevOrient, b.orient, alpha);
}

/**
 * Draws the world. Holds everything to do with Three.js and the GPU.
 *
 * Two layers: first the far scene (stars, Sun, planets and moons, see
 * bodies.ts), then the near scene (ships, station, effects) on top.
 * The camera always sits at the origin and the world moves around it
 * (`root` is placed at minus the camera's position), because graphics
 * cards lose precision with the huge numbers of a real solar system.
 */
export class View {
  readonly renderer: WebGLRenderer;
  /** The camera, always at the origin; `camPos` is where it really is. */
  readonly camera: PerspectiveCamera;
  readonly camPos = new Vector3();
  readonly scene = new Scene();
  private readonly root = new Group();
  private readonly farScene = new Scene();
  private readonly farCamera: PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly stars = new Starfield();
  private readonly dust = new Dust();
  private readonly bodies: Bodies;
  private readonly station: Group;
  private pixelRatio = 1;
  private readonly npcModels = new Map<string, Group>();
  private readonly pirateModels = new Map<string, Group>();
  private readonly effects: Effects;
  private glow = 0.2;
  /** Camera shake after taking a hit, fading quickly. */
  private shake = 0;
  /** While the player's ship is lost: where the camera watches from. */
  private readonly deathCamera = new Vector3();

  constructor(container: HTMLElement, world: World) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(HAZE_COLOR);
    // The haze of space: things fade into the background with distance.
    this.scene.fog = new FogExp2(HAZE_COLOR, HAZE_DENSITY);
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(70, 1, 1, 200000);
    this.farCamera = new PerspectiveCamera(70, 1, 1, 1e7);

    this.farScene.add(this.stars.group);
    this.bodies = new Bodies(world.bodies, this.farScene);

    this.scene.add(this.root);
    this.station = makeStation();
    this.station.position.copy(world.stationPos);
    this.root.add(this.station);
    this.scene.add(this.dust.lines);

    for (const n of world.npcs) {
      const model = n.model === 'lark' ? makeCourier() : makeFreighter();
      this.npcModels.set(n.id, model);
      this.root.add(model);
    }

    this.effects = new Effects(this.scene, this.root);

    // The glow path renders into its own image; give it 4x antialiasing so
    // lines stay smooth (the default image has none).
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.farScene, this.farCamera));
    const near = new RenderPass(this.scene, this.camera);
    near.clear = false;
    near.clearDepth = true;
    this.composer.addPass(near);
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.2, 0.35, 0.6);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Haze strength: 0 = none, 1 = normal, 2 = thick. */
  setHaze(amount: number): void {
    (this.scene.fog as FogExp2).density = HAZE_DENSITY * Math.max(0, amount);
    this.bodies.setHaze(amount);
  }

  setGlow(amount: number): void {
    this.glow = amount;
    // Scaled down so the whole slider range stays subtle.
    this.bloom.strength = amount * 0.5;
    this.bloom.enabled = amount > 0.01;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Cap the pixel ratio: sharp on Retina screens without overloading the iPad.
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    // Glow works at half resolution: it is blurry anyway, and much cheaper.
    this.bloom.resolution.set((w * ratio) / 2, (h * ratio) / 2);
    this.pixelRatio = ratio;
    for (const cam of [this.camera, this.farCamera]) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    setLineResolution(w, h, ratio);
    this.effects?.resize(w, h, ratio);
    this.stars.setPixelRatio(ratio);
  }

  /** React to what happened in the simulation: sparks, explosions, shake. */
  handleEvents(events: GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'hit':
          if (e.target === 'pirate') {
            this.effects.spark(e.pos, EFFECT_COLORS.sparkHull, 12, 60);
            this.effects.flash(e.pos, 45, 0.18, 0xffd0a0);
          }
          break;
        case 'playerHit':
          this.shake = Math.min(1.5, this.shake + (e.shieldOnly ? 0.5 : 1));
          break;
        case 'explosion': {
          const model = e.model === 'raider' ? makeRaider() : makePlayerShip();
          const color = e.model === 'raider' ? COLORS.raider : COLORS.player;
          this.effects.explode(model, color, e.pos, e.vel, e.orient, e.model === 'raider' ? 8 : 10);
          disposeModel(model);
          if (e.model === 'player') {
            // Pull the camera back and up to watch the ship break apart.
            const back = new Vector3(0, 0, 1).applyQuaternion(e.orient);
            const up = new Vector3(0, 1, 0).applyQuaternion(e.orient);
            this.deathCamera.copy(e.pos).addScaledVector(back, 110).addScaledVector(up, 45);
            this.shake = 1.5;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  render(world: World, alpha: number, dt = 0): void {
    const cam = this.camPos;
    if (world.playerAlive) {
      placeInterpolated(this.camera, world.player, alpha);
      cam.copy(this.camera.position);
    } else {
      cam.copy(this.deathCamera);
      const m = new Matrix4().lookAt(this.deathCamera, world.deathPos, new Vector3(0, 1, 0));
      this.camera.quaternion.setFromRotationMatrix(m);
    }
    this.camera.position.set(0, 0, 0);
    if (this.shake > 0.01 && dt > 0) {
      const a = this.shake * 0.012;
      tmpQ.setFromAxisAngle(tmpV.set(Math.random() - 0.5, Math.random() - 0.5, 0).normalize(), a * Math.random());
      this.camera.quaternion.multiply(tmpQ);
      this.shake *= Math.exp(-5 * dt);
    }
    this.farCamera.quaternion.copy(this.camera.quaternion);
    // The world moves around the camera.
    this.root.position.copy(cam).negate();

    const radPerPx = (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180)) / window.innerHeight;
    this.bodies.update(cam, radPerPx, world.time, this.pixelRatio);

    const angle = world.prevStationAngle + (world.stationAngle - world.prevStationAngle) * alpha;
    this.station.quaternion.copy(tmpQ.setFromAxisAngle(tmpV.set(0, 0, 1), angle));

    for (const n of world.npcs) {
      const model = this.npcModels.get(n.id);
      if (model) placeInterpolated(model, n, alpha);
    }

    // Pirates come and go: create and remove their models to match.
    for (const p of world.pirates) {
      let model = this.pirateModels.get(p.id);
      if (!model) {
        model = makeRaider();
        this.pirateModels.set(p.id, model);
        this.root.add(model);
      }
      placeInterpolated(model, p, alpha);
    }
    for (const [id, model] of this.pirateModels) {
      if (!world.pirates.some((p) => p.id === id)) {
        this.root.remove(model);
        disposeModel(model);
        this.pirateModels.delete(id);
      }
    }

    this.effects.setBolts(world.bolts, alpha, cam);
    this.effects.update(dt, cam);

    this.dust.update(cam, world.playerAlive ? world.player.vel : tmpV.set(0, 0, 0));

    // Outlines of curved objects depend on the viewpoint: refresh them.
    this.scene.updateMatrixWorld();
    updateSilhouettes(this.scene, ORIGIN);

    if (this.glow > 0.01) this.composer.render();
    else {
      this.renderer.autoClear = false;
      this.renderer.clear();
      this.renderer.render(this.farScene, this.farCamera);
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = true;
    }
  }
}
