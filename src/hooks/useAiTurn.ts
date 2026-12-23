import { useEffect, useRef, useState } from "react";
import { useGameStore } from "@/store/gameStore";
import {
  GameAction,
  GameState,
  Player,
  RESOURCE_TYPES,
  ResourceInput,
} from "@/lib/types";
import { chooseBotAction, pickTradeResponder } from "@/lib/ai/botAgent";

const DEFAULT_BOT_SPEED_MS = 650;
const MAX_BANK_TRADES_PER_TURN = 4;
const MAX_FAILURES_PER_SIGNATURE = 2;

export interface UseAiTurnResult {
  activeBotId: string | null;
  isBotThinking: boolean;
}

interface PendingDecision {
  botId: string;
  action: GameAction;
  isTradeResponse: boolean;
}

function getSafeDiscardFallback(player: Player): ResourceInput {
  const total = RESOURCE_TYPES.reduce((sum, r) => sum + player.resources[r], 0);
  let remaining = Math.floor(total / 2);
  const cards: ResourceInput = {};

  for (const res of RESOURCE_TYPES) {
    if (remaining <= 0) break;
    const take = Math.min(player.resources[res], remaining);
    if (take > 0) {
      cards[res] = take;
      remaining -= take;
    }
  }
  return cards;
}

function getFallbackAction(
  state: GameState,
  botId: string,
  isTradeResponse: boolean
): GameAction | null {
  if (isTradeResponse && state.pendingTradeOffer) {
    return { type: "REJECT_TRADE", offerId: state.pendingTradeOffer.id };
  }

  switch (state.phase) {
    case "roll":
      return { type: "ROLL_DICE" };
    case "action":
      return { type: "END_TURN" };
    case "special_building":
      return { type: "PASS_SPECIAL_BUILD" };
    case "discard": {
      const bot = state.players.find((p) => p.id === botId);
      if (!bot) return null;
      return { type: "DISCARD_CARDS", cards: getSafeDiscardFallback(bot) };
    }
    default:
      return null;
  }
}

function resolveNextBotDecision(state: GameState): PendingDecision | null {
  if (state.status !== "playing" && state.status !== "initial_placement") {
    return null;
  }

  // Priority 1: Any bot in pendingDiscarders during `discard` phase
  if (state.phase === "discard" && state.pendingDiscarders.length > 0) {
    const botId = state.pendingDiscarders.find((id) =>
      state.players.some((p) => p.id === id && p.isBot)
    );
    if (botId) {
      const bot = state.players.find((p) => p.id === botId);
      const action = chooseBotAction(state, botId, bot?.botDifficulty);
      if (action) {
        return { botId, action, isTradeResponse: false };
      }
    }
    return null;
  }

  // Priority 2: Bot responding to an open human TradeOffer during `action` phase
  if (state.phase === "action" && state.pendingTradeOffer) {
    const offerer = state.players.find(
      (p) => p.id === state.pendingTradeOffer!.fromPlayerId
    );
    if (offerer && !offerer.isBot) {
      const otherHumansExist = state.players.some(
        (p) => !p.isBot && p.id !== offerer.id
      );
      // In multi-human hotseat, bots may accept favorable offers but won't kill
      // the offer with an immediate rejection before other humans can respond.
      const tradeDecision = pickTradeResponder(state, {
        allowReject: !otherHumansExist,
      });
      if (tradeDecision) {
        return {
          botId: tradeDecision.botId,
          action: tradeDecision.action,
          isTradeResponse: true,
        };
      }
    }
  }

  // Priority 3: Active player in `special_building` if bot
  if (state.phase === "special_building" && state.specialBuildPhaseActive) {
    const builderId = state.specialBuildOrder[state.specialBuildIndex];
    const builder = state.players.find((p) => p.id === builderId);
    if (builder?.isBot) {
      const action = chooseBotAction(state, builder.id, builder.botDifficulty);
      if (action) {
        return { botId: builder.id, action, isTradeResponse: false };
      }
    }
    return null;
  }

  // Priority 4: currentPlayerId if bot (all other phases)
  const current = state.players.find((p) => p.id === state.currentPlayerId);
  if (current?.isBot) {
    const action = chooseBotAction(state, current.id, current.botDifficulty);
    if (action) {
      return { botId: current.id, action, isTradeResponse: false };
    }
  }

  return null;
}

export function shouldRunAiController(
  gameMode: string,
  onlineRole: "host" | "guest" | null
): boolean {
  if (gameMode === "online") {
    return onlineRole === "host";
  }
  return true;
}

