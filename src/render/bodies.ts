import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  Points,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Texture,
  TextureLoader,
  Vector3,
} from 'three';
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { AU } from '../sim/ephemeris';
import { SATURN_RINGS, type BodyStyle, type CelestialBody } from '../sim/solar';
import { lineMaterial } from './wire';

/*
 * The planets, the Moon and the Sun.
 *
 * Real distances are far too big for the graphics card, so bodies live in a
 * separate "far" scene drawn first, behind everything else. Each body is
 * moved closer along its line of sight (distances are squeezed on a log
 * scale) and shrunk by the same factor, so it looks exactly the same size
 * from the camera. They are painted back to front.
 *
 * Each sphere is drawn exactly: a flat square facing the camera, where every
 * pixel works out where its line of sight hits the sphere. So spheres stay
 * perfectly round however close you fly, with no polygon edges.
 */

/** Distances below this stay as they are; beyond it they are squeezed. */
const SQUEEZE_FROM = 2e5;
export function squeeze(d: number): number {
  return d <= SQUEEZE_FROM ? d : SQUEEZE_FROM * (1 + Math.log(d / SQUEEZE_FROM));
}

/** Colour a body fades towards when seen through the haze of space. */
const HAZE_COLOR = [0.05, 0.06, 0.09];
/**
 * Two kinds of haze on planets, both measured in the body's own radii so
 * they work for the Moon and for Jupiter alike:
 * - distance: a planet far away is dim and dull (up to HAZE_FAR_MAX), one
 *   you have just arrived at (about one radius up) is nearly clear;
 * - depth across the body: its far parts, towards the edge or the horizon,
 *   fade more than the part nearest you (up to HAZE_ACROSS_MAX), which also
 *   makes the sphere read as round.
 */
const HAZE_FAR_RADII = 10;
const HAZE_FAR_MAX = 0.8;
const HAZE_ACROSS_RADII = 0.45;
const HAZE_ACROSS_MAX = 0.4;
/** The night side: the day colours, this much darker and a little bluer. */
const NIGHT = '0.27, 0.29, 0.38';

/** Haze from distance alone: how much of the nearest point of a body is lost. */
export function bodyHaze(altitude: number, radius: number, haze: number): number {
  return Math.min(0.9, HAZE_FAR_MAX * haze * (1 - Math.exp(-altitude / (radius * HAZE_FAR_RADII))));
}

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
    for (int i = 0; i < 5; i++) {
      sum += amp * vnoise(p);
      p = p * 2.07 + vec3(3.1, 7.7, 1.3);
      amp *= 0.5;
    }
    return sum;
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
`;

/** Flat-colour helpers shared by every body. */
const FLAT = /* glsl */ `
  // A crisp but antialiased edge between two colour areas.
  float edge(float value, float threshold) {
    float w = max(fwidth(value), 1e-5);
    return smoothstep(threshold - w, threshold + w, value);
  }
  // A point on the body from latitude and east longitude (degrees).
  vec3 ll(float lat, float lon) {
    lat = radians(lat);
    lon = radians(lon);
    return vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon));
  }
  // Angle in degrees between two directions (precise for small angles too).
  float apart(vec3 a, vec3 b) {
    return degrees(2.0 * asin(min(1.0, 0.5 * length(a - b))));
  }
  // 1 inside a soft-edged region of about r degrees around (lat, lon).
  float blob(vec3 dir, float lat, float lon, float r, float wobble, float seed) {
    float a = apart(dir, ll(lat, lon));
    if (a > r * (1.0 + wobble) + 1.0) return 0.0;
    float n = (layered(dir * 9.0 + seed) - 0.5) * 2.0 * wobble * r;
    return 1.0 - edge(a + n, r);
  }
  // Flat craters: a darker floor inside a lighter rim.
  vec3 craters(vec3 col, vec3 dir, float scale, float size, vec3 floorCol, vec3 rimCol) {
    float c = cells(dir * scale);
    col = mix(col, rimCol, 1.0 - edge(c, size));
    col = mix(col, floorCol, 1.0 - edge(c, size * 0.78));
    return col;
  }
  // One named crater, r degrees across its rim.
  vec3 crater(vec3 col, vec3 dir, float lat, float lon, float r, vec3 floorCol, vec3 rimCol) {
    float a = apart(dir, ll(lat, lon));
    col = mix(col, rimCol, 1.0 - edge(a, r));
    col = mix(col, floorCol, 1.0 - edge(a, r * 0.8));
    return col;
  }
  // Bright rays splashed out around a young crater.
  float rays(vec3 dir, float lat, float lon, float reach, float seed) {
    vec3 c = ll(lat, lon);
    vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), c));
    vec3 e2 = cross(c, e1);
    float az = atan(dot(dir, e2), dot(dir, e1));
    float a = apart(dir, c);
    if (a > reach) return 0.0;
    float r = vnoise(vec3(cos(az) * 9.0 + seed, sin(az) * 9.0, seed));
    r *= vnoise(vec3(cos(az) * 23.0, sin(az) * 23.0 + seed, 1.0)) + 0.4;
    return edge(r, 0.55) * (1.0 - a / reach);
  }
  float latitude(vec3 dir) { return degrees(asin(clamp(dir.y, -1.0, 1.0))); }
  float longitude(vec3 dir) { return degrees(atan(-dir.z, dir.x)); }
