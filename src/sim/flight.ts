import { Matrix4, Quaternion, Vector3 } from 'three';
import { PLAYER } from '../config';
import type { Controls, NpcShip, PlayerShip } from './types';

const tmpTarget = new Vector3();
const tmpAxis = new Vector3();
const tmpQ = new Quaternion();
const tmpForward = new Vector3();
const tmpDesired = new Vector3();

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Advance the player's ship by one step. Arcade handling: no realistic inertia. */
export function stepPlayer(p: PlayerShip, c: Controls, dt: number): void {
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

  // Speed eases towards what the throttle asks for.
  const target = p.throttle * PLAYER.maxSpeed;
  const maxChange = PLAYER.accel * dt;
  p.speed += clamp(target - p.speed, -maxChange, maxChange);

  // Motion follows the nose, with a little drift through turns.
  tmpForward.set(0, 0, -1).applyQuaternion(p.orient);
  tmpDesired.copy(tmpForward).multiplyScalar(p.speed);
  p.vel.lerp(tmpDesired, 1 - Math.exp(-PLAYER.velocityResponse * dt));
  p.pos.addScaledVector(p.vel, dt);
}

const npcDir = new Vector3();
const npcForward = new Vector3();
const npcSideways = new Vector3();
const npcBankUp = new Vector3();
const npcTargetQ = new Quaternion();
const npcMatrix = new Matrix4();
const ORIGIN = new Vector3();

/** Advance a computer-controlled ship along its looping route. */
export function stepNpc(n: NpcShip, dt: number): void {
  const target = n.route[n.nextWaypoint];
  npcDir.subVectors(target, n.pos);
  if (npcDir.length() < 150) {
    n.nextWaypoint = (n.nextWaypoint + 1) % n.route.length;
  }
  npcDir.normalize();

  // Bank into turns: tilt "up" towards the side the ship is turning to.
  npcForward.set(0, 0, -1).applyQuaternion(n.orient);
  npcSideways.copy(npcDir).addScaledVector(npcForward, -npcDir.dot(npcForward));
  npcBankUp.set(0, 1, 0).addScaledVector(npcSideways, 2.5).normalize();

  // Orientation that faces the waypoint (-Z forward, like the player).
  npcMatrix.lookAt(ORIGIN, npcDir, npcBankUp);
  npcTargetQ.setFromRotationMatrix(npcMatrix);

  const angle = n.orient.angleTo(npcTargetQ);
  if (angle > 1e-6) n.orient.slerp(npcTargetQ, Math.min(1, (n.turnRate * dt) / angle));

  npcForward.set(0, 0, -1).applyQuaternion(n.orient);
  n.pos.addScaledVector(npcForward, n.speed * dt);
}
