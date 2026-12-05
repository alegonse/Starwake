import { Quaternion, Vector3 } from 'three';

/** Anything that moves. `prev*` hold the state one step ago, for smooth drawing. */
export interface Body {
  pos: Vector3;
  orient: Quaternion;
  prevPos: Vector3;
  prevOrient: Quaternion;
}

export interface PlayerShip extends Body {
  vel: Vector3;
  /** Angular velocity in the ship's own frame: x = pitch, y = yaw, z = roll. */
  angVel: Vector3;
  speed: number;
  throttle: number;
}

export interface NpcShip extends Body {
  id: string;
  model: 'lark' | 'hauler';
  label: string;
  speed: number;
  turnRate: number;
  route: Vector3[];
  nextWaypoint: number;
}

/** What the player is asking the ship to do this step, each in -1..1. */
export interface Controls {
  /** +1 = nose up. */
  pitch: number;
  /** +1 = turn right. */
  yaw: number;
  /** +1 = roll right. */
  roll: number;
  /** Continuous throttle change, -1..1 (keys held). */
  throttleRate: number;
  /** One-off throttle change (mouse wheel), consumed by one step. */
  throttleImpulse: number;
  /** Request to set the throttle to zero. */
  fullStop: boolean;
}

export function makeBody(pos: Vector3, orient = new Quaternion()): Body {
  return { pos: pos.clone(), orient: orient.clone(), prevPos: pos.clone(), prevOrient: orient.clone() };
}

export function savePrevious(b: Body): void {
  b.prevPos.copy(b.pos);
  b.prevOrient.copy(b.orient);
}