`;

/** The look of each body's surface, given `dir` (unit vector, body frame). */
const SURFACES: Record<BodyStyle, string> = {
  sun: /* glsl */ `
    float g = edge(layered(dir * 40.0 + time * 0.02), 0.5);
    col = mix(vec3(4.2, 3.4, 2.1), vec3(4.6, 3.9, 2.6), g);
  `,
  mercury: /* glsl */ `
    float h = layered(dir * 2.5 + 3.0);
    col = mix(vec3(0.30, 0.28, 0.26), vec3(0.40, 0.37, 0.34), edge(h, 0.5));
    // Caloris basin.
    col = mix(col, vec3(0.46, 0.42, 0.36), blob(dir, 30.5, -170.2, 13.0, 0.08, 2.0));
    col = craters(col, dir, 4.0, 0.25, vec3(0.24, 0.23, 0.22), vec3(0.46, 0.44, 0.40));
    col = craters(col, dir + 2.0, 11.0, 0.22, vec3(0.27, 0.26, 0.24), vec3(0.44, 0.42, 0.39));
    col = craters(col, dir + 5.0, 32.0, 0.2, vec3(0.29, 0.27, 0.25), vec3(0.43, 0.41, 0.38));
    col = mix(col, vec3(0.52, 0.50, 0.47), 0.7 * rays(dir, -58.4, 31.6, 18.0, 4.0)); // Kuiper-like bright crater
  `,
  venus: /* glsl */ `
    // Thick, pale clouds in soft, swirling bands.
    vec3 p = dir * vec3(2.0, 7.0, 2.0) + vec3(time * 0.0006, 0.0, 0.0);
    float h = layered(p + layered(dir * 3.0) * 1.5);
    col = mix(vec3(0.54, 0.48, 0.33), vec3(0.58, 0.54, 0.40), edge(h, 0.47));
    col = mix(col, vec3(0.48, 0.42, 0.28), 1.0 - edge(h, 0.36));
  `,
  earth: /* glsl */ `
    col = earthMap(dir) * 0.8;
    // Flat clouds with clean edges, slowly drifting.
    vec3 cdir = dir;
    float ca = time * 0.0004;
    cdir.xz = mat2(cos(ca), -sin(ca), sin(ca), cos(ca)) * cdir.xz;
    float stretch = layered(cdir * vec3(5.0, 14.0, 5.0) + vec3(5.0));
    float clouds = edge(layered(cdir * 7.0 + vec3(9.0)) * 0.55 + stretch * 0.45, 0.6);
    col = mix(col, vec3(0.55, 0.58, 0.61), clouds * 0.8);
  `,
  moon: /* glsl */ `
    float h = layered(dir * 3.0 + 11.0);
    col = mix(vec3(0.31, 0.30, 0.29), vec3(0.40, 0.39, 0.37), edge(h, 0.5));
    // The dark "seas" (maria), where they really are. Near side faces Earth (longitude 0).
    float m = 0.0;
    m = max(m, blob(dir, 33.0, -16.0, 17.0, 0.38, 1.0));   // Mare Imbrium
    m = max(m, blob(dir, 28.0, 17.5, 10.5, 0.35, 2.0));    // Mare Serenitatis
    m = max(m, blob(dir, 8.5, 31.4, 13.0, 0.40, 3.0));      // Mare Tranquillitatis
    m = max(m, blob(dir, 17.0, 59.0, 8.5, 0.30, 4.0));      // Mare Crisium
    m = max(m, blob(dir, -7.8, 51.3, 12.0, 0.42, 5.0));    // Mare Fecunditatis
    m = max(m, blob(dir, -15.2, 35.3, 5.5, 0.35, 6.0));    // Mare Nectaris
    m = max(m, blob(dir, -21.0, -17.0, 11.0, 0.42, 7.0));  // Mare Nubium
    m = max(m, blob(dir, -10.0, -22.0, 6.0, 0.40, 8.0));    // Mare Cognitum
    m = max(m, blob(dir, -24.4, -38.6, 6.5, 0.32, 9.0));   // Mare Humorum
    m = max(m, blob(dir, 13.3, 3.6, 4.0, 0.40, 10.0));      // Mare Vaporum
    m = max(m, blob(dir, 18.0, -57.0, 20.0, 0.50, 11.0));   // Oceanus Procellarum
    m = max(m, blob(dir, -2.0, -50.0, 13.0, 0.50, 12.0));
    m = max(m, blob(dir, 40.0, -45.0, 10.0, 0.50, 13.0));
    m = max(m, blob(dir, 56.0, -15.0, 5.0, 0.45, 14.0));   // Mare Frigoris
    m = max(m, blob(dir, 57.0, 5.0, 5.0, 0.45, 15.0));
    m = max(m, blob(dir, 57.0, 25.0, 4.5, 0.45, 16.0));
    m = max(m, blob(dir, 27.3, 147.9, 4.0, 0.35, 17.0));   // Mare Moscoviense (far side)
    vec3 mare = mix(vec3(0.16, 0.16, 0.17), vec3(0.20, 0.20, 0.21), edge(layered(dir * 7.0 + 3.0), 0.5));
    col = mix(col, mare, m);
    col = craters(col, dir, 6.0, 0.2, vec3(0.25, 0.25, 0.24), vec3(0.45, 0.44, 0.42));
    col = craters(col, dir + 3.0, 17.0, 0.2, vec3(0.27, 0.26, 0.25), vec3(0.43, 0.42, 0.40));
    col = craters(col, dir + 7.0, 48.0, 0.18, vec3(0.28, 0.27, 0.26), vec3(0.42, 0.41, 0.39));
    // A few famous craters.
    col = crater(col, dir, 51.6, -9.4, 1.7, vec3(0.15, 0.15, 0.16), vec3(0.42, 0.41, 0.39)); // Plato
    col = crater(col, dir, 9.6, -20.1, 1.6, vec3(0.34, 0.33, 0.31), vec3(0.50, 0.49, 0.46)); // Copernicus
    col = crater(col, dir, 8.1, -38.0, 0.6, vec3(0.38, 0.37, 0.35), vec3(0.50, 0.49, 0.46)); // Kepler
    col = crater(col, dir, 23.7, -47.4, 0.7, vec3(0.46, 0.45, 0.43), vec3(0.55, 0.54, 0.51)); // Aristarchus
    col = crater(col, dir, -43.3, -11.2, 1.4, vec3(0.40, 0.39, 0.37), vec3(0.55, 0.54, 0.51)); // Tycho
    col = mix(col, vec3(0.52, 0.51, 0.49), 0.6 * rays(dir, -43.3, -11.2, 35.0, 1.0)); // Tycho's rays
    col = mix(col, vec3(0.50, 0.49, 0.47), 0.45 * rays(dir, 9.6, -20.1, 14.0, 5.0)); // Copernicus's rays
  `,
  mars: /* glsl */ `
    float lat = latitude(dir);
    float lon = longitude(dir);
    float h = layered(dir * 3.0 + 2.0);
    col = mix(vec3(0.50, 0.24, 0.12), vec3(0.57, 0.31, 0.16), edge(h, 0.5));
    // Dark regions, where they really are.
    float d = 0.0;
    d = max(d, blob(dir, 8.0, 69.0, 9.0, 0.35, 1.0));     // Syrtis Major
    d = max(d, blob(dir, 47.0, -30.0, 13.0, 0.3, 2.0));   // Acidalia Planitia
    d = max(d, blob(dir, -25.0, -40.0, 13.0, 0.3, 3.0));  // Mare Erythraeum
    d = max(d, blob(dir, -3.0, 0.0, 6.0, 0.3, 4.0));      // Sinus Meridiani
    d = max(d, blob(dir, -8.0, 22.0, 7.0, 0.3, 5.0));     // Sinus Sabaeus
    d = max(d, blob(dir, -18.0, 110.0, 12.0, 0.3, 6.0));  // Mare Tyrrhenum
    d = max(d, blob(dir, -25.0, 145.0, 12.0, 0.3, 7.0));  // Mare Cimmerium
    d = max(d, blob(dir, -32.0, -155.0, 11.0, 0.3, 8.0)); // Mare Sirenum
    d = max(d, blob(dir, -26.0, -85.0, 3.5, 0.3, 9.0));   // Solis Lacus
    col = mix(col, vec3(0.30, 0.16, 0.10), d);
    col = mix(col, vec3(0.42, 0.22, 0.12), blob(dir, 45.0, 115.0, 11.0, 0.4, 10.0) * 0.7); // Utopia
    // Bright basins: Hellas and Argyre.
    col = mix(col, vec3(0.64, 0.42, 0.26), blob(dir, -42.4, 70.5, 17.0, 0.1, 11.0));
    col = mix(col, vec3(0.62, 0.40, 0.25), blob(dir, -49.7, -44.0, 7.5, 0.1, 12.0));
    // The great volcanoes: Olympus Mons and the three Tharsis Montes.
    col = crater(col, dir, 18.65, -133.8, 4.2, vec3(0.58, 0.34, 0.19), vec3(0.45, 0.22, 0.12));
    col = crater(col, dir, 18.4, -133.6, 0.9, vec3(0.40, 0.20, 0.11), vec3(0.62, 0.38, 0.22));
    col = crater(col, dir, -8.3, -121.1, 1.9, vec3(0.40, 0.20, 0.11), vec3(0.60, 0.36, 0.21));
    col = crater(col, dir, 1.5, -113.0, 1.6, vec3(0.40, 0.20, 0.11), vec3(0.60, 0.36, 0.21));
    col = crater(col, dir, 11.8, -104.5, 1.7, vec3(0.40, 0.20, 0.11), vec3(0.60, 0.36, 0.21));
    // Valles Marineris: the great canyon.
    if (lon > -95.0 && lon < -42.0) {
      float centre = -10.0 + (lon + 95.0) * 0.08 + (vnoise(dir * 40.0) - 0.5) * 1.6;
      float width = 1.1 * smoothstep(-95.0, -85.0, lon) * smoothstep(-42.0, -55.0, lon) + 0.01;
      col = mix(col, vec3(0.27, 0.12, 0.07), 1.0 - edge(abs(lat - centre), width));
    }
    col = craters(col, dir + 4.0, 14.0, 0.18, vec3(0.42, 0.21, 0.11), vec3(0.58, 0.33, 0.18));
    // Polar ice caps.
    float wob = (layered(dir * 8.0) - 0.5) * 5.0;
    col = mix(col, vec3(0.60, 0.58, 0.56), edge(lat + wob, 80.0));
    col = mix(col, vec3(0.60, 0.58, 0.56), 1.0 - edge(lat - wob, -84.0));
  `,
  jupiter: /* glsl */ `
    float lat = latitude(dir) + (layered(dir * vec3(5.0, 22.0, 5.0) + 5.0) - 0.5) * 3.5;
    vec3 zone = vec3(0.58, 0.53, 0.43);
    vec3 belt = vec3(0.46, 0.31, 0.21);
    col = zone;
    col = mix(col, belt, edge(lat, 7.0) * (1.0 - edge(lat, 17.0)));   // North Equatorial Belt
    col = mix(col, belt, edge(lat, -20.0) * (1.0 - edge(lat, -7.0))); // South Equatorial Belt
    col = mix(col, mix(belt, zone, 0.4), edge(lat, 24.0) * (1.0 - edge(lat, 30.0)));
    col = mix(col, mix(belt, zone, 0.4), edge(lat, -33.0) * (1.0 - edge(lat, -27.0)));
    col = mix(col, mix(belt, zone, 0.6), edge(lat, 36.0) * (1.0 - edge(lat, 40.0)));
    col = mix(col, mix(belt, zone, 0.6), edge(lat, -42.0) * (1.0 - edge(lat, -38.0)));
    col = mix(col, vec3(0.40, 0.36, 0.33), edge(abs(lat), 47.0));
    // The Great Red Spot.
    float lon = longitude(dir);
    vec2 e = vec2((lon - 40.0) * cos(radians(22.4)) / 10.0, (latitude(dir) + 22.4) / 5.5);
    float r = length(e);
    col = mix(col, vec3(0.56, 0.50, 0.44), 1.0 - edge(r, 1.25));
    col = mix(col, vec3(0.62, 0.32, 0.20), 1.0 - edge(r, 1.0));
  `,
  saturn: /* glsl */ `
    float lat = latitude(dir) + (layered(dir * vec3(4.0, 18.0, 4.0) + 8.0) - 0.5) * 2.0;
    vec3 zone = vec3(0.57, 0.50, 0.36);
    vec3 belt = vec3(0.49, 0.41, 0.28);
    col = zone;
    col = mix(col, belt, edge(abs(lat), 18.0) * (1.0 - edge(abs(lat), 26.0)));
    col = mix(col, mix(belt, zone, 0.5), edge(abs(lat), 33.0) * (1.0 - edge(abs(lat), 40.0)));
    col = mix(col, vec3(0.45, 0.43, 0.38), edge(abs(lat), 55.0));
    col = mix(col, vec3(0.47, 0.45, 0.40), edge(lat, 76.0)); // north polar region
  `,
  uranus: /* glsl */ `
    float lat = latitude(dir);
    col = mix(vec3(0.44, 0.64, 0.68), vec3(0.52, 0.71, 0.73), edge(abs(lat), 55.0));
  `,
  neptune: /* glsl */ `
    float lat = latitude(dir) + (layered(dir * vec3(4.0, 16.0, 4.0)) - 0.5) * 2.5;
    col = vec3(0.20, 0.35, 0.72);
    col = mix(col, vec3(0.25, 0.42, 0.78), edge(abs(lat), 22.0) * (1.0 - edge(abs(lat), 34.0)));
    col = mix(col, vec3(0.17, 0.30, 0.64), edge(abs(lat), 60.0));
    col = mix(col, vec3(0.11, 0.21, 0.50), blob(dir, -20.0, 40.0, 5.0, 0.15, 3.0)); // dark spot
    col = mix(col, vec3(0.52, 0.58, 0.68), blob(dir, -26.0, 52.0, 1.6, 0.3, 4.0));  // bright cloud
  `,
};

/** Look up Earth's real map, keeping coastlines crisp up close. */
const EARTH_MAP = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 mapSize;
  vec3 mapTexel(vec2 uv) {
    return textureLod(map, (floor(uv * mapSize) + 0.5) / mapSize, 0.0).rgb;
  }
  vec3 earthMap(vec3 dir) {
    // A little wobble below the map's own detail, so close-up coastlines look natural.
    vec3 w = dir + (vec3(vnoise(dir * 180.0), vnoise(dir * 180.0 + 7.0), vnoise(dir * 180.0 + 13.0)) - 0.5) * 0.004
                 + (vec3(vnoise(dir * 900.0), vnoise(dir * 900.0 + 3.0), vnoise(dir * 900.0 + 5.0)) - 0.5) * 0.0012;
    w = normalize(w);
    float lon = atan(-w.z, w.x) / 6.2831853;
    vec2 uv = vec2(lon + 0.5, asin(clamp(w.y, -1.0, 1.0)) / 3.1415927 + 0.5);
    // The map's left and right edges meet at 180 degrees: measure pixel
    // steps across that seam the short way round.
    vec2 uv2 = vec2(fract(lon + 1.0), uv.y);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec2 dx2 = dFdx(uv2), dy2 = dFdy(uv2);
    if (abs(dx2.x) + abs(dy2.x) < abs(dx.x) + abs(dy.x)) { dx = dx2; dy = dy2; }
    float texels = max(length(dx * mapSize), length(dy * mapSize));
    vec3 far = textureGrad(map, uv, dx, dy).rgb;
    if (texels > 1.5) return far;
    // Up close: crisp map cells, smoothed with four samples per pixel.
    vec3 near = 0.25 * (mapTexel(uv + 0.25 * dx + 0.25 * dy) + mapTexel(uv - 0.25 * dx + 0.25 * dy)
                      + mapTexel(uv + 0.25 * dx - 0.25 * dy) + mapTexel(uv - 0.25 * dx - 0.25 * dy));
    return mix(near, far, smoothstep(0.8, 1.5, texels));
  }
`;

