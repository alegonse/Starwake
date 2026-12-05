/** Fixed simulation step: the game world always advances in 1/60 s steps. */
export const SIM_DT = 1 / 60;

/** Player ship handling. Units: metres, seconds, radians. */
export const PLAYER = {
  maxSpeed: 450,
  accel: 180,
  /** Maximum turn rates, in radians per second. */
  pitchRate: 1.35,
  yawRate: 1.05,
  rollRate: 2.1,
  /** How quickly turning starts and stops (higher = snappier). */
  angularResponse: 9,
  /** How quickly the ship's motion follows its nose (lower = more drift). */
  velocityResponse: 2.4,
  /** Throttle change per second while W or S is held. */
  throttleRate: 0.7,
  /** Throttle change per mouse-wheel notch. */
  throttleStep: 0.05,
};

/** The star system for step 1. Positions are in metres. */
export const SYSTEM = {
  starName: 'Ostara',
  planet: {
    name: 'Ostara',
    radius: 14000,
    center: [-17000, -7000, -42000] as [number, number, number],
  },
  station: {
    name: 'Ostara Ring',
    /** Spin around its own axis, in radians per second. */
    spin: 0.12,
  },
  /** Direction towards the sun (normalised in code). */
  sunDirection: [0.9, 0.35, 0.25] as [number, number, number],
  playerStart: [120, 140, 2800] as [number, number, number],
};
