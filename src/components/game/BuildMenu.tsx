import React from "react";
import {
  TreePine,
  BrickWall,
  Cloud,
  Wheat,
  Mountain,
  Route,
  Home,
  Castle,
  Sparkles,
  X,
} from "lucide-react";
import { GameAction, GameState, ResourceType } from "@/lib/types";
import { canAfford } from "@/lib/game-logic/validation";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  myPlayerId: string;
  onDispatch: (action: GameAction) => void;
  onSetPlacementMode: (mode: "road" | "settlement" | "city" | null) => void;
  placementMode: "road" | "settlement" | "city" | null;
}

const MINI_ICON: Record<ResourceType, React.ReactNode> = {
  wood: <TreePine size={11} className="text-emerald-400" />,
  brick: <BrickWall size={11} className="text-[#f38b6a]" />,
  wool: <Cloud size={11} className="text-lime-300" />,
  wheat: <Wheat size={11} className="text-amber-300" />,
  ore: <Mountain size={11} className="text-slate-300" />,
};

const MINI_DOT: Record<ResourceType, string> = {
  wood: "bg-emerald-400",
  brick: "bg-[#e06a45]",
  wool: "bg-lime-300",
  wheat: "bg-amber-300",
  ore: "bg-slate-300",
};

export function BuildMenu({
  state,
  myPlayerId,
  onDispatch,
  onSetPlacementMode,
  placementMode,
}: Props) {
  const { t } = useI18n();
  const me = state.players.find((p) => p.id === myPlayerId);
  if (!me) return null;

  const isMyRegularTurn =
    state.currentPlayerId === myPlayerId && state.phase === "action";
  const isMySpecialBuild =
    state.phase === "special_building" &&
    state.specialBuildPhaseActive &&
    state.specialBuildOrder[state.specialBuildIndex] === myPlayerId;
  const isMyTurn = isMyRegularTurn || isMySpecialBuild;

  const options = [
    {
      type: "road" as const,
      label: t("build.road"),
      icon: <Route size={14} />,
      cost: { wood: 1, brick: 1 } as Partial<Record<ResourceType, number>>,
      built: me.roadsBuilt,
      limit: 15,
    },
    {
      type: "settlement" as const,
      label: t("build.settlement"),
      icon: <Home size={14} />,
      cost: { wood: 1, brick: 1, wool: 1, wheat: 1 } as Partial<Record<ResourceType, number>>,
      built: me.settlementsBuilt,
      limit: 5,
    },
    {
      type: "city" as const,
      label: t("build.city"),
      icon: <Castle size={14} />,
      cost: { wheat: 2, ore: 3 } as Partial<Record<ResourceType, number>>,
      built: me.citiesBuilt,
      limit: 4,
    },
  ];

  const devCost: Partial<Record<ResourceType, number>> = {
    wool: 1,
    wheat: 1,
    ore: 1,
  };
  const canBuyDev =
    isMyTurn && state.devCardDeckCount > 0 && canAfford(devCost, me);

  return (
    <div className="flex items-center gap-[3px] md:gap-1 xl:gap-1.5 flex-1 min-w-0 md:flex-initial md:flex-shrink-0">
      {options.map((opt) => {
        const affordable = canAfford(opt.cost, me);
        const belowLimit = opt.built < opt.limit;
        const isActive = placementMode === opt.type;
        const canClick = isMyTurn && affordable && belowLimit;

        return (
          <button
            key={opt.type}
            type="button"
            onClick={() => onSetPlacementMode(isActive ? null : opt.type)}
            disabled={!canClick && !isActive}
            title={`${opt.label} (${opt.built}/${opt.limit})`}
            className={`relative flex flex-col items-center md:items-start justify-center px-1 md:px-1.5 xl:px-2.5 py-1 xl:py-1.5 min-h-[42px] md:min-h-0 flex-1 min-w-[36px] md:flex-initial md:min-w-[56px] xl:min-w-[84px] rounded-xl border transition-all ${
              isActive
                ? "border-sky-400 bg-sky-500/20 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.3)]"
                : canClick
                ? "border-amber-300/40 bg-slate-900/75 hover:bg-slate-800 hover:border-amber-300/70 text-amber-50"
                : "border-white/8 bg-slate-950/35 text-white/30 opacity-50 cursor-not-allowed"
            }`}
          >
            <div className="flex items-center justify-center md:justify-between w-full gap-0.5 md:gap-1 mb-0.5">
              <span className="inline-flex items-center gap-1 font-outfit font-bold text-[11px] leading-none truncate">
                {opt.icon}
                <span className="hidden xl:inline">{opt.label}</span>
              </span>
              <span className="text-[8px] md:text-[9px] font-mono opacity-65 leading-none">
                {opt.built}/{opt.limit}
              </span>
            </div>
            {/* Mobile compact colored dots + count (fits 2×2 cleanly on 360px) */}
            <div className="flex md:hidden flex-wrap items-center justify-center gap-x-1 gap-y-px max-w-full">
              {(Object.entries(opt.cost) as [ResourceType, number][]).map(([res, amt]) => (
                <span
                  key={res}
                  className="inline-flex items-center gap-[2px] text-[8px] font-mono font-bold leading-none"
                >
                  <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${MINI_DOT[res]}`} />
                  {amt}
                </span>
              ))}
            </div>
            {/* Desktop full resource icons */}
            <div className="hidden md:flex items-center gap-0.5 xl:gap-1">
              {(Object.entries(opt.cost) as [ResourceType, number][]).map(([res, amt]) => (
                <span
                  key={res}
                  className="inline-flex items-center gap-px text-[9px] xl:text-[10px] font-mono font-bold leading-none"
                >
                  {MINI_ICON[res]}
                  {amt}
                </span>
              ))}
            </div>
          </button>
        );
      })}

      {/* Buy Dev Card */}
      <button
        type="button"
        onClick={() => onDispatch({ type: "BUY_DEV_CARD" })}
        disabled={!canBuyDev}
        title={t("build.deckLeft", { n: state.devCardDeckCount })}
        className={`flex flex-col items-center md:items-start justify-center px-1 md:px-1.5 xl:px-2.5 py-1 xl:py-1.5 min-h-[42px] md:min-h-0 flex-1 min-w-[36px] md:flex-initial md:min-w-[56px] xl:min-w-[84px] rounded-xl border transition-all ${
          canBuyDev
            ? "border-purple-400/50 bg-purple-950/50 hover:bg-purple-900/60 hover:border-purple-300/80 text-purple-100"
            : "border-white/8 bg-slate-950/35 text-white/30 opacity-50 cursor-not-allowed"
        }`}
      >
        <div className="flex items-center justify-center md:justify-between w-full gap-0.5 md:gap-1 mb-0.5">
          <span className="inline-flex items-center gap-1 font-outfit font-bold text-[11px] leading-none">
            <Sparkles size={13} className={canBuyDev ? "text-purple-300" : ""} />
            <span className="hidden xl:inline">{t("build.devCard")}</span>
          </span>
          <span className="text-[8px] md:text-[9px] font-mono opacity-65 leading-none">
            {state.devCardDeckCount}
          </span>
        </div>
        {/* Mobile compact colored dots + count */}
        <div className="flex md:hidden flex-wrap items-center justify-center gap-x-1 gap-y-px max-w-full">
          {(Object.entries(devCost) as [ResourceType, number][]).map(([res, amt]) => (
            <span
              key={res}
              className="inline-flex items-center gap-[2px] text-[8px] font-mono font-bold leading-none"
            >
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${MINI_DOT[res]}`} />
              {amt}
            </span>
          ))}
        </div>
        {/* Desktop full resource icons */}
        <div className="hidden md:flex items-center gap-0.5 xl:gap-1">
          {(Object.entries(devCost) as [ResourceType, number][]).map(([res, amt]) => (
            <span
              key={res}
              className="inline-flex items-center gap-px text-[9px] xl:text-[10px] font-mono font-bold leading-none"
            >
              {MINI_ICON[res]}
              {amt}
            </span>
          ))}
        </div>
      </button>

      {/* Quick cancel placement (desktop; mobile has Cancel in top banner) */}
      {placementMode && (
        <button
          type="button"
          onClick={() => onSetPlacementMode(null)}
          className="hidden md:inline-flex p-1.5 xl:p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-amber-100/80 border border-white/15 transition-colors"
          title={t("common.cancel")}
          aria-label={t("common.cancel")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