const IMPOSTOR_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Ray-traced sphere. The camera sits at the origin. `center` and `radius`
 * are in the squeezed far-scene units; `farTerm` is |center|^2 - radius^2,
 * worked out precisely on the CPU.
 */
const SPHERE_HIT = /* glsl */ `
  uniform vec3 center;
  uniform float radius;
  uniform float farTerm;
  varying vec3 vWorld;
  // Returns coverage (0..1, antialiased at the edge); sets t to the hit distance.
  float hitSphere(vec3 rd, vec3 c, float r, float far, out float t) {
    float b = dot(rd, c);
    vec3 p = c - rd * b;
    float disc = r * r - dot(p, p);
    float cover = clamp(0.5 + disc / max(fwidth(disc), 1e-9), 0.0, 1.0);
    if (b <= 0.0) cover = 0.0;
    t = far / (b + sqrt(max(disc, 0.0)));
    return cover;
  }
`;

function surfaceShader(style: BodyStyle): string {
  return /* glsl */ `
    uniform float time;
    uniform float haze;
    uniform vec3 hazeColor;
    uniform float invScale;
    uniform float bodyRadius;
    uniform float nearFade;
    uniform float altitude;
    uniform mat3 toBody;
    uniform vec3 sunDir;
    ${SPHERE_HIT}
    ${NOISE}
    ${FLAT}
    ${style === 'earth' ? EARTH_MAP : ''}
    void main() {
      vec3 rd = normalize(vWorld);
      float t;
      float cover = hitSphere(rd, center, radius, farTerm, t);
      if (cover <= 0.0) discard;
      vec3 dir = normalize(toBody * (rd * t - center));
      vec3 col;
      ${SURFACES[style]}
      ${
        style === 'sun'
          ? ''
          : `
      // Day and night: a hard, graphic line where sunlight ends (no soft shading).
      float day = edge(dot(dir, sunDir), 0.0);
      col = mix(col * vec3(${NIGHT}), col, day);
      // Keep surfaces just below the glow threshold: only the Sun shines.
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= min(1.0, 0.56 / max(lum, 1e-4));
      // Seen from far away, colours soften into the haze of space.
      float viewDist = t * invScale;
      float across = ${HAZE_ACROSS_MAX.toFixed(3)} * haze * (1.0 - exp(-max(viewDist - altitude, 0.0) / (bodyRadius * ${HAZE_ACROSS_RADII.toFixed(2)})));
      float fade = min(0.92, 1.0 - (1.0 - nearFade) * (1.0 - across));
      col = mix(col, hazeColor, fade);`
      }
      gl_FragColor = vec4(col, cover);
    }
  `;
}

