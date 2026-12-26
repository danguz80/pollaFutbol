const VARIANTS = {
  accent: "bg-accent-500/15 text-accent-400",
  gold: "bg-gold-500/20 text-gold-400",
  win: "bg-win-500/15 text-win-500",
  lose: "bg-lose-500/15 text-lose-500",
  neutral: "bg-white/10 text-slate-300",
};

export default function Badge({ variant = "neutral", className = "", children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${VARIANTS[variant] || VARIANTS.neutral} ${className}`}
    >
      {children}
    </span>
  );
}
