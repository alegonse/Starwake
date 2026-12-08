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
  shield: number;
  hull: number;
  /** Laser heat, 0..1. */
  heat: number;
  overheated: boolean;
  fireCooldown: number;
  /** Game time of the last hit taken, for the shield recharge delay. */
  lastHitTime: number;
  /** Alternates the firing gun, left and right. */
  nextGun: number;
}

export type PirateState = 'approach' | 'attack' | 'breakaway' | 'flee';

export interface Pirate extends Body {
  id: string;
  vel: Vector3;
  speed: number;
  shield: number;
  hull: number;
  state: PirateState;
  stateTime: number;
  fireCooldown: number;
  breakDir: Vector3;
}

/** A laser bolt in flight: a short glowing tracer that takes time to arrive. */
export interface Bolt {
  pos: Vector3;
  prevPos: Vector3;
  /** Where it was fired from (the tracer never reaches behind this). */
  origin: Vector3;
  vel: Vector3;
  owner: 'player' | 'pirate';
  /** Seconds left before it fizzles out. */
  life: number;
}

/** Things that happened during a step, for the HUD, sounds and effects. */
export type GameEvent =
  | { type: 'pirates'; count: number }
  | { type: 'hit'; pos: Vector3; target: 'player' | 'pirate' }
  | { type: 'playerHit'; shieldOnly: boolean }
  | { type: 'explosion'; id: string; pos: Vector3; vel: Vector3; orient: Quaternion; model: 'raider' | 'player' }
  | { type: 'kill' }
  | { type: 'overheat' }
  | { type: 'safeZone' }
  | { type: 'destroyed' }
  | { type: 'respawned' }
  | { type: 'cruise'; on: boolean; reason?: 'arrived' | 'manual' }
  | { type: 'driveBlocked'; reason: 'hostiles' | 'noTarget' | 'tooClose' }
  | { type: 'jumpStart'; target: string }
  | { type: 'jumpEnd'; target: string };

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
  /** Fire the lasers this step. */
  fire: boolean;
  /** Where to shoot, as a direction in the ship's own frame (-Z is straight ahead). */
  aim: Vector3;
  /** Toggle the cruise drive (one step). */
  toggleCruise: boolean;
  /** Select the next navigation target (one step). */
  nextTarget: boolean;
  /** Start an autopilot jump to the selected target (one step). */
  jump: boolean;
}

export function makeBody(pos: Vector3, orient = new Quaternion()): Body {
  return { pos: pos.clone(), orient: orient.clone(), prevPos: pos.clone(), prevOrient: orient.clone() };
}

export function savePrevious(b: Body): void {
  b.prevPos.copy(b.pos);
  b.prevOrient.copy(b.orient);
}
