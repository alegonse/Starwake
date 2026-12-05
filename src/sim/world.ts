import { Quaternion, Vector3 } from 'three';
import { SYSTEM } from '../config';
import { stepNpc, stepPlayer } from './flight';
import { makeBody, savePrevious, type Controls, type NpcShip, type PlayerShip } from './types';

export const STATION_GEOMETRY = {
  hubRadius: 95,
  hubLength: 280,
  ringRadius: 430,
  ringTube: 48,
};

/** The whole game state for step 1. Pure simulation: knows nothing about drawing. */
export class World {
  readonly planetCenter = new Vector3(...SYSTEM.planet.center);
  readonly planetRadius = SYSTEM.planet.radius;
  readonly sunDir = new Vector3(...SYSTEM.sunDirection).normalize();
  readonly stationPos = new Vector3(0, 0, 0);

  stationAngle = 0;
  prevStationAngle = 0;
  time = 0;

  player: PlayerShip;
  npcs: NpcShip[];

  /** Set during a step when the player bumps into something. */
  collision: 'planet' | 'station' | null = null;

  constructor() {
    const start = new Vector3(...SYSTEM.playerStart);
    // Face the station.
    const facing = new Quaternion().setFromUnitVectors(
      new Vector3(0, 0, -1),
      this.stationPos.clone().sub(start).normalize(),
    );
    this.player = {
      ...makeBody(start, facing),
      vel: new Vector3(),
      angVel: new Vector3(),
      speed: 0,
      throttle: 0,
    };

    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    this.npcs = [
      this.makeNpc('lark-1', 'lark', 'Courier', 150, 0.6, [
        v(1600, 300, 0), v(0, 500, -1700), v(-1700, 200, 0), v(0, -200, 1800),
      ]),
      this.makeNpc('hauler-1', 'hauler', 'Freighter', 80, 0.25, [
        v(-600, -150, 1500), v(-6000, -2600, -9000), v(-9000, -3500, -16000), v(-2000, -900, -2500),
      ]),
    ];
  }

  private makeNpc(
    id: string,
    model: NpcShip['model'],
    label: string,
    speed: number,
    turnRate: number,
    route: Vector3[],
  ): NpcShip {
    const pos = route[route.length - 1].clone();
    const dir = route[0].clone().sub(pos).normalize();
    const orient = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), dir);
    return { ...makeBody(pos, orient), id, model, label, speed, turnRate, route, nextWaypoint: 0 };
  }

  step(c: Controls, dt: number): void {
    this.time += dt;
    savePrevious(this.player);
    for (const n of this.npcs) savePrevious(n);
    this.prevStationAngle = this.stationAngle;

    stepPlayer(this.player, c, dt);
    for (const n of this.npcs) stepNpc(n, dt);
    this.stationAngle += SYSTEM.station.spin * dt;

    this.collision = null;
    this.collidePlanet();
    this.collideStation();
  }

  /** Keep the player out of the planet. */
  private collidePlanet(): void {
    const p = this.player;
    const offset = p.pos.clone().sub(this.planetCenter);
    const minDist = this.planetRadius + 150;
    const dist = offset.length();
    if (dist < minDist) {
      offset.normalize();
      p.pos.copy(this.planetCenter).addScaledVector(offset, minDist);
      this.removeInwardVelocity(offset);
      this.collision = 'planet';
    }
  }

  /** Simple bumping against the station's hub and ring. */
  private collideStation(): void {
    const p = this.player;
    const g = STATION_GEOMETRY;
    const margin = 18;
    // Station axis is world Z; the ring lies in the XY plane through its centre.
    const local = p.pos.clone().sub(this.stationPos);

    // Hub: a cylinder along Z.
    const radial = Math.hypot(local.x, local.y);
    if (Math.abs(local.z) < g.hubLength / 2 + margin && radial < g.hubRadius + margin) {
      const outZ = g.hubLength / 2 + margin - Math.abs(local.z);
      const outR = g.hubRadius + margin - radial;
      let normal: Vector3;
      if (outZ < outR) {
        normal = new Vector3(0, 0, Math.sign(local.z) || 1);
        p.pos.z += normal.z * outZ;
      } else {
        normal = radial > 1e-6 ? new Vector3(local.x / radial, local.y / radial, 0) : new Vector3(1, 0, 0);
        p.pos.addScaledVector(normal, outR);
      }
      this.removeInwardVelocity(normal);
      this.collision = 'station';
      return;
    }

    // Ring: a torus. Find the nearest point on the ring's centre circle.
    if (radial > 1e-6) {
      const onCircle = new Vector3(local.x / radial, local.y / radial, 0).multiplyScalar(g.ringRadius);
      const fromTube = local.clone().sub(onCircle);
      const d = fromTube.length();
      const minD = g.ringTube + margin;
      if (d < minD) {
        const normal = d > 1e-6 ? fromTube.divideScalar(d) : new Vector3(0, 0, 1);
        p.pos.addScaledVector(normal, minD - d);
        this.removeInwardVelocity(normal);
        this.collision = 'station';
      }
    }
  }

  private removeInwardVelocity(normal: Vector3): void {
    const p = this.player;
    const into = p.vel.dot(normal);
    if (into < 0) p.vel.addScaledVector(normal, -into);
    // A bump costs speed, so the player notices it.
    p.speed *= 0.6;
    p.throttle = Math.min(p.throttle, 0.6);
  }

  distanceToStation(): number {
    return this.player.pos.distanceTo(this.stationPos);
  }

  altitude(): number {
    return this.player.pos.distanceTo(this.planetCenter) - this.planetRadius;
  }
}