/** A flat band of atmosphere around the body's edge. */
const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform float innerRadius;
  uniform float innerFarTerm;
  uniform vec3 color;
  uniform float opacity;
  uniform vec3 sunWorld;
  ${SPHERE_HIT}
  float edge(float value, float threshold) {
    float w = max(fwidth(value), 1e-5);
    return smoothstep(threshold - w, threshold + w, value);
  }
  void main() {
    vec3 rd = normalize(vWorld);
    float t;
    float outer = hitSphere(rd, center, radius, farTerm, t);
    float inner = hitSphere(rd, center, innerRadius, innerFarTerm, t);
    // The band is faint on the night side, with the same hard line.
    vec3 side = normalize(rd * dot(rd, center) - center);
    float day = edge(dot(side, sunWorld), 0.0);
    float a = outer * (1.0 - inner) * opacity * mix(0.3, 1.0, day);
    if (a <= 0.0) discard;
    gl_FragColor = vec4(color, a);
  }
`;

/** Saturn's rings: drawn in two halves, behind and in front of the planet. */
const RING_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vLocal;
  varying vec3 vPos;
  void main() {
    vLocal = position.xz;
    vPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RING_FRAGMENT = /* glsl */ `
  uniform float centerDistance;
  uniform float side;
  uniform float opacity;
  uniform vec3 hazeColor;
  uniform float fade;
  uniform vec3 sunDir;
  varying vec3 vWorld;
  varying vec2 vLocal;
  varying vec3 vPos;
  ${NOISE}
  float edge(float value, float threshold) {
    float w = max(fwidth(value), 1e-6);
    return smoothstep(threshold - w, threshold + w, value);
  }
  void main() {
    if ((length(vWorld) - centerDistance) * side < 0.0) discard;
    float r = length(vLocal);   // in Saturn radii
    float km = r * 58232.0;
    float fine = vnoise(vec3(km * 0.004, 0.0, 0.0));
    vec3 col = vec3(0.36, 0.34, 0.30);   // C ring: dim and see-through
    float a = 0.16;
    float b = edge(km, ${SATURN_RINGS.b[0] / 1000}.0) * (1.0 - edge(km, ${SATURN_RINGS.b[1] / 1000}.0));
    col = mix(col, mix(vec3(0.55, 0.50, 0.40), vec3(0.50, 0.45, 0.35), edge(fine, 0.55)), b);
    a = mix(a, 0.92, b);
    float cassini = edge(km, ${SATURN_RINGS.b[1] / 1000}.0) * (1.0 - edge(km, ${SATURN_RINGS.a[0] / 1000}.0));
    a = mix(a, 0.06, cassini);
    float ringA = edge(km, ${SATURN_RINGS.a[0] / 1000}.0);
    col = mix(col, mix(vec3(0.46, 0.43, 0.36), vec3(0.42, 0.39, 0.32), edge(fine, 0.5)), ringA);
    a = mix(a, 0.72, ringA);
    a *= edge(abs(km - 133589.0), 160.0); // Encke gap
    a *= edge(km, ${SATURN_RINGS.c[0] / 1000}.0) * (1.0 - edge(km, ${SATURN_RINGS.a[1] / 1000}.0));
    // Saturn's shadow falls across the rings behind it, with a hard edge.
    float along = dot(vPos, sunDir);
    float off = length(vPos - along * sunDir);
    float shade = (1.0 - edge(off, 1.0)) * (1.0 - edge(along, 0.0));
    col = mix(col, col * vec3(0.2, 0.21, 0.27), shade);
    col = mix(col, hazeColor, fade);
    a *= opacity;
    if (a <= 0.003) discard;
    gl_FragColor = vec4(col, a);
  }
