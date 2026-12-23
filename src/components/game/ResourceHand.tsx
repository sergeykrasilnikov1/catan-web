import React from "react";
import { TreePine, BrickWall, Wheat, Mountain, Cloud } from "lucide-react";
import { GameState, RESOURCE_TYPES, ResourceType } from "@/lib/types";
import { getHarborRates } from "@/lib/game-logic/resources";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  myPlayerId: string;
}

export const RESOURCE_COLORS: Record<ResourceType, string> = {
  wood: "bg-emerald-700/30 text-emerald-300 border-emerald-400/35",
  brick: "bg-[#c84b2a]/30 text-[#f38b6a] border-[#e06a45]/40",
  wool: "bg-lime-700/25 text-lime-200 border-lime-400/35",
  wheat: "bg-amber-600/25 text-amber-200 border-amber-400/40",
  ore: "bg-slate-600/35 text-slate-200 border-slate-400/40",
};

export const RESOURCE_ICONS: Record<ResourceType, React.ReactNode> = {
  wood: <TreePine size={20} strokeWidth={2.3} />,
  brick: <BrickWall size={20} strokeWidth={2.3} />,
  wool: <Cloud size={20} strokeWidth={2.3} />,
  wheat: <Wheat size={20} strokeWidth={2.3} />,
  ore: <Mountain size={20} strokeWidth={2.3} />,
};

export function ResourceHand({ state, myPlayerId }: Props) {
  const { t, lang } = useI18n();
  const me = state.players.find((p) => p.id === myPlayerId);
  if (!me) return null;

  const rates = getHarborRates(myPlayerId, state.vertices);
  const total = RESOURCE_TYPES.reduce((sum, r) => sum + (me.resources[r] || 0), 0);
  const overLimit = total > 7;

  return (
    <div className="flex items-center gap-1 xl:gap-2 flex-1 min-w-0 md:flex-initial md:flex-shrink-0">
      {/* Compact total indicator */}
      <div
        className={`hidden xl:flex flex-col items-center justify-center px-2 py-1 rounded-xl border text-center min-w-[44px] ${
          overLimit
            ? "bg-red-500/15 border-red-400/40 text-red-200"
            : "bg-slate-950/50 border-amber-200/15 text-amber-100/80"
        }`}
        title={overLimit ? t("hud.overLimit") : t("hud.totalCards", { n: total })}
      >
        <span className="font-mono font-black text-base leading-none">{total}</span>
        <span className="text-[8px] font-bold uppercase tracking-wider opacity-70 mt-0.5 leading-none">
          {overLimit ? ">7!" : lang === "ru" ? "карт" : "cards"}
        </span>
      </div>

      {/* Resource cards: full-width 5-col grid on mobile, compact row on desktop */}
      <div className="grid grid-cols-5 gap-1 w-full md:flex md:w-auto md:items-center md:gap-1 xl:gap-1.5">
        {RESOURCE_TYPES.map((res) => {
          const count = me.resources[res] || 0;
          const rate = rates[res] ?? 4;
          return (
            <div
              key={res}
              title={`${t(`res.${res}`)} (${count}) · ${rate}:1`}
              className={`relative flex flex-col items-center justify-center px-1 md:px-1.5 xl:px-2.5 py-1 md:py-1 xl:py-1.5 rounded-xl border min-w-0 md:min-w-[40px] xl:min-w-[56px] transition-all duration-200 ${
                RESOURCE_COLORS[res]
              } ${count === 0 ? "opacity-35 grayscale" : "shadow-md"}`}
            >
              {rate < 4 && (
                <span className="absolute -top-1.5 -right-0.5 md:-right-1 px-1 py-px rounded bg-sky-500 text-[8px] font-black text-white leading-none shadow z-10">
                  {rate}:1
                </span>
              )}
              <div className="flex items-center justify-center gap-0.5 xl:gap-1">
                <span className="scale-[0.72] xl:scale-[0.82] -mx-1">{RESOURCE_ICONS[res]}</span>
                <span className="font-outfit font-black text-sm sm:text-base xl:text-lg leading-none text-white">
                  {count}
                </span>
              </div>
              <span className="hidden xl:block text-[9px] font-bold tracking-tight opacity-80 leading-none mt-0.5 truncate max-w-[52px]">
                {t(`res.${res}`)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
