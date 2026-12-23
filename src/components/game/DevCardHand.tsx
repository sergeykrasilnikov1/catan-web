import React, { useMemo } from "react";
import { Shield, Route, Sprout, Gem, Crown } from "lucide-react";
import { DevCardType, GameState } from "@/lib/types";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
  myPlayerId: string;
  onPlayDevCard: (type: DevCardType) => void;
}

const DEV_ICONS: Record<DevCardType, React.ReactNode> = {
  knight: <Shield size={13} />,
  road_building: <Route size={13} />,
  year_of_plenty: <Sprout size={13} />,
  monopoly: <Gem size={13} />,
  victory_point: <Crown size={13} />,
};

export function DevCardHand({ state, myPlayerId, onPlayDevCard }: Props) {
  const { t } = useI18n();
  const me = state.players.find((p) => p.id === myPlayerId);
  const devCards = Array.isArray(me?.devCards) ? me.devCards : null;
  const boughtThisTurn = me?.devCardsBoughtThisTurn;

  const cardsSummary = useMemo(() => {
    if (!devCards) return [];
    const boughtSet = new Set(boughtThisTurn ?? []);
    const counts = new Map<DevCardType, { total: number; playableCount: number }>();

    devCards.forEach((card, index) => {
      const prev = counts.get(card) ?? { total: 0, playableCount: 0 };
      prev.total += 1;
      if (!boughtSet.has(index)) {
        prev.playableCount += 1;
      }
      counts.set(card, prev);
    });

    return Array.from(counts.entries());
  }, [devCards, boughtThisTurn]);

  if (!me || !devCards) return null;

  const isMyTurn = state.currentPlayerId === myPlayerId;
  const isSpecialBuild = state.phase === "special_building";

  if (cardsSummary.length === 0) {
    return (
      <div className="hidden xl:flex items-center px-2.5 py-2 rounded-xl bg-slate-950/35 border border-white/5 text-[10px] text-amber-100/35 italic whitespace-nowrap">
        {t("dev.empty")}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 xl:gap-1.5 flex-shrink-0">
      {cardsSummary.map(([type, info]) => {
        const isVp = type === "victory_point";
        const phaseOk =
          type === "knight"
            ? state.phase === "roll" || state.phase === "action"
            : state.phase === "action";
        const canPlay =
          !isVp &&
          isMyTurn &&
          !isSpecialBuild &&
          !me.devCardPlayedThisTurn &&
          phaseOk &&
          info.playableCount > 0;

        let tooltip = `${t(`dev.${type}`)} — ${t(`dev.${type}.desc`)}`;
        if (!isVp && info.playableCount === 0) tooltip += ` (${t("dev.boughtThisTurn")})`;
        else if (!isVp && me.devCardPlayedThisTurn) tooltip += ` (${t("dev.alreadyPlayed")})`;

        return (
          <button
            key={type}
            type="button"
            disabled={!canPlay}
            onClick={() => canPlay && onPlayDevCard(type)}
            title={tooltip}
            className={`relative flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all whitespace-nowrap ${
              isVp
                ? "border-amber-300/35 bg-amber-500/15 text-amber-200 cursor-default"
                : canPlay
                ? "border-purple-400/65 bg-purple-600/30 hover:bg-purple-500/45 text-purple-50 shadow-[0_0_12px_rgba(168,85,247,0.28)] cursor-pointer"
                : "border-white/10 bg-slate-950/45 text-amber-100/40 opacity-60 cursor-not-allowed"
            }`}
          >
            <span className={isVp ? "text-amber-300" : canPlay ? "text-purple-200" : "text-white/40"}>
              {DEV_ICONS[type]}
            </span>
            <span className="font-outfit font-bold text-[11px] hidden 2xl:inline max-w-[92px] truncate">
              {t(`dev.${type}`)}
            </span>
            <span className="font-mono text-[10px] font-black opacity-85">
              ×{info.total}
            </span>
          </button>
        );
      })}
    </div>
  );
}