`;

interface Look {
  outline: number;
  /** Colour of the atmosphere band, and its height as a share of the radius. */
  atmosphere?: [number, number];
  /** Colour of the point of light seen from very far away. */
  dot: number;
}

const LOOKS: Record<BodyStyle, Look> = {
  sun: { outline: 0xfff2c0, dot: 0xffffff },
  mercury: { outline: 0xc9c0b4, dot: 0xbfb6aa },
  venus: { outline: 0xfff0c8, atmosphere: [0xfff0b0, 0.02], dot: 0xfff6dc },
  earth: { outline: 0x9fd8ff, atmosphere: [0x6fb6ff, 0.016], dot: 0x9fc8ff },
  moon: { outline: 0xc9c4ba, dot: 0xd0ccc4 },
  mars: { outline: 0xffb894, atmosphere: [0xffa070, 0.008], dot: 0xff9a6a },
  jupiter: { outline: 0xffe6c0, atmosphere: [0xffe0b0, 0.012], dot: 0xfff0d6 },
  saturn: { outline: 0xffecc0, atmosphere: [0xffe8b0, 0.012], dot: 0xffecc8 },
  uranus: { outline: 0xc0ffff, atmosphere: [0xa0f0ff, 0.015], dot: 0xb8f4f4 },
  neptune: { outline: 0x9ab8ff, atmosphere: [0x7fa0ff, 0.015], dot: 0x8aa8ff },
};

/** A camera-facing square: the canvas each ray-traced sphere is drawn on. */
const QUAD = new PlaneGeometry(2, 2);
const OUTLINE_SAMPLES = 360;

function unitCircle(): LineSegmentsGeometry {
  const pts: number[] = [];
  for (let i = 0; i < OUTLINE_SAMPLES; i++) {
    const a0 = (i / OUTLINE_SAMPLES) * Math.PI * 2;
    const a1 = ((i + 1) / OUTLINE_SAMPLES) * Math.PI * 2;
    pts.push(Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0);
  }
  const geo = new LineSegmentsGeometry();
  geo.setPositions(pts);
  return geo;
}

function glowTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.06, 'rgba(255,246,220,0.9)');
  g.addColorStop(0.2, 'rgba(255,214,150,0.35)');
  g.addColorStop(0.5, 'rgba(255,170,90,0.07)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

let earthTexture: Texture | null = null;
function loadEarthTexture(): Texture {
  if (earthTexture) return earthTexture;
  const tex = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/earth.png`);
  // The map's colours are used as they are (they match the flat look).
  tex.colorSpace = NoColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  earthTexture = tex;
  return tex;
}