/**
 * Drives automated bot turns against `useGameStore`.
 * Schedules actions after `settings.botSpeedMs ?? 650` ms with timer cleanup,
 * per-turn maritime trade cap, and invalid-action fallback guards.
 * In online mode, only the host executes bot turns.
 */
export function useAiTurn(): UseAiTurnResult {
  const gameState = useGameStore((s) => s.gameState);
  const dispatchAction = useGameStore((s) => s.dispatchAction);
  const isLobby = useGameStore((s) => s.isLobby);
  const gameMode = useGameStore((s) => s.gameMode);
  const onlineRole = useGameStore((s) => s.onlineRole);
  const canRunAi = shouldRunAiController(gameMode, onlineRole);

  const [activeBotId, setActiveBotId] = useState<string | null>(null);
  const [isBotThinking, setIsBotThinking] = useState(false);

  const tradeCountRef = useRef(0);
  const turnKeyRef = useRef<string>("");
  const failureGuardRef = useRef<{ sig: string; count: number }>({
    sig: "",
    count: 0,
  });

  useEffect(() => {
    if (!canRunAi || isLobby || !gameState) {
      setActiveBotId(null);
      setIsBotThinking(false);
      tradeCountRef.current = 0;
      turnKeyRef.current = "";
      failureGuardRef.current = { sig: "", count: 0 };
      return;
    }

    // Reset per-turn trade counter when currentPlayerId, phase, or lastDiceRoll changes
    const rollKey = gameState.lastDiceRoll
      ? `${gameState.lastDiceRoll[0]}-${gameState.lastDiceRoll[1]}`
      : "none";
    const currentTurnKey = `${gameState.currentPlayerId}|${gameState.phase}|${rollKey}`;
    if (turnKeyRef.current !== currentTurnKey) {
      turnKeyRef.current = currentTurnKey;
      tradeCountRef.current = 0;
    }

    const decision = resolveNextBotDecision(gameState);
    if (!decision) {
      setActiveBotId(null);
      setIsBotThinking(false);
      return;
    }

    // Guard against looping maritime trades even if they succeed
    let plannedAction = decision.action;
    if (
      plannedAction.type === "BANK_TRADE" &&
      tradeCountRef.current >= MAX_BANK_TRADES_PER_TURN
    ) {
      plannedAction = { type: "END_TURN" };
    }

    const stateSig = `${currentTurnKey}|${decision.botId}|${plannedAction.type}|${gameState.pendingDiscarders.join(",")}|${gameState.specialBuildIndex}|${gameState.pendingTradeOffer?.id ?? ""}`;

    // If this exact signature already failed repeatedly, stop retrying to prevent spam
    if (
      failureGuardRef.current.sig === stateSig &&
      failureGuardRef.current.count >= MAX_FAILURES_PER_SIGNATURE
    ) {
      setActiveBotId(null);
      setIsBotThinking(false);
      return;
    }

    setActiveBotId(decision.botId);
    setIsBotThinking(true);

    const delayMs = gameState.settings.botSpeedMs ?? DEFAULT_BOT_SPEED_MS;
    const timer = window.setTimeout(() => {
      const latestState = useGameStore.getState().gameState;
      if (!latestState) {
        setActiveBotId(null);
        setIsBotThinking(false);
        return;
      }

      if (plannedAction.type === "BANK_TRADE") {
        tradeCountRef.current += 1;
      }

      const result = dispatchAction(decision.botId, plannedAction);
      if (!result.valid) {
        console.warn(
          `[useAiTurn] Bot ${decision.botId} action ${plannedAction.type} failed: ${result.error}`
        );
        if (failureGuardRef.current.sig === stateSig) {
          failureGuardRef.current.count += 1;
        } else {
          failureGuardRef.current = { sig: stateSig, count: 1 };
        }

        const fallback = getFallbackAction(
          latestState,
          decision.botId,
          decision.isTradeResponse
        );
        if (fallback && fallback.type !== plannedAction.type) {
          const fbRes = dispatchAction(decision.botId, fallback);
          if (!fbRes.valid) {
            console.warn(
              `[useAiTurn] Fallback ${fallback.type} also failed for ${decision.botId}: ${fbRes.error}`
            );
          }
        }
      } else {
        failureGuardRef.current = { sig: "", count: 0 };
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [gameState, isLobby, dispatchAction, canRunAi]);

  if (!canRunAi) {
    return { activeBotId: null, isBotThinking: false };
  }

  return { activeBotId, isBotThinking };
}
