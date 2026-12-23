import React, { useMemo } from "react";
import {
  Crown,
  Users,
  Package,
  Layers,
  Shield,
  Route,
  Bot,
  Loader2,
  WifiOff,
} from "lucide-react";
import { GameState } from "@/lib/types";
import { calculateLongestRoad } from "@/lib/game-logic/roads";
import { getPlayerDevCardCount, getPlayerResourceCount } from "@/lib/sanitize";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  myPlayerId: string;
  activeBotId?: string | null;
}

export function PlayerScoreboard({ state, myPlayerId, activeBotId }: Props) {
  const { t } = useI18n();
  const compact = state.players.length >= 5;

  const roadLengths = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of state.players) {
      map[p.id] = calculateLongestRoad(p.id, state.edges, state.vertices);
    }
    return map;
  }, [state.players, state.edges, state.vertices]);

  return (
    <div className="glass-dark rounded-2xl p-2.5 flex flex-col gap-1.5">
      <div className="flex items-center justify-between px-1 mb-0.5">
        <div className="flex items-center gap-1.5">
          <Users size={13} className="text-amber-300" />
          <h2 className="font-outfit font-black text-amber-200/70 text-[10px] uppercase tracking-widest">
            {t("hud.players")}
          </h2>
        </div>
        <span className="text-[10px] font-mono font-bold text-amber-300/80">
          {t("common.vpTarget", { n: state.settings.victoryPoints })}
        </span>
      </div>

      <div className={`flex flex-col gap-1.5 ${compact ? "max-h-[250px] overflow-y-auto slim-scroll pr-0.5" : ""}`}>
        {state.players.map((p) => {
          const isMe = p.id === myPlayerId;
          const isSpecialBuilder =
            state.phase === "special_building" &&
            state.specialBuildPhaseActive &&
            state.specialBuildOrder[state.specialBuildIndex] === p.id;
          const isCurrent =
            state.phase !== "special_building" && state.currentPlayerId === p.id;
          const isBotThinking = activeBotId === p.id;
          const needsDiscard =
            state.phase === "discard" && state.pendingDiscarders.includes(p.id);

          const resCount = getPlayerResourceCount(p);
          const devCount = getPlayerDevCardCount(p);
          const isOffline = !p.isConnected && !p.isBot;
          const hiddenVpCards = isMe
            ? p.devCards.filter((c) => c === "victory_point").length
            : 0;
          const publicVp =
            p.settlementsBuilt +
            p.citiesBuilt * 2 +
            (p.hasLongestRoad ? 2 : 0) +
            (p.hasLargestArmy ? 2 : 0);
          const roadLen = roadLengths[p.id] ?? 0;

          return (
            <div
              key={p.id}
              id={`scoreboard-player-${p.id}`}
              className={`rounded-xl border transition-all duration-200 ${
                compact ? "px-2 py-1.5" : "px-2.5 py-2"
              } ${
                isSpecialBuilder
                  ? "border-amber-400/80 bg-amber-500/15 shadow-[0_0_16px_rgba(245,158,11,0.2)]"
                  : isCurrent
                  ? "border-emerald-400/75 bg-emerald-500/12 shadow-[0_0_16px_rgba(16,185,129,0.18)]"
                  : needsDiscard
                  ? "border-red-400/60 bg-red-500/10"
                  : "border-white/8 bg-slate-950/40"
              }`}
            >
              {/* Row 1: Color, Name, Badges */}
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0 border border-white/40 shadow-sm"
                    style={{ backgroundColor: p.color }}
                  />
                  <span
                    className={`font-outfit font-bold text-[13px] truncate leading-none ${
                      isMe ? "text-amber-200" : "text-amber-50"
                    }`}
                  >
                    {p.name}
                  </span>
                  {isMe && (
                    <span className="text-[8px] font-black uppercase px-1 py-px rounded bg-amber-400/20 text-amber-300 border border-amber-300/30 flex-shrink-0">
                      {t("common.you")}
                    </span>
                  )}
                  {p.isBot && (
                    <span
                      className="text-[8px] font-black uppercase px-1 py-px rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/25 inline-flex items-center gap-0.5 flex-shrink-0"
                      title={p.botDifficulty ? t(`lobby.diff.${p.botDifficulty}`) : undefined}
                    >
                      <Bot size={8} />
                      {t("common.bot")}
                    </span>
                  )}
                  {isOffline && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[8px] font-black uppercase px-1 py-px rounded bg-red-500/15 text-red-300 border border-red-400/25 flex-shrink-0"
                      title={t("lobby.online.offline")}
                    >
                      <WifiOff size={8} />
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  {isBotThinking && (
                    <Loader2 size={12} className="text-indigo-300 animate-spin" />
                  )}
                  <div
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-200 font-mono font-black text-xs leading-none"
                    title={t("common.vp")}
                  >
                    <Crown size={10} className="text-amber-300" />
                    {publicVp + hiddenVpCards}
                    {hiddenVpCards > 0 && (
                      <span className="text-[8px] text-amber-300/70 ml-0.5">*</span>
                    )}
                </div>
                </div>
              </div>

              {/* Row 2: Stats + achievements */}
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                <div className="flex items-center gap-1.5">
                  <span
                    id={`scoreboard-res-${p.id}`}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500/12 border ${
                      resCount > 7
                        ? "border-red-400/40 text-red-200"
                        : "border-sky-400/20 text-sky-200"
                    }`}
                    title={t("hud.resources")}
                  >
                    <Package size={10} />
                    {resCount}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-500/12 border border-purple-400/20 text-purple-200"
                    title={t("hud.devCards")}
                  >
                    <Layers size={10} />
                    {devCount}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-amber-100/75"
                    title={t("hud.knights")}
                  >
                    <Shield size={9} />
                    {p.knightsPlayed}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-amber-100/75"
                    title={t("hud.roadLength")}
                  >
                    <Route size={9} />
                    {roadLen}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {p.hasLongestRoad && (
                    <span
                      className="px-1 py-px rounded bg-amber-500/25 border border-amber-300/40 text-amber-200 text-[8px] font-black uppercase leading-none"
                      title={t("hud.longestRoad")}
                    >
                      {t("hud.longestRoadShort")}
                    </span>
                  )}
                  {p.hasLargestArmy && (
                    <span
                      className="px-1 py-px rounded bg-purple-500/25 border border-purple-300/40 text-purple-200 text-[8px] font-black uppercase leading-none"
                      title={t("hud.largestArmy")}
                    >
                      {t("hud.largestArmyShort")}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
