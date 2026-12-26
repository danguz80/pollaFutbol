const VARIANTS = {
  primary: "bg-ink-950 hover:bg-black text-white",
  gold: "bg-accent-500 hover:bg-accent-400 text-ink-950",
  outline: "bg-white text-ink-950 hover:bg-ink-cream",
  danger: "bg-lose-500 hover:bg-lose-600 text-white",
  success: "bg-win-500 hover:bg-win-600 text-white",
  sky: "bg-sky-500 hover:bg-blue-600 text-white",
  ghost: "bg-transparent text-ink-950 hover:bg-black/5 shadow-none border-transparent",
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
      className={`inline-flex items-center justify-center gap-2 rounded-xl2 font-extrabold uppercase tracking-wide border-2 border-ink-950 shadow-cardSm transition-all active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-x-0 disabled:active:translate-y-0 disabled:active:shadow-cardSm ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
