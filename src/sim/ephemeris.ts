/**
 * Where the planets and the Moon really are, for any date.
 *
 * Planets: the Keplerian orbital elements and their rates of change from
 * "Approximate Positions of the Planets" (E. M. Standish, JPL; public
 * domain), valid for 1800-2050 to well within what can be seen on screen.
 *
 * Moon: the low-precision formula for its geocentric position from the
 * Astronomical Almanac (good to a fraction of a degree).
 *
 * Results are in the ecliptic J2000 frame: x towards the March equinox,
 * z towards the ecliptic north pole.
 */

const DEG = Math.PI / 180;
export const AU = 1.495978707e11; // metres

/** Julian date for a JavaScript time (milliseconds since 1970). */
export function julianDate(ms: number): number {
  return ms / 86400000 + 2440587.5;
}

/** Julian centuries since J2000.0. */
function centuries(jd: number): number {
  return (jd - 2451545.0) / 36525;
}

type Elements = [a: number, e: number, I: number, L: number, peri: number, node: number];

/** [value at J2000, change per century] for a, e, I, L, longitude of perihelion, longitude of node. */
const ORBITS: Record<string, [Elements, Elements]> = {
  mercury: [
    [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  ],
  venus: [
    [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  ],
  earthMoon: [
    [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  ],
  mars: [
    [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  ],
  jupiter: [
    [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  ],
  saturn: [
    [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  ],
  uranus: [
    [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  ],
  neptune: [
    [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  ],
};

export type OrbitName = keyof typeof ORBITS;

/** Heliocentric ecliptic position in metres. */
export function heliocentric(name: OrbitName, jd: number): [number, number, number] {
  const T = centuries(jd);
  const [base, rate] = ORBITS[name];
  const a = base[0] + rate[0] * T;
  const e = base[1] + rate[1] * T;
  const I = (base[2] + rate[2] * T) * DEG;
  const L = base[3] + rate[3] * T;
  const peri = base[4] + rate[4] * T;
  const node = base[5] + rate[5] * T;
  const w = (peri - node) * DEG; // argument of perihelion
  let M = ((L - peri) % 360) * DEG; // mean anomaly
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M < -Math.PI) M += 2 * Math.PI;

  // Solve Kepler's equation for the eccentric anomaly.
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));

  // Position in the plane of the orbit, then turned into the ecliptic frame.
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const O = node * DEG;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return [x * AU, y * AU, z * AU];
}

/** The Moon's position relative to Earth's centre, ecliptic frame, metres. */
export function moonGeocentric(jd: number): [number, number, number] {
  const T = centuries(jd);
  const s = (deg: number) => Math.sin(deg * DEG);
  const c = (deg: number) => Math.cos(deg * DEG);
  const lambda =
    218.32 + 481267.881 * T +
    6.29 * s(135.0 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T) +
    0.66 * s(235.7 + 890534.22 * T) + 0.21 * s(269.9 + 954397.74 * T) -
    0.19 * s(357.5 + 35999.05 * T) - 0.11 * s(186.5 + 966404.03 * T);
  const beta =
    5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T) -
    0.28 * s(318.3 + 6003.15 * T) - 0.17 * s(217.6 - 407332.21 * T);
  const parallax =
    0.9508 + 0.0518 * c(135.0 + 477198.87 * T) + 0.0095 * c(259.3 - 413335.36 * T) +
    0.0078 * c(235.7 + 890534.22 * T) + 0.0028 * c(269.9 + 954397.74 * T);
  const r = 6378140 / Math.sin(parallax * DEG);
  return [r * c(beta) * c(lambda), r * c(beta) * s(lambda), r * s(beta)];
}

/** Earth's centre, heliocentric ecliptic, metres (barycentre minus the Moon's pull). */
export function earthHeliocentric(jd: number): [number, number, number] {
  const b = heliocentric('earthMoon', jd);
  const m = moonGeocentric(jd);
  const k = 1 / 82.30057; // Moon's share of the Earth-Moon mass
  return [b[0] - m[0] * k, b[1] - m[1] * k, b[2] - m[2] * k];
}

/** Obliquity of the ecliptic (Earth's axial tilt), radians. */
export const OBLIQUITY = 23.43928 * DEG;

/** Greenwich sidereal angle (how far Earth has turned), radians. */
export function greenwichSiderealAngle(jd: number): number {
  const deg = 280.46061837 + 360.98564736629 * (jd - 2451545.0);
  return (((deg % 360) + 360) % 360) * DEG;
}

/**
 * A direction given in equatorial coordinates (right ascension and
 * declination, degrees) as an ecliptic unit vector.
 */
export function equatorialToEcliptic(raDeg: number, decDeg: number): [number, number, number] {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  const ce = Math.cos(OBLIQUITY);
  const se = Math.sin(OBLIQUITY);
  return [x, y * ce + z * se, -y * se + z * ce];
}
