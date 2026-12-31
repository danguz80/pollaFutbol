import { useState } from 'react';
import axios from 'axios';
import { TEMPORADA_ACTUAL } from '../utils/temporada';

const API_URL = import.meta.env.VITE_API_URL;

// Panel de admin para los resultados automáticos. Con `importar` permite además traer el fixture.
export default function PanelEspn({ competencia, importar = false, onActualizado }) {
  const [temporada, setTemporada] = useState(TEMPORADA_ACTUAL);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);

  const enviar = async (accion, datos, describir) => {
    setOcupado(true);
    setAviso(null);
    try {
      const { data } = await axios.post(`${API_URL}/api/espn/${competencia}/${accion}`, datos, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      setAviso(describir(data));
      onActualizado?.();
    } catch (error) {
      setAviso({ tipo: 'danger', texto: error.response?.data?.error || 'No se pudo conectar con el servidor' });
    } finally {
      setOcupado(false);
    }
  };

  const importarFixture = () => {
    if (!window.confirm(`¿Importar el fixture ${temporada}? Se crean solo los partidos que falten; no se borra nada.`)) return;
    enviar('importar', { temporada }, ({ encontrados, equipos, creados }) => {
      if (encontrados === 0) return { tipo: 'warning', texto: `Todavía no hay fixture ${temporada} publicado. Prueba después del sorteo.` };
      const jornadas = Object.entries(creados).map(([j, n]) => `J${j}: ${n}`);
      if (jornadas.length === 0) return { tipo: 'info', texto: `El fixture ${temporada} ya está al día (${encontrados} partidos).` };
      return { tipo: 'success', texto: `Partidos creados → ${jornadas.join(' · ')}${equipos ? `. Equipos nuevos: ${equipos}` : ''}` };
    });
  };

  const actualizarResultados = () => enviar('sincronizar', {}, ({ resultados, sinPartido }) => ({
    tipo: sinPartido.length ? 'warning' : 'success',
    texto: `Resultados nuevos: ${resultados}.`,
    sinPartido,
  }));

  return (
    <div className="card mb-4">
      <div className="card-header fw-bold">⚡ Resultados automáticos</div>
      <div className="card-body">
        <p className="text-muted">
          Los horarios, el entretiempo y el resultado final se cargan solos, y los puntos se recalculan cada 5 minutos con el marcador del momento, desde que empieza la jornada. Si ingresas un resultado a mano, se respeta el tuyo.
          {importar && ' Importa el fixture después del sorteo y repítelo cada vez que se definan los cruces de una nueva fase.'}
        </p>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          {importar && (
            <>
              <input
                type="number"
                className="form-control"
                style={{ width: '110px' }}
                value={temporada}
                onChange={e => setTemporada(Number(e.target.value))}
                aria-label="Temporada"
              />
              <button className="btn btn-primary" onClick={importarFixture} disabled={ocupado}>📥 Importar fixture</button>
            </>
          )}
          <button className="btn btn-success" onClick={actualizarResultados} disabled={ocupado}>🔄 Actualizar resultados ahora</button>
          {ocupado && <span className="spinner-border spinner-border-sm" role="status" aria-label="Cargando"></span>}
        </div>
        {aviso && (
          <div className={`alert alert-${aviso.tipo} mt-3 mb-0`}>
            {aviso.texto}
            {aviso.sinPartido?.length > 0 && (
              <>
                <div className="mt-2">Estos partidos no se encontraron en la app (falta cargarlos o el nombre está escrito distinto):</div>
                <ul className="mb-0">{aviso.sinPartido.map(p => <li key={p}>{p}</li>)}</ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
