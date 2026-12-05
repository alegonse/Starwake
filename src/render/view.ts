import {
  Group,
  HalfFloatType,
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
import type { Body } from '../sim/types';
import type { World } from '../sim/world';
import { makeCourier, makeFreighter, makeStation } from './models';
import { Planet } from './planet';
import { Dust, Starfield, Sun } from './space';
import { setLineResolution, updateSilhouettes } from './wire';

const tmpQ = new Quaternion();
const tmpV = new Vector3();

function placeInterpolated(obj: Group | PerspectiveCamera, b: Body, alpha: number): void {
  obj.position.lerpVectors(b.prevPos, b.pos, alpha);
  obj.quaternion.slerpQuaternions(b.prevOrient, b.orient, alpha);
}

/** Draws the world. Holds everything to do with Three.js and the GPU. */
export class View {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  private readonly scene = new Scene();
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly stars = new Starfield();
  private readonly dust = new Dust();
  private readonly sun: Sun;
  private readonly planet: Planet;
  private readonly station: Group;
  private readonly npcModels = new Map<string, Group>();
  private glow = 0.2;

  constructor(container: HTMLElement, world: World) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000);
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(70, 1, 1, 300000);

    this.scene.add(this.stars.group);
    this.sun = new Sun(world.sunDir);
    this.scene.add(this.sun.sprite);
    this.planet = new Planet(world.planetCenter, world.planetRadius, world.sunDir);
    this.scene.add(this.planet.group);
    this.station = makeStation();
    this.station.position.copy(world.stationPos);
    this.scene.add(this.station);
    this.scene.add(this.dust.lines);

    for (const n of world.npcs) {
      const model = n.model === 'lark' ? makeCourier() : makeFreighter();
      this.npcModels.set(n.id, model);
      this.scene.add(model);
    }

    // The glow path renders into its own image; give it 4x antialiasing so
    // lines stay smooth (the default image has none).
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.2, 0.35, 0.6);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => this.resize());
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
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    setLineResolution(w, h, ratio);
    this.stars.setPixelRatio(ratio);
  }

  render(world: World, alpha: number): void {
    placeInterpolated(this.camera, world.player, alpha);
    const cam = this.camera.position;

    this.stars.follow(cam);
    this.sun.follow(cam);
    this.planet.update(world.time);

    const angle = world.prevStationAngle + (world.stationAngle - world.prevStationAngle) * alpha;
    this.station.quaternion.copy(tmpQ.setFromAxisAngle(tmpV.set(0, 0, 1), angle));

    for (const n of world.npcs) {
      const model = this.npcModels.get(n.id);
      if (model) placeInterpolated(model, n, alpha);
    }

    this.dust.update(cam, world.player.vel);

    // Outlines of curved objects depend on the viewpoint: refresh them.
    this.scene.updateMatrixWorld();
    updateSilhouettes(this.scene, cam);

    if (this.glow > 0.01) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
