import { Quaternion, Vector3 } from 'three';
import { COMBAT, SYSTEM } from '../config';
import { makePirate, spawnPosition, stepBolts, stepPirate, stepPlayerLasers } from './combat';
import { stepNpc, stepPlayer } from './flight';
import {
  makeBody,
  savePrevious,
  type Bolt,
  type Controls,
  type GameEvent,
  type NpcShip,
  type Pirate,
  type PlayerShip,
} from './types';

export const STATION_GEOMETRY = {
  hubRadius: 95,
  hubLength: 280,
  ringRadius: 430,
  ringTube: 48,
};

/** The whole game state. Pure simulation: knows nothing about drawing. */
export class World {
  readonly planetCenter = new Vector3(...SYSTEM.planet.center);
  readonly planetRadius = SYSTEM.planet.radius;
  readonly moons = SYSTEM.moons.map((m) => ({ name: m.name, center: new Vector3(...m.center), radius: m.radius }));
  readonly sunDir = new Vector3(...SYSTEM.sunDirection).normalize();
  readonly stationPos = new Vector3(0, 0, 0);

  stationAngle = 0;
  prevStationAngle = 0;
  time = 0;

  player: PlayerShip;
  npcs: NpcShip[];

  pirates: Pirate[] = [];
  bolts: Bolt[] = [];
  /** Things that happened since the last time someone read them (see takeEvents). */
  private events: GameEvent[] = [];

  /** Seconds until the next group of pirates may appear. */
  spawnTimer: number = COMBAT.spawn.firstDelay;
  /** Seconds until the player is rescued after being destroyed; 0 while flying. */
  respawnTimer = 0;
  /** Where the player's ship was destroyed, for the camera to look at. */
  readonly deathPos = new Vector3();
  private wasSafe = true;

  /** Set during a step when the player bumps into something. */
  collision: 'planet' | 'station' | null = null;

  constructor() {
    this.player = this.freshPlayer();

    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    this.npcs = [
      this.makeNpc('lark-1', 'lark', 'Courier', 150, 0.6, [
        v(1600, 300, 0), v(0, 500, -1700), v(-1700, 200, 0), v(0, -200, 1800),
      ]),
      // Dips down towards Ostara and back, skimming low over the clouds.
      this.makeNpc('hauler-1', 'hauler', 'Freighter', 80, 0.25, [
        v(-600, -150, 1500), v(-3000, -1300, -5500), v(-500, 2500, -8500), v(4000, 2000, -6000), v(2000, 500, 1500),
      ]),
    ];
  }

  private freshPlayer(): PlayerShip {
    const start = new Vector3(...SYSTEM.playerStart);
    // Face the station.
    const facing = new Quaternion().setFromUnitVectors(
      new Vector3(0, 0, -1),
      this.stationPos.clone().sub(start).normalize(),
    );
    return {
      ...makeBody(start, facing),
      vel: new Vector3(),
      angVel: new Vector3(),
      speed: 0,
      throttle: 0,
      shield: COMBAT.player.shieldMax,
      hull: COMBAT.player.hullMax,
      heat: 0,
      overheated: false,
      fireCooldown: 0,
      lastHitTime: -99,
      nextGun: 0,
    };
  }

  get playerAlive(): boolean {
    return this.respawnTimer <= 0;
  }

  /** Inside the station's protected zone, where pirates don't follow. */
  get playerSafe(): boolean {
    return this.distanceToStation() < COMBAT.safeZoneRadius;
  }

  /** Hand over (and forget) everything that happened since the last call. */
  takeEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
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
    for (const p of this.pirates) savePrevious(p);
    this.prevStationAngle = this.stationAngle;

    const alive = this.playerAlive;
    if (alive) {
      stepPlayer(this.player, c, dt);
    } else {
      // Wreckage drifts while the rescue is on its way.
      this.player.vel.multiplyScalar(Math.exp(-0.8 * dt));
      this.player.pos.addScaledVector(this.player.vel, dt);
    }
    for (const n of this.npcs) stepNpc(n, dt);
    this.stationAngle += SYSTEM.station.spin * dt;