/** Set by makeFarMaterial users: shared settings for every far-scene object. */
function farOnly<T extends { depthTest: boolean; depthWrite: boolean; transparent: boolean }>(m: T): T {
  m.depthTest = false;
  m.depthWrite = false;
  m.transparent = true;
  return m;
}

const tmpV = new Vector3();
const tmpQ = new Quaternion();
const Z = new Vector3(0, 0, 1);
const tmpM = new Matrix4();
const tmpQ2 = new Quaternion();
const sunV = new Vector3();

/** Where a sphere's edge appears from the camera (at the origin): a circle. */
function silhouette(center: Vector3, radius: number, out: Object3D, grow = 1): void {
  const d = Math.max(center.length(), radius * 1.000001);
  const k = (radius * radius) / (d * d);
  out.position.copy(center).multiplyScalar(1 - k);
  out.quaternion.copy(tmpQ.setFromUnitVectors(Z, tmpV.copy(center).negate().normalize()));
  out.scale.setScalar(radius * Math.sqrt(1 - k) * grow);
}

/** Everything needed to draw one body. */
class BodyView {
  private readonly surface: Mesh;
  private readonly surfaceMat: ShaderMaterial;
  private readonly atmosphere?: Mesh;
  private readonly atmosphereMat?: ShaderMaterial;
  private readonly outline: LineSegments2;
  private readonly outlineColor: number;
  private readonly dot: Points;
  private readonly dotMat: ShaderMaterial;
  private readonly rings?: { pivot: Object3D; back: Mesh; front: Mesh; mats: ShaderMaterial[] };
  private readonly glow?: Sprite;
  private readonly look: Look;
  /** Squeezed centre and radius, worked out each frame. */
  readonly center = new Vector3();
  distance = 0;

