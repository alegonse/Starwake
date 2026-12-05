import { Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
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
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Flat, cartoon-style surface: solid colour areas with crisp edges, and no
 * lighting at all (no shading, shadows or highlights), to match the flat
 * look of the ships and station.
 */
const planetFragment = /* glsl */ `
  uniform float time;
  varying vec3 vDir;
  ${NOISE}

  // A crisp but antialiased edge between two colour areas.
  float edge(float value, float threshold) {
    float w = max(fwidth(value), 1e-4);
    return smoothstep(threshold - w, threshold + w, value);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = layered(dir * 2.4);
    float sea = 0.5;

    // Two flat ocean tones: deep and shallow.
    vec3 col = mix(vec3(0.04, 0.16, 0.36), vec3(0.08, 0.30, 0.48), edge(h, sea - 0.06));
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

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const OUTLINE_SAMPLES = 360;

export class Planet {
  readonly group = new Group();
  private readonly surface: ShaderMaterial;
  /** The planet's outline as seen from the camera: an exact circle. */
  private readonly outline: LineSegments2;
  /** A flat band of atmosphere just outside the outline. */
  private readonly atmosphere: Mesh;
  private readonly center: Vector3;
  private readonly radius: number;

  constructor(center: Vector3, radius: number) {
    this.center = center.clone();
    this.radius = radius;
    this.surface = new ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: planetVertex,
      fragmentShader: planetFragment,
    });
    const body = new Group();
    body.add(new Mesh(new SphereGeometry(radius, 128, 96), this.surface));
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
    this.outline = new LineSegments2(geo, lineMaterial(0x9fd8ff));
    this.outline.frustumCulled = false;
    this.group.add(this.outline);

    this.atmosphere = new Mesh(
      new RingGeometry(1, 1.022, 360, 1),
      new MeshBasicMaterial({ color: 0x6fb6ff, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.atmosphere.frustumCulled = false;
    this.group.add(this.atmosphere);
  }

  update(time: number, camera: Vector3): void {
    this.surface.uniforms.time.value = time;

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
