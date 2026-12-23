import React, { useEffect, useRef } from "react";
import { Home, Castle, Minus, Shield, ScrollText, Scroll } from "lucide-react";
import { GameLogEntry, Player, ResourceType } from "@/lib/types";
import { RESOURCE_COLORS, RESOURCE_ICONS } from "@/components/game/ResourceHand";
import { useI18n } from "@/i18n";

interface Props {
  log: GameLogEntry[];
  players: Player[];
}

function localizePlainPhrase(text: string, lang: "ru" | "en", t: ReturnType<typeof useI18n>["t"]): string {
  if (lang !== "ru") return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (trimmed === "Game started!") return t("log.gameStarted");
  if (trimmed === "Rematch started!") return t("log.rematchStarted");
  if (trimmed === "bought a development card") return t("log.boughtDev");
  if (trimmed === "built a road") return t("log.builtRoad");
  if (trimmed === "built a settlement") return t("log.builtSettlement");
  if (trimmed === "built a city") return t("log.builtCity");
  if (trimmed === "placed starting settlement") return t("log.placedInitialSettlement");
  if (trimmed === "placed starting road") return t("log.placedInitialRoad");
  if (trimmed === "moved the robber") return t("log.movedRobber");
  if (trimmed === "ended their turn") return t("log.endedTurn");
  if (trimmed === "passed special build") return t("log.passedSpecial");
  if (trimmed === "accepted a trade") return t("log.acceptedTrade");
  if (trimmed === "rejected a trade" || trimmed === "declined a trade") return t("log.rejectedTrade");
  if (trimmed === "cancelled the trade") return t("log.cancelledTrade");

  let s = text;
  s = s.replace(/\brolled\s+(?:a\s+)?(\d+)/gi, (_, n) => t("log.rolled", { n }));
  s = s.replace(/\bdiscarded\s+(\d+)\s+cards?\b/gi, (_, n) => `сбросил(а) ${n} карт`);
  s = s.replace(/\bwon the game!/gi, "победил(а)!");
  const formatTurnPhrase = (rawName: string) => {
    const clean = rawName.trim();
    if (clean === "Вы" || clean === "You") return "Сейчас ваш ход.";
    return `Сейчас ходит ${clean}.`;
  };
  s = s.replace(/\bturn ended\.\s*Special Building Phase begins\.\s*(.+?)\s*may build\./gi, (_, name) => `ход окончен. Спец. строительство: ${name}.`);
  s = s.replace(/\bturn ended\.\s*It's now\s+(.+?)'s turn\./gi, (_, name) => `ход окончен. ${formatTurnPhrase(name)}`);
  s = s.replace(/\bSpecial build phase ended\.\s*It's now\s+(.+?)'s turn\./gi, (_, name) => `Спец. строительство окончено. ${formatTurnPhrase(name)}`);
  s = s.replace(/\b(.+?)\s+may now build\./gi, (_, name) => `Спец. строительство: ${name}.`);
  s = s.replace(/\bplayed a Knight and stole a card\b/gi, "сыграл(а) Рыцаря и украл(а) карту");
  s = s.replace(/\bplayed a\s*$/gi, "сыграл(а) ");
  s = s.replace(/\bplayed\b/gi, t("log.played"));
  s = s.replace(/\band stole\b/gi, "и украл(а)");
  s = s.replace(/\band took\b/gi, "и взял(а)");
  s = s.replace(/\bbuilt a\s*$/gi, "построил(а) ");
  s = s.replace(/\bbuilt a road\b/gi, t("log.builtRoad"));
  s = s.replace(/\bbuilt a settlement\b/gi, t("log.builtSettlement"));
  s = s.replace(/\bbuilt a city\b/gi, t("log.builtCity"));
  s = s.replace(/\bplaced starting settlement\b/gi, t("log.placedInitialSettlement"));
  s = s.replace(/\bplaced starting road\b/gi, t("log.placedInitialRoad"));
  s = s.replace(/\bmoved the robber\b/gi, t("log.movedRobber"));
  s = s.replace(/\bproposed a trade\b/gi, t("log.offeredTrade"));
  s = s.replace(/\brejected the trade offer\b/gi, t("log.rejectedTrade"));
  s = s.replace(/\bcancelled their trade offer\b/gi, t("log.cancelledTrade"));
  s = s.replace(/\bwith bank\b/gi, "с банком");
  s = s.replace(/\btraded\b/gi, "обменял(а)");
  s = s.replace(/\bwith\b/gi, "с");
  s = s.replace(/\bgot\b/gi, t("log.got"));
  s = s.replace(/\bdiscarded\b/gi, t("log.discarded"));
  s = s.replace(/\bpassed special build\b/gi, t("log.passedSpecial"));
  s = s.replace(/\bstole a card\b/gi, t("log.stole"));
  s = s.replace(/\bfor\b/gi, "за");
  s = s.replace(/\bfrom\b/gi, "у");
  return s;
}

