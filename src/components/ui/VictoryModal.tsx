import React from "react";
import { motion } from "framer-motion";
import { Crown, RotateCcw, Home, Trophy, Route, Shield } from "lucide-react";
import { GameState } from "@/lib/types";
import { calculateVictoryPoints } from "@/lib/game-logic/victory";
import { getPlayerDevCardCount, getPlayerResourceCount } from "@/lib/sanitize";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  onNewGame: () => void;
  onBackToLobby: () => void;
  isOnline?: boolean;
  isHost?: boolean;
}

export function VictoryModal({
  state,
  onNewGame,
  onBackToLobby,
  isOnline = false,
  isHost = true,
}: Props) {
  const { t } = useI18n();
  const winner = state.players.find((p) => p.id === state.winnerId);
  if (!winner) return null;

  const winnerVp = calculateVictoryPoints(winner, state);
  const winnerVpCards = winner.devCards.filter((c) => c === "victory_point").length;

  const ranked = [...state.players]
    .map((p) => ({
      player: p,
      vp: calculateVictoryPoints(p, state),
    }))
    .sort((a, b) => b.vp - a.vp);

  return (
    <motion.div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="glass-panel rounded-3xl max-w-2xl w-full p-4 sm:p-8 border border-amber-300/45 shadow-[0_0_80px_rgba(217,164,65,0.28)] max-h-[90dvh] overflow-y-auto slim-scroll"
        initial={{ scale: 0.88, y: 24 }}
        animate={{ scale: 1, y: 0 }}
      >
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative mb-3">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center border-4 border-amber-300 shadow-[0_0_32px_rgba(217,164,65,0.5)]"
              style={{ backgroundColor: winner.color }}
            >
              <Crown size={40} className="text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]" />
            </div>
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-widest shadow">
              {t("victory.badge")}
            </span>
          </div>
          <h2 className="font-outfit font-black text-2xl sm:text-4xl text-amber-50 mt-2">
            {t("victory.winner", { name: winner.name })}
          </h2>
          <p className="text-amber-300 font-bold mt-1 flex items-center gap-1.5">
            <Trophy size={16} />
            {t("victory.score", { vp: winnerVp })}
          </p>
        </div>

        {/* Winner VP breakdown */}
        <div className="rounded-2xl bg-slate-950/55 border border-amber-200/20 p-3 sm:p-4 mb-4 sm:mb-5">
          <div className="text-[11px] font-black uppercase tracking-widest text-amber-200/70 mb-2.5">
            {t("victory.breakdown")}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-amber-50">
              {t("victory.vpSettlements", { n: winner.settlementsBuilt })}:{" "}
              <strong className="text-amber-300">+{winner.settlementsBuilt}</strong>
            </span>
            <span className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-amber-50">
              {t("victory.vpCities", { n: winner.citiesBuilt })}:{" "}
              <strong className="text-amber-300">+{winner.citiesBuilt * 2}</strong>
            </span>
            {winner.hasLongestRoad && (
              <span className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-300/35 text-amber-200 font-bold inline-flex items-center gap-1">
                <Route size={12} /> {t("victory.vpLongestRoad")}: +2
              </span>
            )}
            {winner.hasLargestArmy && (
              <span className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 border border-purple-300/35 text-purple-200 font-bold inline-flex items-center gap-1">
                <Shield size={12} /> {t("victory.vpLargestArmy")}: +2
              </span>
            )}
            {winnerVpCards > 0 && (
              <span className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-300/35 text-emerald-200 font-bold">
                {t("victory.vpDevCards", { n: winnerVpCards })}: +{winnerVpCards}
              </span>
            )}
          </div>
        </div>

        {/* Stats table */}
        <div className="rounded-2xl bg-slate-950/50 border border-amber-200/15 overflow-x-auto mb-6">
          <table className="w-full text-xs text-left">
            <thead className="text-[10px] uppercase tracking-wider text-amber-200/60 border-b border-amber-200/10 bg-slate-900/60">
              <tr>
                <th className="py-2.5 px-3">{t("victory.col.player")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.vp")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.settlements")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.cities")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.roads")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.knights")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.cards")}</th>
                <th className="py-2.5 px-2 text-center">{t("victory.col.bonuses")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {ranked.map(({ player, vp }) => {
                const isWinner = player.id === winner.id;
                return (
                  <tr
                    key={player.id}
                    className={isWinner ? "bg-amber-500/10 font-bold" : ""}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full border border-white/30 flex-shrink-0"
                          style={{ backgroundColor: player.color }}
                        />
                        <span className="text-amber-50 truncate max-w-[140px]">
                          {player.name}
                        </span>
                        {isWinner && <Crown size={12} className="text-amber-400 flex-shrink-0" />}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-amber-300 font-black">
                      {vp}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-amber-100/80">
                      {player.settlementsBuilt}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-amber-100/80">
                      {player.citiesBuilt}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-amber-100/80">
                      {player.roadsBuilt}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-amber-100/80">
                      {player.knightsPlayed}
                    </td>
                    <td
                      className="py-2.5 px-2 text-center font-mono text-amber-100/70"
                      title={`${t("hud.resources")}: ${getPlayerResourceCount(player)} · ${t("hud.devCards")}: ${getPlayerDevCardCount(player)}`}
                    >
                      {getPlayerResourceCount(player)}/{getPlayerDevCardCount(player)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <div className="inline-flex items-center gap-1">
                        {player.hasLongestRoad && (
                          <span
                            className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black"
                            title={t("hud.longestRoad")}
                          >
                            {t("hud.longestRoadShort")}
                          </span>
                        )}
                        {player.hasLargestArmy && (
                          <span
                            className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-black"
                            title={t("hud.largestArmy")}
                          >
                            {t("hud.largestArmyShort")}
                          </span>
                        )}
                        {!player.hasLongestRoad && !player.hasLargestArmy && (
                          <span className="text-white/25">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="text-center text-[11px] text-amber-100/45 mb-5">
          {t("victory.turnsLogged", { n: state.log.length })}
        </div>

        {isOnline && !isHost ? (
          <div className="flex flex-col gap-2.5">
            <p className="text-center text-xs text-amber-200/70">
              {t("lobby.online.waitHostRematch")}
            </p>
            <button
              type="button"
              onClick={onBackToLobby}
              className="w-full py-3.5 rounded-2xl font-outfit font-black uppercase tracking-wider text-sm bg-white/10 hover:bg-white/15 text-amber-50 border border-amber-200/25 inline-flex items-center justify-center gap-2 transition-all"
            >
              <Home size={16} />
              {t("common.backToLobby")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onNewGame}
              className="gold-btn py-3.5 rounded-2xl font-outfit font-black uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 transition-all"
            >
              <RotateCcw size={16} />
              {t("common.newGame")}
            </button>
            <button
              type="button"
              onClick={onBackToLobby}
              className="py-3.5 rounded-2xl font-outfit font-black uppercase tracking-wider text-sm bg-white/10 hover:bg-white/15 text-amber-50 border border-amber-200/25 inline-flex items-center justify-center gap-2 transition-all"
            >
              <Home size={16} />
              {t("common.backToLobby")}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
