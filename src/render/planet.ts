import { Color, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { lineMaterial } from './wire';

/** Shared GLSL: smooth 3D value noise and a layered version of it. */
const NOISE = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1137, 0.1279));
    p += dot(p, p.yzx + 23.17);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i);
    float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
      mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
      u.z);
  }
  float layered(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
      sum += amp * vnoise(p);
      p = p * 2.07 + vec3(3.1, 7.7, 1.3);
      amp *= 0.5;
    }
    return sum;
  }
`;

const planetVertex = /* glsl */ `
  varying vec3 vDir;
  varying vec3 vWorldPos;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** Colour the planet fades towards when seen through the haze of space. */
const PLANET_HAZE_COLOR = [0.07, 0.1, 0.17];
/** How far (m) the planet's haze takes to build up, and how strong it can get. */
const PLANET_HAZE_SCALE = 25000;
const PLANET_HAZE_MAX = 0.75;

/** How much haze lies between the camera and something `distance` away (0..1). */
export function planetHaze(distance: number, haze: number): number {
  return Math.min(0.95, PLANET_HAZE_MAX * haze * (1 - Math.exp(-distance / PLANET_HAZE_SCALE)));
}

/**
 * Flat, cartoon-style surface: solid colour areas with crisp edges, and no
 * lighting at all (no shading, shadows or highlights), to match the flat
 * look of the ships and station.
 */
