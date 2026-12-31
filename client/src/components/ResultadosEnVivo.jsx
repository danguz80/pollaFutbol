import { useEffect, useState } from 'react';
import { getLogoEquipo as logoLibertadores } from '../utils/libertadoresLogos';
import { getLogoEquipo as logoSudamericana } from '../utils/sudamericanaLogos';
import { getMundialLogoPorNombre } from '../utils/mundialLogos';

const API_BASE_URL = import.meta.env.VITE_API_URL;

const ESTADOS = {
  '1T': { texto: '🔴 1er tiempo', clase: 'bg-danger' },
  ENTRETIEMPO: { texto: '⏸️ Entretiempo', clase: 'bg-warning text-dark' },
  '2T': { texto: '🔴 2º tiempo', clase: 'bg-danger' },
  ALARGUE: { texto: '🔴 Alargue', clase: 'bg-danger' },
  PENALES: { texto: '🔴 Penales', clase: 'bg-danger' },
  FINAL: { texto: 'Final', clase: 'bg-dark' },
};

const LOGOS = {
  torneo_nacional: logoLibertadores,
  libertadores: logoLibertadores,
  sudamericana: logoSudamericana,
  mundial: getMundialLogoPorNombre,
};

const enChile = (fecha, opciones) =>
  new Date(fecha).toLocaleString('es-CL', { timeZone: 'America/Santiago', ...opciones });

function Logo({ competencia, equipo }) {
  const src = LOGOS[competencia](equipo);
  if (!src) return null;
  return <img src={src} alt="" style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }} />;
}

// Un partido que ya debió empezar y sigue sin marcador está atrasado o suspendido
const tieneHorario = (fecha) => fecha && Date.now() - new Date(fecha) < 30 * 60 * 1000;

// Marcadores automáticos de la jornada. Aparece al empezar el primer partido y
// muestra también los que faltan por jugar, con su día y hora.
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

  if (!partidos.some(p => p.estado)) return null;

  return (
    <div className="card my-4 text-start">
      <div className="card-header fw-bold">⚽ Resultados de la jornada</div>
      <ul className="list-group list-group-flush">
        {partidos.map(p => {
          const estado = ESTADOS[p.estado];
          const conHorario = tieneHorario(p.fecha);
          const marcador = estado ? `${p.goles_local} - ${p.goles_visita}`
            : conHorario ? enChile(p.fecha, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
            : 'vs';
          const hayEntretiempo = estado && p.entretiempo_local !== null && p.estado !== 'ENTRETIEMPO';
          return (
            <li key={p.id} className="list-group-item">
              <div className="d-flex align-items-center gap-2">
                <span className="fw-semibold text-end" style={{ flex: '1 1 0' }}>{p.local}</span>
                <Logo competencia={competencia} equipo={p.local} />
                <span className="fw-bold fs-5 text-nowrap text-center" style={{ minWidth: 58 }}>
                  {marcador}
                </span>
                <Logo competencia={competencia} equipo={p.visita} />
                <span className="fw-semibold" style={{ flex: '1 1 0' }}>{p.visita}</span>
              </div>
              <div className="text-center small mt-1">
                {estado ? (
                  <span className={`badge ${estado.clase}`}>{estado.texto}</span>
                ) : (
                  <span className="text-muted">
                    🕒 {conHorario ? enChile(p.fecha, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Horario por confirmar'}
                  </span>
                )}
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
