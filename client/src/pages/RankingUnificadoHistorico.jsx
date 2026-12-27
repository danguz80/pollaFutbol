import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { buildApiUrl } from '../utils/apiConfig';

const fotoUrl = (foto) => {
  if (!foto) return null;
  return foto.startsWith('/') ? foto : `/perfil/${foto}`;
};

const medalla = (posicion) => {
  if (posicion === 1) return '🥇';
  if (posicion === 2) return '🥈';
  if (posicion === 3) return '🥉';
  return null;
};

// Datasets ya cerrados que el admin entregó para cargar de una vez (puntaje
// final de esa competencia/temporada, documentado antes de resetear las
// tablas en vivo de esa temporada). El nombre es el que aparecía en la
// captura original; se intenta matchear contra la lista real de usuarios
// (el admin confirma/corrige antes de guardar).
const PRESETS = {
  'Eurocopa-2024': {
    anio: 2024,
    competencia: 'Eurocopa',
    filas: [
      ['Alvaro Navarro', 186], ['Gustavo Ugarte', 176], ['Juan Carlos Vilchez', 146],
      ['Alfredo Ferrada', 138], ['Juan Amestica', 137], ['Alejandro Varas', 132],
      ['Jorge Diaz', 129], ['Miguel Abad', 125], ['Raul Pinto', 120],
      ['Cristian Moris', 109], ['Daniel Guzman', 98], ['Jorge Silva', 93]
    ]
  },
  'Copa América-2024': {
    anio: 2024,
    competencia: 'Copa América',
    filas: [
      ['JC Vilchez', 131], ['Miguel Abad', 110], ['Jorge Silva', 109], ['Carlos Titus', 109],
      ['Daniel Guzman', 108], ['Luis Castillo', 92], ['Jorge Diaz', 90], ['JC Alburquenque', 89],
      ['Christian Slater', 87], ['Alejandro Varas', 85], ['Cristian Moris', 83], ['Raul Pinto', 83],
      ['Alvaro Navarro', 83], ['Gerson Gonzalez', 79], ['Alfredo Ferrada', 78],
      ['Gustavo Ugarte', 69], ['Juan Amestica', 69]
    ]
  },
  'Torneo Nacional-2025': {
    anio: 2025,
    competencia: 'Torneo Nacional',
    filas: [
      ['Juan Oyanedel', 301], ['Daniel Guzman', 295], ['Juan Amestica', 269], ['Alvaro Navarro', 264],
      ['Luis Castillo', 239], ['Gerson Gonzalez', 229], ['Christian Slater', 227], ['Jorge Silva', 222],
      ['Raul Pinto', 203], ['Ricardo Gaete', 200], ['Jorge Diaz', 190], ['Miguel Abad', 187],
      ['Gustavo Ugarte', 129], ['Alejandro Varas', 79]
    ]
  },
  'Copa Libertadores-2025': {
    anio: 2025,
    competencia: 'Copa Libertadores',
    filas: [
      ['Miguel Abad', 274], ['Daniel Guzman', 273], ['Luis Castillo', 269], ['Christian Slater', 255],
      ['Jorge Silva', 244], ['Jorge Diaz', 212], ['Gerson Gonzalez', 207], ['Juan Amestica', 201],
      ['Alejandro Varas', 184], ['Gustavo Ugarte', 159]
    ]
  },
  'Copa Sudamericana-2025': {
    anio: 2025,
    competencia: 'Copa Sudamericana',
    filas: [
      ['Miguel Abad', 235], ['Christian Slater', 224], ['Luis Castillo', 207], ['Jorge Silva', 206],
      ['Juan Amestica', 204], ['Daniel Guzman', 203], ['Alejandro Varas', 195], ['Gustavo Ugarte', 194],
      ['Gerson Gonzalez', 185]
    ]
  }
};

