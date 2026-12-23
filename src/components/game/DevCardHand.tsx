import React, { useMemo, useState } from "react";
import { Shield, Route, Sprout, Gem, Crown, Layers, X } from "lucide-react";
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
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const getCanPlay = (type: DevCardType, info: { total: number; playableCount: number }) => {
    const isVp = type === "victory_point";
    const phaseOk =
      type === "knight"
        ? state.phase === "roll" || state.phase === "action"
        : state.phase === "action";
    return (
      !isVp &&
      isMyTurn &&
      !isSpecialBuild &&
      !me.devCardPlayedThisTurn &&
      phaseOk &&
      info.playableCount > 0
    );
  };

  if (cardsSummary.length === 0) {
    return (
      <div className="hidden xl:flex items-center px-2.5 py-2 rounded-xl bg-slate-950/35 border border-white/5 text-[10px] text-amber-100/35 italic whitespace-nowrap">
        {t("dev.empty")}
      </div>
    );
  }

  const totalCards = cardsSummary.reduce((sum, [, info]) => sum + info.total, 0);
  const anyPlayable = cardsSummary.some(([type, info]) => getCanPlay(type, info));

  return (
    <>
      {/* Mobile compact trigger button + popover sheet */}
      <div className="md:hidden relative flex-shrink-0">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          title={t("dev.title")}
          aria-label={t("dev.title")}
          className={`relative flex items-center justify-center gap-1 px-2 h-[38px] rounded-xl border text-xs font-bold transition-all ${
            anyPlayable
              ? "border-purple-400/70 bg-purple-600/35 text-purple-50 shadow-[0_0_12px_rgba(168,85,247,0.35)]"
              : "border-amber-200/20 bg-slate-900/75 text-amber-100/80"
          }`}
        >
          <Layers size={14} className={anyPlayable ? "text-purple-200" : "text-purple-300/70"} />
          <span className="font-mono text-[11px] font-black leading-none">{totalCards}</span>
          {anyPlayable && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-purple-400 border border-slate-950 animate-pulse" />
          )}
        </button>

        {mobileOpen && (
          <>
            <div
              className="fixed inset-0 z-[84] bg-slate-950/55"
              onClick={() => setMobileOpen(false)}
            />
            <div className="fixed inset-x-2 bottom-[118px] z-[85] max-h-[60dvh] overflow-y-auto slim-scroll bg-slate-950 border border-purple-400/35 rounded-3xl p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.85)] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/10">
                <div className="flex items-center gap-1.5">
                  <Layers size={14} className="text-purple-300" />
                  <span className="font-outfit font-black text-xs text-amber-100 uppercase tracking-wider">
                    {t("dev.title")} ({totalCards})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="p-1 rounded-lg text-amber-100/60 hover:text-amber-50 hover:bg-white/10"
                  aria-label={t("common.close")}
                >
                  <X size={15} />
                </button>
              </div>
              {cardsSummary.map(([type, info]) => {
                const isVp = type === "victory_point";
                const canPlay = getCanPlay(type, info);
                const disabledReason = !isVp && !canPlay
                  ? info.playableCount === 0
                    ? t("dev.boughtThisTurn")
                    : me.devCardPlayedThisTurn
                    ? t("dev.alreadyPlayed")
                    : null
                  : null;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={!canPlay}
                    onClick={() => {
                      if (!canPlay) return;
                      setMobileOpen(false);
                      onPlayDevCard(type);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border text-left transition-all ${
                      isVp
                        ? "border-amber-300/35 bg-amber-500/12 text-amber-100 cursor-default"
                        : canPlay
                        ? "border-purple-400/65 bg-purple-600/25 text-purple-50"
                        : "border-white/10 bg-slate-900/60 text-amber-100/50 opacity-70 cursor-not-allowed"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`p-2 rounded-xl flex-shrink-0 ${
                          isVp
                            ? "bg-amber-500/20 text-amber-300"
                            : canPlay
                            ? "bg-purple-500/30 text-purple-100"
                            : "bg-white/5 text-white/40"
                        }`}
                      >
                        {DEV_ICONS[type]}
                      </span>
                      <div className="min-w-0">
                        <div className="font-outfit font-bold text-xs flex items-center gap-1.5">
                          <span>{t(`dev.${type}`)}</span>
                          <span className="font-mono text-[11px] opacity-80">×{info.total}</span>
                        </div>
                        <p className="text-[10px] opacity-75 leading-snug mt-0.5">
                          {t(`dev.${type}.desc`)}
                        </p>
                        {disabledReason && (
                          <p className="text-[9px] text-amber-200/70 mt-0.5 font-semibold">
                            {disabledReason}
                          </p>
                        )}
                      </div>
                    </div>
                    {canPlay && (
                      <span className="px-2.5 py-1 rounded-xl bg-purple-500 text-white text-[10px] font-black uppercase tracking-wider flex-shrink-0">
                        {t("dev.play")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Desktop inline dev cards */}
      <div className="hidden md:flex items-center gap-1 xl:gap-1.5 flex-shrink-0">
        {cardsSummary.map(([type, info]) => {
          const isVp = type === "victory_point";
          const canPlay = getCanPlay(type, info);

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
    </>
  );
}