export function GameLog({ log, players }: Props) {
  const { t, lang } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [log.length]);

  const parseLogText = (text: string) => {
    const parts = text.split(/(\[[^[\]]+\])/g);
    return parts.map((part, i) => {
      if (part.startsWith("[") && part.endsWith("]")) {
        const inner = part.slice(1, -1).trim();
        const segments = inner.split(" ");
        let amt = "";
        let type = "";
        if (segments.length > 1 && !Number.isNaN(parseInt(segments[0], 10))) {
          amt = segments[0];
          type = segments[1];
        } else {
          type = segments[0];
        }
        type = type.toLowerCase();

        let icon: React.ReactNode = null;
        let bgColor = "bg-white/10 text-amber-50 border-white/15";

        if (type in RESOURCE_ICONS) {
          const r = type as ResourceType;
          icon = RESOURCE_ICONS[r];
          bgColor = RESOURCE_COLORS[r];
        } else if (type === "road" || type === "road_building") {
          icon = <Minus size={12} strokeWidth={4} />;
          bgColor = "bg-stone-600/40 text-stone-200 border-stone-400/30";
        } else if (type === "settlement") {
          icon = <Home size={11} strokeWidth={2.5} />;
          bgColor = "bg-stone-600/40 text-stone-200 border-stone-400/30";
        } else if (type === "city") {
          icon = <Castle size={11} strokeWidth={2.5} />;
          bgColor = "bg-amber-500/20 text-amber-200 border-amber-400/30";
        } else if (type === "knight") {
          icon = <Shield size={11} strokeWidth={2.5} />;
          bgColor = "bg-purple-500/20 text-purple-200 border-purple-400/30";
        } else if (type === "monopoly" || type === "year_of_plenty") {
          icon = <ScrollText size={11} strokeWidth={2.5} />;
          bgColor = "bg-cyan-500/20 text-cyan-200 border-cyan-400/30";
        }

        if (icon) {
          return (
            <span
              key={i}
              className={`inline-flex items-center gap-0.5 mx-0.5 px-1 py-px rounded border text-[9px] font-black leading-none align-middle ${bgColor}`}
            >
              <span className="scale-[0.58] -mx-1 -my-1">{icon}</span>
              {amt && <span>{amt}</span>}
            </span>
          );
        }
        return (
          <span key={i} className="font-bold text-amber-100">
            {inner}
          </span>
        );
      }
      return <span key={i}>{localizePlainPhrase(part, lang, t)}</span>;
    });
  };

  const recentLog = log.slice(-80);

  return (
    <div className="glass-dark rounded-2xl flex flex-col flex-1 min-h-[120px] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-amber-200/10 bg-slate-900/40 flex items-center gap-1.5 flex-shrink-0">
        <Scroll size={11} className="text-amber-300/70" />
        <span className="font-outfit font-black text-amber-200/65 text-[10px] tracking-widest uppercase">
          {t("hud.log")}
        </span>
      </div>
      <div
        ref={containerRef}
        className="flex-1 p-2.5 overflow-y-auto slim-scroll flex flex-col gap-1.5 text-[11px] leading-snug break-words"
      >
        {recentLog.map((entry, idx) => {
          const p = players.find((x) => x.id === entry.playerId);
          return (
            <div key={log.length - recentLog.length + idx} className="flex gap-1.5 items-start">
              {p ? (
                <div className="min-w-0">
                  <span style={{ color: p.color }} className="font-bold mr-1">
                    {p.name}
                  </span>
                  <span className="text-amber-100/75">{parseLogText(entry.text)}</span>
                </div>
              ) : (
                <span className="text-amber-200/45 italic">
                  {parseLogText(entry.text)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
