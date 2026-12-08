import { Quaternion, Vector3 } from 'three';
import { COMBAT, PLAYER, SYSTEM, TRAVEL } from '../config';
import { makePirate, spawnPosition, stepBolts, stepPirate, stepPlayerLasers } from './combat';
import { stepNpc, stepPlayer, turnTowards } from './flight';
import { SolarSystem, type CelestialBody } from './solar';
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

/** Places you can travel to: the station, or a body's id. */
export const NAV_TARGETS = ['station', 'moon', 'earth', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'sun'];

export type DriveMode = 'normal' | 'cruise' | 'jump';

interface JumpState {
  phase: 'align' | 'travel';
  time: number;
  duration: number;
  from: Vector3;
  target: string;
}

/** The whole game state. Pure simulation: knows nothing about drawing. */
export class World {
  /** The real solar system, with the station in low Earth orbit at the origin. */
  readonly solar = new SolarSystem();
  readonly bodies: CelestialBody[] = this.solar.bodies;
  readonly stationPos = new Vector3(0, 0, 0);

  /** Normal flight, cruise drive, or an autopilot jump. */
  drive: DriveMode = 'normal';
  /** 0..1 while the cruise drive spools up. */
  cruiseSpool = 0;
  /** Selected navigation target (see NAV_TARGETS), or null. */
  target: string | null = null;
  private jumpState: JumpState | null = null;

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

  /** Set during a step when the player bumps into something: 'station' or a body's name. */
  collision: string | null = null;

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

    this.solar.update(this.time);

    const alive = this.playerAlive;
    if (alive) {
      this.stepDrive(c, dt);
    } else {
      // Wreckage drifts while the rescue is on its way.
      this.player.vel.multiplyScalar(Math.exp(-0.8 * dt));
      this.player.pos.addScaledVector(this.player.vel, dt);
    }
    for (const n of this.npcs) stepNpc(n, dt);
    this.stationAngle += SYSTEM.station.spin * dt;