const planetFragment = /* glsl */ `
  uniform float time;
  uniform float haze;
  uniform vec3 hazeColor;
  varying vec3 vDir;
  varying vec3 vWorldPos;
  ${NOISE}

  // A crisp but antialiased edge between two colour areas.
  float edge(float value, float threshold) {
    float w = max(fwidth(value), 1e-4);
    return smoothstep(threshold - w, threshold + w, value);
  }

  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  // Distance to the nearest of a scattering of random points: crater shapes.
  float cells(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float d = 9.0;
    for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
    for (int z = -1; z <= 1; z++) {
      vec3 o = vec3(float(x), float(y), float(z));
      vec3 r = o + hash33(i + o) - f;
      d = min(d, dot(r, r));
    }
    return sqrt(d);
  }
  // Flat craters: a darker floor inside a lighter rim.
  vec3 craters(vec3 col, vec3 dir, float scale, vec3 floorCol, vec3 rimCol) {
    float c = cells(dir * scale);
    col = mix(col, rimCol, 1.0 - edge(c, 0.27));
    col = mix(col, floorCol, 1.0 - edge(c, 0.21));
    return col;
  }

  void main() {
    vec3 dir = normalize(vDir);
    vec3 col;

#if STYLE == 0
    // Ostara-like world: oceans, land, ice caps and clouds.
    float h = layered(dir * 2.4);
    float sea = 0.5;

    // Two flat ocean tones: deep and shallow.
    col = mix(vec3(0.04, 0.16, 0.36), vec3(0.08, 0.30, 0.48), edge(h, sea - 0.06));
    // Land in three flat bands: lowland, upland, mountains.
    vec3 land = vec3(0.20, 0.44, 0.22);
    land = mix(land, vec3(0.44, 0.44, 0.24), edge(h, sea + 0.08));
    land = mix(land, vec3(0.56, 0.53, 0.48), edge(h, sea + 0.17));
    col = mix(col, land, edge(h, sea));

    // Flat ice caps.
    float lat = abs(dir.y) + (layered(dir * 6.0) - 0.5) * 0.15;
    col = mix(col, vec3(0.56, 0.60, 0.64), edge(lat, 0.82));

    // Flat clouds with clean edges, slowly drifting.
    vec3 cdir = dir;
    float ca = time * 0.004;
    cdir.xz = mat2(cos(ca), -sin(ca), sin(ca), cos(ca)) * cdir.xz;
    float clouds = edge(layered(cdir * 3.3 + vec3(5.0)), 0.6);
    col = mix(col, vec3(0.55, 0.58, 0.62), clouds * 0.9);
#elif STYLE == 1
    // Rocky moon: grey highlands, dark plains, craters big and small.
    float h = layered(dir * 1.8 + vec3(11.0));
    col = mix(vec3(0.21, 0.20, 0.20), vec3(0.36, 0.35, 0.33), edge(h, 0.47));
    col = mix(col, vec3(0.44, 0.43, 0.40), edge(h, 0.6));
    col = craters(col, dir, 3.0, vec3(0.17, 0.17, 0.17), vec3(0.48, 0.47, 0.44));
    col = craters(col, dir + vec3(3.0), 8.0, vec3(0.24, 0.23, 0.22), vec3(0.46, 0.45, 0.42));
#else
    // Icy moon: pale blue-white ice with long dark cracks and a few craters.
    float h = layered(dir * 2.2 + vec3(4.0));
    col = mix(vec3(0.40, 0.47, 0.54), vec3(0.50, 0.56, 0.60), edge(h, 0.5));
    float crack = abs(layered(dir * 3.5 + vec3(7.0)) - 0.5);
    col = mix(col, vec3(0.24, 0.33, 0.44), 1.0 - edge(crack, 0.018));
    float crack2 = abs(layered(dir * 6.0 + vec3(2.0)) - 0.5);
    col = mix(col, vec3(0.30, 0.38, 0.48), 1.0 - edge(crack2, 0.012));
    col = craters(col, dir, 5.0, vec3(0.34, 0.40, 0.47), vec3(0.54, 0.58, 0.62));
#endif

    // Seen from far away, the colours soften into the haze of space.
    float d = distance(cameraPosition, vWorldPos);
    float fade = min(0.95, ${PLANET_HAZE_MAX.toFixed(3)} * haze * (1.0 - exp(-d / ${PLANET_HAZE_SCALE.toFixed(1)})));
    col = mix(col, hazeColor, fade);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const OUTLINE_SAMPLES = 360;
const ATMOSPHERE_COLOR = 0x6fb6ff;

export type PlanetStyle = 'earth' | 'rock' | 'ice';
const STYLES: Record<PlanetStyle, { id: number; outline: number; atmosphere: boolean }> = {
  earth: { id: 0, outline: 0x9fd8ff, atmosphere: true },
  rock: { id: 1, outline: 0xc9c4ba, atmosphere: false },
  ice: { id: 2, outline: 0xc4e8ff, atmosphere: false },
};

export class Planet {
  readonly group = new Group();
  private readonly surface: ShaderMaterial;
  /** The planet's outline as seen from the camera: an exact circle. */
  private readonly outline: LineSegments2;
  /** A flat band of atmosphere just outside the outline. */
  private readonly atmosphere: Mesh;
  private readonly center: Vector3;
  private readonly radius: number;
  private haze = 1;
  private readonly outlineColor: number;

  /** A planet or moon, drawn flat, with an exact outline. */
  constructor(center: Vector3, radius: number, style: PlanetStyle = 'earth') {
    this.center = center.clone();
    this.radius = radius;
    const look = STYLES[style];
    this.outlineColor = look.outline;
    this.surface = new ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        haze: { value: 1 },
        hazeColor: { value: new Color(...PLANET_HAZE_COLOR) },
      },
      vertexShader: planetVertex,
      fragmentShader: planetFragment,
      defines: { STYLE: look.id },
    });
    const body = new Group();
    body.add(new Mesh(new SphereGeometry(radius, radius > 10000 ? 256 : 128, radius > 10000 ? 192 : 96), this.surface));
    body.position.copy(center);
    // A gentle axial tilt.
    body.rotation.set(0.25, 0, 0.18);
    this.group.add(body);

    // Unit circle in the XY plane, scaled and turned to face the camera each frame.
    const pts: number[] = [];
    for (let i = 0; i < OUTLINE_SAMPLES; i++) {
      const a0 = (i / OUTLINE_SAMPLES) * Math.PI * 2;
      const a1 = ((i + 1) / OUTLINE_SAMPLES) * Math.PI * 2;
      pts.push(Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0);
    }
    const geo = new LineSegmentsGeometry();
    geo.setPositions(pts);
    const outlineMat = lineMaterial(look.outline);
    outlineMat.fog = false; // The planet has its own, gentler haze.
    this.outline = new LineSegments2(geo, outlineMat);
    this.outline.frustumCulled = false;
    this.group.add(this.outline);

    this.atmosphere = new Mesh(
      new RingGeometry(1, 1.022, 360, 1),
      new MeshBasicMaterial({ color: ATMOSPHERE_COLOR, transparent: true, opacity: 0.22, depthWrite: false, fog: false }),
    );
    this.atmosphere.frustumCulled = false;
    this.atmosphere.visible = look.atmosphere;
    this.group.add(this.atmosphere);
  }

  setHaze(amount: number): void {
    this.haze = amount;
    this.surface.uniforms.haze.value = amount;
  }

  update(time: number, camera: Vector3): void {
    this.surface.uniforms.time.value = time;

    // Outline and atmosphere fade like the edge of the surface does.
    const edgeDistance = Math.sqrt(Math.max(0, camera.distanceToSquared(this.center) - this.radius * this.radius));
    const keep = 1 - planetHaze(edgeDistance, this.haze);
    (this.outline.material as LineMaterial).color.setHex(this.outlineColor).multiplyScalar(keep);
    (this.atmosphere.material as MeshBasicMaterial).opacity = 0.22 * keep;

    // From the camera, a sphere's edge is a circle: find its centre and size.
    const toCam = camera.clone().sub(this.center);
    const d = Math.max(toCam.length(), this.radius * 1.0001);
    const k = (this.radius * this.radius) / (d * d);
    const circleCentre = this.center.clone().addScaledVector(toCam, k);
    const circleRadius = this.radius * Math.sqrt(1 - k);
    const facing = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), toCam.normalize());
    for (const obj of [this.outline, this.atmosphere]) {
      obj.position.copy(circleCentre);
      obj.quaternion.copy(facing);
      obj.scale.setScalar(circleRadius);
    }
  }
}