  constructor(
    private readonly body: CelestialBody,
    scene: Scene,
  ) {
    const look = LOOKS[body.style];
    this.look = look;
    this.outlineColor = look.outline;

    this.surfaceMat = farOnly(
      new ShaderMaterial({
        uniforms: {
          center: { value: new Vector3() },
          radius: { value: 1 },
          farTerm: { value: 1 },
          time: { value: 0 },
          haze: { value: 1 },
          hazeColor: { value: new Color(...HAZE_COLOR) },
          invScale: { value: 1 },
          nearFade: { value: 0 },
          altitude: { value: 1 },
          bodyRadius: { value: body.radius },
          toBody: { value: new Matrix3() },
          sunDir: { value: new Vector3() },
          map: { value: body.style === 'earth' ? loadEarthTexture() : null },
          mapSize: { value: [2048, 1024] },
        },
        vertexShader: IMPOSTOR_VERTEX,
        fragmentShader: surfaceShader(body.style),
        side: DoubleSide,
      }),
    );
    this.surface = new Mesh(QUAD, this.surfaceMat);
    this.surface.frustumCulled = false;
    scene.add(this.surface);

    if (look.atmosphere) {
      this.atmosphereMat = farOnly(
        new ShaderMaterial({
          uniforms: {
            center: { value: new Vector3() },
            radius: { value: 1 },
            farTerm: { value: 1 },
            innerRadius: { value: 1 },
            innerFarTerm: { value: 1 },
            color: { value: new Color(look.atmosphere[0]) },
            opacity: { value: 0.3 },
            sunWorld: { value: new Vector3() },
          },
          vertexShader: IMPOSTOR_VERTEX,
          fragmentShader: ATMOSPHERE_FRAGMENT,
          side: DoubleSide,
        }),
      );
      this.atmosphere = new Mesh(QUAD, this.atmosphereMat);
      this.atmosphere.frustumCulled = false;
      scene.add(this.atmosphere);
    }

    const outlineMat = lineMaterial(look.outline);
    outlineMat.fog = false;
    farOnly(outlineMat);
    this.outline = new LineSegments2(unitCircle(), outlineMat);
    this.outline.frustumCulled = false;
    scene.add(this.outline);

    const dotGeo = new BufferGeometry();
    dotGeo.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.dotMat = farOnly(
      new ShaderMaterial({
        uniforms: { color: { value: new Color(look.dot) }, size: { value: 3 }, opacity: { value: 1 } },
        vertexShader: /* glsl */ `
          uniform float size;
          void main() {
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = size;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 color;
          uniform float opacity;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            gl_FragColor = vec4(color, opacity * smoothstep(0.5, 0.15, d));
          }
        `,
        blending: AdditiveBlending,
      }),
    );
    this.dot = new Points(dotGeo, this.dotMat);
    this.dot.frustumCulled = false;
    scene.add(this.dot);

    if (body.style === 'saturn') {
      const inner = SATURN_RINGS.c[0] / body.radius;
      const outer = SATURN_RINGS.a[1] / body.radius;
      const geo = new RingGeometry(inner, outer, 512, 1);
      // Rings lie in the planet's equator: its local XZ plane.
      geo.rotateX(-Math.PI / 2);
      const make = (side: number) =>
        farOnly(
          new ShaderMaterial({
            uniforms: {
              centerDistance: { value: 0 },
              side: { value: side },
              opacity: { value: 1 },
              hazeColor: { value: new Color(...HAZE_COLOR) },
              fade: { value: 0 },
              sunDir: { value: new Vector3() },
            },
            vertexShader: RING_VERTEX,
            fragmentShader: RING_FRAGMENT,
            side: DoubleSide,
          }),
        );
      const pivot = new Object3D();
      const back = new Mesh(geo, make(1));
      const front = new Mesh(geo, make(-1));
      back.frustumCulled = front.frustumCulled = false;
      pivot.add(back, front);
      scene.add(pivot);
      this.rings = { pivot, back, front, mats: [back.material as ShaderMaterial, front.material as ShaderMaterial] };
    }

    if (body.style === 'sun') {
      this.glow = new Sprite(
        farOnly(new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, fog: false })),
      );
      this.glow.frustumCulled = false;
      scene.add(this.glow);
    }
  }

  /**
   * Place everything for this frame. `radPerPx` is how many radians one
   * screen pixel covers; `order` is this body's place in the back-to-front
   * drawing order.
   */
  update(
    camPos: Vector3,
    sunCenter: Vector3,
    radPerPx: number,
    order: number,
    haze: number,
    time: number,
    pixelRatio: number,
  ): void {
    const b = this.body;
    // Direction from this body to the Sun, in the world and in the body's own frame.
    const sunWorld = sunV.copy(sunCenter).sub(b.center).normalize();
    const toBody = tmpQ2.copy(b.orient).invert();
    const rel = tmpV.copy(b.center).sub(camPos);
    const d = rel.length();
    this.distance = d;
    const s = squeeze(d) / d;
    const C = this.center.copy(rel).multiplyScalar(s);
    const R = b.radius * s;
    const altitude = Math.max(d - b.radius, b.radius * 1e-6);
    // |C|^2 - R^2, without losing precision when close to the surface.
    const farTerm = s * s * altitude * (d + b.radius);

    const u = this.surfaceMat.uniforms;
    u.center.value.copy(C);
    u.radius.value = R;
    u.farTerm.value = farTerm;
    u.time.value = time;
    u.haze.value = haze;
    u.invScale.value = 1 / s;
    u.altitude.value = altitude;
    u.nearFade.value = b.style === 'sun' ? 0 : bodyHaze(altitude, b.radius, haze);
    u.toBody.value.setFromMatrix4(tmpM.makeRotationFromQuaternion(toBody));
    u.sunDir.value.copy(sunWorld).applyQuaternion(toBody);
    silhouette(C, R, this.surface, 1.06);

    const pixels = Math.asin(Math.min(1, b.radius / d)) / radPerPx;
    const tiny = pixels < 1.2;
    const order0 = order * 10;
    this.surface.visible = !tiny || b.style === 'sun';
    this.surface.renderOrder = order0 + 2;

    const keep = b.style === 'sun' ? 1 : 1 - bodyHaze(altitude, b.radius, haze);

    if (this.atmosphere && this.atmosphereMat) {
      // A flat band, at least a few pixels wide so it reads from afar.
      const share = Math.max(this.look.atmosphere![1], (2.5 * radPerPx * d) / b.radius);
      const Ra = R * (1 + share);
      const a = this.atmosphereMat.uniforms;
      a.center.value.copy(C);
      a.radius.value = Ra;
      a.farTerm.value = s * s * Math.max(d - b.radius * (1 + share), b.radius * 1e-6) * (d + b.radius * (1 + share));
      a.innerRadius.value = R;
      a.innerFarTerm.value = farTerm;
      a.opacity.value = 0.3 * keep;
      a.sunWorld.value.copy(sunWorld);
      silhouette(C, Ra, this.atmosphere, 1.06);
      this.atmosphere.visible = !tiny && d > b.radius * (1 + share);
      this.atmosphere.renderOrder = order0 + 4;
    }

    silhouette(C, R, this.outline);
    (this.outline.material as LineMaterial).color.setHex(this.outlineColor).multiplyScalar(keep);
    this.outline.visible = pixels > 2 && b.style !== 'sun';
    this.outline.renderOrder = order0 + 3;

    this.dot.position.copy(C);
    this.dot.visible = tiny;
    this.dot.renderOrder = order0 + 2;
    this.dotMat.uniforms.size.value = (b.style === 'sun' ? 5 : 2.6) * pixelRatio;
    this.dotMat.uniforms.opacity.value = b.style === 'venus' || b.style === 'jupiter' ? 1 : 0.8;

    if (this.rings) {
      const { pivot, back, front, mats } = this.rings;
      pivot.position.copy(C);
      pivot.quaternion.copy(b.orient);
      pivot.scale.setScalar(R);
      pivot.visible = pixels > 0.4;
      back.renderOrder = order0 + 1;
      front.renderOrder = order0 + 5;
      for (const m of mats) {
        m.uniforms.centerDistance.value = C.length();
        m.uniforms.fade.value = 1 - keep;
        m.uniforms.sunDir.value.copy(sunWorld).applyQuaternion(toBody);
      }
    }

    if (this.glow) {
      // The Sun's glow: big and bright nearby, a bright star far out.
      const glowAngle = Math.max(0.28 * Math.sqrt(AU / d), 5 * Math.asin(Math.min(1, b.radius / d)));
      this.glow.position.copy(C);
      this.glow.scale.setScalar(glowAngle * C.length());
      this.glow.renderOrder = order0 + 6;
    }
  }
}

/** All the bodies of the solar system, drawn in the far scene. */
export class Bodies {
  private readonly views: BodyView[];
  private haze = 1;

  constructor(
    private readonly bodies: CelestialBody[],
    scene: Scene,
  ) {
    this.views = bodies.map((b) => new BodyView(b, scene));
  }

  setHaze(amount: number): void {
    this.haze = amount;
  }

  /** `radPerPx`: radians per CSS pixel at the screen centre. */
  update(camPos: Vector3, radPerPx: number, time: number, pixelRatio: number): void {
    // Paint the furthest first, so nearer bodies cover them.
    const order = this.views.map((v, i) => ({ v, d: this.bodies[i].center.distanceTo(camPos) }));
    order.sort((a, b) => b.d - a.d);
    const sun = this.bodies.find((b) => b.style === 'sun')!.center;
    order.forEach(({ v }, i) => v.update(camPos, sun, radPerPx, i + 1, this.haze, time, pixelRatio));
  }
}
