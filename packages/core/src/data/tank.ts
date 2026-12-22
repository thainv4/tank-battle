/** Tank handling. Angles in radians, speeds per second. */
export const TANK = {
  radius: 13,
  speed: 95,
  /** Constant rotation in the `spin` and `spinrev` controls. */
  spinRate: 2.7,
  /** Turn rate towards the wanted angle in the `free` control. */
  turnRate: 3.6,
  /** In `free`, no thrust while the heading is off by more than this. */
  driveAngle: 1.3,
} as const;

/** A destroyed player who flies on and drops boxes. Distances in px, times in seconds. */
export const GHOST = {
  speed: 130,
  /** Until the first box, and between boxes. */
  firstDrop: 4,
  cooldown: 12,
  /** A dropped box can be taken after this time. */
  boxDelay: 1.5,
  /** Smallest distance between a dropped box and any living tank. */
  clearance: 120,
  /** Ghosts may fill the arena with this many boxes more than would appear by themselves. */
  extraBoxes: 2,
} as const;

export const BULLET = {
  speed: 300,
  radius: 3,
  maxAge: 9,
  /** Collision sub-steps per simulation step. */
  subSteps: 2,
  /** Distance in front of the hull where a bullet appears. */
  muzzle: 5,
  /** A bullet cannot hit its own shooter before this age. */
  ownerGrace: 0.15,
  /** How much a bullet must overlap the hull to count as a hit. */
  hitOverlap: 1,
  cooldown: 0.42,
  maxAlive: 4,
  rapidCooldown: 0.14,
  rapidMaxAlive: 8,
} as const;

export const MINE = {
  armTime: 1,
  /** Extra reach beyond the tank radius that triggers a mine. */
  triggerReach: 4,
  /** Radius for bullets hitting a mine. */
  bodyRadius: 7,
  blastRadius: 54,
} as const;

export const MISSILE = {
  speed: 200,
  turnRate: 2.4,
  maxAge: 7,
  homingDelay: 0.15,
  ownerGrace: 0.4,
  muzzle: 8,
  hitReach: 3,
  /** Squared distance to a wall at which the missile explodes. */
  wallDistSq: 20,
} as const;