    this.collision = null;
    if (alive) {
      this.collidePlanet();
      this.collideStation();
    }

    this.stepCombat(c, alive, dt);
  }

  private stepCombat(c: Controls, alive: boolean, dt: number): void {
    const player = this.player;
    const safe = this.playerSafe;

    // Shields recharge a little while after the last hit.
    if (alive && this.time - player.lastHitTime > COMBAT.player.shieldRechargeDelay) {
      player.shield = Math.min(COMBAT.player.shieldMax, player.shield + COMBAT.player.shieldRecharge * dt);
    }

    if (alive) stepPlayerLasers(player, c, this.bolts, this.events, dt);
    for (const p of this.pirates) stepPirate(p, player, alive, safe, this.bolts, dt);
    stepBolts(this.bolts, player, alive, this.pirates, this.events, this.time, dt);

    // Destroyed pirates explode; those that got away disappear.
    for (let i = this.pirates.length - 1; i >= 0; i--) {
      const p = this.pirates[i];
      const dist = p.pos.distanceTo(player.pos);
      if (p.hull <= 0) {
        this.events.push({
          type: 'explosion', id: p.id, pos: p.pos.clone(), vel: p.vel.clone(), orient: p.orient.clone(), model: 'raider',
        });
        this.events.push({ type: 'kill' });
        this.pirates.splice(i, 1);
      } else if ((p.state === 'flee' && dist > 9000) || dist > 16000) {
        this.pirates.splice(i, 1);
      }
    }

    // Reaching the station's protected zone sends pirates away.
    if (alive && safe && !this.wasSafe && this.pirates.length > 0) this.events.push({ type: 'safeZone' });
    this.wasSafe = safe;

    // New pirates now and then, only out in open space and one group at a time.
    if (alive && !safe && this.pirates.length === 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const count = 1 + Math.floor(Math.random() * COMBAT.spawn.maxGroup);
        for (let i = 0; i < count; i++) {
          const pos = spawnPosition(player, i);
          this.keepOutside(pos, 800);
          this.pirates.push(makePirate(pos, player.pos.clone().sub(pos)));
        }
        this.events.push({ type: 'pirates', count });
        const s = COMBAT.spawn;
        this.spawnTimer = s.minDelay + Math.random() * (s.maxDelay - s.minDelay);
      }
    }

    // Losing the ship.
    if (alive && player.hull <= 0) {
      this.respawnTimer = COMBAT.respawnDelay;
      this.deathPos.copy(player.pos);
      player.throttle = 0;
      player.speed = 0;
      this.events.push({
        type: 'explosion', id: 'player', pos: player.pos.clone(), vel: player.vel.clone(), orient: player.orient.clone(), model: 'player',
      });
      this.events.push({ type: 'destroyed' });
    }

    // Rescue: back near the station, good as new.
    if (!alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawnTimer = 0;
        this.player = this.freshPlayer();
        this.pirates = [];
        this.bolts = [];
        this.spawnTimer = COMBAT.spawn.firstDelay;
        this.wasSafe = true;
        this.events.push({ type: 'respawned' });
      }
    }
  }

  /** Keep the player out of the planet and its moons. */
  private collidePlanet(): void {
    const p = this.player;
    for (const body of [{ center: this.planetCenter, radius: this.planetRadius }, ...this.moons]) {
      const offset = p.pos.clone().sub(body.center);
      const minDist = body.radius + 150;
      const dist = offset.length();
      if (dist < minDist) {
        offset.normalize();
        p.pos.copy(body.center).addScaledVector(offset, minDist);
        this.removeInwardVelocity(offset);
        this.collision = 'planet';
      }
    }
  }

  /** Move a point out of the planet or a moon if it ended up inside one. */
  private keepOutside(pos: Vector3, margin: number): void {
    for (const body of [{ center: this.planetCenter, radius: this.planetRadius }, ...this.moons]) {
      const offset = pos.clone().sub(body.center);
      if (offset.length() < body.radius + margin) pos.copy(body.center).addScaledVector(offset.normalize(), body.radius + margin);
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
