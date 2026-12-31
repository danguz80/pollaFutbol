import { useEffect, useState } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_URL;

const ESTADOS = {
  '1T': { texto: '🔴 1er tiempo', clase: 'bg-danger' },
  ENTRETIEMPO: { texto: '⏸️ Entretiempo', clase: 'bg-warning text-dark' },
  '2T': { texto: '🔴 2º tiempo', clase: 'bg-danger' },
  ALARGUE: { texto: '🔴 Alargue', clase: 'bg-danger' },
  PENALES: { texto: '🔴 Penales', clase: 'bg-danger' },
  FINAL: { texto: 'Final', clase: 'bg-dark' },
};

// Marcadores automáticos de la jornada. No muestra nada si todavía no empieza ningún partido.
export default function ResultadosEnVivo({ competencia, jornada }) {
  const [partidos, setPartidos] = useState([]);

  useEffect(() => {
    setPartidos([]);
    if (!jornada) return;
    let vigente = true;
    const cargar = () => {
      if (document.hidden) return;
      fetch(`${API_BASE_URL}/api/espn/${competencia}/jornada/${jornada}`)
        .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then(data => vigente && setPartidos(data))
        .catch(err => console.error('Error cargando marcadores:', err));
    };
    cargar();
    const intervalo = setInterval(cargar, 60000);
    return () => {
      vigente = false;
      clearInterval(intervalo);
    };
  }, [competencia, jornada]);

  if (partidos.length === 0) return null;

  return (
    <div className="card my-4 text-start">
      <div className="card-header fw-bold">⚽ Resultados de la jornada</div>
      <ul className="list-group list-group-flush">
        {partidos.map(p => {
          const estado = ESTADOS[p.estado];
          const hayEntretiempo = p.entretiempo_local !== null && p.estado !== 'ENTRETIEMPO';
          return (
            <li key={p.id} className="list-group-item">
              <div className="d-flex align-items-center gap-2">
                <span className="fw-semibold text-end" style={{ flex: '1 1 0' }}>{p.local}</span>
                <span className="fw-bold fs-5 text-nowrap px-2">{p.goles_local} - {p.goles_visita}</span>
                <span className="fw-semibold" style={{ flex: '1 1 0' }}>{p.visita}</span>
              </div>
              <div className="text-center small mt-1">
                <span className={`badge ${estado.clase}`}>{estado.texto}</span>
                {hayEntretiempo && (
                  <span className="text-muted ms-2">Entretiempo: {p.entretiempo_local} - {p.entretiempo_visita}</span>
                )}
                {p.penales_local != null && (
                  <span className="text-muted ms-2">Penales: {p.penales_local} - {p.penales_visita}</span>
                )}
                {p.quien_avanzo && <span className="text-muted ms-2">Avanza {p.quien_avanzo} por penales</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