    this.collision = null;
    if (alive) {
      this.collideBodies();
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

    if (alive && this.drive === 'normal') stepPlayerLasers(player, c, this.bolts, this.events, dt);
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
    if (alive && !safe && this.drive === 'normal' && this.pirates.length === 0) {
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
        this.drive = 'normal';
        this.jumpState = null;
        this.pirates = [];
        this.bolts = [];
        this.spawnTimer = COMBAT.spawn.firstDelay;
        this.wasSafe = true;
        this.events.push({ type: 'respawned' });
      }
    }
  }

  /** Keep the player out of the planets, moons and the Sun. */
  private collideBodies(): void {
    const p = this.player;
    for (const body of this.bodies) {
      const offset = p.pos.clone().sub(body.center);
      const minDist = body.radius + 150;
      const dist = offset.length();
      if (dist < minDist) {
        offset.normalize();
        p.pos.copy(body.center).addScaledVector(offset, minDist);
        this.removeInwardVelocity(offset);
        this.collision = body.name;
      }
    }
  }

  /** Move a point out of any body it ended up inside. */
  private keepOutside(pos: Vector3, margin: number): void {
    for (const body of this.bodies) {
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

  body(id: string): CelestialBody | undefined {
    return this.bodies.find((b) => b.id === id);
  }

  /** The body whose surface is closest to the player, and the player's height above it. */
  nearestBody(): { body: CelestialBody; altitude: number } {
    let best = this.bodies[0];
    let alt = Infinity;
    for (const b of this.bodies) {
      const a = this.player.pos.distanceTo(b.center) - b.radius;
      if (a < alt) {
        alt = a;
        best = b;
      }
    }
    return { body: best, altitude: alt };
  }

  /** Where a navigation target is, and how big it is (the station counts as 500 m). */
  targetInfo(id: string): { name: string; center: Vector3; radius: number } | null {
    if (id === 'station') return { name: SYSTEM.station.name, center: this.stationPos, radius: 500 };
    const b = this.body(id);
    return b ? { name: b.name, center: b.center, radius: b.radius } : null;
  }

  // ---------- Travel: cruise drive and jumps ----------

  /** Room to move: distance to the nearest surface, the station included. */
  private clearance(): number {
    let c = this.distanceToStation() - 500;
    for (const b of this.bodies) c = Math.min(c, this.player.pos.distanceTo(b.center) - b.radius);
    return Math.max(1, c);
  }

  private hostilesNear(): boolean {
    return this.pirates.some((p) => p.pos.distanceTo(this.player.pos) < TRAVEL.hostileLock);
  }

  private stepDrive(c: Controls, dt: number): void {
    const p = this.player;

    if (c.nextTarget) {
      const i = this.target ? NAV_TARGETS.indexOf(this.target) : -1;
      this.target = NAV_TARGETS[(i + 1) % NAV_TARGETS.length];
    }

    if (c.toggleCruise && this.drive !== 'jump') {
      if (this.drive === 'cruise') this.endCruise('manual');
      else if (this.hostilesNear()) this.events.push({ type: 'driveBlocked', reason: 'hostiles' });
      else {
        this.drive = 'cruise';
        this.cruiseSpool = 0;
        if (p.throttle < 0.2) p.throttle = 1;
        this.events.push({ type: 'cruise', on: true });
      }
    }

    if (c.jump && this.drive !== 'jump') this.startJump();

    if (this.drive === 'jump') {
      this.stepJump(dt);
      return;
    }

    if (this.drive === 'cruise') {
      this.cruiseSpool = Math.min(1, this.cruiseSpool + dt / TRAVEL.spoolTime);
      const full = Math.max(TRAVEL.cruiseMinSpeed, this.clearance() * TRAVEL.cruiseRate) * Math.max(0.2, p.throttle);
      // Spool up smoothly on a log scale, from normal top speed to cruise speed.
      const from = Math.max(PLAYER.maxSpeed, p.speed > 0 && this.cruiseSpool < 0.05 ? p.speed : PLAYER.maxSpeed);
      const k = this.cruiseSpool * this.cruiseSpool * (3 - 2 * this.cruiseSpool);
      const speed = Math.exp(Math.log(from) + (Math.log(full) - Math.log(from)) * k);
      stepPlayer(p, c, dt, speed);
      if (this.shouldDropOut()) this.endCruise('arrived');
      return;
    }

    stepPlayer(p, c, dt);
  }

  /** Cruise drops out when the ship is closing in on something. */
  private shouldDropOut(): boolean {
    const p = this.player;
    const closing = (center: Vector3) => p.vel.dot(center.clone().sub(p.pos)) > 0;
    if (this.distanceToStation() < TRAVEL.stationDropDistance && closing(this.stationPos)) return true;
    for (const b of this.bodies) {
      const alt = p.pos.distanceTo(b.center) - b.radius;
      if (alt < Math.max(TRAVEL.bodyDropMin, b.radius * TRAVEL.bodyDropShare) && closing(b.center)) return true;
    }
    return false;
  }

  private endCruise(reason: 'arrived' | 'manual'): void {
    const p = this.player;
    this.drive = 'normal';
    p.speed = Math.min(p.speed, PLAYER.maxSpeed);
    p.vel.set(0, 0, -1).applyQuaternion(p.orient).multiplyScalar(p.speed);
    this.events.push({ type: 'cruise', on: false, reason });
  }

  /** Where a jump to this target should end. */
  private arrivalPoint(id: string): Vector3 | null {
    const t = this.targetInfo(id);
    if (!t) return null;
    if (id === 'station') return new Vector3(0, 150, TRAVEL.jumpArriveStation);
    const dir = t.center.clone().sub(this.player.pos).normalize();
    return t.center.clone().addScaledVector(dir, -t.radius * TRAVEL.jumpArriveRadii);
  }

  private startJump(): void {
    if (!this.target) {
      this.events.push({ type: 'driveBlocked', reason: 'noTarget' });
      return;
    }
    if (this.hostilesNear()) {
      this.events.push({ type: 'driveBlocked', reason: 'hostiles' });
      return;
    }
    const to = this.arrivalPoint(this.target)!;
    if (to.distanceTo(this.player.pos) < 2000) {
      this.events.push({ type: 'driveBlocked', reason: 'tooClose' });
      return;
    }
    if (this.drive === 'cruise') this.drive = 'normal';
    this.drive = 'jump';
    this.jumpState = { phase: 'align', time: 0, duration: 0, from: this.player.pos.clone(), target: this.target };
    this.events.push({ type: 'jumpStart', target: this.targetInfo(this.target)!.name });
  }

  private stepJump(dt: number): void {
    const j = this.jumpState!;
    const p = this.player;
    const to = this.arrivalPoint(j.target)!;
    j.time += dt;

    if (j.phase === 'align') {
      // Turn to face the target, coasting to a stop.
      const dir = (j.target === 'station' ? to : this.targetInfo(j.target)!.center).clone().sub(p.pos).normalize();
      turnTowards(p, dir, TRAVEL.alignRate, dt, 0);
      p.angVel.set(0, 0, 0);
      p.speed = Math.max(0, p.speed - PLAYER.accel * 2 * dt);
      p.vel.set(0, 0, -1).applyQuaternion(p.orient).multiplyScalar(p.speed);
      p.pos.addScaledVector(p.vel, dt);
      const forward = new Vector3(0, 0, -1).applyQuaternion(p.orient);
      if (forward.angleTo(dir) < 0.02 || j.time > 4) {
        j.phase = 'travel';
        j.time = 0;
        j.from = p.pos.clone();
        const dist = to.distanceTo(p.pos);
        j.duration = Math.min(8, Math.max(3, 2 + 0.35 * Math.log(1 + dist / 1e5)));
      }
      return;
    }

    // Travel: cover the distance on a log scale, so the start and the end
    // are gentle and the middle rushes by.
    const total = to.distanceTo(j.from);
    const dir = to.clone().sub(j.from).normalize();
    const s = Math.min(1, j.time / j.duration);
    const k = s * s * (3 - 2 * s);
    const E = 1000;
    const remaining = Math.pow(total + E, 1 - k) * Math.pow(E, k) - E;
    const before = p.pos.clone();
    p.pos.copy(to).addScaledVector(dir, -remaining);
    p.vel.subVectors(p.pos, before).divideScalar(dt);
    p.speed = p.vel.length();
    if (j.target !== 'station') turnTowards(p, dir, TRAVEL.alignRate, dt, 0);

    if (s >= 1) {
      this.drive = 'normal';
      this.jumpState = null;
      p.speed = 0;
      p.throttle = 0;
      p.vel.set(0, 0, 0);
      if (j.target === 'station') {
        // Arrive facing the docking slot.
        p.orient.setFromUnitVectors(new Vector3(0, 0, -1), this.stationPos.clone().sub(p.pos).normalize());
      }
      this.events.push({ type: 'jumpEnd', target: this.targetInfo(j.target)!.name });
    }
  }
}
