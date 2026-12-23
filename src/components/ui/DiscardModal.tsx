import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Minus, Plus, RotateCcw, Sparkles, ShieldAlert } from "lucide-react";
import { GameState, RESOURCE_TYPES, ResourceInput, ResourceType } from "@/lib/types";
import { useI18n } from "@/i18n";
import { RESOURCE_COLORS, RESOURCE_ICONS } from "@/components/game/ResourceHand";

interface Props {
  state: GameState;
  myPlayerId: string;
  onDiscard: (cards: ResourceInput) => void;
}

const EMPTY_SELECTION: Record<ResourceType, number> = {
  wood: 0,
  brick: 0,
  wool: 0,
  wheat: 0,
  ore: 0,
};

export function DiscardModal({ state, myPlayerId, onDiscard }: Props) {
  const { t } = useI18n();
  const me = state.players.find((p) => p.id === myPlayerId);
  const [selected, setSelected] = useState<Record<ResourceType, number>>(EMPTY_SELECTION);

  const totalCards = useMemo(() => {
    if (!me) return 0;
    return RESOURCE_TYPES.reduce((s, r) => s + Math.max(0, me.resources[r] || 0), 0);
  }, [me]);

  if (!me || !state.pendingDiscarders.includes(myPlayerId)) return null;

  const mustDiscard = Math.floor(totalCards / 2);
  const totalSelected = RESOURCE_TYPES.reduce((s, r) => s + selected[r], 0);
  const ready = totalSelected === mustDiscard;

  const inc = (res: ResourceType) => {
    const owned = Math.max(0, me.resources[res] || 0);
    if (selected[res] < owned && totalSelected < mustDiscard) {
      setSelected((prev) => ({ ...prev, [res]: prev[res] + 1 }));
    }
  };

  const dec = (res: ResourceType) => {
    if (selected[res] > 0) {
      setSelected((prev) => ({ ...prev, [res]: prev[res] - 1 }));
    }
  };

  const handleAutoFill = () => {
    // Discard from highest-count resources first to preserve a balanced hand
    const next: Record<ResourceType, number> = { ...EMPTY_SELECTION };
    const working: Record<ResourceType, number> = {
      wood: Math.max(0, me.resources.wood || 0),
      brick: Math.max(0, me.resources.brick || 0),
      wool: Math.max(0, me.resources.wool || 0),
      wheat: Math.max(0, me.resources.wheat || 0),
      ore: Math.max(0, me.resources.ore || 0),
    };
    let need = mustDiscard;
    while (need > 0) {
      let bestRes: ResourceType | null = null;
      let bestCount = -1;
      for (const r of RESOURCE_TYPES) {
        if (working[r] > bestCount) {
          bestCount = working[r];
          bestRes = r;
        }
      }
      if (!bestRes || bestCount <= 0) break;
      working[bestRes] -= 1;
      next[bestRes] += 1;
      need -= 1;
    }
    setSelected(next);
  };

  const handleConfirm = () => {
    if (!ready) return;
    const payload: ResourceInput = {};
    for (const r of RESOURCE_TYPES) {
      const amt = Math.max(0, Math.floor(selected[r]));
      if (amt > 0) payload[r] = amt;
    }
    onDiscard(payload);
  };

  return (
    <motion.div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="glass-panel rounded-3xl max-w-lg w-full max-h-[90dvh] overflow-y-auto slim-scroll p-4 sm:p-6 border border-red-400/35 shadow-[0_0_60px_rgba(220,38,38,0.22)]"
        initial={{ scale: 0.9, y: 24 }}
        animate={{ scale: 1, y: 0 }}
      >
        <div className="flex items-start gap-2.5 sm:gap-3 mb-4 sm:mb-5">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-red-500/15 border border-red-400/30 flex items-center justify-center text-red-400 flex-shrink-0">
            <ShieldAlert size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="font-outfit font-black text-xl sm:text-2xl text-red-300 leading-tight">
              {t("discard.title")}
            </h2>
            <p className="text-xs sm:text-sm text-amber-100/75 mt-1">
              {t("discard.subtitle", { total: totalCards, must: mustDiscard })}
            </p>
          </div>
        </div>

        {/* Status bar + quick tools */}
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4 px-3 py-2 rounded-xl bg-slate-950/50 border border-amber-200/15">
          <span
            className={`text-sm font-black ${
              ready ? "text-emerald-400" : "text-amber-300"
            }`}
          >
            {t("discard.selected", { sel: totalSelected, must: mustDiscard })}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoFill}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-300/25 transition-colors"
            >
              <Sparkles size={12} />
              {t("discard.autoFill")}
            </button>
            {totalSelected > 0 && (
              <button
                type="button"
                onClick={() => setSelected(EMPTY_SELECTION)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-white/5 hover:bg-white/10 text-amber-100/70 transition-colors"
              >
                <RotateCcw size={12} />
                {t("discard.reset")}
              </button>
            )}
          </div>
        </div>

        {/* Resource pickers */}
        <div className="grid grid-cols-5 gap-1 sm:gap-2 mb-5 sm:mb-6">
          {RESOURCE_TYPES.map((res) => {
            const owned = Math.max(0, me.resources[res] || 0);
            const sel = selected[res];
            const canInc = sel < owned && totalSelected < mustDiscard;
            return (
              <div
                key={res}
                className={`flex flex-col items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2.5 rounded-2xl border transition-all min-w-0 ${
                  owned === 0
                    ? "opacity-30 grayscale border-white/10 bg-slate-900/40"
                    : sel > 0
                    ? "border-red-400/60 bg-red-500/15 shadow-inner"
                    : RESOURCE_COLORS[res]
                }`}
              >
                <div className="scale-[0.8] sm:scale-90">{RESOURCE_ICONS[res]}</div>
                <div className="text-[9px] sm:text-[10px] font-bold text-center leading-tight opacity-90 truncate w-full">
                  {t(`res.${res}`)}
                </div>
                <div className="text-[10px] sm:text-xs font-mono font-bold text-amber-100/70">
                  {owned - sel}/{owned}
                </div>
                <div className="flex items-center gap-0.5 sm:gap-1 w-full justify-center">
                  <button
                    type="button"
                    onClick={() => dec(res)}
                    disabled={sel === 0}
                    className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-slate-950/70 hover:bg-slate-800 disabled:opacity-25 flex items-center justify-center text-white border border-white/10 transition-colors flex-shrink-0"
                    aria-label={t("discard.removeAria", { res: t(`res.${res}`) })}
                  >
                    <Minus size={11} strokeWidth={3} />
                  </button>
                  <span className="w-3.5 sm:w-5 text-center font-mono font-black text-xs sm:text-sm text-white">
                    {sel}
                  </span>
                  <button
                    type="button"
                    onClick={() => inc(res)}
                    disabled={!canInc}
                    className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg bg-red-500/30 hover:bg-red-500/50 disabled:opacity-25 flex items-center justify-center text-white border border-red-400/30 transition-colors flex-shrink-0"
                    aria-label={t("discard.addAria", { res: t(`res.${res}`) })}
                  >
                    <Plus size={11} strokeWidth={3} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleConfirm}
          disabled={!ready}
          className={`w-full py-3.5 rounded-2xl font-outfit font-black text-base uppercase tracking-wider transition-all ${
            ready
              ? "bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-900/40 border border-red-400/40"
              : "bg-slate-800/80 text-white/30 border border-white/10 cursor-not-allowed"
          }`}
        >
          {t("discard.confirm")}
        </button>
      </motion.div>
    </motion.div>
  );
}
