import React from "react";
import { motion } from "framer-motion";
import { Eye, Smartphone } from "lucide-react";
import { Player } from "@/lib/types";
import { useI18n } from "@/i18n";

interface Props {
  player: Player;
  onConfirm: () => void;
}

export function HotseatCurtain({ player, onConfirm }: Props) {
  const { t } = useI18n();

  return (
    <motion.div
      className="fixed inset-0 z-[110] bg-slate-950 flex items-center justify-center p-4 sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div className="ocean-bg" />
      <motion.div
        className="glass-panel rounded-3xl p-6 sm:p-10 max-w-md w-full max-h-[90dvh] overflow-y-auto slim-scroll text-center border border-amber-300/35"
        initial={{ scale: 0.92, y: 16 }}
        animate={{ scale: 1, y: 0 }}
      >
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-300/25 text-amber-200 text-[10px] font-black uppercase tracking-widest mb-6">
          <Smartphone size={12} />
          {t("hotseat.title")}
        </div>

        <div
          className="w-20 h-20 rounded-full mx-auto mb-5 border-4 border-amber-100/40 shadow-[0_0_30px_rgba(0,0,0,0.6)]"
          style={{ backgroundColor: player.color }}
        />

        <p className="text-sm text-amber-100/70 mb-1">{t("hotseat.passTo")}</p>
        <h2 className="font-outfit font-black text-3xl text-amber-50 mb-3">
          {player.name}
        </h2>
        <p className="text-xs text-amber-100/45 mb-8">{t("hotseat.hint")}</p>

        <button
          type="button"
          onClick={onConfirm}
          className="gold-btn w-full py-4 rounded-2xl font-outfit font-black uppercase tracking-wider text-sm inline-flex items-center justify-center gap-2 transition-all"
        >
          <Eye size={18} />
          {t("hotseat.showCards")}
        </button>
      </motion.div>
    </motion.div>
  );
}
