export * from "./types.ts";
export { ARENA, BRICK_HITS, COUNTDOWN, DT, ROUND, STEEL } from "./data/arena.ts";
export { BOTS, type BotDef, type Personality } from "./data/bots.ts";
export {
  BUFF_IDS,
  LOCK_TIME,
  noBuffs,
  PICKUP,
  powerup,
  POWERUPS,
  type BuffId,
  type ItemId,
  type PowerupDef,
  type PowerupId,
} from "./data/powerups.ts";
export { baseOf, isHome, leader, otherTeam, timeLimitOf } from "./ctf.ts";
export { CTF } from "./data/ctf.ts";
export { areFoes, hasTeams, isSpared, isTeamId, livingSides, TEAMS, type TeamId } from "./sides.ts";
export { BULLET, GHOST, MINE, MISSILE, TANK } from "./data/tank.ts";
export { maxLives } from "./lives.ts";
export { angleDiff, clamp } from "./math.ts";
export { isTankColor, PLAYER_COLORS, TANK_COLORS, type TankColorId } from "./data/players.ts";
export { RULES, type RulesId, type Ruleset, type ZoneRules } from "./data/rules.ts";
export { RULES_VERSION } from "./data/version.ts";
export { buildWalls, damageWall, edgeOf, lineOfSight } from "./maze.ts";
export {
  createMatch,
  dropPlayer,
  nextRound,
  stepMatch,
  type MatchEvent,
  type MatchState,
} from "./match.ts";
export {
  MatchRecorder,
  parseRecord,
  replayMatch,
  type MatchRecord,
  type ReplayResult,
} from "./record.ts";
export { SURVIVAL, waveAt, type Wave } from "./data/waves.ts";
export { createGame, hashState, predictTank, sanitizeInput, step } from "./simulate.ts";
export { botInput, withBots } from "./bot.ts";
export { closedRings, isOutside, ringOf, unsafeRings, zoneOf, zoneTime } from "./zone.ts";
export { nextRandom, type RngHolder } from "./rng.ts";
