import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  Check,
  Copy,
  Crown,
  Gauge,
  Globe,
  Link2,
  Loader2,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  Send,
  Trash2,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";
import { PLAYER_COLORS } from "@/lib/types";
import {
  MAX_CHAT_TEXT_LENGTH,
  MAX_PLAYER_NAME_LENGTH,
  type OnlineLobbyState,
} from "@/lib/multiplayer/protocol";
import { useGameStore, type BotDifficulty } from "@/store/gameStore";
import { useI18n } from "@/i18n";
import { localizeOnlineMessage } from "@/i18n/localizeOnline";

interface Props {
  lobby: OnlineLobbyState;
}

const VP_OPTIONS = [8, 10, 12] as const;
const DIFF_OPTIONS: BotDifficulty[] = ["easy", "normal", "hard"];
const SPEED_OPTIONS = [
  { key: "fast" as const, ms: 300 },
  { key: "normal" as const, ms: 650 },
  { key: "slow" as const, ms: 1150 },
];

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

export function OnlineRoomPanel({ lobby }: Props) {
  const { t, lang } = useI18n();
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const onlineRole = useGameStore((s) => s.onlineRole);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const updateOnlineProfile = useGameStore((s) => s.updateOnlineProfile);
  const addOnlineBot = useGameStore((s) => s.addOnlineBot);
  const removeOnlineBot = useGameStore((s) => s.removeOnlineBot);
  const updateOnlineSettings = useGameStore((s) => s.updateOnlineSettings);
  const startOnlineGame = useGameStore((s) => s.startOnlineGame);
  const sendChatMessage = useGameStore((s) => s.sendChatMessage);
  const markChatRead = useGameStore((s) => s.markChatRead);
  const leaveOnlineRoom = useGameStore((s) => s.leaveOnlineRoom);

  const isHost = onlineRole === "host";
  const me = lobby.players.find((p) => p.id === localPlayerId);
  const hasBot = lobby.players.some((p) => p.isBot);
  const canStart = isHost && lobby.players.length >= 2;
  const canAddBot = isHost && lobby.players.length < 6;

  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [botDiff, setBotDiff] = useState<BotDifficulty>("normal");
  const [nameDraft, setNameDraft] = useState(me?.name ?? "");
  const [nameFocused, setNameFocused] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!nameFocused && me?.name) {
      setNameDraft(me.name);
    }
  }, [me?.name, nameFocused]);

  useEffect(() => {
    markChatRead();
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages.length, markChatRead]);

  useEffect(() => {
    if (!copiedTarget) return;
    const timer = window.setTimeout(() => setCopiedTarget(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedTarget]);

  const inviteUrl = (() => {
    const query =
      lobby.transportKind === "broadcast"
        ? `?room=${lobby.roomCode}&transport=broadcast`
        : `?room=${lobby.roomCode}`;
    if (typeof window === "undefined") return query;
    return `${window.location.origin}${window.location.pathname}${query}`;
  })();

  const handleCopyCode = async () => {
    const ok = await copyText(lobby.roomCode);
    if (ok) setCopiedTarget("code");
  };

  const handleCopyLink = async () => {
    const ok = await copyText(inviteUrl);
    if (ok) setCopiedTarget("link");
  };

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === me?.name) {
      setNameDraft(me?.name ?? "");
      return;
    }
    updateOnlineProfile({ name: trimmed });
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    sendChatMessage(text);
    setChatDraft("");
  };

  const usedColorsByOthers = new Set(
    lobby.players.filter((p) => p.id !== localPlayerId).map((p) => p.color)
  );

  const statusTone =
    connectionStatus === "connected"
      ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
      : connectionStatus === "connecting" || connectionStatus === "reconnecting"
      ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
      : "bg-red-500/15 border-red-400/35 text-red-300";

  return (
    <div className="flex flex-col gap-2.5 flex-1 min-h-0">
      {/* Room Code Header Card */}
      <div className="rounded-2xl bg-slate-950/65 border border-amber-300/25 p-3 flex flex-col gap-2 flex-shrink-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-200/60">
              {t("lobby.online.roomCode")}
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[9px] font-bold text-amber-100/70 whitespace-nowrap">
              <Globe size={9} />
              {lobby.transportKind === "broadcast"
                ? t("lobby.online.transportBroadcast")
                : t("lobby.online.transportPeer")}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap flex-shrink-0 ${statusTone}`}
          >
            {connectionStatus === "connected" ? (
              <Wifi size={10} />
            ) : connectionStatus === "connecting" || connectionStatus === "reconnecting" ? (
              <Loader2 size={10} className="animate-spin" />
            ) : (
              <WifiOff size={10} />
            )}
            {t(`lobby.online.status.${connectionStatus}`)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-mono font-black text-2xl tracking-[0.22em] text-amber-300 select-all leading-none">
            {lobby.roomCode}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-amber-200/20 text-[11px] font-bold text-amber-50 transition-colors"
              title={t("lobby.online.copyCode")}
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
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-[11px] font-bold text-sky-100 transition-colors"
              title={t("lobby.online.copyLink")}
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

      {/* Host Settings: VP Target + Bot Speed (when bots present) */}
      <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
        <div className="flex-1 min-w-[140px]">
          <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 mb-1 flex items-center gap-1">
            <Trophy size={10} /> {t("lobby.victoryPoints")}
          </label>
          {isHost ? (
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-950/60 border border-amber-200/15">
              {VP_OPTIONS.map((vp) => (
                <button
                  key={vp}
                  type="button"
                  onClick={() => updateOnlineSettings({ victoryPoints: vp })}
                  className={`py-1 rounded-lg font-outfit font-black text-xs transition-all ${
                    lobby.settings.victoryPoints === vp
                      ? "bg-amber-400/90 text-slate-950 shadow"
                      : "text-amber-100/65 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  {vp}
                </button>
              ))}
            </div>
          ) : (
            <div className="py-1.5 px-3 rounded-xl bg-slate-950/50 border border-white/10 text-xs font-bold text-amber-200 text-center">
              {t("lobby.vpOption", { n: lobby.settings.victoryPoints })}
            </div>
          )}
        </div>

        {hasBot && isHost && (
          <div className="flex-1 min-w-[165px]">
            <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 mb-1 flex items-center gap-1">
              <Gauge size={10} /> {t("lobby.botSpeed")}
            </label>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-950/60 border border-amber-200/15">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => updateOnlineSettings({ botSpeedMs: opt.ms })}
                  className={`py-1 px-1 rounded-lg font-bold text-[10px] transition-all whitespace-nowrap ${
                    (lobby.settings.botSpeedMs ?? 650) === opt.ms
                      ? "bg-sky-500/80 text-white shadow"
                      : "text-amber-100/60 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  {t(`lobby.speed.${opt.key}`)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {lobby.players.length >= 5 && (
        <div className="text-[10px] text-amber-200/85 bg-amber-500/10 border border-amber-300/25 rounded-xl px-2.5 py-1.5 flex items-start gap-1.5 flex-shrink-0">
          <Crown size={12} className="text-amber-300 flex-shrink-0 mt-0.5" />
          <span>{t("lobby.specialBuildNote")}</span>
        </div>
      )}

      {/* Player Roster */}
      <div className="flex flex-col gap-1.5 min-h-0 flex-1">
        <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-200/60">
            {t("lobby.playerList")} ({lobby.players.length}/6)
          </span>
          {isHost && (
            <div className="flex items-center gap-1">
              <select
                value={botDiff}
                onChange={(e) => setBotDiff(e.target.value as BotDifficulty)}
                disabled={!canAddBot}
                aria-label={t("lobby.difficulty")}
                className="bg-slate-950/75 text-indigo-100 border border-indigo-400/30 rounded-lg px-1.5 py-0.5 text-[10px] font-bold focus:outline-none disabled:opacity-40"
              >
                {DIFF_OPTIONS.map((d) => (
                  <option key={d} value={d} className="bg-slate-900 text-amber-50">
                    {t(`lobby.diff.${d}`)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => addOnlineBot(botDiff)}
                disabled={!canAddBot}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 disabled:opacity-35 disabled:cursor-not-allowed border border-indigo-400/35 text-[10px] font-bold text-indigo-100 transition-colors whitespace-nowrap"
              >
                <Plus size={11} />
                {t("lobby.online.addBot")}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 overflow-y-auto slim-scroll pr-1 min-h-0 flex-1">
          {lobby.players.map((p) => {
            const isMe = p.id === localPlayerId;
            return (
              <div
                key={p.id}
                className={`relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-colors ${
                  isMe
                    ? "bg-amber-500/10 border-amber-300/35"
                    : "bg-slate-950/55 border-amber-200/15"
                }`}
              >
                {/* Color swatch */}
                {isMe ? (
                  <button
                    type="button"
                    onClick={() => setColorPickerOpen((v) => !v)}
                    className="w-5 h-5 rounded-full border-2 border-amber-50/60 flex-shrink-0 shadow hover:scale-110 transition-transform"
                    style={{ backgroundColor: p.color }}
                    title={t("lobby.changeColor")}
                    aria-label={t("lobby.changeColor")}
                  />
                ) : (
                  <span
                    className="w-5 h-5 rounded-full border border-white/30 flex-shrink-0 shadow"
                    style={{ backgroundColor: p.color }}
                  />
                )}

                {/* Name */}
                {isMe ? (
                  <div className="flex-1 min-w-0 flex items-center gap-1">
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onFocus={() => setNameFocused(true)}
                      onBlur={() => {
                        setNameFocused(false);
                        commitName();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                        }
                      }}
                      maxLength={MAX_PLAYER_NAME_LENGTH}
                      placeholder={t("lobby.playerNamePlaceholder")}
                      className="flex-1 min-w-0 bg-transparent text-base sm:text-xs font-bold text-amber-50 placeholder-amber-100/30 focus:outline-none border-b border-transparent focus:border-amber-300/50"
                    />
                    {nameDraft.trim() && nameDraft.trim() !== p.name && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={commitName}
                        className="p-0.5 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                        title={t("lobby.online.saveName")}
                        aria-label={t("lobby.online.saveName")}
                      >
                        <Check size={11} />
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="flex-1 min-w-0 text-xs font-bold text-amber-50 truncate">
                    {p.name}
                  </span>
                )}

                {/* Badges */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {isMe && (
                    <span className="text-[8px] font-black uppercase px-1 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-300/30">
                      {t("common.you")}
                    </span>
                  )}
                  {p.isHost && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-300/35"
                      title={t("lobby.online.hostBadge")}
                    >
                      <Crown size={9} />
                      {t("lobby.online.hostBadge")}
                    </span>
                  )}
                  {p.isBot ? (
                    <>
                      <span className="inline-flex items-center gap-0.5 text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/25">
                        <Bot size={9} />
                        {p.botDifficulty ? t(`lobby.diff.${p.botDifficulty}`) : t("common.bot")}
                      </span>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => removeOnlineBot(p.id)}
                          className="p-1 rounded-lg text-red-300/70 hover:text-red-200 hover:bg-red-500/20 transition-colors"
                          title={t("lobby.online.removeBot")}
                          aria-label={t("lobby.online.removeBot")}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span
                        className={`w-2 h-2 rounded-full flex-shrink-0 ${
                          p.isConnected ? "bg-emerald-400" : "bg-red-400"
                        }`}
                        title={
                          p.isConnected
                            ? t("lobby.online.online")
                            : t("lobby.online.offline")
                        }
                      />
                      {!p.isHost && (
                        <span
                          className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${
                            p.isReady
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                              : "bg-white/5 text-amber-100/45 border-white/10"
                          }`}
                        >
                          {p.isReady
                            ? t("lobby.online.ready")
                            : t("lobby.online.notReady")}
                        </span>
                      )}
                    </>
                  )}
                </div>

                {/* Color Picker Popover for Self */}
                {isMe && colorPickerOpen && (
                  <div className="absolute left-2 top-9 z-30 flex items-center gap-1.5 p-2 rounded-xl bg-slate-950/95 backdrop-blur-xl border border-amber-200/35 shadow-2xl">
                    {PLAYER_COLORS.map((c) => {
                      const isSelected = p.color === c.hex;
                      const isTaken = usedColorsByOthers.has(c.hex);
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          disabled={isTaken}
                          onClick={() => {
                            updateOnlineProfile({ color: c.hex });
                            setColorPickerOpen(false);
                          }}
                          title={
                            isTaken
                              ? t("lobby.online.colorTaken")
                              : t(`color.${c.name}` as Parameters<typeof t>[0])
                          }
                          className={`w-5 h-5 rounded-full border-2 transition-transform ${
                            isSelected
                              ? "border-amber-200 scale-110"
                              : isTaken
                              ? "border-white/10 opacity-25 cursor-not-allowed"
                              : "border-white/25 hover:scale-110"
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Lobby Chat */}
      <div className="rounded-2xl bg-slate-950/60 border border-amber-200/15 flex flex-col h-[126px] flex-shrink-0 overflow-hidden">
        <div className="px-2.5 py-1 border-b border-amber-200/10 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-200/60 flex-shrink-0">
          <MessageSquare size={10} />
          {t("lobby.online.lobbyChat")}
        </div>
        <div
          ref={chatScrollRef}
          className="flex-1 min-h-0 overflow-y-auto slim-scroll px-2.5 py-1.5 flex flex-col gap-1 text-[11px]"
        >
          {chatMessages.length === 0 ? (
            <span className="text-amber-100/30 italic text-[10px]">
              {t("chat.empty")}
            </span>
          ) : (
            chatMessages.map((msg) =>
              msg.isSystem ? (
                <div key={msg.id} className="text-[10px] italic text-amber-200/50">
                  {localizeOnlineMessage(msg.text, lang, t)}
                </div>
              ) : (
                <div key={msg.id} className="break-words leading-snug">
                  <span
                    className="font-bold mr-1"
                    style={{ color: msg.playerColor }}
                  >
                    {msg.playerName}:
                  </span>
                  <span className="text-amber-50/85">{msg.text}</span>
                </div>
              )
            )
          )}
        </div>
        <form
          onSubmit={handleChatSubmit}
          className="p-1.5 border-t border-amber-200/10 flex items-center gap-1 flex-shrink-0"
        >
          <input
            type="text"
            value={chatDraft}
            onChange={(e) => setChatDraft(e.target.value)}
            maxLength={MAX_CHAT_TEXT_LENGTH}
            placeholder={t("chat.placeholder")}
            className="flex-1 min-w-0 bg-slate-900/80 border border-white/10 focus:border-amber-300/50 rounded-lg px-2 py-1.5 sm:py-1 text-base sm:text-[11px] text-amber-50 placeholder-amber-100/30 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!chatDraft.trim()}
            className="p-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:bg-white/10 disabled:text-white/25 text-slate-950 transition-colors"
            title={t("chat.send")}
            aria-label={t("chat.send")}
          >
            <Send size={12} />
          </button>
        </form>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col gap-1.5 flex-shrink-0">
        {isHost ? (
          <>
            {!canStart && (
              <p className="text-[10px] text-amber-200/65 text-center">
                {t("lobby.online.needTwoPlayers")}
              </p>
            )}
            <button
              type="button"
              onClick={() => startOnlineGame()}
              disabled={!canStart}
              className="gold-btn disabled:opacity-45 disabled:cursor-not-allowed w-full py-2.5 rounded-2xl font-outfit font-black text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all"
            >
              <Play size={16} fill="currentColor" />
              {t("lobby.startGame")}
            </button>
          </>
        ) : (
          <>
            <p className="text-[10px] text-amber-200/65 text-center">
              {t("lobby.online.waitHost")}
            </p>
            <button
              type="button"
              onClick={() =>
                me && updateOnlineProfile({ isReady: !me.isReady })
              }
              className={`w-full py-2.5 rounded-2xl font-outfit font-black text-sm uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all border ${
                me?.isReady
                  ? "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200"
                  : "gold-btn border-transparent"
              }`}
            >
              <Check size={16} />
              {me?.isReady
                ? t("lobby.online.unreadyBtn")
                : t("lobby.online.readyBtn")}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={leaveOnlineRoom}
          className="w-full py-2 rounded-xl bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-400/30 text-xs font-bold text-amber-100/70 hover:text-red-200 inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <LogOut size={13} />
          {t("lobby.online.leaveRoom")}
        </button>
      </div>
    </div>
  );
}
