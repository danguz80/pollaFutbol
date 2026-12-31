import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import NavegacionLibertadores from '../components/NavegacionLibertadores';
import { LogoEquipo } from '../utils/libertadoresLogos.jsx';
import { TEMPORADA_ACTUAL } from '../utils/temporada';
import ResultadosEnVivo from '../components/ResultadosEnVivo';

const API_URL = import.meta.env.VITE_API_URL;

function useAuth() {
  try {
    const usuario = JSON.parse(localStorage.getItem("usuario"));
    return usuario;
  } catch {
    return null;
  }
}

export default function JornadaLibertadores() {
  const usuario = useAuth();
  const navigate = useNavigate();
  const { numero } = useParams();

  const [jornada, setJornada] = useState(null);
  const [partidos, setPartidos] = useState([]);
  const [pronosticos, setPronosticos] = useState({});
  const [estadisticas, setEstadisticas] = useState({});
  const [mensaje, setMensaje] = useState("");
  const [loading, setLoading] = useState(true);

  // Estados para eliminatorias jornadas 8-10
  const [partidosIda, setPartidosIda] = useState([]); // Para jornada 8: partidos (y resultado real) de jornada 7

  // Estados para jornada 10 (semifinales y final)
  const [equiposFinalistasPronosticados, setEquiposFinalistasPronosticados] = useState([]);
  const [partidoFinal, setPartidoFinal] = useState(null);
  const [pronosticoFinal, setPronosticoFinal] = useState({ 
    goles_local: '', 
    goles_visita: '', 
    penales_local: '', 
    penales_visita: '' 
  });
  const [mostrarCalcularFinalistas, setMostrarCalcularFinalistas] = useState(false);

  const normalizarNombreEquipo = (nombre) =>
    (nombre || '')
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

  useEffect(() => {
    if (!usuario) {
      navigate("/login");
      return;
    }
    
    // Solo permitir acceso si está explícitamente en true
    if (usuario.activo_libertadores !== true) {
      alert("⚠️ No tienes acceso para ingresar pronósticos en la Copa Libertadores. Contacta al administrador.");
      navigate("/");
      return;
    }
    
    cargarDatos();
  }, [numero]);

  // Calcular finalistas basados en pronósticos del usuario (solo jornada 10)
  useEffect(() => {
    if (Number(numero) !== 10) {
      setEquiposFinalistasPronosticados([]);
      setPartidoFinal(null);
      setMostrarCalcularFinalistas(false);
      return;
    }
    
    if (partidos.length === 0) {
      return;
    }

    const partidosSemifinal = partidos.slice(0, 4);
    
    if (partidosSemifinal.length < 4) {
      return;
    }

    if (partidos.length < 5) {
      setEquiposFinalistasPronosticados([]);
      setPartidoFinal(null);
      return;
    }

    // Verificar si hay pronósticos guardados
    const hayPronosticos = partidosSemifinal.some(p => 
      pronosticos[p.id] && 
      (pronosticos[p.id].goles_local !== undefined || pronosticos[p.id].goles_visita !== undefined)
    );

    if (hayPronosticos) {
      setMostrarCalcularFinalistas(true);
    }

    // Verificar que todos los pronósticos de semifinal estén completos para calcular
    const todosPronosticosCompletos = partidosSemifinal.every(p => 
      pronosticos[p.id] && 
      pronosticos[p.id].goles_local !== undefined &&
      pronosticos[p.id].goles_visita !== undefined
    );

    
    if (!todosPronosticosCompletos) {
      return;
    }    // Calcular ganadores basados en PRONÓSTICOS del usuario
    const ganadores = [];
    const partidosIda = [partidosSemifinal[0], partidosSemifinal[2]];
    const partidosVuelta = [partidosSemifinal[1], partidosSemifinal[3]];
    
    partidosIda.forEach((ida, index) => {
      const vuelta = partidosVuelta[index];
      
      const golesIdaLocal = Number(pronosticos[ida.id]?.goles_local ?? 0);
      const golesIdaVisita = Number(pronosticos[ida.id]?.goles_visita ?? 0);
      const golesVueltaLocal = Number(pronosticos[vuelta.id]?.goles_local ?? 0);
      const golesVueltaVisita = Number(pronosticos[vuelta.id]?.goles_visita ?? 0);
      
      const penalesVueltaLocal = Number(pronosticos[vuelta.id]?.penales_local ?? 0);
      const penalesVueltaVisita = Number(pronosticos[vuelta.id]?.penales_visita ?? 0);
      
      const golesEquipoLocal = golesIdaLocal + golesVueltaVisita;
      const golesEquipoVisita = golesIdaVisita + golesVueltaLocal;
      
      let ganador = null;
      
      if (golesEquipoLocal > golesEquipoVisita) {
        ganador = ida.nombre_local;
      } else if (golesEquipoVisita > golesEquipoLocal) {
        ganador = ida.nombre_visita;
      } else {
        if (penalesVueltaLocal > 0 || penalesVueltaVisita > 0) {
          ganador = penalesVueltaLocal > penalesVueltaVisita ? vuelta.nombre_local : vuelta.nombre_visita;
        } else {
          ganador = ida.nombre_local;
        }
      }
      
      if (ganador) {
        ganadores.push(ganador);
      }
    });
    
    const partidoFinalEncontrado = partidos[partidos.length - 1];
    
    setEquiposFinalistasPronosticados(ganadores);
    setPartidoFinal(partidoFinalEncontrado);
  }, [numero, partidos, pronosticos]);

  const cargarDatos = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");

      // Cargar jornada y partidos
      const jornadaRes = await axios.get(`${API_URL}/api/libertadores/jornadas/${numero}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      setJornada(jornadaRes.data);
      setPartidos(jornadaRes.data.partidos || []);

      // Cargar pronósticos guardados (si la jornada está abierta)
      let pronosticosData = [];
      try {
        const pronosticosRes = await axios.get(`${API_URL}/api/libertadores-pronosticos/jornada/${numero}`, {
          headers: { Authorization: `Bearer ${token}` },
          validateStatus: (status) => status < 500 // No lanzar error para 403
        });
        if (pronosticosRes.status === 200) {
          pronosticosData = pronosticosRes.data;
        }
      } catch (err) {
        // Ignorar errores - jornada probablemente cerrada
      }

      const map = {};
      
      pronosticosData.forEach((pr) => {
        map[pr.partido_id] = {
          goles_local: pr.goles_local,
          goles_visita: pr.goles_visita,
          penales_local: pr.penales_local,
          penales_visita: pr.penales_visita
        };
      });
      
      // Para J10, cargar pronóstico de final virtual si existe
      if (Number(numero) === 10 && jornadaRes.data.id) {
        try {
          const finalVirtualRes = await axios.get(
            `${API_URL}/api/libertadores-pronosticos/final-virtual/${jornadaRes.data.id}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          
          if (finalVirtualRes.data) {
            setPronosticoFinal({
              goles_local: finalVirtualRes.data.goles_local ?? '',
              goles_visita: finalVirtualRes.data.goles_visita ?? '',
              penales_local: finalVirtualRes.data.penales_local ?? '',
              penales_visita: finalVirtualRes.data.penales_visita ?? ''
            });
          }
        } catch (err) {
          // No hay pronóstico de final virtual aún
        }
      }
      setPronosticos(map);

      // Si es jornada 8, cargar también jornada 7 (IDA) para calcular el
      // marcador global CONTRA EL RESULTADO REAL y decidir si corresponde
      // mostrar el recuadro de penales. J8 es la única jornada donde se
      // compara pronóstico contra resultado real (arranca "desde cero"
      // respecto de una ida que ya se jugó) — el pronóstico de ida del
      // propio usuario se usa aparte, solo para la tabla de clasificados.
      if (Number(numero) === 8) {
        const jornadaIdaRes = await axios.get(`${API_URL}/api/libertadores/jornadas/7`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setPartidosIda(jornadaIdaRes.data.partidos || []);
      }

      // Cargar estadísticas (solo para fase de grupos)
      if (Number(numero) <= 6) {
        const estadisticasRes = await axios.get(`${API_URL}/api/libertadores-estadisticas/estadisticas`);
        setEstadisticas(estadisticasRes.data);
      }
    } catch (error) {
      console.error('Error cargando datos:', error);
      setMensaje("❌ Error al cargar los datos");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (partidoId, campo, valor) => {
    setPronosticos((prev) => ({
      ...prev,
      [partidoId]: {
        ...prev[partidoId],
        [campo]: valor === "" ? "" : Number(valor),
      },
    }));
  };

  const handleChangeFinal = (campo, valor) => {
    setPronosticoFinal(prev => ({
      ...prev,
      [campo]: valor
    }));
  };

  const borrarPronosticosJornada10 = async () => {
    if (!window.confirm('¿Estás seguro de que quieres borrar TODOS los pronósticos de esta jornada?')) {
      return;
    }
    
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      
      // Borrar todos los pronósticos de esta jornada
      await axios.delete(
        `${API_URL}/api/libertadores-pronosticos/jornada/${numero}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      
      // Resetear estados
      setPronosticos({});
      setPronosticoFinal({ goles_local: '', goles_visita: '', penales_local: '', penales_visita: '' });
      setEquiposFinalistasPronosticados([]);
      setMostrarCalcularFinalistas(false);
      setMensaje('✅ Pronósticos borrados correctamente');
      setTimeout(() => setMensaje(''), 3000);
    } catch (error) {
      console.error('Error borrando pronósticos:', error);
      setMensaje('❌ Error al borrar pronósticos');
    } finally {
      setLoading(false);
    }
  };

  const generarAleatorioTodos = () => {
    const nuevosPronosticos = {};
    partidos.forEach(partido => {
      nuevosPronosticos[partido.id] = {
        goles_local: Math.floor(Math.random() * 4), // 0 a 3
        goles_visita: Math.floor(Math.random() * 4), // 0 a 3
      };
    });

    // En las jornadas de eliminación directa (8, 9, 10): si el marcador
    // global que corresponde evaluar en cada VUELTA queda empatado con estos
    // resultados al azar, hay que generar también los penales al azar — si
    // no, el cruce queda "sin definir" (mismo chequeo que se le muestra al
    // usuario en pantalla para pedirle los penales a mano).
    if (Number(numero) === 8 || Number(numero) === 9 || Number(numero) === 10) {
      partidos.forEach(partido => {
        if (partido.tipo_partido !== 'VUELTA') return;

        let golesIdaLocal = null;
        let golesIdaVisita = null;

        if (Number(numero) === 8) {
          // J8: contra el resultado REAL de la ida (J7), igual que el chequeo en pantalla.
          const localVueltaNorm = normalizarNombreEquipo(partido.nombre_local);
          const visitaVueltaNorm = normalizarNombreEquipo(partido.nombre_visita);
          const partidoIda = partidosIda.find(p =>
            normalizarNombreEquipo(p.nombre_local) === visitaVueltaNorm &&
            normalizarNombreEquipo(p.nombre_visita) === localVueltaNorm
          );
          if (!partidoIda || partidoIda.goles_local === null || partidoIda.goles_visita === null) return;
          golesIdaLocal = Number(partidoIda.goles_local ?? 0);
          golesIdaVisita = Number(partidoIda.goles_visita ?? 0);
        } else {
          // J9/J10: contra la ida de la misma jornada, recién generada al azar.
          const partidoIda = partidos.find(p =>
            p.nombre_local === partido.nombre_visita &&
            p.nombre_visita === partido.nombre_local
          );
          if (!partidoIda || !nuevosPronosticos[partidoIda.id]) return;
          golesIdaLocal = Number(nuevosPronosticos[partidoIda.id].goles_local ?? 0);
          golesIdaVisita = Number(nuevosPronosticos[partidoIda.id].goles_visita ?? 0);
        }

        const golesVueltaLocal = nuevosPronosticos[partido.id].goles_local;
        const golesVueltaVisita = nuevosPronosticos[partido.id].goles_visita;
        const golesEquipoA = golesIdaLocal + golesVueltaVisita;
        const golesEquipoB = golesIdaVisita + golesVueltaLocal;

        if (golesEquipoA === golesEquipoB) {
          let penalesLocal = Math.floor(Math.random() * 5);
          let penalesVisita = Math.floor(Math.random() * 5);
          while (penalesVisita === penalesLocal) {
            penalesVisita = Math.floor(Math.random() * 5);
          }
          nuevosPronosticos[partido.id].penales_local = penalesLocal;
          nuevosPronosticos[partido.id].penales_visita = penalesVisita;
        }
      });
    }

    setPronosticos(nuevosPronosticos);
  };

  const generarAzarFaseGruposCompleta = async () => {
    if (!confirm('¿Estás seguro de completar TODAS las jornadas de fase de grupos (1-6) con resultados aleatorios?')) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      
      // Iterar sobre jornadas 1 a 6
      for (let jornadaNum = 1; jornadaNum <= 6; jornadaNum++) {
        // Obtener jornada para el ID
        const responseJornada = await axios.get(
          `${API_URL}/api/libertadores/jornadas`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const jornadaActual = responseJornada.data.find(j => j.numero === jornadaNum);
        
        if (!jornadaActual) continue;

        // Obtener partidos de la jornada
        const responsePartidos = await axios.get(
          `${API_URL}/api/libertadores/jornadas/${jornadaNum}/partidos`,
          { headers: { Authorization: `Bearer ${token}` } }
        );

        const partidosJornada = responsePartidos.data;
        
        // Enviar pronósticos uno por uno
        for (const partido of partidosJornada) {
          await axios.post(
            `${API_URL}/api/libertadores-pronosticos`,
            {
              partido_id: partido.id,
              jornada_id: jornadaActual.id,
              goles_local: Math.floor(Math.random() * 4),
              goles_visita: Math.floor(Math.random() * 4),
              penales_local: null,
              penales_visita: null
            },
            { 
              headers: { 
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              } 
            }
          );
        }
      }

      alert('✅ Se completaron todas las jornadas de fase de grupos (1-6) con resultados aleatorios');
      
      // Recargar la jornada actual
      cargarDatos();
    } catch (error) {
      console.error('Error al generar azar fase grupos completa:', error);
      alert('❌ Error al completar fase de grupos: ' + (error.response?.data?.error || error.message));
    }
  };

  const resetearTodos = () => {
    const nuevosPronosticos = {};
    partidos.forEach(partido => {
      nuevosPronosticos[partido.id] = {
        goles_local: 0,
        goles_visita: 0,
      };
    });
    setPronosticos(nuevosPronosticos);
  };

  const handleEnviar = async () => {
    if (!jornada || jornada.cerrada) return;

    // Validar que la jornada esté activa
    if (!jornada.activa) {
      setMensaje("❌ Esta jornada no está activa. No puedes guardar pronósticos.");
      return;
    }

    try {
      setMensaje("");
      const token = localStorage.getItem("token");

      // Para jornada 10, validar pronósticos de semifinales
      if (Number(numero) === 10) {
        const partidosSemifinal = partidos.filter((p, index) => index < 4);
        const todosSemifinalesCompletos = partidosSemifinal.every(p => 
          pronosticos[p.id]?.goles_local !== undefined && 
          pronosticos[p.id]?.goles_visita !== undefined
        );
        
        if (!todosSemifinalesCompletos) {
          setMensaje("❌ Debes completar todos los pronósticos de semifinales");
          return;
        }
        
        // Si ya hay finalistas calculados, validar que también se complete la final
        if (equiposFinalistasPronosticados.length === 2 && !pronosticoFinal.goles_local && pronosticoFinal.goles_local !== 0) {
          setMensaje("❌ Debes completar el pronóstico de la final");
          return;
        }
      }

      // Para jornada 10, guardar semifinales y final virtual por separado
      if (Number(numero) === 10) {
        // Guardar semifinales (primeros 4 partidos)
        const partidosSemifinal = partidos.slice(0, 4);
        const respuestasSemis = await Promise.all(
          partidosSemifinal.map((partido) => {
            let penalesLocal = pronosticos[partido.id]?.penales_local !== undefined && pronosticos[partido.id]?.penales_local !== '' 
              ? Number(pronosticos[partido.id].penales_local) 
              : null;
            let penalesVisita = pronosticos[partido.id]?.penales_visita !== undefined && pronosticos[partido.id]?.penales_visita !== '' 
              ? Number(pronosticos[partido.id].penales_visita) 
              : null;
            
            return axios.post(`${API_URL}/api/libertadores-pronosticos`, {
              partido_id: partido.id,
              jornada_id: jornada.id,
              goles_local: Number(pronosticos[partido.id]?.goles_local ?? 0),
              goles_visita: Number(pronosticos[partido.id]?.goles_visita ?? 0),
              penales_local: penalesLocal,
              penales_visita: penalesVisita
            }, {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
            });
          })
        );

        // Si hay finalistas, guardar pronóstico de final virtual
        if (equiposFinalistasPronosticados.length === 2) {
          await axios.post(`${API_URL}/api/libertadores-pronosticos/final-virtual`, {
            jornada_id: jornada.id,
            equipo_local: equiposFinalistasPronosticados[0],
            equipo_visita: equiposFinalistasPronosticados[1],
            goles_local: Number(pronosticoFinal.goles_local ?? 0),
            goles_visita: Number(pronosticoFinal.goles_visita ?? 0),
            penales_local: pronosticoFinal.penales_local ? Number(pronosticoFinal.penales_local) : null,
            penales_visita: pronosticoFinal.penales_visita ? Number(pronosticoFinal.penales_visita) : null
          }, {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          });
        }

        const todosOk = respuestasSemis.every((r) => r.status === 200);
        
        if (todosOk) {
          if (equiposFinalistasPronosticados.length === 0) {
            setMensaje("✅ Semifinales guardadas. Ahora calcula tus finalistas.");
          } else {
            setMensaje("✅ Pronósticos guardados correctamente");
          }
          setTimeout(() => setMensaje(""), 3000);
        } else {
          setMensaje("❌ Error al guardar algunos pronósticos");
        }
      } else {
        // Para otras jornadas, guardar normal
        const respuestas = await Promise.all(
          partidos.map((partido) => {
            let penalesLocal = null;
            let penalesVisita = null;
            
            if (Number(numero) >= 8) {
              penalesLocal = pronosticos[partido.id]?.penales_local !== undefined && pronosticos[partido.id]?.penales_local !== '' 
                ? Number(pronosticos[partido.id].penales_local) 
                : null;
              penalesVisita = pronosticos[partido.id]?.penales_visita !== undefined && pronosticos[partido.id]?.penales_visita !== '' 
                ? Number(pronosticos[partido.id].penales_visita) 
                : null;
            }
            
            return axios.post(`${API_URL}/api/libertadores-pronosticos`, {
              partido_id: partido.id,
              jornada_id: jornada.id,
              goles_local: Number(pronosticos[partido.id]?.goles_local ?? 0),
              goles_visita: Number(pronosticos[partido.id]?.goles_visita ?? 0),
              penales_local: penalesLocal,
              penales_visita: penalesVisita
            }, {
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
            });
          })
        );

        const todosOk = respuestas.every((r) => r.status === 200);
        
        if (todosOk) {
          setMensaje("✅ Pronósticos guardados correctamente");
          setTimeout(() => setMensaje(""), 3000);
        } else {
          setMensaje("❌ Error al guardar algunos pronósticos");
        }
      }
    } catch (err) {
      console.error('Error enviando pronósticos:', err);
      setMensaje("❌ Error al enviar pronósticos: " + (err.response?.data?.error || err.message));
    }
  };

  const getSubtitulo = (numero) => {
    if (numero <= 6) return 'Fase de Grupos';
    if (numero === 7) return 'Octavos de Final IDA';
    if (numero === 8) return 'Octavos de Final VUELTA';
    if (numero === 9) return 'Cuartos de Final IDA/VUELTA';
    if (numero === 10) return 'Semifinales IDA/VUELTA + Final + Cuadro Final';
    return '';
  };

  if (loading) {
    return (
      <div className="app-dark-shell">
      <div className="container text-center mt-5">
        <div className="spinner-border text-danger" role="status">
          <span className="visually-hidden">Cargando...</span>
        </div>
      </div>
      </div>
    );
  }

  if (!jornada) {
    return (
      <div className="app-dark-shell">
      <div className="container text-center mt-5">
        <div className="alert alert-danger">Jornada no encontrada</div>
        <button className="btn btn-primary" onClick={() => navigate("/libertadores")}>
          Volver a Libertadores
        </button>
      </div>
      </div>
    );
  }

  return (
    <div className="app-dark-shell">
    <div className="container mt-4 mb-5">
      <div className="text-center mb-4">
        <h1 className="display-6 fw-bold text-danger">🔴 Copa Libertadores {TEMPORADA_ACTUAL}</h1>

        <h2 className="h4 mb-1 text-ink-950">Jornada {numero}</h2>
        <p className="text-muted small mb-3">{getSubtitulo(Number(numero))}</p>
      </div>
        
      {/* Botonera de navegación */}
      <NavegacionLibertadores />
      <ResultadosEnVivo competencia="libertadores" jornada={numero} />
        
      <div className="text-center">
        {!jornada.activa && !jornada.cerrada && (
          <div className="alert alert-warning mt-3">
            ⚠️ Esta jornada aún no está activa. No puedes ingresar pronósticos hasta que el administrador la active.
          </div>
        )}
        
        {jornada.cerrada && (
          <div className="alert alert-warning mt-3">
            🔒 Esta jornada está cerrada. No puedes modificar los pronósticos.
          </div>
        )}
      </div>

      {partidos.length === 0 ? (
        <div className="alert alert-info text-center">
          No hay partidos configurados para esta jornada
        </div>
      ) : (
        <>
          <div className="row">
            {/* Columna de partidos - centrada para J7-J10, 2/3 para J1-J6 */}
            <div className={`col-12 ${Number(numero) <= 6 ? 'col-lg-8' : 'col-lg-10 offset-lg-1'}`}>
              <h5 className="fw-bold mb-3">🎯 Tus Pronósticos</h5>
              <div className="row g-3 mb-4">
                {partidos
                  .filter((p, index) => Number(numero) !== 10 || index < 4) // En J10 solo mostrar semifinales
                  .map((partido) => (
                  <div key={partido.id} className="col-12 col-md-6">
                    <div className="card shadow-sm">
                  <div className="card-body">
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <div className="d-flex flex-column">
                        <h6 className="mb-0 text-muted">
                          {new Date(partido.fecha).toLocaleDateString('es-CL')} - {new Date(partido.fecha).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                        </h6>
                        {Number(numero) >= 7 && Number(numero) <= 10 && partido.tipo_partido && (
                          <span className={`badge mt-1 ${partido.tipo_partido === 'IDA' ? 'bg-info' : partido.tipo_partido === 'FINAL' ? 'bg-warning text-dark' : 'bg-success'}`}>
                            {partido.tipo_partido}
                          </span>
                        )}
                      </div>
                      {partido.bonus > 1 && (
                        <span className="badge bg-warning text-dark">⭐ Bonus x{partido.bonus}</span>
                      )}
                    </div>

                    {(partido.grupo_local || partido.grupo_visita) && Number(numero) < 7 && (
                      <div className="text-center mb-2">
                        <span className="badge bg-primary" style={{ fontSize: '0.7rem' }}>
                          GRUPO {partido.grupo_local || partido.grupo_visita}
                        </span>
                      </div>
                    )}

                    <div className="row align-items-center text-center">
                      <div className="col-5">
                        <div className="d-flex align-items-center justify-content-center mb-2">
                          <LogoEquipo nombre={partido.nombre_local} />
                          <p className="fw-bold mb-0">
                            {partido.nombre_local}
                            {partido.pais_local && <span className="text-muted ms-1">({partido.pais_local})</span>}
                          </p>
                        </div>
                        <input
                          type="number"
                          min="0"
                          className="form-control form-control-lg text-center fw-bold"
                          style={{ MozAppearance: 'textfield' }}
                          value={pronosticos[partido.id]?.goles_local ?? ""}
                          onChange={(e) => handleChange(partido.id, "goles_local", e.target.value)}
                          disabled={jornada.cerrada}
                          placeholder="0"
                        />
                      </div>

                      <div className="col-2">
                        <p className="fw-bold text-muted fs-3">VS</p>
                      </div>

                      <div className="col-5">
                        <div className="d-flex align-items-center justify-content-center mb-2">
                          <LogoEquipo nombre={partido.nombre_visita} />
                          <p className="fw-bold mb-0">
                            {partido.nombre_visita}
                            {partido.pais_visita && <span className="text-muted ms-1">({partido.pais_visita})</span>}
                          </p>
                        </div>
                        <input
                          type="number"
                          min="0"
                          className="form-control form-control-lg text-center fw-bold"
                          style={{ MozAppearance: 'textfield' }}
                          value={pronosticos[partido.id]?.goles_visita ?? ""}
                          onChange={(e) => handleChange(partido.id, "goles_visita", e.target.value)}
                          disabled={jornada.cerrada}
                          placeholder="0"
                        />
                      </div>
                    </div>

                    {/* Mostrar inputs de penales en VUELTA de eliminatorias (J8, J9, J10) si hay empate */}
                    {(Number(numero) === 8 || Number(numero) === 9 || Number(numero) === 10) && (() => {
                      // Detectar si es partido de VUELTA usando el campo tipo_partido del backend
                      const esVuelta = partido.tipo_partido === 'VUELTA';
                      
                      if (!esVuelta) return null;
                      
                      // Buscar partido de IDA
                      let partidoIda = null;
                      let golesIdaLocal = 0;
                      let golesIdaVisita = 0;
                      
                      if (Number(numero) === 8) {
                        // En J8, buscar en partidosIda (jornada 7) con equipos invertidos
                        // usando comparación normalizada para evitar desajustes por tildes/espacios.
                        const localVueltaNorm = normalizarNombreEquipo(partido.nombre_local);
                        const visitaVueltaNorm = normalizarNombreEquipo(partido.nombre_visita);

                        partidoIda = partidosIda.find(p => 
                          normalizarNombreEquipo(p.nombre_local) === visitaVueltaNorm && 
                          normalizarNombreEquipo(p.nombre_visita) === localVueltaNorm
                        );

                        // En J8 SIEMPRE usar el resultado REAL de J7 para decidir si
                        // corresponde pedir penales: J8 es la única jornada donde se
                        // compara pronóstico contra resultado real, precisamente porque
                        // arranca "desde cero" respecto de una ida que ya se jugó. Este
                        // chequeo es solo para decidir CUÁNDO mostrar el recuadro de
                        // penales — el cálculo de qué equipo avanza según lo pronosticado
                        // (para la tabla de clasificados) usa el pronóstico de ida del
                        // propio usuario, no el resultado real; son cosas distintas.
                        if (partidoIda && partidoIda.goles_local !== null && partidoIda.goles_visita !== null) {
                          golesIdaLocal = Number(partidoIda.goles_local ?? 0);
                          golesIdaVisita = Number(partidoIda.goles_visita ?? 0);
                        } else {
                          // Sin resultado real de IDA aún: no corresponde pedir penales
                          return null;
                        }
                      } else {
                        // En J9 y J10, buscar en los mismos partidos de la jornada
                        partidoIda = partidos.find(p => 
                          p.nombre_local === partido.nombre_visita && 
                          p.nombre_visita === partido.nombre_local
                        );
                        if (partidoIda && pronosticos[partidoIda.id]) {
                          golesIdaLocal = Number(pronosticos[partidoIda.id]?.goles_local ?? 0);
                          golesIdaVisita = Number(pronosticos[partidoIda.id]?.goles_visita ?? 0);
                        }
                      }
                      
                      // Si no encuentra partido IDA, no mostrar penales
                      if (!partidoIda) {
                        return null;
                      }
                      
                      const vueltaLocalRaw = pronosticos[partido.id]?.goles_local;
                      const vueltaVisitaRaw = pronosticos[partido.id]?.goles_visita;

                      // No evaluar penales hasta que ambos goles de vuelta esten ingresados.
                      if (vueltaLocalRaw === undefined || vueltaLocalRaw === '' || vueltaVisitaRaw === undefined || vueltaVisitaRaw === '') {
                        return null;
                      }

                      // Calcular marcador global
                      const golesVueltaLocal = Number(vueltaLocalRaw);
                      const golesVueltaVisita = Number(vueltaVisitaRaw);
                      
                      const golesEquipoA = golesIdaLocal + golesVueltaVisita;
                      const golesEquipoB = golesIdaVisita + golesVueltaLocal;

                      const usaIdaRealJ7 = Number(numero) === 8;
                      const textoGlobal = `Global: ${partidoIda.nombre_local} ${golesEquipoA} - ${golesEquipoB} ${partidoIda.nombre_visita}`;

                      // Hay empate solo si el marcador global es igual.
                      const hayEmpate = golesEquipoA === golesEquipoB;

                      if (!hayEmpate) {
                        return (
                          <div className="mt-2 text-center">
                            <small className="text-muted fw-semibold">
                              {textoGlobal}{usaIdaRealJ7 ? ' (ida real J7)' : ''}
                            </small>
                          </div>
                        );
                      }

                      return (
                        <div className="mt-3">
                          <div className="alert alert-warning py-2 mb-2">
                            <small className="fw-bold">⚠️ Empate en marcador global: {partidoIda.nombre_local} {golesEquipoA} - {golesEquipoB} {partidoIda.nombre_visita}{usaIdaRealJ7 ? ' (ida real J7)' : ''}</small>
                          </div>
                          <div className="row g-2">
                            <div className="col-6">
                              <label className="form-label small fw-bold">Penales {partido.nombre_local}</label>
                              <input
                                type="number"
                                min="0"
                                className="form-control form-control-sm text-center border-danger"
                                value={pronosticos[partido.id]?.penales_local ?? ""}
                                onChange={(e) => handleChange(partido.id, "penales_local", e.target.value)}
                                disabled={jornada.cerrada}
                                placeholder="0"
                              />
                            </div>
                            <div className="col-6">
                              <label className="form-label small fw-bold">Penales {partido.nombre_visita}</label>
                              <input
                                type="number"
                                min="0"
                                className="form-control form-control-sm text-center border-danger"
                                value={pronosticos[partido.id]?.penales_visita ?? ""}
                                onChange={(e) => handleChange(partido.id, "penales_visita", e.target.value)}
                                disabled={jornada.cerrada}
                                placeholder="0"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {partido.goles_local !== null && partido.goles_visita !== null && (
                      <div className="text-center mt-3">
                        <span className="badge bg-success">
                          Resultado: {partido.goles_local} - {partido.goles_visita}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                  </div>
                ))}
              </div>

              {/* Sección especial para Jornada 10 - Botón Calcular y Finalistas */}
              {Number(numero) === 10 && partidos.length === 5 && mostrarCalcularFinalistas && equiposFinalistasPronosticados.length === 0 && (
                <div className="alert alert-info mt-4">
                  <h6 className="fw-bold">📊 Paso siguiente:</h6>
                  <p className="mb-2">Ya guardaste tus pronósticos de semifinales. Completa todos los pronósticos y luego haz clic en el botón de abajo para ver quiénes serán tus finalistas.</p>
                  <button 
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setPronosticos(prev => ({...prev}));
                    }}
                  >
                    🔄 Calcular Finalistas
                  </button>
                </div>
              )}

              {Number(numero) === 10 && equiposFinalistasPronosticados.length === 2 && (
                <>
                  <div className="card bg-success bg-opacity-10 border-success mt-4 mb-3">
                    <div className="card-body">
                      <h5 className="fw-bold text-success mb-3">🎯 Tus Finalistas Pronosticados</h5>
                      <p className="small text-muted">Basado en tus pronósticos de semifinales</p>
                      <div className="d-flex justify-content-center gap-4 flex-wrap">
                        {equiposFinalistasPronosticados.map((equipo, index) => (
                          <div key={index} className="text-center">
                            <div className="badge bg-success mb-2">Finalista {index + 1}</div>
                            <p className="fw-bold fs-5 mb-0">{equipo}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="card border-warning border-3 mt-3 mb-3">
                    <div className="card-body">
                      <h5 className="fw-bold text-warning mb-3 text-center">🏆 Tu Partido Final</h5>
                      <p className="fw-bold fs-5 text-center mb-4">
                        {equiposFinalistasPronosticados[0]} <span className="text-muted">vs</span> {equiposFinalistasPronosticados[1]}
                      </p>

                      <div className="row g-3">
                        <div className="col-md-6">
                          <label className="form-label fw-bold">{equiposFinalistasPronosticados[0]} - Goles</label>
                          <input
                            type="number"
                            className="form-control"
                            placeholder="Goles"
                            value={pronosticoFinal.goles_local ?? ""}
                            onChange={(e) => handleChangeFinal("goles_local", e.target.value)}
                            disabled={jornada && jornada.cerrada}
                            min="0"
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="form-label fw-bold">{equiposFinalistasPronosticados[1]} - Goles</label>
                          <input
                            type="number"
                            className="form-control"
                            placeholder="Goles"
                            value={pronosticoFinal.goles_visita ?? ""}
                            onChange={(e) => handleChangeFinal("goles_visita", e.target.value)}
                            disabled={jornada && jornada.cerrada}
                            min="0"
                          />
                        </div>
                      </div>

                      {pronosticoFinal.goles_local !== "" && 
                       pronosticoFinal.goles_visita !== "" && 
                       Number(pronosticoFinal.goles_local) === Number(pronosticoFinal.goles_visita) && (
                        <div className="mt-3">
                          <div className="alert alert-warning mb-3">
                            <strong>⚠️ Empate detectado</strong> - Debes ingresar el resultado de los penales
                          </div>
                          <div className="row g-3">
                            <div className="col-md-6">
                              <label className="form-label fw-bold">Penales {equiposFinalistasPronosticados[0]}</label>
                              <input
                                type="number"
                                className="form-control border-danger"
                                placeholder="Penales"
                                value={pronosticoFinal.penales_local ?? ""}
                                onChange={(e) => handleChangeFinal("penales_local", e.target.value)}
                                disabled={jornada && jornada.cerrada}
                                min="0"
                              />
                            </div>
                            <div className="col-md-6">
                              <label className="form-label fw-bold">Penales {equiposFinalistasPronosticados[1]}</label>
                              <input
                                type="number"
                                className="form-control border-danger"
                                placeholder="Penales"
                                value={pronosticoFinal.penales_visita ?? ""}
                                onChange={(e) => handleChangeFinal("penales_visita", e.target.value)}
                                disabled={jornada && jornada.cerrada}
                                min="0"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Columna de estadísticas - 1/3 del ancho - Solo en fase de grupos */}
            {Number(numero) <= 6 && Object.keys(estadisticas).length > 0 && (
              <div className="col-12 col-lg-4">
                <div style={{ position: 'sticky', top: '80px' }}>
                  <h5 className="fw-bold mb-3">📊 Tabla de Posiciones</h5>
                  <div className="d-flex flex-column gap-3" style={{ maxHeight: 'calc(100vh - 120px)', overflowY: 'auto' }}>
                  {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(grupo => {
                    const equiposGrupo = estadisticas[grupo] || [];
                    if (equiposGrupo.length === 0) return null;
                    
                    return (
                      <div key={grupo} className="card shadow-sm">
                        <div className="card-header bg-danger text-white py-2">
                          <h6 className="mb-0 fw-bold">GRUPO {grupo}</h6>
                        </div>
                        <div className="card-body p-0">
                          <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.8rem' }}>
                            <thead className="table-light">
                              <tr>
                                <th className="text-center" style={{ width: '25px' }}>#</th>
                                <th>Equipo</th>
                                <th className="text-center" style={{ width: '30px' }}>PJ</th>
                                <th className="text-center" style={{ width: '30px' }}>DIF</th>
                                <th className="text-center fw-bold" style={{ width: '30px' }}>PTS</th>
                              </tr>
                            </thead>
                            <tbody>
                              {equiposGrupo.map((equipo, index) => (
                                <tr key={equipo.nombre} className={index < 2 ? 'table-success' : ''}>
                                  <td className="text-center fw-bold">{equipo.posicion}</td>
                                  <td className="small">
                                    <div className="d-flex align-items-center">
                                      <LogoEquipo nombre={equipo.nombre} style={{ width: '20px', height: '20px', marginRight: '6px' }} />
                                      {equipo.nombre.length > 15 ? equipo.nombre.substring(0, 15) + '...' : equipo.nombre}
                                    </div>
                                  </td>
                                  <td className="text-center">{equipo.pj}</td>
                                  <td className="text-center">{equipo.dif > 0 ? '+' : ''}{equipo.dif}</td>
                                  <td className="text-center fw-bold">{equipo.pts}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {!jornada.cerrada && jornada.activa && (
            <div className="text-center d-flex gap-3 justify-content-center flex-wrap">
              {Number(numero) <= 6 && (
                <button className="btn btn-outline-warning btn-lg px-4" onClick={generarAzarFaseGruposCompleta}>
                  🎲✨ Azar Fase Grupos Completa
                </button>
              )}
              <button className="btn btn-outline-info btn-lg px-4" onClick={generarAleatorioTodos}>
                🎲 Azar Solo Jornada {numero}
              </button>
              <button className="btn btn-outline-secondary btn-lg px-4" onClick={resetearTodos}>
                🔄 Resetear
              </button>
              {Number(numero) === 10 && (
                <button className="btn btn-outline-danger btn-lg px-4" onClick={borrarPronosticosJornada10}>
                  🗑️ Borrar Todo
                </button>
              )}
              <button className="btn btn-danger btn-lg px-5" onClick={handleEnviar}>
                💾 Guardar Pronósticos
              </button>
              <button
                className="btn btn-outline-secondary btn-lg"
                onClick={() => navigate(`/libertadores/jornada/${Number(numero) - 1}`)}
                disabled={Number(numero) <= 1}
              >
                ← Anterior
              </button>
              <button
                className="btn btn-outline-secondary btn-lg"
                onClick={() => navigate(`/libertadores/jornada/${Number(numero) + 1}`)}
                disabled={Number(numero) >= 10}
              >
                Siguiente →
              </button>
            </div>
          )}
        </>
      )}

      {mensaje && (
        <div className={`alert ${mensaje.includes('✅') ? 'alert-success' : 'alert-danger'} text-center mt-4`}>
          {mensaje}
        </div>
      )}

      <div className="text-center mt-4">
        <button className="btn btn-outline-secondary" onClick={() => navigate("/libertadores")}>
          ← Volver a Libertadores
        </button>
      </div>
    </div>
    </div>
  );
}
