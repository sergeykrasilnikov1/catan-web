import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  Package,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import { GameAction, GameState } from "@/lib/types";
import { getPlayerResourceCount } from "@/lib/sanitize";
import { useI18n } from "@/i18n";
import { PlayerScoreboard } from "@/components/game/PlayerScoreboard";
import { BankDisplay } from "@/components/game/BankDisplay";
import { GameLog } from "@/components/game/GameLog";
import { DebugControls } from "@/components/game/DebugControls";
import type { ConnectionStatus } from "@/lib/multiplayer/protocol";

interface StripProps {
  state: GameState;
  myPlayerId: string;
  activeBotId?: string | null;
  onOpenDrawer: () => void;
}

export function MobilePlayerStrip({
  state,
  myPlayerId,
  activeBotId,
  onOpenDrawer,
}: StripProps) {
  const { t } = useI18n();

  return (
    <div
      className="md:hidden flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 flex-shrink-0"
      role="region"
      aria-label={t("hud.players")}
    >
      {state.players.map((p) => {
        const isMe = p.id === myPlayerId;
        const isSpecialBuilder =
          state.phase === "special_building" &&
          state.specialBuildPhaseActive &&
          state.specialBuildOrder[state.specialBuildIndex] === p.id;
        const isCurrent =
          state.phase !== "special_building" && state.currentPlayerId === p.id;
        const isBotThinking = activeBotId === p.id;
        const needsDiscard =
          state.phase === "discard" && state.pendingDiscarders.includes(p.id);
        const isOffline = !p.isConnected && !p.isBot;

        const resCount = getPlayerResourceCount(p);
        const hiddenVpCards = isMe
          ? p.devCards.filter((c) => c === "victory_point").length
          : 0;
        const vp =
          p.settlementsBuilt +
          p.citiesBuilt * 2 +
          (p.hasLongestRoad ? 2 : 0) +
          (p.hasLargestArmy ? 2 : 0) +
          hiddenVpCards;

        return (
          <button
            key={p.id}
            type="button"
            onClick={onOpenDrawer}
            className={`flex-shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-bold transition-all active:scale-95 ${
              isSpecialBuilder
                ? "border-amber-400/80 bg-amber-500/20 text-amber-50"
                : isCurrent
                ? "border-emerald-400/80 bg-emerald-500/18 text-emerald-50 shadow-[0_0_10px_rgba(16,185,129,0.22)]"
                : needsDiscard
                ? "border-red-400/70 bg-red-500/18 text-red-100"
                : "border-amber-200/15 bg-slate-950/65 text-amber-100/85"
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full flex-shrink-0 border border-white/40"
              style={{ backgroundColor: p.color }}
            />
            <span className="max-w-[66px] truncate leading-none font-outfit">
              {p.name}
            </span>
            {isBotThinking ? (
              <Loader2 size={10} className="text-indigo-300 animate-spin flex-shrink-0" />
            ) : p.isBot ? (
              <Bot size={10} className="text-indigo-300 flex-shrink-0" />
            ) : isOffline ? (
              <WifiOff size={10} className="text-red-300 flex-shrink-0" />
            ) : null}
            <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-black text-amber-300 leading-none">
              <Crown size={9} />
              {vp}
            </span>
            <span
              className={`inline-flex items-center gap-0.5 font-mono text-[10px] font-bold leading-none ${
                resCount > 7 ? "text-red-300" : "text-sky-200/90"
              }`}
            >
              <Package size={9} />
              {resCount}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  state: GameState;
  myPlayerId: string;
  activeBotId?: string | null;
  gameMode: "solo" | "hotseat" | "online";
  roomCode?: string | null;
  connectionStatus?: ConnectionStatus;
  onDispatch: (action: GameAction) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function MobileInfoDrawer({
  isOpen,
  onClose,
  state,
  myPlayerId,
  activeBotId,
  gameMode,
  roomCode,
  connectionStatus = "idle",
  onDispatch,
}: DrawerProps) {
  const { t } = useI18n();
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  useEffect(() => {
    if (!copiedTarget) return;
    const timer = window.setTimeout(() => setCopiedTarget(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedTarget]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const inviteUrl = (() => {
    if (!roomCode) return "";
    const isBroadcast =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("transport") === "broadcast";
    const query = isBroadcast
      ? `?room=${roomCode}&transport=broadcast`
      : `?room=${roomCode}`;
    if (typeof window === "undefined") return query;
    return `${window.location.origin}${window.location.pathname}${query}`;
  })();

  const handleCopyCode = async () => {
    if (!roomCode) return;
    const ok = await copyText(roomCode);
    if (ok) setCopiedTarget("code");
  };

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    const ok = await copyText(inviteUrl);
    if (ok) setCopiedTarget("link");
  };

  const statusTone =
    connectionStatus === "connected"
      ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
      : connectionStatus === "connecting" || connectionStatus === "reconnecting"
      ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
      : "bg-red-500/15 border-red-400/35 text-red-300";

  return (
    <div
      className="md:hidden fixed inset-0 z-[92] flex"
      role="dialog"
      aria-modal="true"
      aria-label={t("hud.playersAndLog")}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Slide-over Sheet */}
      <div className="relative z-10 w-[min(92vw,340px)] h-full bg-slate-950/95 backdrop-blur-xl border-r border-amber-200/25 shadow-[0_0_50px_rgba(0,0,0,0.85)] flex flex-col pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Header */}
        <div className="px-3.5 pb-2.5 border-b border-amber-200/15 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users size={16} className="text-amber-300 flex-shrink-0" />
            <h2 className="font-outfit font-black text-sm text-amber-50 truncate">
              {t("hud.playersAndLog")}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-300/25 text-[10px] font-bold text-amber-200 whitespace-nowrap">
              <Trophy size={10} />
              {t("common.vpTarget", { n: state.settings.victoryPoints })}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/12 text-amber-100/75 hover:text-amber-50 border border-white/10"
              aria-label={t("common.close")}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 flex flex-col gap-2 p-3 overflow-y-auto slim-scroll">
          {/* Online Room Code & Invite Link Bar */}
          {gameMode === "online" && roomCode && (
            <div className="rounded-2xl bg-slate-900/80 border border-amber-300/30 p-2.5 flex flex-col gap-2 flex-shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-200/65">
                  {t("lobby.online.roomCode")}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${statusTone}`}
                >
                  {connectionStatus === "connected" ? (
                    <Wifi size={10} />
                  ) : connectionStatus === "connecting" ||
                    connectionStatus === "reconnecting" ? (
                    <Loader2 size={10} className="animate-spin" />
                  ) : (
                    <WifiOff size={10} />
                  )}
                  {t(`lobby.online.status.${connectionStatus}`)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-mono font-black text-xl tracking-[0.2em] text-amber-300 select-all leading-none">
                  {roomCode}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-amber-200/20 text-[11px] font-bold text-amber-50"
                  >
                    {copiedTarget === "code" ? (
                      <Check size={12} className="text-emerald-300" />
                    ) : (
                      <Copy size={12} />
                    )}
                    <span>
                      {copiedTarget === "code"
                        ? t("lobby.online.copied")
                        : t("lobby.online.copyCode")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-[11px] font-bold text-sky-100"
                  >
                    {copiedTarget === "link" ? (
                      <Check size={12} className="text-emerald-300" />
                    ) : (
                      <Link2 size={12} />
                    )}
                    <span>
                      {copiedTarget === "link"
                        ? t("lobby.online.copied")
                        : t("lobby.online.copyLink")}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex-shrink-0">
            <PlayerScoreboard
              state={state}
              myPlayerId={myPlayerId}
              activeBotId={activeBotId}
            />
          </div>

          <div className="flex-shrink-0">
            <BankDisplay state={state} />
          </div>

          <div className="flex-1 min-h-[180px] flex flex-col">
            <GameLog log={state.log} players={state.players} />
          </div>

          {import.meta.env.DEV && gameMode !== "online" && (
            <div className="flex-shrink-0">
              {showDebug && (
                <div className="mb-1.5">
                  <DebugControls state={state} onDispatch={onDispatch} />
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowDebug((v) => !v)}
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] uppercase tracking-widest font-bold text-amber-100/40 hover:text-amber-100/80 hover:bg-white/5 transition-colors"
              >
                <Wrench size={11} />
                {t("debug.toggle")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
