import { Quaternion, Vector3 } from 'three';
import { COMBAT } from '../config';
import { turnTowards } from './flight';
import { makeBody, type Beam, type Controls, type GameEvent, type Pirate, type PlayerShip } from './types';

const P = COMBAT.pirate;
const L = COMBAT.laser;

const tmp = new Vector3();
const tmp2 = new Vector3();
const forward = new Vector3();

/** Distance along a ray to where it first hits a sphere, or -1 if it misses. */
export function raySphere(origin: Vector3, dir: Vector3, center: Vector3, radius: number, maxDist: number): number {
  const oc = tmp.subVectors(origin, center);
  const b = oc.dot(dir);
  const c = oc.lengthSq() - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  if (t < 0 || t > maxDist) return -1;
  return t;
}

/** A random unit vector. */
function randomDirection(out: Vector3): Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return out.set(r * Math.cos(a), u, r * Math.sin(a));
}

let pirateCounter = 0;

export function makePirate(pos: Vector3, facing: Vector3): Pirate {
  const orient = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), facing.clone().normalize());
  return {
    ...makeBody(pos, orient),
    id: `pirate-${++pirateCounter}`,
    vel: new Vector3(),
    speed: P.speed,
    shield: P.shieldMax,
    hull: P.hullMax,
    state: 'approach',
    stateTime: 0,
    fireCooldown: 1 + Math.random(),
    breakDir: new Vector3(),
  };
}

/** Damage a pirate; returns true if it was destroyed. */
function damagePirate(p: Pirate, amount: number): boolean {
  const absorbed = Math.min(p.shield, amount);
  p.shield -= absorbed;
  p.hull -= amount - absorbed;
  return p.hull <= 0;
}

/** Damage the player; shields absorb first. */
export function damagePlayer(player: PlayerShip, amount: number, time: number, events: GameEvent[]): void {
  const absorbed = Math.min(player.shield, amount);
  player.shield -= absorbed;
  player.hull = Math.max(0, player.hull - (amount - absorbed));
  player.lastHitTime = time;
  events.push({ type: 'playerHit', shieldOnly: absorbed >= amount });
}

/** Player's lasers: cooling, and firing towards the aim direction. */
export function stepPlayerLasers(
  player: PlayerShip,
  c: Controls,
  pirates: Pirate[],
  beams: Beam[],
  events: GameEvent[],
  dt: number,
): void {
  player.fireCooldown = Math.max(0, player.fireCooldown - dt);
  player.heat = Math.max(0, player.heat - L.coolPerSecond * dt);
  if (player.overheated && player.heat < L.recoverBelow) player.overheated = false;
  if (!c.fire || player.overheated || player.fireCooldown > 0) return;

  player.fireCooldown = L.interval;
  player.heat += L.heatPerShot;
  if (player.heat >= 1) {
    player.heat = 1;
    player.overheated = true;
    events.push({ type: 'overheat' });
  }

  // Aim: towards the requested direction, but no further than the aim cone.
  const aim = tmp2.copy(c.aim).normalize();
  const straight = new Vector3(0, 0, -1);
  const angle = aim.angleTo(straight);
  if (angle > L.aimCone) aim.copy(straight.lerp(aim, L.aimCone / angle)).normalize();
  const dir = aim.applyQuaternion(player.orient).normalize();

  // A little help: shots that would just miss a pirate are nudged onto it.
  let best = L.assist;
  let assistTarget: Pirate | null = null;
  for (const p of pirates) {
    const to = new Vector3().subVectors(p.pos, player.pos);
    if (to.length() > L.range) continue;
    const a = to.normalize().angleTo(dir);
    if (a < best) {
      best = a;
      assistTarget = p;
    }
  }
  if (assistTarget) dir.subVectors(assistTarget.pos, player.pos).normalize();

  // Guns sit below and to either side of the cockpit.
  const side = player.nextGun === 0 ? -1 : 1;
  player.nextGun = 1 - player.nextGun;
  const from = new Vector3(side * 4, -3, -7).applyQuaternion(player.orient).add(player.pos);

  let hitT = L.range;
  let hit: Pirate | null = null;
  for (const p of pirates) {
    const t = raySphere(from, dir, p.pos, P.hitRadius, L.range);
    if (t >= 0 && t < hitT) {
      hitT = t;
      hit = p;
    }
  }
  const to = from.clone().addScaledVector(dir, hitT);
  beams.push({ from, to, owner: 'player', ttl: L.beamTime });
  if (hit) {
    events.push({ type: 'hit', pos: to.clone(), target: 'pirate' });
    if (damagePirate(hit, L.damage)) {
      hit.hull = 0;
    } else if (hit.state !== 'flee' && hit.state !== 'breakaway' && Math.random() < 0.08) {
      // Getting shot sometimes makes them jink away.
      startBreakaway(hit);
    }
  }
}

