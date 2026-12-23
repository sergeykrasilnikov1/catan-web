import React from "react";
import { motion } from "framer-motion";

interface Props {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <motion.div
      className="fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onCancel}
    >
      <motion.div
        className="glass-panel rounded-3xl max-w-sm w-full max-h-[90dvh] overflow-y-auto slim-scroll p-4 sm:p-6 text-center"
        initial={{ scale: 0.92, y: 14 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-outfit font-black text-xl text-amber-50 mb-2">{title}</h3>
        <p className="text-sm text-amber-100/70 mb-6">{body}</p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-amber-50 font-bold text-sm border border-white/10 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm border border-red-400/40 transition-colors"
          >
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
