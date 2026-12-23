import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { X, Shield, Gem, Sprout, Route } from "lucide-react";
import {
  DevCardType,
  GameAction,
  GameState,
  RESOURCE_TYPES,
  ResourceType,
} from "@/lib/types";
import { useI18n } from "@/i18n";
import { RESOURCE_COLORS, RESOURCE_ICONS } from "@/components/game/ResourceHand";

interface Props {
  cardType: DevCardType | null;
  state: GameState;
  myPlayerId: string;
  onSetPendingCard: (card: "knight" | "road_building") => void;
  onConfirm: (action: GameAction) => void;
  onClose: () => void;
}

export function DevCardModal({
  cardType,
  state,
  onSetPendingCard,
  onConfirm,
  onClose,
}: Props) {
  const { t } = useI18n();
  const [selectedResource, setSelectedResource] = useState<ResourceType | null>(null);
  const [selectedResources, setSelectedResources] = useState<ResourceType[]>([]);

  const totalBankAvailable = RESOURCE_TYPES.reduce(
    (sum, r) => sum + Math.max(0, state.bank[r] ?? 0),
    0
  );

  useEffect(() => {
    setSelectedResource(null);
    setSelectedResources([]);
  }, [cardType]);

  // Keep Year of Plenty selection strictly within current bank stock
  useEffect(() => {
    if (cardType !== "year_of_plenty") return;
    if (totalBankAvailable < 2) {
      setSelectedResources((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    setSelectedResources((prev) => {
      const used: Partial<Record<ResourceType, number>> = {};
      const next: ResourceType[] = [];
      for (const r of prev) {
        const avail = Math.max(0, state.bank[r] ?? 0);
        const already = used[r] ?? 0;
        if (already < avail && next.length < 2) {
          used[r] = already + 1;
          next.push(r);
        }
      }
      if (next.length === prev.length && next.every((r, i) => r === prev[i])) {
        return prev;
      }
      return next;
    });
  }, [cardType, state.bank, totalBankAvailable]);

  if (!cardType) return null;

  const toggleResource2 = (res: ResourceType) => {
    if (totalBankAvailable < 2) return;
    const bankAvail = Math.max(0, state.bank[res] ?? 0);
    if (bankAvail <= 0) return;

    setSelectedResources((prev) => {
      const count = prev.filter((r) => r === res).length;
      // Deselect one instance when already at this resource's bank cap (e.g. bankAvail === 1 && count === 1) or at 2
      if (count >= bankAvail) {
        const idx = prev.indexOf(res);
        return idx >= 0 ? prev.filter((_, i) => i !== idx) : prev;
      }
      if (prev.length < 2) {
        return [...prev, res];
      }
      // Replace the first non-matching slot so players can pick 2 of the same resource when bankAvail >= 2
      const replaceIdx = prev.findIndex((r) => r !== res);
      if (replaceIdx >= 0) {
        const next = [...prev];
        next.splice(replaceIdx, 1);
        next.push(res);
        return next;
      }
      return prev;
    });
  };

  const renderContent = () => {
    switch (cardType) {
      case "knight":
        return (
          <div className="text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-purple-500/20 border border-purple-400/35 flex items-center justify-center text-purple-300">
              <Shield size={28} />
            </div>
            <h2 className="font-outfit font-black text-2xl text-amber-50 mb-2">
              {t("dev.knight")}
            </h2>
            <p className="text-sm text-amber-100/75 mb-4">{t("dev.knight.desc")}</p>
            <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl p-3 mb-4">
              {t("dev.knight.hint")}
            </div>
            {state.phase === "roll" && (
              <div className="text-xs text-sky-200 bg-sky-500/12 border border-sky-400/30 rounded-xl p-3 mb-4">
                {t("dev.knight.beforeRollHint")}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onSetPendingCard("knight");
                onClose();
              }}
              className="w-full py-3 rounded-xl font-outfit font-black uppercase tracking-wider text-sm bg-purple-600 hover:bg-purple-500 text-white border border-purple-400/40 shadow-lg transition-all"
            >
              {t("dev.playKnight")}
            </button>
          </div>
        );

      case "monopoly":
        return (
          <div className="text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-amber-500/20 border border-amber-400/35 flex items-center justify-center text-amber-300">
              <Gem size={28} />
            </div>
            <h2 className="font-outfit font-black text-2xl text-amber-50 mb-2">
              {t("dev.monopoly")}
            </h2>
            <p className="text-sm text-amber-100/75 mb-5">{t("dev.monopoly.desc")}</p>
            <div className="grid grid-cols-5 gap-1 sm:gap-2 mb-5 sm:mb-6">
              {RESOURCE_TYPES.map((res) => {
                const active = selectedResource === res;
                return (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setSelectedResource(res)}
                    className={`flex flex-col items-center gap-1 sm:gap-1.5 py-2.5 sm:py-3 px-0.5 sm:px-1 rounded-xl border transition-all min-w-0 ${
                      active
                        ? `${RESOURCE_COLORS[res]} ring-2 ring-amber-400 scale-105 shadow-lg`
                        : "bg-slate-900/60 border-white/10 text-amber-100/70 hover:bg-slate-800/80"
                    }`}
                  >
                    <div className="scale-[0.82] sm:scale-90">{RESOURCE_ICONS[res]}</div>
                    <span className="text-[9px] sm:text-[10px] font-bold leading-tight truncate max-w-full">{t(`res.${res}`)}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                selectedResource &&
                onConfirm({ type: "PLAY_MONOPOLY", resource: selectedResource })
              }
              disabled={!selectedResource}
              className="w-full py-3 rounded-xl font-outfit font-black uppercase tracking-wider text-sm bg-purple-600 hover:bg-purple-500 disabled:bg-slate-800 disabled:text-white/30 text-white border border-purple-400/30 transition-all"
            >
              {t("dev.claimMonopoly")}
            </button>
          </div>
        );

      case "year_of_plenty": {
        const canConfirmYoP =
          totalBankAvailable >= 2 &&
          selectedResources.length === 2 &&
          RESOURCE_TYPES.every(
            (r) =>
              selectedResources.filter((x) => x === r).length <=
              Math.max(0, state.bank[r] ?? 0)
          );
        return (
          <div className="text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center text-emerald-300">
              <Sprout size={28} />
            </div>
            <h2 className="font-outfit font-black text-2xl text-amber-50 mb-2">
              {t("dev.year_of_plenty")}
            </h2>
            <p className="text-sm text-amber-100/75 mb-5">
              {t("dev.year_of_plenty.desc")}
            </p>
            {totalBankAvailable < 2 && (
              <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl p-3 mb-4">
                {t("dev.year_of_plenty.bankEmpty")}
              </div>
            )}
            <div className="grid grid-cols-5 gap-1 sm:gap-2 mb-3">
              {RESOURCE_TYPES.map((res) => {
                const count = selectedResources.filter((r) => r === res).length;
                const bankAvail = Math.max(0, state.bank[res] ?? 0);
                const canPick = totalBankAvailable >= 2 && bankAvail > count;
                return (
                  <button
                    key={res}
                    type="button"
                    disabled={totalBankAvailable < 2 || (!canPick && count === 0)}
                    onClick={() => toggleResource2(res)}
                    className={`relative flex flex-col items-center gap-1 sm:gap-1.5 py-2.5 sm:py-3 px-0.5 sm:px-1 rounded-xl border transition-all min-w-0 ${
                      count > 0
                        ? `${RESOURCE_COLORS[res]} ring-2 ring-emerald-400 scale-105`
                        : "bg-slate-900/60 border-white/10 text-amber-100/70 hover:bg-slate-800/80 disabled:opacity-30"
                    }`}
                  >
                    <div className="scale-[0.82] sm:scale-90">{RESOURCE_ICONS[res]}</div>
                    <span className="text-[9px] sm:text-[10px] font-bold leading-tight truncate max-w-full">{t(`res.${res}`)}</span>
                    <span className="text-[9px] font-mono opacity-60">({bankAvail})</span>
                    {count > 0 && (
                      <span className="absolute -top-2 -right-2 w-5 h-5 bg-emerald-400 text-slate-950 rounded-full text-xs font-black flex items-center justify-center shadow">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-amber-100/55 mb-5">
              {t("dev.selectedCount", { a: selectedResources.length, b: 2 })}
            </p>
            <button
              type="button"
              onClick={() => {
                if (canConfirmYoP) {
                  const resources: Partial<Record<ResourceType, number>> = {};
                  for (const r of selectedResources) {
                    resources[r] = (resources[r] || 0) + 1;
                  }
                  onConfirm({ type: "PLAY_YEAR_OF_PLENTY", resources });
                }
              }}
              disabled={!canConfirmYoP}
              className="w-full py-3 rounded-xl font-outfit font-black uppercase tracking-wider text-sm bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-white/30 text-white border border-emerald-400/30 transition-all"
            >
              {t("dev.takeResources")}
            </button>
          </div>
        );
      }

      case "road_building":
        return (
          <div className="text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center text-sky-300">
              <Route size={28} />
            </div>
            <h2 className="font-outfit font-black text-2xl text-amber-50 mb-2">
              {t("dev.road_building")}
            </h2>
            <p className="text-sm text-amber-100/75 mb-4">{t("dev.road_building.desc")}</p>
            <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl p-3 mb-5">
              {t("dev.road_building.hint")}
            </div>
            <button
              type="button"
              onClick={() => onConfirm({ type: "PLAY_ROAD_BUILDING" })}
              className="w-full py-3 rounded-xl font-outfit font-black uppercase tracking-wider text-sm bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/40 shadow-lg transition-all"
            >
              {t("dev.startRoads")}
            </button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <motion.div
      className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onClose}
    >
      <motion.div
        className="glass-panel rounded-3xl p-4 sm:p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto slim-scroll relative"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-amber-100/50 hover:text-amber-100 hover:bg-white/10 transition-colors"
          aria-label={t("common.close")}
        >
          <X size={18} />
        </button>
        {renderContent()}
      </motion.div>
    </motion.div>
  );
}