function startBreakaway(p: Pirate): void {
  p.state = 'breakaway';
  p.stateTime = 0;
  randomDirection(p.breakDir);
}

/** One pirate's behaviour: approach, attack runs, break away, flee. */
export function stepPirate(
  p: Pirate,
  player: PlayerShip,
  playerAlive: boolean,
  playerSafe: boolean,
  beams: Beam[],
  events: GameEvent[],
  time: number,
  dt: number,
): void {
  p.stateTime += dt;
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);

  const toPlayer = new Vector3().subVectors(player.pos, p.pos);
  const dist = toPlayer.length();
  const toPlayerDir = toPlayer.clone().divideScalar(Math.max(dist, 1e-6));

  if (p.hull < P.hullMax * P.fleeBelow || !playerAlive || playerSafe) {
    if (p.state !== 'flee') {
      p.state = 'flee';
      p.stateTime = 0;
    }
  }

  let desired: Vector3;
  switch (p.state) {
    case 'approach':
    case 'attack': {
      // Aim a little ahead of where the player is going.
      const lead = player.pos.clone().addScaledVector(player.vel, Math.min(1.2, dist / 1800));
      desired = lead.sub(p.pos).normalize();
      if (p.state === 'approach' && dist < 1200) {
        p.state = 'attack';
        p.stateTime = 0;
      }
      if (p.state === 'attack' && dist < 230) startBreakaway(p);
      break;
    }
    case 'breakaway':
      desired = p.breakDir.clone().addScaledVector(toPlayerDir, -0.6).normalize();
      if (p.stateTime > 2.2 + Math.random() * 0.02) {
        p.state = 'approach';
        p.stateTime = 0;
      }
      break;
    case 'flee':
    default:
      desired = toPlayerDir.clone().negate();
      break;
  }

  turnTowards(p, desired, P.turnRate, dt, 3);
  forward.set(0, 0, -1).applyQuaternion(p.orient);
  p.vel.copy(forward).multiplyScalar(p.speed);
  p.pos.addScaledVector(p.vel, dt);

  // Fire when the player is roughly in front and in range.
  if (p.state === 'attack' && playerAlive && !playerSafe && p.fireCooldown <= 0 && dist < P.range) {
    if (forward.angleTo(toPlayerDir) < 0.12) {
      p.fireCooldown = P.fireInterval * (0.8 + Math.random() * 0.5);
      const spread = randomDirection(new Vector3()).multiplyScalar(P.spread);
      const dir = toPlayerDir.clone().add(spread).normalize();
      const from = p.pos.clone().addScaledVector(forward, 20);
      const t = raySphere(from, dir, player.pos, COMBAT.player.hitRadius, P.range);
      const to = from.clone().addScaledVector(dir, t >= 0 ? t : P.range);
      beams.push({ from, to, owner: 'pirate', ttl: L.beamTime * 1.4 });
      if (t >= 0) {
        events.push({ type: 'hit', pos: to.clone(), target: 'player' });
        damagePlayer(player, P.damage, time, events);
      }
    }
  }
}

/** Where a new group of pirates appears: ahead of the player, off to one side. */
export function spawnPosition(player: PlayerShip, index: number): Vector3 {
  const fwd = new Vector3(0, 0, -1).applyQuaternion(player.orient);
  const side = randomDirection(new Vector3());
  side.addScaledVector(fwd, -side.dot(fwd)).normalize();
  return player.pos
    .clone()
    .addScaledVector(fwd, COMBAT.spawn.distance)
    .addScaledVector(side, 900 + index * 180)
    .add(randomDirection(new Vector3()).multiplyScalar(120));
}
