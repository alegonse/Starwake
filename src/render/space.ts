import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';

/** A seeded random generator, so the sky looks the same every time. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAR_RADIUS = 150000;

/** Distant stars. The group follows the camera, so they stay at "infinity". */
export class Starfield {
  readonly group = new Group();
  private readonly material: ShaderMaterial;

  constructor(count = 5000) {
    const rand = seededRandom(20261205);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const tints = [new Color(0xbfd6ff), new Color(0xffffff), new Color(0xfff0d0), new Color(0xffd2a8)];
    for (let i = 0; i < count; i++) {
      // Uniform direction on a sphere.
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      positions.set([r * Math.cos(a) * STAR_RADIUS, u * STAR_RADIUS, r * Math.sin(a) * STAR_RADIUS], i * 3);
      const bright = Math.pow(rand(), 3);
      const c = tints[Math.floor(rand() * tints.length)].clone().multiplyScalar(0.35 + bright * 0.65);
      colors.set([c.r, c.g, c.b], i * 3);
      sizes[i] = 1 + bright * 2.2;
    }
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(positions, 3));
    geom.setAttribute('color', new BufferAttribute(colors, 3));
    geom.setAttribute('size', new BufferAttribute(sizes, 1));
    this.material = new ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute vec3 color;
        uniform float pixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = color;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * pixelRatio;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d);
          gl_FragColor = vec4(vColor * a, 1.0);
        }
      `,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.group.add(new Points(geom, this.material));
  }

  setPixelRatio(r: number): void {
    this.material.uniforms.pixelRatio.value = r;
  }

  follow(camera: Vector3): void {
    this.group.position.copy(camera);
  }
}

function glowTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.08, 'rgba(255,246,220,1)');
  g.addColorStop(0.2, 'rgba(255,214,150,0.45)');
  g.addColorStop(0.5, 'rgba(255,170,90,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

/** The system's star, far away in the direction of sunlight. */
export class Sun {
  readonly sprite: Sprite;
  constructor(private readonly dir: Vector3) {
    this.sprite = new Sprite(
      new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
    );
    this.sprite.scale.setScalar(36000);
  }
  follow(camera: Vector3): void {
    this.sprite.position.copy(camera).addScaledVector(this.dir, 140000);
  }
}

/**
 * Space dust: faint streaks near the ship that show how fast you're moving.
 * Particles live in a box around the camera and wrap around its edges.
 */
export class Dust {
  readonly lines: LineSegments;
  private readonly offsets: Float32Array;
  private readonly positions: Float32Array;
  private readonly material: LineBasicMaterial;
  private readonly count: number;
  private readonly size = 700;

  constructor(count = 450) {
    this.count = count;
    const rand = seededRandom(7);
    this.offsets = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) this.offsets[i] = (rand() - 0.5) * this.size;
    this.positions = new Float32Array(count * 6);
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.material = new LineBasicMaterial({
      color: 0x9fc4ff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.lines = new LineSegments(geom, this.material);
    this.lines.frustumCulled = false;
  }

  update(camera: Vector3, velocity: Vector3): void {
    const half = this.size / 2;
    const s = this.size;
    const streak = 0.06;
    for (let i = 0; i < this.count; i++) {
      for (let k = 0; k < 3; k++) {
        const base = this.offsets[i * 3 + k];
        const c = k === 0 ? camera.x : k === 1 ? camera.y : camera.z;
        const v = k === 0 ? velocity.x : k === 1 ? velocity.y : velocity.z;
        // Position of this particle in the repeating box nearest the camera.
        let d = (base - c) % s;
        if (d < -half) d += s;
        if (d > half) d -= s;
        const p = c + d;
        this.positions[i * 6 + k] = p;
        this.positions[i * 6 + 3 + k] = p - v * streak;
      }
    }
    (this.lines.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.material.opacity = Math.min(0.55, velocity.length() / 300);
  }
}
