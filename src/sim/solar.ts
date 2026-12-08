import { Matrix4, Quaternion, Vector3 } from 'three';
import {
  earthHeliocentric,
  equatorialToEcliptic,
  greenwichSiderealAngle,
  heliocentric,
  julianDate,
  moonGeocentric,
  type OrbitName,
} from './ephemeris';

/**
 * The real solar system, as Starwake's first star system.
 *
 * Sizes are mean radii (NASA planetary fact sheets). Rotation axes are the
 * IAU north pole directions (right ascension, declination); spin rates are
 * real. Positions come from ephemeris.ts for the actual date and time.
 *
 * The game works in a "local" frame centred on the docking station, which
 * sits in low Earth orbit (at the ISS's altitude) and does not move: +Y is
 * straight up away from Earth, and -Z points along the horizon towards the
 * Sun, so at the start the Sun hangs a little above the horizon ahead.
 */

export type BodyStyle =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

interface BodyData {
  id: string;
  name: string;
  style: BodyStyle;
  /** Mean radius, metres. */
  radius: number;
  /** North pole, equatorial right ascension and declination (degrees). */
  pole: [number, number];
  /** Prime meridian angle at J2000 and rotation rate (degrees, degrees per day). */
  spin: [number, number];
  orbit?: OrbitName;
  /** Has a visible atmosphere band at its edge. */
  atmosphere?: boolean;
}

const KM = 1000;

export const BODY_DATA: BodyData[] = [
  { id: 'sun', name: 'Sun', style: 'sun', radius: 695700 * KM, pole: [286.13, 63.87], spin: [84.176, 14.1844] },
  { id: 'mercury', name: 'Mercury', style: 'mercury', radius: 2439.7 * KM, pole: [281.01, 61.41], spin: [329.548, 6.1385], orbit: 'mercury' },
  { id: 'venus', name: 'Venus', style: 'venus', radius: 6051.8 * KM, pole: [272.76, 67.16], spin: [160.2, -1.4813688], orbit: 'venus', atmosphere: true },
  { id: 'earth', name: 'Earth', style: 'earth', radius: 6371.0 * KM, pole: [0, 90], spin: [0, 0], atmosphere: true },
  { id: 'moon', name: 'Moon', style: 'moon', radius: 1737.4 * KM, pole: [269.99, 66.54], spin: [0, 0] },
  { id: 'mars', name: 'Mars', style: 'mars', radius: 3389.5 * KM, pole: [317.68, 52.89], spin: [176.63, 350.89198226], orbit: 'mars', atmosphere: true },
  { id: 'jupiter', name: 'Jupiter', style: 'jupiter', radius: 69911 * KM, pole: [268.06, 64.5], spin: [284.95, 870.536], orbit: 'jupiter', atmosphere: true },
  { id: 'saturn', name: 'Saturn', style: 'saturn', radius: 58232 * KM, pole: [40.59, 83.54], spin: [38.9, 810.7939024], orbit: 'saturn', atmosphere: true },
  { id: 'uranus', name: 'Uranus', style: 'uranus', radius: 25362 * KM, pole: [257.31, -15.18], spin: [203.81, -501.1600928], orbit: 'uranus', atmosphere: true },
  { id: 'neptune', name: 'Neptune', style: 'neptune', radius: 24622 * KM, pole: [299.36, 43.46], spin: [249.978, 541.1397757], orbit: 'neptune', atmosphere: true },
];

/** Saturn's main rings (C, B and A), inner and outer radius in metres. */
export const SATURN_RINGS = {
  c: [74658 * KM, 92000 * KM],
  b: [92000 * KM, 117580 * KM],
  a: [122170 * KM, 136775 * KM],
};

/** The station's altitude above Earth, like the International Space Station. */
export const STATION_ALTITUDE = 420 * KM;
export const EARTH_RADIUS = 6371.0 * KM;

/** A planet, moon or the Sun, as the game sees it right now. */
export interface CelestialBody {
  readonly id: string;
  readonly name: string;
  readonly style: BodyStyle;
  readonly radius: number;
  readonly atmosphere: boolean;
  /** Centre, in the station's local frame (metres). */
  readonly center: Vector3;
  /** Orientation of the body's own frame: +Y its north pole, +X its prime meridian. */
  readonly orient: Quaternion;
}

const DEG = Math.PI / 180;
const v3 = (a: [number, number, number]) => new Vector3(a[0], a[1], a[2]);

export class SolarSystem {
  readonly bodies: CelestialBody[];
  readonly earth: CelestialBody;
  readonly sun: CelestialBody;
  /** Real time (ms since 1970) at game time 0. */
  private readonly startMs: number;
  /** Turns ecliptic directions into the station's local frame. */
  private readonly localFromEcliptic = new Quaternion();
  /** Earth's centre in the local frame. */
  private readonly earthCenter = new Vector3(0, -(EARTH_RADIUS + STATION_ALTITUDE), 0);

