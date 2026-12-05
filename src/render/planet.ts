import {
  AdditiveBlending,
  BackSide,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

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
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vDir = normalize(position);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const planetFragment = /* glsl */ `
  uniform vec3 sunDir;
  uniform float time;
  varying vec3 vDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  ${NOISE}
  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 dir = normalize(vDir);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    // Terrain height.
    float h = layered(dir * 2.4);
    float sea = 0.5;

    vec3 col;
    float isLand = step(sea, h);
    if (h < sea) {
      float depth = smoothstep(sea - 0.18, sea, h);
      col = mix(vec3(0.02, 0.07, 0.22), vec3(0.05, 0.27, 0.42), depth);
    } else {
      float e = smoothstep(sea, sea + 0.22, h);
      vec3 low = vec3(0.16, 0.38, 0.17);
      vec3 mid = vec3(0.42, 0.42, 0.22);
      vec3 high = vec3(0.55, 0.52, 0.48);
      col = e < 0.5 ? mix(low, mid, e * 2.0) : mix(mid, high, (e - 0.5) * 2.0);
      col = mix(vec3(0.68, 0.62, 0.42), col, smoothstep(0.0, 0.02, h - sea)); // beaches
    }

    // Ice caps.
    float lat = abs(dir.y) + (layered(dir * 6.0) - 0.5) * 0.15;
    col = mix(col, vec3(0.86, 0.9, 0.95), smoothstep(0.8, 0.86, lat));

    // Sunlight with a soft terminator.
    float sunDot = dot(n, sunDir);
    float light = smoothstep(-0.08, 0.35, sunDot) * 0.82 + 0.02;
    vec3 lit = col * light;

    // Sun glint on the oceans.
    vec3 halfV = normalize(sunDir + viewDir);
    float glint = pow(max(dot(n, halfV), 0.0), 60.0) * (1.0 - isLand) * smoothstep(0.0, 0.2, sunDot);
    lit += vec3(1.0, 0.9, 0.7) * glint * 0.6;

    // Warm city lights on the night side.
    float night = 1.0 - smoothstep(-0.2, 0.05, sunDot);
    float cities = step(0.82, vnoise(dir * 180.0)) * smoothstep(0.55, 0.65, layered(dir * 9.0));
    lit += vec3(1.0, 0.72, 0.35) * cities * isLand * night * 0.55;

    // Clouds, slowly drifting.
    vec3 cdir = dir;
    float ca = time * 0.004;
    cdir.xz = mat2(cos(ca), -sin(ca), sin(ca), cos(ca)) * cdir.xz;
    float clouds = smoothstep(0.52, 0.72, layered(cdir * 3.3 + vec3(5.0)));
    lit = mix(lit, vec3(0.7) * light, clouds * 0.7);

    // Atmospheric haze at the edge of the disc.
    float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
    lit += vec3(0.2, 0.42, 0.8) * rim * smoothstep(-0.2, 0.5, sunDot) * 0.45;

    gl_FragColor = vec4(lit, 1.0);
    #include <colorspace_fragment>
  }
`;

const atmoVertex = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const atmoFragment = /* glsl */ `
  uniform vec3 sunDir;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // Back faces: brightest just outside the planet's edge, fading outwards.
    float edge = clamp(dot(n, viewDir) + 0.35, 0.0, 1.0);
    float glow = pow(edge, 4.0);
    float day = smoothstep(-0.35, 0.5, dot(n, sunDir));
    gl_FragColor = vec4(vec3(0.25, 0.5, 0.95) * glow * (0.1 + day) * 0.8, 1.0);
  }
`;

export class Planet {
  readonly group = new Group();
  private readonly surface: ShaderMaterial;

  constructor(center: Vector3, radius: number, sunDir: Vector3) {
    this.surface = new ShaderMaterial({
      uniforms: { sunDir: { value: sunDir.clone() }, time: { value: 0 } },
      vertexShader: planetVertex,
      fragmentShader: planetFragment,
    });
    const body = new Mesh(new SphereGeometry(radius, 96, 64), this.surface);
    this.group.add(body);

    const atmo = new Mesh(
      new SphereGeometry(radius * 1.045, 64, 48),
      new ShaderMaterial({
        uniforms: { sunDir: { value: sunDir.clone() } },
        vertexShader: atmoVertex,
        fragmentShader: atmoFragment,
        side: BackSide,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.group.add(atmo);
    this.group.position.copy(center);
    // A gentle axial tilt.
    this.group.rotation.set(0.25, 0, 0.18);
  }

  update(time: number): void {
    this.surface.uniforms.time.value = time;
  }
}
