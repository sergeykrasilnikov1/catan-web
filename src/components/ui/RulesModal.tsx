import React from "react";
import { motion } from "framer-motion";
import { X, BookOpen, Anchor, ShieldAlert, Crown, Dices, Hammer } from "lucide-react";
import { useI18n } from "@/i18n";
import { ResourceType } from "@/lib/types";
import { RESOURCE_ICONS } from "@/components/game/ResourceHand";

interface Props {
  onClose: () => void;
}

const COSTS: { key: "road" | "settlement" | "city" | "devCard"; items: [ResourceType, number][] }[] = [
  { key: "road", items: [["wood", 1], ["brick", 1]] },
  { key: "settlement", items: [["wood", 1], ["brick", 1], ["wool", 1], ["wheat", 1]] },
  { key: "city", items: [["wheat", 2], ["ore", 3]] },
  { key: "devCard", items: [["wool", 1], ["wheat", 1], ["ore", 1]] },
];

const DICE_PIPS: { num: number; pips: number }[] = [
  { num: 2, pips: 1 },
  { num: 3, pips: 2 },
  { num: 4, pips: 3 },
  { num: 5, pips: 4 },
  { num: 6, pips: 5 },
  { num: 8, pips: 5 },
  { num: 9, pips: 4 },
  { num: 10, pips: 3 },
  { num: 11, pips: 2 },
  { num: 12, pips: 1 },
];

export function RulesModal({ onClose }: Props) {
  const { t } = useI18n();

  return (
    <motion.div
      className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onClose}
    >
      <motion.div
        className="glass-panel rounded-3xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden"
        initial={{ scale: 0.94, y: 18 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-amber-200/15 bg-slate-900/40 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <BookOpen size={20} className="text-amber-300" />
            <h2 className="font-outfit font-black text-xl text-amber-50">
              {t("rules.title")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-amber-100/60 hover:text-amber-100 hover:bg-white/10 transition-colors"
            aria-label={t("common.close")}
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto slim-scroll flex flex-col gap-4 sm:gap-5 text-sm text-amber-100/80">
          {/* Building costs */}
          <section>
            <h3 className="flex items-center gap-2 font-outfit font-bold text-amber-200 uppercase tracking-wider text-xs mb-2.5">
              <Hammer size={14} /> {t("rules.costs")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COSTS.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950/50 border border-amber-200/15"
                >
                  <span className="font-bold text-amber-50">{t(`build.${row.key}`)}</span>
                  <div className="flex items-center gap-2">
                    {row.items.map(([res, amt]) => (
                      <span
                        key={res}
                        className="inline-flex items-center gap-0.5 text-xs font-mono font-bold text-amber-100"
                        title={t(`res.${res}`)}
                      >
                        <span className="scale-[0.65] -mx-1">{RESOURCE_ICONS[res]}</span>
                        {amt}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* VP Sources */}
          <section>
            <h3 className="flex items-center gap-2 font-outfit font-bold text-amber-200 uppercase tracking-wider text-xs mb-2">
              <Crown size={14} /> {t("rules.vpSources")}
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              <li className="px-3 py-2 rounded-lg bg-slate-950/40 border border-white/5">{t("rules.vp.settlement")}</li>
              <li className="px-3 py-2 rounded-lg bg-slate-950/40 border border-white/5">{t("rules.vp.city")}</li>
              <li className="px-3 py-2 rounded-lg bg-slate-950/40 border border-white/5">{t("rules.vp.longestRoad")}</li>
              <li className="px-3 py-2 rounded-lg bg-slate-950/40 border border-white/5">{t("rules.vp.largestArmy")}</li>
              <li className="px-3 py-2 rounded-lg bg-slate-950/40 border border-white/5 sm:col-span-2">{t("rules.vp.devCard")}</li>
            </ul>
          </section>

          {/* Dice probabilities */}
          <section>
            <h3 className="flex items-center gap-2 font-outfit font-bold text-amber-200 uppercase tracking-wider text-xs mb-2">
              <Dices size={14} /> {t("rules.dice")}
            </h3>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {DICE_PIPS.map(({ num, pips }) => {
                const isHot = num === 6 || num === 8;
                return (
                  <div
                    key={num}
                    className={`flex flex-col items-center py-2 rounded-xl border ${
                      isHot
                        ? "bg-red-500/15 border-red-400/35 text-red-200"
                        : "bg-slate-950/45 border-white/10 text-amber-100"
                    }`}
                  >
                    <span className="font-outfit font-black text-base leading-none">{num}</span>
                    <div className="flex gap-0.5 mt-1.5 h-2 items-center">
                      {Array.from({ length: pips }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`w-1 h-1 rounded-full ${
                            isHot ? "bg-red-300" : "bg-amber-200/70"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Harbors & Robber */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <section className="p-3.5 rounded-2xl bg-slate-950/45 border border-sky-400/20">
              <h3 className="flex items-center gap-1.5 font-outfit font-bold text-sky-300 text-xs uppercase tracking-wider mb-1.5">
                <Anchor size={13} /> {t("rules.harbors")}
              </h3>
              <p className="text-xs leading-relaxed text-amber-100/70">{t("rules.harborsDesc")}</p>
            </section>
            <section className="p-3.5 rounded-2xl bg-slate-950/45 border border-red-400/20">
              <h3 className="flex items-center gap-1.5 font-outfit font-bold text-red-300 text-xs uppercase tracking-wider mb-1.5">
                <ShieldAlert size={13} /> {t("rules.robber")}
              </h3>
              <p className="text-xs leading-relaxed text-amber-100/70">{t("rules.robberDesc")}</p>
            </section>
          </div>

          {/* Special building phase */}
          <section className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-300/25">
            <h3 className="font-outfit font-bold text-amber-200 text-xs uppercase tracking-wider mb-1">
              {t("rules.special")}
            </h3>
            <p className="text-xs leading-relaxed text-amber-100/75">{t("rules.specialDesc")}</p>
          </section>
        </div>

        <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-amber-200/15 bg-slate-900/40 flex justify-end flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl gold-btn font-outfit font-black text-xs uppercase tracking-wider"
          >
            {t("common.close")}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
