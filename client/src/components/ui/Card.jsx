export default function Card({ className = "", children, ...props }) {
  return (
    <div
      className={`rounded-xl2 border border-white/10 bg-ink-850 shadow-card ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = "", children }) {
  return (
    <div className={`px-4 py-3 border-b border-white/10 font-bold text-white ${className}`}>
      {children}
    </div>
  );
}

export function CardBody({ className = "", children }) {
  return <div className={`p-4 ${className}`}>{children}</div>;
}
