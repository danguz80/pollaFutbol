export default function Card({ className = "", children, ...props }) {
  return (
    <div
      className={`rounded-xl2 border-2 border-ink-950 bg-ink-paper shadow-card text-ink-950 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = "", children }) {
  return (
    <div className={`px-4 py-3 rounded-t-[1.1rem] border-b-2 border-ink-950 bg-ink-950 font-extrabold uppercase tracking-wide text-white ${className}`}>
      {children}
    </div>
  );
}

export function CardBody({ className = "", children }) {
  return <div className={`p-4 ${className}`}>{children}</div>;
}
