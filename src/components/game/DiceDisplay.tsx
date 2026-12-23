import React, { useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Dices } from "lucide-react";
import { GameState } from "@/lib/types";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  myPlayerId: string;
  onRoll: () => void;
}

export function DiceDisplay({ state, myPlayerId, onRoll }: Props) {
  const { t } = useI18n();
  const isMyTurn = state.currentPlayerId === myPlayerId;
  const canRoll = isMyTurn && state.phase === "roll";
  const hasActionBtn =
    (isMyTurn && state.phase === "action") ||
    (state.phase === "special_building" &&
      state.specialBuildPhaseActive &&
      state.specialBuildOrder[state.specialBuildIndex] === myPlayerId);

  const rollKey = useMemo(() => {
    if (!state.lastDiceRoll) return "none";
    // Include log length so repeated identical rolls still re-animate
    return `${state.lastDiceRoll[0]}-${state.lastDiceRoll[1]}-${state.log.length}`;
  }, [state.lastDiceRoll, state.log.length]);

  const total = state.lastDiceRoll
    ? state.lastDiceRoll[0] + state.lastDiceRoll[1]
    : null;
  const isSeven = total === 7;
  const isHot = total === 6 || total === 8;

  return (
    <div className="flex items-center gap-1 md:gap-1.5 flex-shrink-0">
      <AnimatePresence mode="popLayout">
        {state.lastDiceRoll ? (
          <motion.div
            key={rollKey}
            initial={{ scale: 0.78, rotate: -6, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 360, damping: 20 }}
            className={`${
              canRoll ? "hidden md:flex" : "flex"
            } items-center gap-1 md:gap-1.5 px-1.5 md:px-2 py-1 xl:px-2.5 xl:py-1.5 rounded-xl md:rounded-2xl border shadow-lg min-h-[42px] md:min-h-0 ${
              isSeven
                ? "bg-red-950/70 border-red-400/50"
                : isHot
                ? "bg-amber-950/60 border-amber-400/45"
                : "bg-slate-950/65 border-amber-200/20"
            }`}
          >
            <div className={hasActionBtn ? "hidden md:flex gap-1" : "flex gap-0.5 md:gap-1"}>
              <Die value={state.lastDiceRoll[0]} variant="red" />
              <Die value={state.lastDiceRoll[1]} variant="cream" />
            </div>
            {hasActionBtn && (
              <Dices size={13} className="md:hidden text-amber-200/75 flex-shrink-0" />
            )}
            <span
              className={`font-outfit font-black text-sm md:text-lg xl:text-xl leading-none px-0.5 min-w-[16px] md:min-w-[20px] text-center ${
                isSeven ? "text-red-300" : isHot ? "text-amber-300" : "text-amber-50"
              }`}
            >
              {total}
            </span>
          </motion.div>
        ) : (
          <div
            className={`${
              canRoll ? "hidden md:flex" : "flex"
            } items-center gap-1.5 px-2 py-2 min-h-[42px] md:min-h-0 rounded-xl md:rounded-2xl bg-slate-950/45 border border-amber-200/15 text-amber-100/45`}
          >
            <Dices size={14} />
            <span className="text-[10px] font-bold uppercase tracking-wider hidden xl:inline">
              {t("dice.ready")}
            </span>
          </div>
        )}
      </AnimatePresence>

      {canRoll && (
        <button
          type="button"
          onClick={onRoll}
          className="gold-btn animate-soft-glow px-2.5 md:px-3 xl:px-4 py-2 xl:py-2.5 min-h-[42px] md:min-h-0 rounded-xl md:rounded-2xl font-outfit font-black text-[11px] xl:text-xs uppercase tracking-wider inline-flex items-center gap-1 md:gap-1.5 transition-all whitespace-nowrap"
        >
          <Dices size={15} />
          {t("dice.roll")}
        </button>
      )}
    </div>
  );
}

function Die({ value, variant }: { value: number; variant: "red" | "cream" }) {
  const dotsMap: Record<number, [number, number][]> = {
    1: [[50, 50]],
    2: [[26, 26], [74, 74]],
    3: [[26, 26], [50, 50], [74, 74]],
    4: [[26, 26], [26, 74], [74, 26], [74, 74]],
    5: [[26, 26], [26, 74], [50, 50], [74, 26], [74, 74]],
    6: [[26, 24], [26, 50], [26, 76], [74, 24], [74, 50], [74, 76]],
  };
  const dots = dotsMap[value] ?? [];

  return (
    <div
      className={`w-[18px] h-[18px] md:w-6 md:h-6 xl:w-7 xl:h-7 rounded-md md:rounded-lg flex items-center justify-center shadow-md border ${
        variant === "red"
          ? "bg-gradient-to-br from-red-500 to-red-700 border-red-300/50"
          : "bg-gradient-to-br from-amber-50 to-amber-200 border-amber-300/80"
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-3.5 h-3.5 md:w-5 md:h-5">
        {dots.map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r="11"
            fill={variant === "red" ? "#fff7ed" : "#1e293b"}
          />
        ))}
      </svg>
    </div>
  );
}
