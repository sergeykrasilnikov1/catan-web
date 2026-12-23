import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Building2,
  Minus,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import {
  GameAction,
  GameState,
  Player,
  RESOURCE_TYPES,
  ResourceInput,
  ResourceType,
  TradeOffer,
} from "@/lib/types";
import { getHarborRates } from "@/lib/game-logic/resources";
import { useI18n } from "@/i18n";
import { RESOURCE_COLORS, RESOURCE_ICONS } from "@/components/game/ResourceHand";

interface Props {
  state: GameState;
  myPlayerId: string;
  onDispatch: (action: GameAction) => void;
}

const EMPTY_COUNTS = (): Record<ResourceType, number> => ({
  wood: 0,
  brick: 0,
  wool: 0,
  wheat: 0,
  ore: 0,
});

function TradeSlot({
  res,
  count,
  onInc,
  onDec,
  disabled,
  isError,
  badge,
  label,
}: {
  res: ResourceType;
  count: number;
  onInc: () => void;
  onDec: () => void;
  disabled: boolean;
  isError?: boolean;
  badge?: string;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onInc}
      disabled={disabled}
      title={label}
      className={`relative flex-1 flex flex-col items-center justify-center py-2 sm:py-2.5 px-0.5 sm:px-1 rounded-xl border transition-all select-none min-w-0 ${
        count > 0
          ? isError
            ? "bg-red-500/25 border-red-400/70"
            : `${RESOURCE_COLORS[res]} ring-1 ring-amber-300/60`
          : "bg-slate-950/50 border-white/10 hover:border-amber-200/35 hover:bg-slate-900/80 disabled:opacity-30 disabled:cursor-not-allowed"
      }`}
    >
      {badge && (
        <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-px rounded bg-sky-600 text-[9px] font-black text-white leading-none shadow whitespace-nowrap">
          {badge}
        </span>
      )}
      <div className="scale-[0.76] sm:scale-[0.82]">{RESOURCE_ICONS[res]}</div>
      <span className="text-[8.5px] sm:text-[9px] font-bold text-amber-100/75 leading-none mt-1 truncate max-w-full">
        {label}
      </span>

      {count > 0 && (
        <>
          <span
            className={`absolute top-0.5 left-1 text-[11px] font-mono font-black leading-tight ${
              isError ? "text-red-300" : "text-white"
            }`}
          >
            {count}
          </span>
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onDec();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onDec();
              }
            }}
            className="absolute top-0 right-0 p-1 hover:bg-white/20 rounded-bl-lg rounded-tr-xl transition-colors cursor-pointer"
          >
            <Minus size={10} className="text-white" strokeWidth={3} />
          </span>
        </>
      )}
    </button>
  );
}

