import { GameState, Player, RESOURCE_TYPES, ResourceBundle } from "./types";

const ZERO_RESOURCES: ResourceBundle = {
  wood: 0,
  brick: 0,
  wool: 0,
  wheat: 0,
  ore: 0,
};

/**
 * Returns a player's total resource card count, respecting sanitized hidden counts.
 */
export function getPlayerResourceCount(player: Player): number {
  if (typeof player.hiddenResourceCount === "number") {
    return player.hiddenResourceCount;
  }
  return RESOURCE_TYPES.reduce((sum, type) => sum + (player.resources[type] || 0), 0);
}

/**
 * Returns a player's total development card count, respecting sanitized hidden counts.
 */
export function getPlayerDevCardCount(player: Player): number {
  if (typeof player.hiddenDevCardCount === "number") {
    return player.hiddenDevCardCount;
  }
  return player.devCards.length;
}

/**
 * Strips private hand information before sending GameState to a specific player.
 * Preserves full ResourceBundle & DevCardType[] typing (no shape mutations).
 * When the game is finished, returns the full unsanitized clone so everyone sees
 * the complete VP breakdown and stats.
 */
export function sanitizeStateForPlayer(state: GameState, forPlayerId: string): GameState {
  const sanitized = JSON.parse(JSON.stringify(state)) as GameState;

  if (sanitized.status === "finished") {
    for (const player of sanitized.players) {
      delete player.hiddenResourceCount;
      delete player.hiddenDevCardCount;
    }
    return sanitized;
  }

  for (const player of sanitized.players) {
    if (player.id !== forPlayerId) {
      const totalResources = RESOURCE_TYPES.reduce(
        (sum, type) => sum + (player.resources[type] || 0),
        0
      );
      player.hiddenResourceCount = totalResources;
      player.resources = { ...ZERO_RESOURCES };

      player.hiddenDevCardCount = player.devCards.length;
      player.devCards = [];

      player.devCardPlayedThisTurn = false;
      player.devCardsBoughtThisTurn = [];
    } else {
      delete player.hiddenResourceCount;
      delete player.hiddenDevCardCount;
    }
  }

  return sanitized;
}
