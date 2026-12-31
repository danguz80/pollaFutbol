// Resultado de un partido que no ha terminado: el marcador parcial si se está jugando
export default function ResultadoPendiente({ parcial }) {
  if (!parcial) return <span className="text-muted">Pendiente</span>;
  return <span className="text-danger fw-bold text-nowrap" title="En juego">🔴 {parcial}</span>;
}