function IncomingOfferCard({
  offer,
  myId,
  me,
  players,
  onDispatch,
}: {
  offer: TradeOffer;
  myId: string;
  me: Player;
  players: GameState["players"];
  onDispatch: (a: GameAction) => void;
}) {
  const { t } = useI18n();
  const isMyOffer = offer.fromPlayerId === myId;
  const offeror = players.find((p) => p.id === offer.fromPlayerId);
  const offerorName = offeror?.name ?? "?";
  const declinedCount = offer.rejectedByPlayerIds?.length ?? 0;
  const eligibleOpponents = players.filter(
    (p) => p.id !== offer.fromPlayerId && p.isConnected !== false
  ).length;
  const canAffordRequest = RESOURCE_TYPES.every(
    (r) => (me.resources[r] || 0) >= (offer.request[r] || 0)
  );

  const renderBundle = (bundle: ResourceInput) =>
    (Object.entries(bundle) as [ResourceType, number][])
      .filter(([, v]) => (v || 0) > 0)
      .map(([res, amt]) => (
        <span
          key={res}
          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg border text-[11px] font-mono font-bold ${RESOURCE_COLORS[res]}`}
        >
          <span className="scale-[0.65] -mx-1">{RESOURCE_ICONS[res]}</span>
          {amt}
        </span>
      ));

  return (
    <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black text-amber-200 uppercase tracking-wider truncate">
          {isMyOffer
            ? t("trade.waitingResponse")
            : t("trade.offerFrom", { name: offerorName })}
        </span>
        {isMyOffer ? (
          <button
            type="button"
            onClick={() => onDispatch({ type: "CANCEL_TRADE" })}
            className="inline-flex items-center gap-0.5 text-[10px] text-amber-100/60 hover:text-white uppercase font-black"
          >
            <X size={11} /> {t("trade.cancelOffer")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDispatch({ type: "REJECT_TRADE", offerId: offer.id })}
            className="inline-flex items-center gap-0.5 text-[10px] text-red-300 hover:text-red-200 uppercase font-black"
          >
            <X size={11} /> {t("trade.decline")}
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex gap-1 flex-wrap">{renderBundle(offer.offer)}</div>
        <ArrowLeftRight size={13} className="text-amber-200/60 flex-shrink-0" />
        <div className="flex gap-1 flex-wrap">{renderBundle(offer.request)}</div>
      </div>

      {isMyOffer && declinedCount > 0 && (
        <span className="text-[10px] font-bold text-red-200/85">
          {t("trade.declinedCount", {
            n: declinedCount,
            total: Math.max(declinedCount, eligibleOpponents),
          })}
        </span>
      )}

      {!isMyOffer && (
        <>
          {!canAffordRequest && (
            <span className="text-[10px] text-amber-200/75 leading-snug">
              {t("trade.cannotAfford")}
            </span>
          )}
          <div className="grid grid-cols-2 gap-2 mt-0.5">
            <button
              type="button"
              disabled={!canAffordRequest}
              title={!canAffordRequest ? t("trade.cannotAfford") : undefined}
              onClick={() => onDispatch({ type: "ACCEPT_TRADE", offerId: offer.id })}
              className={`py-1.5 rounded-xl font-black text-[11px] uppercase tracking-wider transition-colors ${
                canAffordRequest
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                  : "bg-white/10 text-white/30 cursor-not-allowed border border-white/10"
              }`}
            >
              {t("trade.accept")}
            </button>
            <button
              type="button"
              onClick={() => onDispatch({ type: "REJECT_TRADE", offerId: offer.id })}
              className="py-1.5 bg-red-600/30 hover:bg-red-600/50 border border-red-400/30 rounded-xl font-black text-[11px] text-red-100 uppercase tracking-wider transition-colors"
            >
              {t("trade.decline")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function TradePanel({ state, myPlayerId, onDispatch }: Props) {
  const { t } = useI18n();
  const isMyTurn = state.currentPlayerId === myPlayerId && state.phase === "action";
  const [open, setOpen] = useState(false);
  const [giveCounts, setGiveCounts] = useState(EMPTY_COUNTS);
  const [getCounts, setGetCounts] = useState(EMPTY_COUNTS);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const offer = state.pendingTradeOffer;
  const myDeclined = Boolean(
    offer &&
      offer.fromPlayerId !== myPlayerId &&
      offer.rejectedByPlayerIds?.includes(myPlayerId)
  );
  const visiblePendingOffer = offer && !myDeclined ? offer : null;
  const lastOpenedOfferIdRef = useRef<string | null>(null);
  const wasDeclinedRef = useRef(false);

  // Auto-open when another player sends a new trade offer; auto-close immediately once viewer declines it
  useEffect(() => {
    if (!offer) {
      lastOpenedOfferIdRef.current = null;
      wasDeclinedRef.current = false;
      return;
    }

    if (offer.fromPlayerId === myPlayerId) {
      wasDeclinedRef.current = false;
      return;
    }

    if (myDeclined) {
      if (!wasDeclinedRef.current) {
        wasDeclinedRef.current = true;
        setOpen(false);
      }
      return;
    }

    wasDeclinedRef.current = false;
    if (lastOpenedOfferIdRef.current !== offer.id) {
      lastOpenedOfferIdRef.current = offer.id;
      setOpen(true);
    }
  }, [offer, myDeclined, myPlayerId]);

  const me = state.players.find((p) => p.id === myPlayerId);
  if (!me) return null;

  const rates = getHarborRates(myPlayerId, state.vertices);

  const handleClear = () => {
    setGiveCounts(EMPTY_COUNTS());
    setGetCounts(EMPTY_COUNTS());
  };

  const incGive = (res: ResourceType) =>
    setGiveCounts((p) => ({ ...p, [res]: (p[res] || 0) + 1 }));
  const decGive = (res: ResourceType) =>
    setGiveCounts((p) => ({ ...p, [res]: Math.max(0, (p[res] || 0) - 1) }));
  const incGet = (res: ResourceType) =>
    setGetCounts((p) => ({ ...p, [res]: (p[res] || 0) + 1 }));
  const decGet = (res: ResourceType) =>
    setGetCounts((p) => ({ ...p, [res]: Math.max(0, (p[res] || 0) - 1) }));

  // Auto-validate exact harbor rates for Bank Trade
  let bankEffectiveOffers = 0;
  let bankExactMultiples = true;
  let canAffordGive = true;
  for (const res of RESOURCE_TYPES) {
    const amt = giveCounts[res];
    if (amt > 0) {
      if ((me.resources[res] || 0) < amt) canAffordGive = false;
      const rate = rates[res] || 4;
      if (amt % rate === 0) {
        bankEffectiveOffers += amt / rate;
      } else {
        bankExactMultiples = false;
      }
    }
  }
  const totalGetAmt = RESOURCE_TYPES.reduce((s, r) => s + (getCounts[r] || 0), 0);
  const bankHasRequested = RESOURCE_TYPES.every(
    (r) => (state.bank[r] ?? 0) >= (getCounts[r] || 0)
  );
  const hasGive = RESOURCE_TYPES.some((r) => giveCounts[r] > 0);
  const hasGet = RESOURCE_TYPES.some((r) => getCounts[r] > 0);
  const hasAnySelection = hasGive || hasGet;

  const bankTradeValid =
    isMyTurn &&
    canAffordGive &&
    bankExactMultiples &&
    bankHasRequested &&
    totalGetAmt > 0 &&
    bankEffectiveOffers === totalGetAmt;
  const playerTradeValid = isMyTurn && canAffordGive && hasGive && hasGet;
  const canOfferToPlayers = state.players.some((p) => p.id !== myPlayerId);
  const hasAnyPendingOffer = Boolean(offer);
  const hasVisiblePendingOffer = Boolean(visiblePendingOffer);

  const handleBankTrade = () => {
    if (!bankTradeValid) return;
    onDispatch({ type: "BANK_TRADE", offer: giveCounts, request: getCounts });
    handleClear();
  };

  const handleOfferTrade = () => {
    if (!playerTradeValid || !canOfferToPlayers || hasAnyPendingOffer) return;
    onDispatch({ type: "OFFER_TRADE", offer: giveCounts, request: getCounts });
    handleClear();
  };

  const triggerText = visiblePendingOffer
    ? visiblePendingOffer.fromPlayerId === myPlayerId
      ? t("trade.offerSent")
      : t("trade.incoming")
    : t("trade.button");

  return (
    <div className="relative flex-shrink-0" ref={popupRef}>
      {/* Trigger Pill */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`relative flex flex-col items-center justify-center gap-0.5 px-1.5 md:px-2 xl:px-3 py-1 md:py-1.5 min-w-[40px] md:min-w-[48px] xl:min-w-[60px] h-[42px] md:h-[46px] xl:h-[50px] rounded-xl font-outfit font-bold transition-all border ${
          open
            ? "bg-sky-500/25 border-sky-400 text-sky-100 shadow-lg"
            : hasVisiblePendingOffer
            ? "bg-amber-500/20 border-amber-400 text-amber-200 animate-pulse"
            : "bg-slate-900/75 border-amber-200/25 text-amber-100/85 hover:border-amber-300/55 hover:text-amber-50"
        }`}
      >
        <RefreshCw size={14} />
        <span className="text-[7.5px] md:text-[8px] xl:text-[9px] uppercase tracking-tight md:tracking-wider leading-none whitespace-nowrap">
          {triggerText}
        </span>
        {hasVisiblePendingOffer && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full border border-slate-950" />
        )}
      </button>

      {/* Popover Panel (fixed so parent containers never clip it) */}
      {open && (
        <div
          className="fixed inset-x-2 bottom-[118px] sm:inset-x-auto sm:left-3 sm:bottom-[84px] z-[85] sm:w-[380px] max-h-[68dvh] overflow-y-auto slim-scroll bg-slate-950 border border-amber-200/35 rounded-3xl p-3.5 sm:p-4 flex flex-col gap-3 shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-outfit font-black text-xs text-amber-200 uppercase tracking-wider">
              {t("trade.title")}
            </span>
            <div className="flex items-center gap-2">
              {hasAnySelection && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-0.5 text-[10px] text-amber-100/55 hover:text-amber-100 uppercase font-bold"
                >
                  <X size={11} /> {t("trade.clear")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-amber-100/50 hover:text-amber-100 hover:bg-white/10"
                aria-label={t("common.close")}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {visiblePendingOffer && (
            <IncomingOfferCard
              offer={visiblePendingOffer}
              myId={myPlayerId}
              me={me}
              players={state.players}
              onDispatch={onDispatch}
            />
          )}

          {/* Give Row */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] uppercase font-black text-amber-200/65 tracking-wider">
                {t("trade.give")}
              </span>
              {hasGive && !bankExactMultiples && (
                <span className="text-[9px] text-amber-300/80">
                  {t("trade.bankNeedMore")}
                </span>
              )}
            </div>
            <div className="flex gap-1.5 pt-1">
              {RESOURCE_TYPES.map((res) => (
                <TradeSlot
                  key={res}
                  res={res}
                  count={giveCounts[res]}
                  onInc={() => incGive(res)}
                  onDec={() => decGive(res)}
                  disabled={!isMyTurn}
                  isError={giveCounts[res] > (me.resources[res] || 0)}
                  badge={`${rates[res] ?? 4}:1`}
                  label={t(`res.${res}`)}
                />
              ))}
            </div>
          </div>

          {/* Get Row */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] uppercase font-black text-emerald-300/75 tracking-wider px-0.5">
              {t("trade.get")}
            </span>
            <div className="flex gap-1.5">
              {RESOURCE_TYPES.map((res) => (
                <TradeSlot
                  key={res}
                  res={res}
                  count={getCounts[res]}
                  onInc={() => incGet(res)}
                  onDec={() => decGet(res)}
                  disabled={!isMyTurn}
                  isError={getCounts[res] > (state.bank[res] ?? 0)}
                  label={t(`res.${res}`)}
                />
              ))}
            </div>
          </div>

          {/* Contextual Hint */}
          <p className="text-[10px] text-center leading-snug text-amber-100/55">
            {isMyTurn
              ? t("trade.hintActive")
              : state.phase === "special_building"
              ? t("trade.hintSpecial")
              : t("trade.hintNotTurn")}
          </p>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleBankTrade}
              disabled={!bankTradeValid}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-outfit font-black text-xs uppercase tracking-wider transition-all ${
                bankTradeValid
                  ? "bg-sky-600 hover:bg-sky-500 text-white shadow-lg"
                  : "bg-white/5 text-white/25 cursor-not-allowed border border-white/5"
              }`}
            >
              <Building2 size={14} />
              {t("trade.bankBtn")}
            </button>
            <button
              type="button"
              onClick={handleOfferTrade}
              disabled={!playerTradeValid || !canOfferToPlayers || hasAnyPendingOffer}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-outfit font-black text-xs uppercase tracking-wider transition-all ${
                playerTradeValid && canOfferToPlayers && !hasAnyPendingOffer
                  ? "gold-btn"
                  : "bg-white/5 text-white/25 cursor-not-allowed border border-white/5"
              }`}
            >
              <Users size={14} />
              {t("trade.playerBtn")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
