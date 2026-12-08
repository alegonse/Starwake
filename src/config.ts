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
  /** Our first star system is the real solar system; see sim/solar.ts. */
  starName: 'Sol',
  station: {
    name: 'Ostara Ring',
    /** Spin around its own axis, in radians per second. */
    spin: 0.12,
  },
  playerStart: [100, 120, 1700] as [number, number, number],
};

/**
 * Getting around a real-sized solar system.
 *
 * Cruise drive: the ship's speed grows with the clearance to the nearest
 * planet, moon, Sun or the station, so it races across empty space and slows
 * down by itself as it approaches something. Trips take seconds to minutes.
 *
 * Jump: an autopilot that turns towards the selected target and carries the
 * ship there in a few seconds.
 */
export const TRAVEL = {
  /** Cruise speed = clearance x this, per second. */
  cruiseRate: 0.3,
  cruiseMinSpeed: 2500,
  /** Seconds for the cruise drive to spool up to full speed. */
  spoolTime: 3,
  /** Cruise drops out when approaching closer than this to the station (m). */
  stationDropDistance: 4000,
  /** ...or closer than this share of a body's radius (at least bodyDropMin). */
  bodyDropShare: 0.03,
  bodyDropMin: 40000,
  /** Neither drive works with a pirate closer than this (m). */
  hostileLock: 4000,
  /** Jumps end this far from a body's centre, in radii (so you arrive one radius up). */
  jumpArriveRadii: 2,
  /** Jumps to the station end this far from it, on the docking side. */
  jumpArriveStation: 3000,
  alignRate: 1.4,
};

/** Combat tuning for step 2. Damage and health in points; times in seconds. */
export const COMBAT = {
  /** Around Ostara Ring pirates break off: the station protects you. */
  safeZoneRadius: 3300,

  player: {
    shieldMax: 100,
    hullMax: 100,
    /** Shield points per second, once you haven't been hit for a moment. */
    shieldRecharge: 9,
    shieldRechargeDelay: 3,
    hitRadius: 18,
  },

  laser: {
    damage: 11,
    interval: 0.13,
    range: 2600,
    /** Shots can go up to this angle (radians) away from the nose, towards the pointer. */
    aimCone: 0.2,
    /** Bolt speed in m/s (on top of the ship's own speed). They take time to arrive. */
    boltSpeed: 1500,
    /** Both guns aim at a point this far ahead, so their bolts converge. */
    convergence: 1200,
    heatPerShot: 0.055,
    coolPerSecond: 0.32,
    /** After overheating, the lasers work again once heat drops below this. */
    recoverBelow: 0.35,
  },

  pirate: {
    shieldMax: 30,
    hullMax: 40,
    speed: 285,
    turnRate: 1.95,
    hitRadius: 26,
    fireInterval: 0.42,
    damage: 6,
    range: 1900,
    boltSpeed: 1150,
    /** Random aiming error, in radians. */
    spread: 0.022,
    /** They flee when their hull falls below this share. */
    fleeBelow: 0.3,
  },

  spawn: {
    firstDelay: 12,
    minDelay: 25,
    maxDelay: 45,
    distance: 3800,
    maxGroup: 3,
  },

  respawnDelay: 3.5,
};
