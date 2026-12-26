export default function PageHeader({ title, subtitle, actions, className = "" }) {
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6 ${className}`}>
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold uppercase tracking-wide text-ink-950">{title}</h1>
        {subtitle && <p className="text-ink-950/70 text-sm mt-1 font-semibold">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
