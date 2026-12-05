import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  InterleavedBufferAttribute,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Beam } from '../sim/types';
import { LINE_WIDTH, lineMaterial, transientLineMaterial } from './wire';

export const EFFECT_COLORS = {
  playerBeam: 0xd8fbff,
  pirateBeam: 0xff7a4a,
  sparkShield: 0x8fe8ff,
  sparkHull: 0xffc27a,
};

const MAX_BEAMS = 48;

/** A pool of laser beams drawn as bright lines. */
class BeamLines {
  readonly lines: LineSegments2;
  private readonly geometry = new LineSegmentsGeometry();
  private readonly buffer = new Float32Array(MAX_BEAMS * 6);

  constructor(color: number) {
    this.geometry.setPositions(this.buffer);
    this.geometry.instanceCount = 0;
    this.lines = new LineSegments2(this.geometry, lineMaterial(color, 1.1));
    this.lines.frustumCulled = false;
  }

  set(beams: Beam[], owner: Beam['owner']): void {
    let n = 0;
    for (const b of beams) {
      if (b.owner !== owner || n >= MAX_BEAMS) continue;
      this.buffer.set([b.from.x, b.from.y, b.from.z, b.to.x, b.to.y, b.to.z], n * 6);
      n++;
    }
    (this.geometry.getAttribute('instanceStart') as InterleavedBufferAttribute).data.needsUpdate = true;
    this.geometry.instanceCount = n;
  }
}

const MAX_SPARKS = 400;

/** Tiny glowing points flying out from hits and explosions. */
class Sparks {
  readonly points: Points;
  private readonly pos = new Float32Array(MAX_SPARKS * 3);
  private readonly col = new Float32Array(MAX_SPARKS * 3);
  private readonly vel = new Float32Array(MAX_SPARKS * 3);
  private readonly life = new Float32Array(MAX_SPARKS);
  private readonly maxLife = new Float32Array(MAX_SPARKS);
  private readonly base = new Float32Array(MAX_SPARKS * 3);
  private next = 0;
  private readonly geometry = new BufferGeometry();

  constructor() {
    this.geometry.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.col, 3));
    this.points = new Points(
      this.geometry,
      new PointsMaterial({
        size: 2.5,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
  }

  emit(at: Vector3, color: number, count: number, speed: number, carry?: Vector3): void {
    const c = new Color(color);
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX_SPARKS;
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.3 + Math.random() * 0.7);
      this.pos.set([at.x, at.y, at.z], i * 3);
      this.vel.set(
        [r * Math.cos(a) * s + (carry?.x ?? 0), u * s + (carry?.y ?? 0), r * Math.sin(a) * s + (carry?.z ?? 0)],
        i * 3,
      );
      this.base.set([c.r, c.g, c.b], i * 3);
      this.maxLife[i] = this.life[i] = 0.4 + Math.random() * 0.8;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      for (let j = 0; j < 3; j++) {
        this.pos[i * 3 + j] += this.vel[i * 3 + j] * dt;
        this.col[i * 3 + j] = this.base[i * 3 + j] * f;
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }
}

/** A soft round glow texture for flashes. */
function glowTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,220,170,0.6)');
  g.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

interface Flash {
  sprite: Sprite;
  age: number;
  duration: number;
  size: number;
}

interface Piece {
  obj: LineSegments2;
  material: LineMaterial;
  baseOpacity: number;
  vel: Vector3;
  spinAxis: Vector3;
  spinRate: number;
}

interface Debris {
  pieces: Piece[];
  age: number;
  life: number;
}