// Normaliza para comparar nombres sin acentos/mayúsculas/espacios extra
const normalizar = (s) => (s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().trim().replace(/\s+/g, ' ');

const mejorMatch = (nombreOriginal, usuarios) => {
  const norm = normalizar(nombreOriginal);
  // 1) match exacto
  let encontrado = usuarios.find(u => normalizar(u.nombre) === norm);
  if (encontrado) return encontrado.id;
  // 2) iniciales tipo "JC Vilchez" -> cada palabra del nombre real empieza
  // con la letra correspondiente, y el apellido coincide como substring
  const partes = norm.split(' ');
  if (partes.length >= 2) {
    const apellido = partes[partes.length - 1];
    encontrado = usuarios.find(u => normalizar(u.nombre).includes(apellido));
    if (encontrado) return encontrado.id;
  }
  // 3) substring en cualquier dirección
  encontrado = usuarios.find(u => normalizar(u.nombre).includes(norm) || norm.includes(normalizar(u.nombre)));
  return encontrado ? encontrado.id : '';
};

export default function RankingUnificadoHistorico() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState(null);
  const [datos, setDatos] = useState({ columnas: [], jugadores: [] });
  const [loading, setLoading] = useState(true);
  const [modo, setModo] = useState('total'); // 'total' | 'promedio'

  // Estado del formulario de carga (solo admin)
  const [usuarios, setUsuarios] = useState([]);
  const [presetKey, setPresetKey] = useState('');
  const [filasForm, setFilasForm] = useState([]); // [{ nombreOriginal, usuario_id, puntos }]
  const [anioForm, setAnioForm] = useState(2025);
  const [competenciaForm, setCompetenciaForm] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [creandoIdx, setCreandoIdx] = useState(null);

  // Filtro de año de la tabla principal: "todos" = una sola fila por
  // jugador con el total/promedio de TODO (sin desglosar por competencia),
  // un año puntual = el detalle de ese año (columna por competencia jugada
  // esa temporada).
  const [anioFiltro, setAnioFiltro] = useState('todos');

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setUsuario(payload);
      } catch {
        setUsuario(null);
      }
    }
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    try {
      setLoading(true);
      const res = await fetch(buildApiUrl('/api/rankings-historicos/unificado-historico'));
      const data = await res.json();
      setDatos(data);
    } catch (err) {
      console.error('Error cargando ranking unificado histórico:', err);
    } finally {
      setLoading(false);
    }
  };

  const cargarUsuariosAdmin = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(buildApiUrl('/api/usuarios/lista'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setUsuarios(data);
    } catch (err) {
      console.error('Error cargando usuarios:', err);
    }
  };

  useEffect(() => {
    if (usuario?.rol === 'admin') cargarUsuariosAdmin();
  }, [usuario]);

  const aplicarPreset = (key) => {
    setPresetKey(key);
    if (!key) {
      setFilasForm([]);
      return;
    }
    const preset = PRESETS[key];
    setAnioForm(preset.anio);
    setCompetenciaForm(preset.competencia);
    setFilasForm(preset.filas.map(([nombreOriginal, puntos]) => ({
      nombreOriginal,
      usuario_id: usuarios.length > 0 ? mejorMatch(nombreOriginal, usuarios) : '',
      puntos
    })));
  };

  const actualizarFila = (idx, campo, valor) => {
    setFilasForm(prev => prev.map((f, i) => i === idx ? { ...f, [campo]: valor } : f));
  };

  // Crea un usuario "histórico" (solo nombre, sin email/contraseña reales,
  // sin quedar adherido a ninguna competencia) para una fila que no matcheó
  // con nadie de la lista, y lo asigna automáticamente a esa fila.
  const crearUsuarioParaFila = async (idx) => {
    const fila = filasForm[idx];
    if (!confirm(`¿Crear un usuario nuevo llamado "${fila.nombreOriginal}"? Quedará sin email/contraseña real y sin estar adherido a ninguna competencia -- solo para poder asignarle este puntaje histórico.`)) return;

    try {
      setCreandoIdx(idx);
      const token = localStorage.getItem('token');
      const res = await fetch(buildApiUrl('/api/usuarios/crear-historico'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nombre: fila.nombreOriginal })
      });
      if (res.ok) {
        const data = await res.json();
        setUsuarios(prev => [...prev, data.usuario].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
        actualizarFila(idx, 'usuario_id', data.usuario.id);
      } else {
        const error = await res.json();
        alert(`❌ Error: ${error.error}`);
      }
    } catch (err) {
      console.error('Error creando usuario histórico:', err);
      alert('Error creando usuario histórico');
    } finally {
      setCreandoIdx(null);
    }
  };

  const guardarCarga = async () => {
    const entradas = filasForm
      .filter(f => f.usuario_id)
      .map(f => ({ usuario_id: parseInt(f.usuario_id, 10), puntos: parseInt(f.puntos, 10) || 0 }));

    if (entradas.length === 0) {
      alert('No hay filas con un usuario asignado para guardar.');
      return;
    }
    if (entradas.length < filasForm.length) {
      if (!confirm(`${filasForm.length - entradas.length} fila(s) no tienen usuario asignado y se van a omitir. ¿Continuar?`)) return;
    }

    try {
      setGuardando(true);
      const token = localStorage.getItem('token');
      const res = await fetch(buildApiUrl('/api/rankings-historicos/totales'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ anio: anioForm, competencia: competenciaForm, entradas })
      });
      if (res.ok) {
        const data = await res.json();
        alert(`✅ ${data.mensaje}`);
        setPresetKey('');
        setFilasForm([]);
        cargarDatos();
      } else {
        const error = await res.json();
        alert(`❌ Error: ${error.error}`);
      }
    } catch (err) {
      console.error('Error guardando carga:', err);
      alert('Error guardando carga');
    } finally {
      setGuardando(false);
    }
  };

  const aniosDisponibles = useMemo(() => {
    const set = new Set(datos.columnas.map(c => c.anio));
    return Array.from(set).sort((a, b) => a - b);
  }, [datos.columnas]);

  // "todos" = columnas ocultas, una sola fila por jugador con el total y
  // promedio de TODO combinado. Un año puntual = solo las columnas
  // (competencias) jugadas ESE año, con el total/promedio recalculado para
  // ese año nada más.
  const columnasFiltradas = useMemo(() => {
    if (anioFiltro === 'todos') return [];
    const anioNum = parseInt(anioFiltro, 10);
    return datos.columnas.filter(c => c.anio === anioNum);
  }, [datos.columnas, anioFiltro]);

  const jugadoresCalculados = useMemo(() => {
    if (anioFiltro === 'todos') {
      return datos.jugadores.map(j => ({
        ...j,
        totalMostrado: j.puntos_totales,
        promedioMostrado: j.promedio,
        jugoEsteFiltro: j.competencias_jugadas > 0
      }));
    }
    const keysFiltradas = columnasFiltradas.map(c => `${c.anio}|${c.competencia}`);
    return datos.jugadores
      .map(j => {
        let total = 0;
        let count = 0;
        keysFiltradas.forEach(k => {
          if (j.puntos[k] !== undefined) {
            total += j.puntos[k];
            count += 1;
          }
        });
        return {
          ...j,
          totalMostrado: total,
          promedioMostrado: count > 0 ? Math.round((total / count) * 100) / 100 : 0,
          jugoEsteFiltro: count > 0
        };
      })
      .filter(j => j.jugoEsteFiltro);
  }, [datos.jugadores, anioFiltro, columnasFiltradas]);

  const jugadoresOrdenados = useMemo(() => {
    const copia = [...jugadoresCalculados];
    if (modo === 'promedio') {
      copia.sort((a, b) => b.promedioMostrado - a.promedioMostrado || b.totalMostrado - a.totalMostrado || a.nombre.localeCompare(b.nombre, 'es'));
    } else {
      copia.sort((a, b) => b.totalMostrado - a.totalMostrado || a.nombre.localeCompare(b.nombre, 'es'));
    }
    return copia;
  }, [jugadoresCalculados, modo]);

  if (loading) return <div className="loading">Cargando ranking unificado histórico...</div>;

  return (
    <div className="app-dark-shell">
    <div className="container mt-4 mb-5">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <button className="btn btn-outline-secondary" onClick={() => navigate('/rankings-historicos')}>
          ← Volver a Rankings Históricos
        </button>
      </div>

      <h1 className="text-center mb-1">🏆🕰️ Ranking Unificado Histórico</h1>
      <p className="text-center text-muted mb-3">
        Suma de puntos de todas las competencias y todas las temporadas (Torneo Nacional, Copa Libertadores,
        Copa Sudamericana, Mundial, Eurocopa, Copa América) -- no incluye Copa Gino Pérez.
      </p>

      {usuario?.rol === 'admin' && (
        <div className="card mb-4">
          <div className="card-header bg-dark text-white">
            <strong>Admin: cargar puntaje total de una temporada ya cerrada</strong>
          </div>
          <div className="card-body">
            <div className="row g-2 align-items-end mb-3">
              <div className="col-auto">
                <label className="form-label mb-0">Plantilla</label>
                <select className="form-select" value={presetKey} onChange={(e) => aplicarPreset(e.target.value)}>
                  <option value="">-- Elegir dataset a cargar --</option>
                  {Object.keys(PRESETS).map(key => (
                    <option key={key} value={key}>{key.replace('-', ' ')}</option>
                  ))}
                </select>
              </div>
              <div className="col-auto">
                <label className="form-label mb-0">Año</label>
                <input type="number" className="form-control" value={anioForm} onChange={(e) => setAnioForm(parseInt(e.target.value, 10))} style={{ width: 100 }} />
              </div>
              <div className="col-auto">
                <label className="form-label mb-0">Competencia</label>
                <input type="text" className="form-control" value={competenciaForm} onChange={(e) => setCompetenciaForm(e.target.value)} />
              </div>
            </div>

            {filasForm.length > 0 && (
              <>
                <div className="table-responsive mb-3">
                  <table className="table table-sm">
                    <thead>
                      <tr>
                        <th>Nombre en la captura</th>
                        <th>Usuario (confirmar/corregir)</th>
                        <th>Puntos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasForm.map((fila, idx) => (
                        <tr key={idx} className={!fila.usuario_id ? 'table-warning' : ''}>
                          <td>{fila.nombreOriginal}</td>
                          <td>
                            <div className="d-flex gap-1">
                              <select
                                className="form-select form-select-sm"
                                value={fila.usuario_id}
                                onChange={(e) => actualizarFila(idx, 'usuario_id', e.target.value)}
                              >
                                <option value="">-- Sin asignar (se omite) --</option>
                                {usuarios.map(u => (
                                  <option key={u.id} value={u.id}>{u.nombre}</option>
                                ))}
                              </select>
                              {!fila.usuario_id && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-dark text-nowrap"
                                  onClick={() => crearUsuarioParaFila(idx)}
                                  disabled={creandoIdx === idx}
                                  title={`Crear usuario nuevo "${fila.nombreOriginal}"`}
                                >
                                  {creandoIdx === idx ? '...' : `➕ Crear "${fila.nombreOriginal}"`}
                                </button>
                              )}
                            </div>
                          </td>
                          <td style={{ width: 100 }}>
                            <input
                              type="number"
                              className="form-control form-control-sm"
                              value={fila.puntos}
                              onChange={(e) => actualizarFila(idx, 'puntos', e.target.value)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className="btn btn-success" onClick={guardarCarga} disabled={guardando}>
                  {guardando ? 'Guardando...' : `💾 Guardar ${competenciaForm} ${anioForm}`}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap justify-content-center align-items-center gap-3 mb-4">
        <div className="btn-group" role="group">
          <button type="button" className={`btn ${modo === 'total' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setModo('total')}>
            Por Puntaje Total
          </button>
          <button type="button" className={`btn ${modo === 'promedio' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setModo('promedio')}>
            Por Promedio
          </button>
        </div>

        <label className="d-flex align-items-center gap-2 mb-0">
          📅 Año:
          <select className="form-select" style={{ width: 'auto' }} value={anioFiltro} onChange={(e) => setAnioFiltro(e.target.value)}>
            <option value="todos">Todos los años (total combinado)</option>
            {aniosDisponibles.map(anio => (
              <option key={anio} value={anio}>{anio} (detalle)</option>
            ))}
          </select>
        </label>
      </div>

      {modo === 'promedio' && (
        <p className="text-center text-muted small mb-4">
          Promedio = puntos totales ÷ cantidad de competencias/temporadas en las que el jugador participó.
        </p>
      )}

      {datos.jugadores.length === 0 ? (
        <div className="alert alert-info text-center">Todavía no hay datos cargados para el ranking unificado histórico.</div>
      ) : jugadoresOrdenados.length === 0 ? (
        <div className="alert alert-info text-center">Nadie tiene puntaje cargado para ese año.</div>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover table-bordered align-middle">
            <thead className="table-dark">
              <tr>
                <th className="text-center" style={{ width: 60 }}>#</th>
                <th>Jugador</th>
                {columnasFiltradas.map(c => (
                  <th key={`${c.anio}|${c.competencia}`} className="text-center small">
                    {c.competencia}
                  </th>
                ))}
                <th className={`text-center ${modo === 'total' ? 'bg-primary' : ''}`}>Total</th>
                <th className={`text-center ${modo === 'promedio' ? 'bg-primary' : ''}`}>Promedio</th>
              </tr>
            </thead>
            <tbody>
              {jugadoresOrdenados.map((j, idx) => {
                const posicion = idx + 1;
                const foto = fotoUrl(j.foto_perfil);
                return (
                  <tr key={j.usuario_id} className={posicion <= 3 ? 'table-warning' : ''}>
                    <td className="text-center fw-bold">{medalla(posicion) || posicion}</td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        {foto && <img src={foto} alt={j.nombre} style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', border: '2px solid #ddd' }} />}
                        <span className="fw-bold">{j.nombre}</span>
                      </div>
                    </td>
                    {columnasFiltradas.map(c => {
                      const key = `${c.anio}|${c.competencia}`;
                      const pts = j.puntos[key];
                      return (
                        <td key={key} className="text-center">
                          {pts !== undefined ? pts : <span className="text-muted">-</span>}
                        </td>
                      );
                    })}
                    <td className="text-center">
                      <span className={`badge fs-6 ${modo === 'total' ? 'bg-primary' : 'bg-secondary'}`}>{j.totalMostrado} pts</span>
                    </td>
                    <td className="text-center">
                      <span className={`badge fs-6 ${modo === 'promedio' ? 'bg-primary' : 'bg-secondary'}`}>{j.promedioMostrado.toFixed(2)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
    </div>
  );
}
