import React from "react";
import { Zap, Package, RefreshCw } from "lucide-react";
import { GameAction, GameState } from "@/lib/types";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  onDispatch: (action: GameAction) => void;
}

export function DebugControls({ onDispatch }: Props) {
  const { t } = useI18n();
  if (!import.meta.env.DEV) return null;

  return (
    <div className="glass-dark rounded-2xl p-2.5 border border-purple-400/30 flex flex-col gap-2">
      <div className="flex items-center gap-1.5 px-0.5">
        <Zap size={12} className="text-purple-300" />
        <span className="font-outfit font-bold text-purple-200 text-[10px] uppercase tracking-widest">
          {t("debug.title")}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onDispatch({
              type: "DEBUG_ADD_RESOURCES",
              resources: { wood: 5, brick: 5, wool: 5, wheat: 5, ore: 5 },
            })
          }
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-purple-100 rounded-lg text-[10px] font-bold"
        >
          <Package size={11} />
          {t("debug.addRes")}
        </button>
        <button
          type="button"
          onClick={() => onDispatch({ type: "ROLL_DICE" })}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/30 text-sky-100 rounded-lg text-[10px] font-bold"
        >
          <RefreshCw size={11} />
          {t("debug.forceRoll")}
        </button>
      </div>
    </div>
  );
}
