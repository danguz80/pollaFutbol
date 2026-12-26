const VARIANTS = {
  primary: "bg-accent-500 hover:bg-accent-600 text-white shadow shadow-accent-900/30",
  gold: "bg-gold-500 hover:bg-gold-400 text-ink-950 font-bold",
  outline: "bg-transparent border border-white/15 text-slate-200 hover:bg-white/5",
  danger: "bg-lose-500 hover:bg-red-600 text-white",
  success: "bg-win-500 hover:bg-green-600 text-white",
  ghost: "bg-transparent text-accent-400 hover:bg-accent-500/10",
};

const SIZES = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-2.5 text-base",
};

export default function Button({
  variant = "primary",
  size = "md",
  className = "",
  disabled,
  children,
  ...props
}) {
  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
