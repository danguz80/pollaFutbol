const VARIANTS = {
  accent: "bg-accent-500 text-ink-950",
  gold: "bg-accent-500 text-ink-950",
  win: "bg-win-500 text-white",
  lose: "bg-lose-500 text-white",
  plum: "bg-plum-500 text-white",
  sky: "bg-sky-500 text-white",
  neutral: "bg-white text-ink-950",
};

export default function Badge({ variant = "neutral", className = "", children }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border-2 border-ink-950 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${VARIANTS[variant] || VARIANTS.neutral} ${className}`}
    >
      {children}
    </span>
  );
}