/** Every line segment of a wireframe model, in the model's own space. */
function collectSegments(model: Group): number[] {
  model.position.set(0, 0, 0);
  model.quaternion.identity();
  model.updateMatrixWorld(true);
  const out: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  model.traverse((obj) => {
    if (!(obj instanceof LineSegments2)) return;
    const start = obj.geometry.getAttribute('instanceStart') as InterleavedBufferAttribute;
    const end = obj.geometry.getAttribute('instanceEnd') as InterleavedBufferAttribute;
    for (let i = 0; i < start.count; i++) {
      a.fromBufferAttribute(start, i).applyMatrix4(obj.matrixWorld);
      b.fromBufferAttribute(end, i).applyMatrix4(obj.matrixWorld);
      out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  });
  return out;
}

/** Short-lived visual effects: beams, sparks, flashes and drifting debris. */
export class Effects {
  readonly group = new Group();
  private readonly playerBeams = new BeamLines(EFFECT_COLORS.playerBeam);
  private readonly pirateBeams = new BeamLines(EFFECT_COLORS.pirateBeam);
  private readonly sparks = new Sparks();
  private readonly flashTexture = glowTexture();
  private readonly flashes: Flash[] = [];
  private readonly debris: Debris[] = [];

  constructor(scene: Scene) {
    this.group.add(this.playerBeams.lines, this.pirateBeams.lines, this.sparks.points);
    scene.add(this.group);
  }

  setBeams(beams: Beam[]): void {
    this.playerBeams.set(beams, 'player');
    this.pirateBeams.set(beams, 'pirate');
  }

  spark(at: Vector3, color: number, count = 10, speed = 60, carry?: Vector3): void {
    this.sparks.emit(at, color, count, speed, carry);
  }

  flash(at: Vector3, size: number, duration = 0.5): void {
    const sprite = new Sprite(
      new SpriteMaterial({ map: this.flashTexture, blending: AdditiveBlending, transparent: true, depthWrite: false }),
    );
    sprite.position.copy(at);
    sprite.scale.setScalar(size * 0.3);
    this.group.add(sprite);
    this.flashes.push({ sprite, age: 0, duration, size });
  }

  /**
   * Break a wireframe model into pieces that fly apart, tumble and fade.
   * The model itself is only used as a source of lines.
   */
  explode(model: Group, color: number, pos: Vector3, vel: Vector3, orient: Quaternion, pieceCount = 8): void {
    const segs = collectSegments(model);
    const segCount = segs.length / 6;
    if (segCount === 0) return;

    // Pick seed points and give each segment to the nearest one.
    const mid = (i: number) =>
      new Vector3((segs[i * 6] + segs[i * 6 + 3]) / 2, (segs[i * 6 + 1] + segs[i * 6 + 4]) / 2, (segs[i * 6 + 2] + segs[i * 6 + 5]) / 2);
    const seeds: Vector3[] = [];
    for (let k = 0; k < Math.min(pieceCount, segCount); k++) seeds.push(mid(Math.floor(Math.random() * segCount)));
    const groups: number[][] = seeds.map(() => []);
    for (let i = 0; i < segCount; i++) {
      const m = mid(i);
      let best = 0;
      for (let k = 1; k < seeds.length; k++) if (m.distanceToSquared(seeds[k]) < m.distanceToSquared(seeds[best])) best = k;
      for (let j = 0; j < 6; j++) groups[best].push(segs[i * 6 + j]);
    }

    const pieces: Piece[] = [];
    for (const list of groups) {
      if (list.length === 0) continue;
      const centre = new Vector3();
      const n = list.length / 3;
      for (let i = 0; i < list.length; i += 3) centre.add(new Vector3(list[i], list[i + 1], list[i + 2]));
      centre.divideScalar(n);
      const local = new Float32Array(list.length);
      for (let i = 0; i < list.length; i += 3) {
        local[i] = list[i] - centre.x;
        local[i + 1] = list[i + 1] - centre.y;
        local[i + 2] = list[i + 2] - centre.z;
      }
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(local);
      const material = transientLineMaterial(color, LINE_WIDTH * 1.6);
      const obj = new LineSegments2(geometry, material);
      const worldCentre = centre.clone().applyQuaternion(orient);
      obj.position.copy(pos).add(worldCentre);
      obj.quaternion.copy(orient);
      this.group.add(obj);

      const out = worldCentre.lengthSq() > 1e-6 ? worldCentre.clone().normalize() : new Vector3(0, 1, 0);
      const pieceVel = vel
        .clone()
        .multiplyScalar(0.6)
        .addScaledVector(out, 18 + Math.random() * 30)
        .add(new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16));
      pieces.push({
        obj,
        material,
        baseOpacity: material.opacity,
        vel: pieceVel,
        spinAxis: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spinRate: 0.6 + Math.random() * 2.2,
      });
    }
    this.debris.push({ pieces, age: 0, life: 5 });
    this.flash(pos, 260, 0.7);
    this.spark(pos, EFFECT_COLORS.sparkHull, 70, 120, vel.clone().multiplyScalar(0.5));
  }

  update(dt: number): void {
    this.sparks.update(dt);

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      const t = f.age / f.duration;
      if (t >= 1) {
        this.group.remove(f.sprite);
        f.sprite.material.dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      f.sprite.scale.setScalar(f.size * (0.3 + 0.7 * Math.sqrt(t)));
      f.sprite.material.opacity = (1 - t) * (1 - t);
    }

    const spin = new Quaternion();
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      const fade = Math.min(1, Math.max(0, (d.life - d.age) / 2));
      for (const p of d.pieces) {
        p.obj.position.addScaledVector(p.vel, dt);
        p.obj.quaternion.premultiply(spin.setFromAxisAngle(p.spinAxis, p.spinRate * dt));
        p.material.opacity = p.baseOpacity * fade;
      }
      if (d.age >= d.life) {
        for (const p of d.pieces) {
          this.group.remove(p.obj);
          p.obj.geometry.dispose();
          p.material.dispose();
        }
        this.debris.splice(i, 1);
      }
    }
  }
}
