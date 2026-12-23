import React from "react";
import { TreePine, BrickWall, Cloud, Wheat, Mountain, Layers } from "lucide-react";
import { GameState, RESOURCE_TYPES, ResourceType, getExpansionConfig } from "@/lib/types";
import { useI18n } from "@/i18n";

interface Props {
  state: GameState;
}

const RESOURCE_META: Record<ResourceType, { icon: React.ReactNode; bar: string; text: string }> = {
  wood: { icon: <TreePine size={12} strokeWidth={2.5} />, bar: "bg-emerald-500", text: "text-emerald-400" },
  brick: { icon: <BrickWall size={12} strokeWidth={2.5} />, bar: "bg-[#d6512b]", text: "text-[#f38b6a]" },
  wool: { icon: <Cloud size={12} strokeWidth={2.5} />, bar: "bg-lime-400", text: "text-lime-300" },
  wheat: { icon: <Wheat size={12} strokeWidth={2.5} />, bar: "bg-amber-400", text: "text-amber-300" },
  ore: { icon: <Mountain size={12} strokeWidth={2.5} />, bar: "bg-slate-400", text: "text-slate-300" },
};

export function BankDisplay({ state }: Props) {
  const { t } = useI18n();
  const bankMax = getExpansionConfig(state.settings.expansionMode).bankPerResource;

  return (
    <div className="glass-dark rounded-2xl p-2.5">
      <div className="flex items-center justify-between mb-2 px-0.5">
        <span className="text-[10px] font-black text-amber-200/60 uppercase tracking-widest">
          {t("hud.bank")}
        </span>
        <span
          className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-300 bg-purple-500/15 border border-purple-400/25 px-1.5 py-0.5 rounded-md"
          title={t("build.deckLeft", { n: state.devCardDeckCount })}
        >
          <Layers size={10} />
          {state.devCardDeckCount}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {RESOURCE_TYPES.map((res) => {
          const remaining = Math.max(0, state.bank[res] ?? 0);
          const pct = Math.min(100, (remaining / bankMax) * 100);
          const low = remaining <= 4;
          const critical = remaining <= 1;
          const meta = RESOURCE_META[res];

          return (
            <div
              key={res}
              title={`${t(`res.${res}`)}: ${remaining}/${bankMax}`}
              className="flex flex-col items-center gap-1 py-1.5 px-1 rounded-xl bg-slate-950/45 border border-white/5"
            >
              <span className={meta.text}>{meta.icon}</span>
              <span
                className={`text-[11px] font-mono font-black leading-none ${
                  critical ? "text-red-400" : low ? "text-amber-300" : "text-amber-50"
                }`}
              >
                {remaining}
              </span>
              <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    critical ? "bg-red-500" : low ? "bg-amber-400" : meta.bar
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
