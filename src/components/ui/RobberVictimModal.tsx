import React from "react";
import { motion } from "framer-motion";
import { Skull, X, Layers, Crown } from "lucide-react";
import { GameState, Player } from "@/lib/types";
import { getPlayerResourceCount } from "@/lib/sanitize";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  candidatePlayerIds: string[];
  onSelect: (victimPlayerId: string) => void;
  onCancel: () => void;
}

function getPublicVp(p: Player): number {
  return (
    p.settlementsBuilt +
    p.citiesBuilt * 2 +
    (p.hasLongestRoad ? 2 : 0) +
    (p.hasLargestArmy ? 2 : 0)
  );
}

export function RobberVictimModal({
  state,
  candidatePlayerIds,
  onSelect,
  onCancel,
}: Props) {
  const { t } = useI18n();

  const candidates = candidatePlayerIds
    .map((id) => state.players.find((p) => p.id === id))
    .filter((p): p is Player => Boolean(p));

  return (
    <motion.div
      className="fixed inset-0 z-[95] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onCancel}
    >
      <motion.div
        className="glass-panel rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto slim-scroll p-4 sm:p-6 border border-amber-300/30 relative"
        initial={{ scale: 0.92, y: 18 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-amber-100/50 hover:text-amber-100 hover:bg-white/10 transition-colors"
          aria-label={t("common.close")}
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
            <Skull size={22} />
          </div>
          <div>
            <h2 className="font-outfit font-black text-xl text-amber-100">
              {t("robber.title")}
            </h2>
            <p className="text-xs text-amber-100/65 mt-0.5">{t("robber.subtitle")}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 mt-4">
          {candidates.map((player) => {
            const cardCount = getPlayerResourceCount(player);
            const vp = getPublicVp(player);
            const isEmpty = cardCount === 0;
            return (
              <button
                key={player.id}
                type="button"
                onClick={() => onSelect(player.id)}
                className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all text-left ${
                  isEmpty
                    ? "bg-slate-900/50 border-white/10 hover:border-amber-200/30 opacity-80 hover:opacity-100"
                    : "bg-slate-800/70 border-amber-300/25 hover:border-amber-400 hover:bg-amber-500/10 shadow-md"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-5 h-5 rounded-full border-2 border-white/30 flex-shrink-0 shadow"
                    style={{ backgroundColor: player.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-outfit font-bold text-base text-amber-50 truncate flex items-center gap-2">
                      {player.name}
                      {player.isBot && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/25 uppercase font-black">
                          {t("common.bot")}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-amber-100/60 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Crown size={11} className="text-amber-400" />
                        {vp} {t("common.vp")}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isEmpty ? "text-amber-100/40" : "text-sky-300"
                        }`}
                      >
                        <Layers size={11} />
                        {isEmpty ? t("robber.zeroCards") : t("common.cards", { n: cardCount })}
                      </span>
                    </div>
                  </div>
                </div>
                <span
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap ${
                    isEmpty
                      ? "bg-white/5 text-amber-100/50 border border-white/10"
                      : "bg-amber-500/20 text-amber-200 border border-amber-400/35"
                  }`}
                >
                  {isEmpty ? t("robber.skipNoCards") : t("robber.steal")}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full mt-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-amber-100/60 hover:text-amber-100 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
        >
          {t("common.cancel")}
        </button>
      </motion.div>
    </motion.div>
  );
}
