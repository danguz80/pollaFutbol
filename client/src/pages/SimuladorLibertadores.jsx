import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import NavegacionLibertadores from "../components/NavegacionLibertadores";
import { getLogoEquipo } from "../utils/libertadoresLogos.jsx";
import { obtenerJornadaActual } from '../utils/jornadaActual';

const API_BASE_URL = import.meta.env.VITE_API_URL;

export default function SimuladorLibertadores() {
  const navigate = useNavigate();
  const [jornadas, setJornadas] = useState([]);
  const [jornadaSeleccionada, setJornadaSeleccionada] = useState("");
  const [partidos, setPartidos] = useState([]);
  const [pronosticos, setPronosticos] = useState([]);
  const [rankingJornada, setRankingJornada] = useState([]);
  const [rankingAcumulado, setRankingAcumulado] = useState([]);

  // Estados simulados
  const [resultadosSimulados, setResultadosSimulados] = useState({});
  const [rankingJornadaSimulado, setRankingJornadaSimulado] = useState([]);
  const [rankingAcumuladoSimulado, setRankingAcumuladoSimulado] = useState([]);

  // Solo para Jornada 10: puntos reales ya guardados de Campeón/Subcampeón
  // (por nombre de jugador, para poder restarlos antes de simular) y las
  // reglas de puntuación configuradas para esa fase (no asumir 15/8 fijo).
  const [puntosClasificacionRealJ10, setPuntosClasificacionRealJ10] = useState({});
  const [reglasCampeonSubcampeon, setReglasCampeonSubcampeon] = useState({ puntosCampeon: 15, puntosSubcampeon: 8 });

  // Cargar jornadas al montar
  useEffect(() => {
    const cargarJornadas = async () => {
      try {
        const token = localStorage.getItem("token");
        const res = await fetch(`${API_BASE_URL}/api/libertadores/jornadas`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        setJornadas(data);
        setJornadaSeleccionada((await obtenerJornadaActual('libertadores')).ver);
      } catch (err) {
        console.error("Error cargando jornadas:", err);
      }
    };
    cargarJornadas();
  }, []);

  // Cargar datos cuando se selecciona una jornada
  useEffect(() => {
    if (!jornadaSeleccionada) return;
    cargarDatosJornada();
  }, [jornadaSeleccionada]);

  const cargarDatosJornada = async () => {
    try {
      const token = localStorage.getItem("token");

      // Cargar partidos
      const resPartidos = await fetch(
        `${API_BASE_URL}/api/libertadores/jornadas/${jornadaSeleccionada}/partidos`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const dataPartidos = await resPartidos.json();
      setPartidos(dataPartidos);

      // Inicializar resultados: usar resultados reales si existen, vacío si no
      const resultados = {};
      dataPartidos.forEach(p => {
        if (p.goles_local !== null && p.goles_visita !== null) {
          resultados[p.id] = {
            golesLocal: p.goles_local,
            golesVisita: p.goles_visita,
            esReal: true
          };
        } else {
          resultados[p.id] = {
            golesLocal: "",
            golesVisita: "",
            esReal: false
          };
        }
      });
      setResultadosSimulados(resultados);

      // Cargar pronósticos de todos los usuarios para esta jornada
      const resPronosticos = await fetch(
        `${API_BASE_URL}/api/libertadores-pronosticos/todos/jornada/${jornadaSeleccionada}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const dataPronosticos = await resPronosticos.json();
      setPronosticos(dataPronosticos);

      // Cargar ranking de jornada actual (REAL)
      const resRankingJornada = await fetch(
        `${API_BASE_URL}/api/libertadores-rankings/jornada/${jornadaSeleccionada}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const dataRankingJornada = await resRankingJornada.json();
      setRankingJornada(dataRankingJornada);
      setRankingJornadaSimulado(dataRankingJornada);

      // Cargar ranking acumulado (REAL hasta jornada seleccionada)
      const resRankingAcumulado = await fetch(
        `${API_BASE_URL}/api/libertadores-rankings/acumulado/${jornadaSeleccionada}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const dataRankingAcumulado = await resRankingAcumulado.json();
      setRankingAcumulado(dataRankingAcumulado);
      setRankingAcumuladoSimulado(dataRankingAcumulado);

      // Para J10: puntos reales de Campeón/Subcampeón ya guardados (para
      // restarlos antes de simular) y las reglas de puntuación de esa fase.
      if (Number(jornadaSeleccionada) === 10) {
        const resClasificacion = await fetch(
          `${API_BASE_URL}/api/libertadores-clasificacion/puntos-clasificacion?jornada_numero=10`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const dataClasificacion = await resClasificacion.json();
        const totales = {};
        (dataClasificacion || []).forEach(row => {
          if (row.fase_clasificado === 'CAMPEON' || row.fase_clasificado === 'SUBCAMPEON') {
            totales[row.usuario_nombre] = (totales[row.usuario_nombre] || 0) + (Number(row.puntos) || 0);
          }
        });
        setPuntosClasificacionRealJ10(totales);

        const resReglas = await fetch(`${API_BASE_URL}/api/libertadores-puntuacion/reglas`);
        const dataReglas = await resReglas.json();
        const puntosCampeon = (dataReglas || []).find(r => r.fase === 'CAMPEÓN' && r.concepto.includes('Campeón'))?.puntos ?? 15;
        const puntosSubcampeon = (dataReglas || []).find(r => r.fase === 'CAMPEÓN' && r.concepto.includes('Subcampeón'))?.puntos ?? 8;
        setReglasCampeonSubcampeon({ puntosCampeon, puntosSubcampeon });
      } else {
        setPuntosClasificacionRealJ10({});
      }
    } catch (err) {
      console.error("Error cargando datos:", err);
    }
  };

  const handleResultadoChange = (partidoId, campo, valor) => {
    setResultadosSimulados(prev => ({
      ...prev,
      [partidoId]: {
        ...prev[partidoId],
        [campo]: valor === "" ? "" : parseInt(valor)
      }
    }));
  };

  const calcularPuntos = (pronostico, partido, resultado, partidoFinalId) => {
    if (resultado.golesLocal === "" || resultado.golesVisita === "") return 0;

    const golesLocalReal = resultado.golesLocal;
    const golesVisitaReal = resultado.golesVisita;
    let golesLocalPron = pronostico.goles_local;
    let golesVisitaPron = pronostico.goles_visita;
    let puntosExacto = 5;
    let puntosDiferencia = 3;
    let puntosSigno = 1;

    // El partido FINAL de Jornada 10 se guarda de forma genérica: el
    // marcador almacenado en libertadores_pronosticos corresponde a los
    // finalistas que ESE usuario pronosticó (final_virtual), no
    // necesariamente a los finalistas reales -- y puede quedar una fila
    // vieja sin actualizar si antes coincidían y dejaron de hacerlo. Si sus
    // equipos pronosticados no son los dos que juegan la final real, no
    // corresponde sumar (ni mover) puntos por este partido pase lo que pase
    // con el marcador simulado. Además la FINAL usa una escala de puntos
    // más alta (10/7/4) que el resto de los partidos, igual que en
    // calcularPuntosLibertadores.js.
    // Se identifica el partido FINAL por posición (el último de los 5 de
    // J10, igual que JornadaLibertadores.jsx) y no por un id fijo: el id
    // "456" usado en el resto del sistema puede no ser el real para esta
    // edición (ver bug de 404 en /api/libertadores/partidos/456).
    if (partidoFinalId && partido.id === partidoFinalId) {
      const equipoLocalPron = pronostico.final_virtual_local;
      const equipoVisitaPron = pronostico.final_virtual_visita;

      if (!equipoLocalPron || !equipoVisitaPron) return 0;

      const mismoOrden = equipoLocalPron === partido.nombre_local && equipoVisitaPron === partido.nombre_visita;
      const ordenInvertido = equipoLocalPron === partido.nombre_visita && equipoVisitaPron === partido.nombre_local;

      if (!mismoOrden && !ordenInvertido) return 0;

      golesLocalPron = ordenInvertido ? pronostico.final_virtual_goles_visita : pronostico.final_virtual_goles_local;
      golesVisitaPron = ordenInvertido ? pronostico.final_virtual_goles_local : pronostico.final_virtual_goles_visita;

      puntosExacto = 10;
      puntosDiferencia = 7;
      puntosSigno = 4;
    }

    if (golesLocalPron === null || golesLocalPron === undefined || golesVisitaPron === null || golesVisitaPron === undefined) {
      return 0;
    }

    // Resultado exacto
    if (golesLocalPron === golesLocalReal && golesVisitaPron === golesVisitaReal) {
      return puntosExacto * (partido.bonus || 1);
    }

    // Misma diferencia (y mismo signo)
    const difReal = golesLocalReal - golesVisitaReal;
    const difPron = golesLocalPron - golesVisitaPron;
    if (Math.abs(difPron) === Math.abs(difReal) && Math.sign(difPron) === Math.sign(difReal)) {
      return puntosDiferencia * (partido.bonus || 1);
    }

    // Solo ganador/empate (signo)
    if (Math.sign(difPron) === Math.sign(difReal)) {
      return puntosSigno * (partido.bonus || 1);
    }

    return 0;
  };

  const simularRankings = () => {
    const hayResultados = Object.values(resultadosSimulados).some(
      r => r.golesLocal !== "" && r.golesVisita !== ""
    );

    if (!hayResultados) {
      setRankingJornadaSimulado(rankingJornada);
      setRankingAcumuladoSimulado(rankingAcumulado);
      return;
    }

    // Mapa de fotos
    const fotosMap = {};
    rankingAcumulado.forEach(j => {
      fotosMap[j.nombre] = j.foto_perfil;
    });

    // Calcular puntos de la jornada simulada
    const puntosJornada = {};

    // Jornada 10 = 4 partidos de semifinal (IDA+VUELTA x2) + 1 Final, en ese
    // orden (fecha, id) -- igual criterio que JornadaLibertadores.jsx.
    const partidoFinalId = partidos.length === 5 ? partidos[partidos.length - 1].id : null;

    pronosticos.forEach(pron => {
      const partido = partidos.find(p => p.id === pron.partido_id);
      if (!partido) return;

      const resultado = resultadosSimulados[partido.id];

      // Los partidos con resultado REAL (ya jugados, inputs deshabilitados)
      // no se recalculan con la fórmula genérica del simulador -- se
      // reutiliza el puntaje ya guardado por el cálculo real, que usa
      // reglas de puntuación configurables por fase (pueden no ser 5/3/1).
      // Si se recalculara aquí, cualquier partido real cuya regla difiera
      // del default quedaría con un puntaje distinto apenas se dispara el
      // recálculo (al tocar cualquier input), y esa diferencia no se
      // revierte aunque luego se borren los inputs. Solo se calcula con
      // calcularPuntos() el/los partido(s) aún pendientes (ej. la Final).
      const puntos = resultado.esReal
        ? Number(pron.puntos_reales) || 0
        : calcularPuntos(pron, partido, resultado, partidoFinalId);

      const nombre = pron.usuario;

      if (!puntosJornada[nombre]) {
        puntosJornada[nombre] = {
          nombre,
          foto_perfil: pron.usuario_foto_perfil || fotosMap[nombre] || null,
          puntos_jornada: 0
        };
      }
      puntosJornada[nombre].puntos_jornada += puntos;
    });

    // Ranking de jornada simulado
    const nuevoRankingJornada = Object.values(puntosJornada)
      .sort((a, b) => b.puntos_jornada - a.puntos_jornada);
    setRankingJornadaSimulado(nuevoRankingJornada);

    // Puntos de Campeón/Subcampeón simulados (solo J10): se evalúan de forma
    // independiente por equipo -- acertar un finalista y su puesto (campeón o
    // subcampeón) suma esos puntos aunque el OTRO finalista pronosticado no
    // sea el real (no son excluyentes), igual que ya corrige
    // calcularPuntosLibertadores.js. Se usa el campeón/subcampeón que
    // resultaría del marcador SIMULADO de la Final (sin penales, el
    // simulador no tiene esos inputs), comparado contra lo que cada usuario
    // pronosticó en su propio final_virtual.
    const puntosClasificacionSimulado = {};
    if (partidoFinalId) {
      const partidoFinal = partidos.find(p => p.id === partidoFinalId);
      const resultadoFinal = resultadosSimulados[partidoFinalId];

      let campeonSimulado = null;
      let subcampeonSimulado = null;
      if (partidoFinal && resultadoFinal && resultadoFinal.golesLocal !== "" && resultadoFinal.golesVisita !== "") {
        if (resultadoFinal.golesLocal > resultadoFinal.golesVisita) {
          campeonSimulado = partidoFinal.nombre_local;
          subcampeonSimulado = partidoFinal.nombre_visita;
        } else if (resultadoFinal.golesVisita > resultadoFinal.golesLocal) {
          campeonSimulado = partidoFinal.nombre_visita;
          subcampeonSimulado = partidoFinal.nombre_local;
        }
        // Empate: el simulador no tiene inputs de penales, no se define
        // campeón/subcampeón simulado (igual que "Pendiente").
      }

      if (campeonSimulado || subcampeonSimulado) {
        const finalVirtualPorUsuario = {};
        pronosticos.forEach(pron => {
          if (!finalVirtualPorUsuario[pron.usuario] && pron.final_virtual_local && pron.final_virtual_visita) {
            finalVirtualPorUsuario[pron.usuario] = pron;
          }
        });

        Object.entries(finalVirtualPorUsuario).forEach(([nombre, pron]) => {
          const golesLocalPron = (Number(pron.final_virtual_goles_local) || 0) + (Number(pron.final_virtual_penales_local) || 0);
          const golesVisitaPron = (Number(pron.final_virtual_goles_visita) || 0) + (Number(pron.final_virtual_penales_visita) || 0);

          let campeonPronosticado = null;
          let subcampeonPronosticado = null;
          if (golesLocalPron > golesVisitaPron) {
            campeonPronosticado = pron.final_virtual_local;
            subcampeonPronosticado = pron.final_virtual_visita;
          } else if (golesVisitaPron > golesLocalPron) {
            campeonPronosticado = pron.final_virtual_visita;
            subcampeonPronosticado = pron.final_virtual_local;
          }

          const aciertoCampeon = campeonSimulado && campeonPronosticado === campeonSimulado;
          const aciertoSubcampeon = subcampeonSimulado && subcampeonPronosticado === subcampeonSimulado;

          puntosClasificacionSimulado[nombre] =
            (aciertoCampeon ? reglasCampeonSubcampeon.puntosCampeon : 0) +
            (aciertoSubcampeon ? reglasCampeonSubcampeon.puntosSubcampeon : 0);
        });
      }
    }

    // Ranking acumulado simulado
    const nuevoRankingAcumulado = rankingAcumulado.map(jugador => {
      const puntosRealesJornada = rankingJornada.find(j => j.nombre === jugador.nombre)?.puntos_jornada || 0;
      const puntosSimuladosJornada = puntosJornada[jugador.nombre]?.puntos_jornada || 0;
      const puntosClasificacionReal = puntosClasificacionRealJ10[jugador.nombre] || 0;
      const puntosClasificacionSimuladoUsuario = puntosClasificacionSimulado[jugador.nombre] || 0;

      return {
        ...jugador,
        puntos_acumulados: jugador.puntos_acumulados
          - puntosRealesJornada + puntosSimuladosJornada
          - puntosClasificacionReal + puntosClasificacionSimuladoUsuario
      };
    }).sort((a, b) => b.puntos_acumulados - a.puntos_acumulados);

    setRankingAcumuladoSimulado(nuevoRankingAcumulado);
  };

  // Recalcular cuando cambien los resultados
  useEffect(() => {
    if (partidos.length > 0 && pronosticos.length > 0) {
      simularRankings();
    }
  }, [resultadosSimulados]);

  const limpiarSimulacion = () => {
    const resultados = {};
    partidos.forEach(p => {
      if (p.goles_local !== null && p.goles_visita !== null) {
        resultados[p.id] = { golesLocal: p.goles_local, golesVisita: p.goles_visita, esReal: true };
      } else {
        resultados[p.id] = { golesLocal: "", golesVisita: "", esReal: false };
      }
    });
    setResultadosSimulados(resultados);
    setRankingJornadaSimulado(rankingJornada);
    setRankingAcumuladoSimulado(rankingAcumulado);
  };

  const jornadasOrdenadas = [...jornadas].sort((a, b) => a.numero - b.numero);

  return (
    <div className="app-dark-shell">
    <div className="container mt-4">
      <NavegacionLibertadores />

      <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-4">
        <h2 className="mb-0 text-ink-950">🎮 Simulador de Resultados - Copa Libertadores</h2>
        <button className="btn btn-secondary" onClick={() => navigate("/libertadores")}>
          ← Volver
        </button>
      </div>

      <div className="alert alert-info">
        <strong>ℹ️ Simulador:</strong> Prueba diferentes resultados y ve cómo cambiarían los rankings.
        Los datos NO se guardan en la base de datos. Al recargar la página se borra todo.
      </div>

      {/* Selector de Jornada */}
      <div className="card mb-4">
        <div className="card-header">
          <h5>Seleccionar Jornada</h5>
        </div>
        <div className="card-body">
          <select
            className="form-select"
            value={jornadaSeleccionada}
            onChange={(e) => setJornadaSeleccionada(e.target.value)}
          >
            <option value="">-- Seleccione una jornada --</option>
            {jornadasOrdenadas.map((j) => (
              <option key={j.id} value={j.numero}>
                Jornada {j.numero} - {j.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Partidos y Resultados Simulados */}
      {jornadaSeleccionada && partidos.length > 0 && (
        <div className="card mb-4">
          <div className="card-header d-flex justify-content-between align-items-center">
            <h5>⚽ Resultados Simulados - Jornada {jornadaSeleccionada}</h5>
            <button className="btn btn-sm btn-warning" onClick={limpiarSimulacion}>
              🗑️ Limpiar Todo
            </button>
          </div>
          <div className="card-body">
            <div className="table-responsive">
              <table className="table table-bordered">
                <thead className="table-dark">
                  <tr className="text-center">
                    <th>Local</th>
                    <th>Goles Local</th>
                    <th>Goles Visita</th>
                    <th>Visita</th>
                  </tr>
                </thead>
                <tbody>
                  {partidos.map((partido) => {
                    const resultado = resultadosSimulados[partido.id];
                    const esReal = resultado?.esReal;

                    return (
                      <tr key={partido.id}>
                        <td className="text-end">
                          <div className="d-flex align-items-center justify-content-end gap-2">
                            <span>{partido.nombre_local}</span>
                            <img
                              src={getLogoEquipo(partido.nombre_local)}
                              alt={partido.nombre_local}
                              style={{ width: "25px", height: "25px", objectFit: "contain" }}
                              onError={(e) => { e.target.style.display = "none"; }}
                            />
                          </div>
                        </td>
                        <td className="text-center" style={{ width: "120px" }}>
                          <input
                            type="number"
                            min="0"
                            max="20"
                            className="form-control form-control-sm text-center"
                            value={resultado?.golesLocal ?? ""}
                            onChange={(e) => handleResultadoChange(partido.id, "golesLocal", e.target.value)}
                            disabled={esReal}
                            style={esReal ? { backgroundColor: "#e9ecef", fontWeight: "bold" } : {}}
                            title={esReal ? "Resultado real - No modificable" : ""}
                          />
                        </td>
                        <td className="text-center" style={{ width: "120px" }}>
                          <input
                            type="number"
                            min="0"
                            max="20"
                            className="form-control form-control-sm text-center"
                            value={resultado?.golesVisita ?? ""}
                            onChange={(e) => handleResultadoChange(partido.id, "golesVisita", e.target.value)}
                            disabled={esReal}
                            style={esReal ? { backgroundColor: "#e9ecef", fontWeight: "bold" } : {}}
                            title={esReal ? "Resultado real - No modificable" : ""}
                          />
                        </td>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            <img
                              src={getLogoEquipo(partido.nombre_visita)}
                              alt={partido.nombre_visita}
                              style={{ width: "25px", height: "25px", objectFit: "contain" }}
                              onError={(e) => { e.target.style.display = "none"; }}
                            />
                            <span>{partido.nombre_visita}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Rankings Simulados */}
      {jornadaSeleccionada && rankingJornadaSimulado.length > 0 && (
        <div className="row">
          <div className="col-md-6 mb-4">
            <div className="card">
              <div className="card-header bg-danger text-white">
                <h5>🏆 Ranking Jornada {jornadaSeleccionada} (Simulado)</h5>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-sm table-striped">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Jugador</th>
                        <th className="text-end">Puntos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankingJornadaSimulado.map((jugador, index) => (
                        <tr key={jugador.nombre}>
                          <td>{index + 1}</td>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              {jugador.foto_perfil && (
                                <img
                                  src={jugador.foto_perfil}
                                  alt={jugador.nombre}
                                  style={{ width: "30px", height: "30px", borderRadius: "50%", objectFit: "cover" }}
                                  onError={(e) => { e.target.style.display = "none"; }}
                                />
                              )}
                              <span>{jugador.nombre}</span>
                            </div>
                          </td>
                          <td className="text-end">
                            <strong>{jugador.puntos_jornada ?? 0}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="col-md-6 mb-4">
            <div className="card">
              <div className="card-header bg-success text-white">
                <h5>📊 Ranking Acumulado (Simulado)</h5>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-sm table-striped">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Jugador</th>
                        <th className="text-end">Puntos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rankingAcumuladoSimulado.map((jugador, index) => (
                        <tr key={jugador.nombre}>
                          <td>{index + 1}</td>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              {jugador.foto_perfil && (
                                <img
                                  src={jugador.foto_perfil}
                                  alt={jugador.nombre}
                                  style={{ width: "30px", height: "30px", borderRadius: "50%", objectFit: "cover" }}
                                  onError={(e) => { e.target.style.display = "none"; }}
                                />
                              )}
                              <span>{jugador.nombre}</span>
                            </div>
                          </td>
                          <td className="text-end">
                            <strong>{jugador.puntos_acumulados ?? 0}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
