import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";
import { MAX_CHAT_TEXT_LENGTH } from "@/lib/multiplayer/protocol";
import { useGameStore } from "@/store/gameStore";
import { useI18n } from "@/i18n";
import { localizeOnlineMessage } from "@/i18n/localizeOnline";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function OnlineChatPanel({ isOpen, onClose }: Props) {
  const { t, lang } = useI18n();
  const chatMessages = useGameStore((s) => s.chatMessages);
  const sendChatMessage = useGameStore((s) => s.sendChatMessage);
  const markChatRead = useGameStore((s) => s.markChatRead);
  const localPlayerId = useGameStore((s) => s.localPlayerId);

  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    markChatRead();
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, chatMessages.length, markChatRead]);

  useEffect(() => {
    if (!isOpen || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [isOpen, chatMessages.length]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    sendChatMessage(text);
    setDraft("");
  };

  return (
    <aside
      aria-label={t("chat.title")}
      className="fixed inset-x-2 top-[54px] bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-3 sm:top-[68px] sm:bottom-[88px] sm:w-[320px] z-[80] bg-slate-950/95 backdrop-blur-xl border border-amber-200/30 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-amber-200/15 bg-slate-900/70 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare size={15} className="text-amber-300 flex-shrink-0" />
          <h3 className="font-outfit font-bold text-sm text-amber-50 truncate">
            {t("chat.title")}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-amber-100/60 hover:text-amber-50 hover:bg-white/10 transition-colors"
          title={t("chat.close")}
          aria-label={t("chat.close")}
        >
          <X size={16} />
        </button>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto slim-scroll p-3 flex flex-col gap-2"
      >
        {chatMessages.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-amber-100/35 italic text-center px-4">
            {t("chat.empty")}
          </div>
        ) : (
          chatMessages.map((msg) => {
            if (msg.isSystem) {
              return (
                <div
                  key={msg.id}
                  className="text-[11px] italic text-amber-200/55 text-center px-2 py-1 rounded-lg bg-amber-500/5 border border-amber-200/10 break-words"
                >
                  {localizeOnlineMessage(msg.text, lang, t)}
                </div>
              );
            }
            const isMe = msg.playerId === localPlayerId;
            return (
              <div
                key={msg.id}
                className={`rounded-xl px-2.5 py-1.5 border text-xs leading-snug break-words ${
                  isMe
                    ? "bg-amber-500/12 border-amber-300/25 ml-3"
                    : "bg-slate-900/80 border-white/10 mr-3"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span
                    className="font-bold truncate text-[11px]"
                    style={{ color: msg.playerColor }}
                  >
                    {msg.playerName}
                  </span>
                  <span className="text-[9px] font-mono text-amber-100/40 flex-shrink-0">
                    {formatTime(msg.timestamp)}
                  </span>
                </div>
                <p className="text-amber-50/90 whitespace-pre-wrap">{msg.text}</p>
              </div>
            );
          })
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-amber-200/15 bg-slate-900/60 flex items-center gap-1.5 flex-shrink-0"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={MAX_CHAT_TEXT_LENGTH}
          placeholder={t("chat.placeholder")}
          className="flex-1 min-w-0 bg-slate-950/80 border border-amber-200/20 focus:border-amber-300/60 rounded-xl px-3 py-2 text-base sm:text-xs text-amber-50 placeholder-amber-100/35 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="p-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-white/10 disabled:text-white/30 text-slate-950 transition-colors flex-shrink-0"
          title={t("chat.send")}
          aria-label={t("chat.send")}
        >
          <Send size={14} />
        </button>
      </form>
    </aside>
  );
}
