import { useI18n } from "@/i18n";

export function LangToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useI18n();

  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-full bg-slate-950/70 border border-amber-200/20 text-[11px] font-bold tracking-wider select-none ${className}`}
      role="group"
      aria-label="Language toggle"
    >
      <button
        type="button"
        onClick={() => setLang("ru")}
        className={`px-1.5 sm:px-2.5 py-1 rounded-full transition-all ${
          lang === "ru"
            ? "bg-amber-400 text-slate-950 shadow-sm"
            : "text-amber-100/60 hover:text-amber-100"
        }`}
      >
        RU
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        className={`px-1.5 sm:px-2.5 py-1 rounded-full transition-all ${
          lang === "en"
            ? "bg-amber-400 text-slate-950 shadow-sm"
            : "text-amber-100/60 hover:text-amber-100"
        }`}
      >
        EN
      </button>
    </div>
  );
}
