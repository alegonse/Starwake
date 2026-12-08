import { Matrix4, Quaternion, Vector3 } from 'three';
import { PLAYER } from '../config';
import type { Body, Controls, NpcShip, PlayerShip } from './types';

const tmpTarget = new Vector3();
const tmpAxis = new Vector3();
const tmpQ = new Quaternion();
const tmpForward = new Vector3();
const tmpDesired = new Vector3();

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Advance the player's ship by one step. Arcade handling: no realistic inertia. */
export function stepPlayer(p: PlayerShip, c: Controls, dt: number, cruiseSpeed?: number): void {
  // Turning eases in and out rather than snapping.
  tmpTarget.set(c.pitch * PLAYER.pitchRate, -c.yaw * PLAYER.yawRate, -c.roll * PLAYER.rollRate);
  p.angVel.lerp(tmpTarget, 1 - Math.exp(-PLAYER.angularResponse * dt));

  const angle = p.angVel.length() * dt;
  if (angle > 1e-9) {
    tmpAxis.copy(p.angVel).normalize();
    tmpQ.setFromAxisAngle(tmpAxis, angle);
    p.orient.multiply(tmpQ).normalize();
  }

  // Throttle.
  if (c.fullStop) p.throttle = 0;
  p.throttle = clamp(p.throttle + c.throttleRate * PLAYER.throttleRate * dt + c.throttleImpulse, 0, 1);

  tmpForward.set(0, 0, -1).applyQuaternion(p.orient);
  if (cruiseSpeed !== undefined) {
    // Cruise drive: straight along the nose at whatever speed the drive gives.
    p.speed = cruiseSpeed;
    p.vel.copy(tmpForward).multiplyScalar(cruiseSpeed);
    p.pos.addScaledVector(p.vel, dt);
    return;
  }

  // Speed eases towards what the throttle asks for.
  const target = p.throttle * PLAYER.maxSpeed;
  const maxChange = PLAYER.accel * dt;
  p.speed += clamp(target - p.speed, -maxChange, maxChange);

  // Motion follows the nose, with a little drift through turns.
  tmpDesired.copy(tmpForward).multiplyScalar(p.speed);
  p.vel.lerp(tmpDesired, 1 - Math.exp(-PLAYER.velocityResponse * dt));
  p.pos.addScaledVector(p.vel, dt);
}

const turnForward = new Vector3();
const turnSideways = new Vector3();
const turnBankUp = new Vector3();
const turnTargetQ = new Quaternion();
const turnMatrix = new Matrix4();
const ORIGIN = new Vector3();

/**
 * Turn a body towards a direction at a limited rate, banking into the turn
 * like an aircraft. `dir` must be normalised.
 */
export function turnTowards(b: Body, dir: Vector3, turnRate: number, dt: number, bank = 2.5): void {
  turnForward.set(0, 0, -1).applyQuaternion(b.orient);
  turnSideways.copy(dir).addScaledVector(turnForward, -dir.dot(turnForward));
  // Without banking, keep the ship's own "up" (works in any direction).
  if (bank === 0) turnBankUp.set(0, 1, 0).applyQuaternion(b.orient);
  else turnBankUp.set(0, 1, 0).addScaledVector(turnSideways, bank).normalize();
  if (turnBankUp.clone().cross(dir).lengthSq() < 1e-6) turnBankUp.set(0, 0, 1).applyQuaternion(b.orient);

  // Orientation that faces `dir` (-Z forward, like the player).
  turnMatrix.lookAt(ORIGIN, dir, turnBankUp);
  turnTargetQ.setFromRotationMatrix(turnMatrix);

  const angle = b.orient.angleTo(turnTargetQ);
  if (angle > 1e-6) b.orient.slerp(turnTargetQ, Math.min(1, (turnRate * dt) / angle));
}

const npcDir = new Vector3();
const npcForward = new Vector3();

/** Advance a computer-controlled ship along its looping route. */
export function stepNpc(n: NpcShip, dt: number): void {
  const target = n.route[n.nextWaypoint];
  npcDir.subVectors(target, n.pos);
  if (npcDir.length() < 150) {
    n.nextWaypoint = (n.nextWaypoint + 1) % n.route.length;
  }
  npcDir.normalize();
  turnTowards(n, npcDir, n.turnRate, dt);
  npcForward.set(0, 0, -1).applyQuaternion(n.orient);
  n.pos.addScaledVector(npcForward, n.speed * dt);
}