  constructor(startMs = Date.now()) {
    this.startMs = startMs;
    this.bodies = BODY_DATA.map((d) => ({
      id: d.id,
      name: d.name,
      style: d.style,
      radius: d.radius,
      atmosphere: d.atmosphere ?? false,
      center: new Vector3(),
      orient: new Quaternion(),
    }));
    this.earth = this.bodies.find((b) => b.id === 'earth')!;
    this.sun = this.bodies.find((b) => b.id === 'sun')!;
    this.chooseLocalFrame(julianDate(startMs));
    this.update(0);
  }

  /**
   * Place the station: 52 degrees north (about the ISS's highest latitude),
   * where the Sun stands 15 degrees above the horizon. Then build the local
   * frame: up away from Earth, forward along the horizon towards the Sun.
   */
  private chooseLocalFrame(jd: number): void {
    const e = v3(earthHeliocentric(jd));
    const sunDir = e.clone().negate().normalize();
    const pole = v3(equatorialToEcliptic(0, 90));
    // Up: 75 degrees from the Sun, tilted towards Earth's north pole.
    const towardPole = pole.clone().addScaledVector(sunDir, -pole.dot(sunDir)).normalize();
    const up = sunDir.clone().multiplyScalar(Math.cos(75 * DEG)).addScaledVector(towardPole, Math.sin(75 * DEG)).normalize();
    const forward = sunDir.clone().addScaledVector(up, -sunDir.dot(up)).normalize();
    const right = forward.clone().cross(up).normalize();
    // Local axes in ecliptic terms: X = right, Y = up, Z = -forward.
    const eclipticFromLocal = new Matrix4().makeBasis(right, up, forward.clone().negate());
    this.localFromEcliptic.setFromRotationMatrix(eclipticFromLocal).invert();
  }

  /** The real date and time at a game time (seconds since the game started). */
  dateAt(gameTime: number): Date {
    return new Date(this.startMs + gameTime * 1000);
  }

  /** Move everything to where it is at this game time. */
  update(gameTime: number): void {
    const jd = julianDate(this.startMs + gameTime * 1000);
    const earthHelio = v3(earthHeliocentric(jd));
    const tmp = new Vector3();
    BODY_DATA.forEach((d, i) => {
      const b = this.bodies[i];
      // Position relative to Earth, in the ecliptic frame.
      if (d.id === 'earth') tmp.set(0, 0, 0);
      else if (d.id === 'moon') tmp.copy(v3(moonGeocentric(jd)));
      else if (d.id === 'sun') tmp.copy(earthHelio).negate();
      else tmp.copy(v3(heliocentric(d.orbit!, jd))).sub(earthHelio);
      b.center.copy(tmp.applyQuaternion(this.localFromEcliptic)).add(this.earthCenter);
      this.orientBody(d, b, jd);
    });
  }

  /** Point the body's north pole the right way and turn it to its current spin angle. */
  private orientBody(d: BodyData, b: CelestialBody, jd: number): void {
    const pole = v3(equatorialToEcliptic(d.pole[0], d.pole[1])).applyQuaternion(this.localFromEcliptic);
    let meridian: Vector3;
    if (d.id === 'moon') {
      // Tidally locked: the near side (longitude 0) faces Earth.
      meridian = this.earthCenter.clone().sub(b.center);
    } else {
      // The prime meridian is measured from the node of the body's equator
      // on Earth's equator, which lies along pole_earth x pole_body.
      const earthPole = v3(equatorialToEcliptic(0, 90)).applyQuaternion(this.localFromEcliptic);
      const node = earthPole.clone().cross(pole);
      if (node.lengthSq() < 1e-9) node.set(1, 0, 0).applyQuaternion(this.localFromEcliptic);
      node.normalize();
      const angle =
        d.id === 'earth' ? greenwichSiderealAngle(jd) : (d.spin[0] + d.spin[1] * (jd - 2451545.0)) * DEG;
      // For Earth the node is the March equinox direction, and the sidereal
      // angle measures from there; for other bodies, W measures from the node.
      const base = d.id === 'earth' ? v3([1, 0, 0]).applyQuaternion(this.localFromEcliptic) : node;
      meridian = base.applyAxisAngle(pole, angle);
    }
    meridian.addScaledVector(pole, -meridian.dot(pole)).normalize();
    // Body frame: +Y = north pole, +X = prime meridian, +Z = X x Y... use
    // right-handed (X, Y, Z) with Z = X cross Y so that east longitude is -Z.
    const z = meridian.clone().cross(pole).normalize();
    const m = new Matrix4().makeBasis(meridian, pole, z);
    b.orient.setFromRotationMatrix(m);
  }
}
