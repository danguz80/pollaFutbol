import { useEffect, useState } from "react";
import axios from "axios";
import FireworksEffect from "../components/FireworksEffect";
import AccesosDirectos from "../components/AccesosDirectos";
import CuentaRegresivaGlobal from "../components/CuentaRegresivaGlobal";
import { jwtDecode } from "jwt-decode";
import Button from "../components/ui/Button";

// Accede a la variable de entorno
const API_BASE_URL = import.meta.env.VITE_API_URL;

// Función helper para obtener logo del equipo
const getLogoEquipo = (nombreEquipo) => {
  // Normalizar apóstrofes: \u2018 y \u2019 (tipográficos) → ' (normal)
  const nombreNormalizado = nombreEquipo?.replace(/[\u2018\u2019]/g, "'");
  
  const logos = {
    'Audax Italiano': '/logos_torneo_nacional/audax.png',
    'Colo-Colo': '/logos_torneo_nacional/colo-colo.png',
    'Cobresal': '/logos_torneo_nacional/cobresal.png',
    'Coquimbo Unido': '/logos_torneo_nacional/coquimbo.png',
    'Deportes Iquique': '/logos_torneo_nacional/iquique.png',
    'Deportes La Serena': '/logos_torneo_nacional/laserena.png',
    'Deportes Limache': '/logos_torneo_nacional/limache.webp',
    'Deportes Concepción': '/logos_torneo_nacional/concepcion.png',
    'U. de Concepción': '/logos_torneo_nacional/udeconce.png',
    'Everton': '/logos_torneo_nacional/everton.png',
    'Huachipato': '/logos_torneo_nacional/huachipato.png',
    'Ñublense': '/logos_torneo_nacional/ñublense.png',
    "O'Higgins": '/logos_torneo_nacional/ohiggins.webp',
    'Palestino': '/logos_torneo_nacional/palestino.png',
    'U. Católica': '/logos_torneo_nacional/uc.png',
    'U. de Chile': '/logos_torneo_nacional/udechile.png',
    'U. Española': '/logos_torneo_nacional/union-espanola.png',
    'Unión Española': '/logos_torneo_nacional/union-espanola.png',
    'Unión La Calera': '/logos_torneo_nacional/calera.png',
    'Universidad de Concepción': '/logos_torneo_nacional/udeconce.png'
  };
  return logos[nombreNormalizado] || '/logos_torneo_nacional/default.png';
};

export default function Clasificacion() {
  const [jornadas, setJornadas] = useState([]);
  const [jornadaActual, setJornadaActual] = useState("");
  const [selectedMatch, setSelectedMatch] = useState(""); // Nuevo estado para filtro por partido
  const [selectedUser, setSelectedUser] = useState(""); // Nuevo estado para filtro por usuario
  const [detallePuntos, setDetallePuntos] = useState([]);
  const [rankingJornada, setRankingJornada] = useState([]);
  const [rankingAcumulado, setRankingAcumulado] = useState([]);
  const [jornadaCerrada, setJornadaCerrada] = useState(false);
  const [showFireworks, setShowFireworks] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [participantes, setParticipantes] = useState([]); // Usuarios que han subido pronósticos
  const [noParticipantes, setNoParticipantes] = useState([]); // Usuarios que NO han subido pronósticos
  const [calculandoGanadores, setCalculandoGanadores] = useState(false);
  const [ganadores, setGanadores] = useState(null);
  const [mostrarGanadores, setMostrarGanadores] = useState(false);
  const [calculandoGanadoresAcumulado, setCalculandoGanadoresAcumulado] = useState(false);
  const [ganadoresAcumulado, setGanadoresAcumulado] = useState(null);
  const [mostrarGanadoresAcumulado, setMostrarGanadoresAcumulado] = useState(false);
  const [calculandoAciertosPosicion, setCalculandoAciertosPosicion] = useState(false);
  
  // Estados para modal
  const [showModal, setShowModal] = useState(false);
  const [modalMessage, setModalMessage] = useState("");
  const [modalType, setModalType] = useState("success"); // success, warning, error
  
  // Estados para Cuadro Final
  const [prediccionesReales, setPrediccionesReales] = useState({});
  const [prediccionesUsuarios, setPrediccionesUsuarios] = useState([]);
  const [cuadroFinalCerrado, setCuadroFinalCerrado] = useState(false);

  // Verificar si el usuario es admin
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const decoded = jwtDecode(token);
        const esAdmin = decoded.rol === "admin";
        setIsAdmin(esAdmin);
        console.log("🔑 Usuario - Rol:", decoded.rol, "| Es Admin:", esAdmin);
      } catch (error) {
        setIsAdmin(false);
        console.log("❌ Error decodificando token");
      }
    } else {
      console.log("⚠️ No hay token de sesión");
    }
  }, []);

  // Cargar jornadas y definir por defecto la última con pronósticos
  useEffect(() => {
    const cargarJornadas = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/jornadas`);
        const jornadas = await res.json();
        setJornadas(jornadas);
        
        if (!jornadaActual && jornadas.length) {
          // Filtrar jornadas normales (excluir 999)
          const jornadasNormales = jornadas.filter(j => j.numero !== 999);
          
          // Buscar la última jornada que tenga pronósticos
          for (let i = jornadasNormales.length - 1; i >= 0; i--) {
            const jornada = jornadasNormales[i];
            try {
              const resPronosticos = await fetch(`${API_BASE_URL}/api/pronosticos/jornada/${jornada.numero}`);
              const pronosticos = await resPronosticos.json();
              if (pronosticos && pronosticos.length > 0) {
                setJornadaActual(jornada.numero);
                return;
              }
            } catch (err) {
              console.error(`Error verificando pronósticos jornada ${jornada.numero}:`, err);
            }
          }
          
          // Si no hay ninguna con pronósticos, seleccionar la última jornada normal
          if (jornadasNormales.length > 0) {
            setJornadaActual(jornadasNormales[jornadasNormales.length - 1].numero);
          }
        }
      } catch (err) {
        console.error("Error al cargar jornadas:", err);
      }
    };
    
    cargarJornadas();
  }, []);

  // Actualizar si la jornada está cerrada cuando cambia la jornada actual o la lista de jornadas
  useEffect(() => {
    if (!jornadaActual || !jornadas.length) {
      setJornadaCerrada(false);
      return;
    }
    const jornadaSel = jornadas.find(j => String(j.numero) === String(jornadaActual));
    setJornadaCerrada(jornadaSel?.cerrada === true);
  }, [jornadaActual, jornadas]);

  // Cargar datos según jornada
  useEffect(() => {
    if (!jornadaActual) return;
    
    // Rankings siempre se cargan (visibles para todos)
    fetch(`${API_BASE_URL}/api/pronosticos/ranking/jornada/${jornadaActual}`)
      .then(res => res.json())
      .then(setRankingJornada);

    fetch(`${API_BASE_URL}/api/pronosticos/ranking/general`)
      .then(res => res.json())
      .then(setRankingAcumulado);
    
    // Cargar ganadores de la jornada
    cargarGanadoresJornada(jornadaActual);
    
    // Detalle de pronósticos solo si admin o cerrada
    if (isAdmin || jornadaCerrada) {
      fetch(`${API_BASE_URL}/api/pronosticos/jornada/${jornadaActual}`)
        .then(res => res.json())
        .then(setDetallePuntos);
      setParticipantes([]); // Limpiar participantes
      setNoParticipantes([]); // Limpiar no participantes
    } else {
      // Si no es admin y la jornada está abierta, cargar participantes y no participantes
      Promise.all([
        fetch(`${API_BASE_URL}/api/pronosticos/jornada/${jornadaActual}`).then(res => res.json()),
        fetch(`${API_BASE_URL}/api/usuarios`).then(res => res.json())
      ])
        .then(([pronosticos, todosUsuarios]) => {
          console.log('📊 Pronósticos:', pronosticos.length);
          console.log('👥 Todos usuarios:', todosUsuarios.length);
          
          // Extraer usuarios únicos que SÍ tienen pronósticos (excluyendo admins)
          const usuariosConPronosticos = [];
          const idsConPronosticos = new Set();
          
          pronosticos.forEach(p => {
            if (!idsConPronosticos.has(p.usuario_id)) {
              idsConPronosticos.add(p.usuario_id);
              // Buscar el usuario en todosUsuarios para verificar su rol
              const usuario = todosUsuarios.find(u => u.id === p.usuario_id);
              if (usuario && usuario.rol !== 'admin') {
                usuariosConPronosticos.push({
                  id: p.usuario_id,
                  nombre: p.usuario || 'Usuario',
                  foto_perfil: p.usuario_foto_perfil || null
                });
              }
            }
          });
          
          console.log('✅ Con pronósticos:', usuariosConPronosticos.length, idsConPronosticos);
          setParticipantes(usuariosConPronosticos);
          
          // Filtrar usuarios activos en torneo nacional que NO tienen pronósticos (excluyendo admins)
          const usuariosSinPronosticos = todosUsuarios
            .filter(u => {
              const esActivoTorneo = u.activo_torneo_nacional === true;
              const noTienePronosticos = !idsConPronosticos.has(u.id);
              const noEsAdmin = u.rol !== 'admin';
              console.log(`Usuario ${u.nombre} (${u.id}): activo_torneo=${esActivoTorneo}, sin pronósticos=${noTienePronosticos}, no admin=${noEsAdmin}`);
              return esActivoTorneo && noTienePronosticos && noEsAdmin;
            })
            .map(u => ({
              id: u.id,
              nombre: u.nombre || 'Usuario',
              foto_perfil: u.foto_perfil || null
            }));
          
          console.log('⏳ Sin pronósticos:', usuariosSinPronosticos.length, usuariosSinPronosticos);
          setNoParticipantes(usuariosSinPronosticos);

          // Mostrar solo los pronósticos del usuario actual
          const tokenActual = localStorage.getItem("token");
          try {
            const decodedActual = jwtDecode(tokenActual);
            setDetallePuntos(pronosticos.filter(p => p.usuario_id === decodedActual.id));
          } catch (e) {
            setDetallePuntos([]);
          }
        })
        .catch((error) => {
          console.error('❌ Error cargando usuarios:', error);
          setParticipantes([]);
          setNoParticipantes([]);
          setDetallePuntos([]);
        });
    }
  }, [jornadaActual, isAdmin, jornadaCerrada]);

  // Verificar estado del Cuadro Final
  useEffect(() => {
    if (jornadaActual === "999") {
      // Verificar si hay una jornada especial "999" en el array
      const cuadroFinalJornada = jornadas.find(j => j.numero === 999);
      setCuadroFinalCerrado(cuadroFinalJornada?.cerrada === true);
      
      // Cargar datos del Cuadro Final si está cerrado
      if (cuadroFinalJornada?.cerrada === true) {
        cargarDatosCuadroFinal();
      }
    }
  }, [jornadaActual, jornadas]);

  // Función para cargar datos del Cuadro Final
  const cargarDatosCuadroFinal = async () => {
    try {
      // Cargar predicciones reales del admin
      const resReales = await fetch(`${API_BASE_URL}/api/prediccion-final-admin`);
      if (resReales.ok) {
        const datosReales = await resReales.json();
        if (datosReales) {
          setPrediccionesReales(datosReales);
        }
      }

      // Cargar todas las predicciones de usuarios
      const resUsuarios = await fetch(`${API_BASE_URL}/api/predicciones-finales`);
      if (resUsuarios.ok) {
        const datosUsuarios = await resUsuarios.json();
        setPrediccionesUsuarios(datosUsuarios);
      }
    } catch (error) {
      console.error("Error cargando datos cuadro final:", error);
    }
  };



  // Calcular ganadores de la jornada
  const calcularGanadoresJornada = async () => {
    if (!jornadaActual) {
      alert('Por favor selecciona una jornada primero');
      return;
    }

    if (!confirm(`¿Calcular los ganadores de la jornada ${jornadaActual}?`)) {
      return;
    }

    try {
      setCalculandoGanadores(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const response = await axios.post(
        `${API_BASE_URL}/api/ganadores-jornada/${jornadaActual}`,
        {},
        { headers }
      );

      setGanadores(response.data);
      setMostrarGanadores(true);
      
      // Recargar rankings
      const rankingJornadaRes = await fetch(`${API_BASE_URL}/api/pronosticos/ranking/jornada/${jornadaActual}`);
      setRankingJornada(await rankingJornadaRes.json());
      
      const rankingAcumuladoRes = await fetch(`${API_BASE_URL}/api/pronosticos/ranking/general`);
      setRankingAcumulado(await rankingAcumuladoRes.json());
      
      setModalType("success");
      setModalMessage(`✅ ${response.data.mensaje}`);
      setShowModal(true);
      
    } catch (error) {
      console.error('Error calculando ganadores:', error);
      setModalType("error");
      setModalMessage('❌ Error al calcular los ganadores\n\n' + (error.response?.data?.error || error.message));
      setShowModal(true);
    } finally {
      setCalculandoGanadores(false);
    }
  };

  // Cargar ganadores de la jornada
  const cargarGanadoresJornada = async (jornadaNumero) => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/api/ganadores-jornada/${jornadaNumero}`
      );

      if (response.data.ganadores && Array.isArray(response.data.ganadores) && response.data.ganadores.length > 0) {
        setGanadores(response.data);
      } else {
        setGanadores(null);
      }
    } catch (error) {
      console.error('Error cargando ganadores:', error);
      setGanadores(null);
    }
  };

  // Calcular ganadores del ranking acumulado
  const calcularGanadoresAcumulado = async () => {
    if (!confirm('¿Calcular el/los CAMPEÓN/CAMPEONES del ranking acumulado (TODAS LAS JORNADAS)?')) {
      return;
    }

    try {
      setCalculandoGanadoresAcumulado(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const response = await axios.post(
        `${API_BASE_URL}/api/ganadores-jornada/acumulado`,
        {},
        { headers }
      );

      setGanadoresAcumulado(response.data);
      setMostrarGanadoresAcumulado(true);
      
      // Recargar ranking acumulado
      const rankingAcumuladoRes = await fetch(`${API_BASE_URL}/api/pronosticos/ranking/general`);
      setRankingAcumulado(await rankingAcumuladoRes.json());
      
    } catch (error) {
      console.error('Error calculando ganadores acumulado:', error);
      alert('❌ Error al calcular los ganadores del ranking acumulado');
    } finally {
      setCalculandoGanadoresAcumulado(false);
    }
  };

  // Calcular aciertos de posición de tabla (solo Jornada 30, fin de
  // temporada): compara la tabla virtual de CADA jugador contra la tabla
  // real y suma esos puntos al Puntaje Total / Ranking Acumulado.
  const calcularAciertosPosicion = async () => {
    if (!confirm('¿Calcular los aciertos de posición de tabla (campeón, descensos y demás posiciones) para TODOS los jugadores? Esto sumará esos puntos al Puntaje Total del Ranking Acumulado.')) {
      return;
    }

    try {
      setCalculandoAciertosPosicion(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const response = await axios.post(
        `${API_BASE_URL}/api/estadisticas-nacional/calcular-aciertos-posicion`,
        {},
        { headers }
      );

      // Recargar ranking acumulado para reflejar los puntos nuevos
      const rankingAcumuladoRes = await fetch(`${API_BASE_URL}/api/pronosticos/ranking/general`);
      setRankingAcumulado(await rankingAcumuladoRes.json());

      const resumenTexto = (response.data.resumen || [])
        .map(r => `${r.usuario}: +${r.puntos} pts`)
        .join('\n');

      setModalType('success');
      setModalMessage(`✅ ${response.data.mensaje}\n\n${resumenTexto}`);
      setShowModal(true);
    } catch (error) {
      console.error('Error calculando aciertos de posición:', error);
      setModalType('error');
      setModalMessage('❌ Error al calcular los aciertos de posición\n\n' + (error.response?.data?.error || error.message));
      setShowModal(true);
    } finally {
      setCalculandoAciertosPosicion(false);
    }
  };

  // Cargar ganadores del ranking acumulado al inicio
  useEffect(() => {
    const cargarGanadoresAcumulado = async () => {
      try {
        const response = await axios.get(`${API_BASE_URL}/api/ganadores-jornada/acumulado`);
        if (response.data.ganadores && Array.isArray(response.data.ganadores) && response.data.ganadores.length > 0) {
          setGanadoresAcumulado(response.data);
        }
      } catch (error) {
        console.error('Error cargando ganadores acumulado:', error);
      }
    };
    cargarGanadoresAcumulado();
  }, []);

  // Función para calcular aciertos (igual que en AdminPanel)
  const calcularAciertos = (prediccionUsuario) => {
    const aciertos = {};
    let puntosTotales = 0;

    if (prediccionUsuario.campeon === prediccionesReales.campeon && prediccionesReales.campeon) {
      aciertos.campeon = 15;
      puntosTotales += 15;
    }
    if (prediccionUsuario.subcampeon === prediccionesReales.subcampeon && prediccionesReales.subcampeon) {
      aciertos.subcampeon = 10;
      puntosTotales += 10;
    }
    if (prediccionUsuario.tercero === prediccionesReales.tercero && prediccionesReales.tercero) {
      aciertos.tercero = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.cuarto === prediccionesReales.cuarto && prediccionesReales.cuarto) {
      aciertos.cuarto = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.quinto === prediccionesReales.quinto && prediccionesReales.quinto) {
      aciertos.quinto = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.sexto === prediccionesReales.sexto && prediccionesReales.sexto) {
      aciertos.sexto = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.quinceto === prediccionesReales.quinceto && prediccionesReales.quinceto) {
      aciertos.quinceto = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.dieciseisavo === prediccionesReales.dieciseisavo && prediccionesReales.dieciseisavo) {
      aciertos.dieciseisavo = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.copa_chile === prediccionesReales.copa_chile && prediccionesReales.copa_chile) {
      aciertos.copa_chile = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.copa_liga === prediccionesReales.copa_liga && prediccionesReales.copa_liga) {
      aciertos.copa_liga = 5;
      puntosTotales += 5;
    }
    if (prediccionUsuario.goleador === prediccionesReales.goleador && prediccionesReales.goleador) {
      aciertos.goleador = 6;
      puntosTotales += 6;
    }

    return { aciertos, puntosTotales };
  };

  // Función para obtener lista única de partidos de la jornada seleccionada
  const getMatchesForJornada = () => {
    if (!detallePuntos || detallePuntos.length === 0) return [];
    
    const matchesSet = new Set();
    detallePuntos.forEach(p => {
      const matchKey = `${p.nombre_local} vs ${p.nombre_visita}`;
      matchesSet.add(matchKey);
    });
    
    return Array.from(matchesSet).sort();
  };

  // Función para obtener lista única de usuarios de la jornada seleccionada
  const getUsersForJornada = () => {
    if (!detallePuntos || detallePuntos.length === 0) return [];
    
    const usersSet = new Set();
    detallePuntos.forEach(p => {
      usersSet.add(p.usuario);
    });
    
    return Array.from(usersSet).sort();
  };

  const availableMatches = getMatchesForJornada();
  const availableUsers = getUsersForJornada();

  // Estilos de ranking
  function getJornadaCellStyle(i) {
    if (i === 0) return { background: "#ffd400", color: "#0b0b0b", fontWeight: "bold", fontSize: "1.25em", textAlign: "center" };
    if (i === 1) return { background: "#0b0b0b", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    if (i === 2) return { background: "#5fc12e", color: "#0b0b0b", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    return { textAlign: "center" };
  }
  function getAcumuladoCellStyle(i) {
    if (i === 0) return { background: "#ffd400", color: "#0b0b0b", fontWeight: "bold", fontSize: "1.25em", textAlign: "center" };
    if (i === 1) return { background: "#0b0b0b", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    if (i === 2) return { background: "#5fc12e", color: "#0b0b0b", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    return { textAlign: "center" };
  }

  // -------------------- TABLA DETALLE UNIFICADO ---------------------
  function filasDetalleUnificado(array) {
    // Aplicar filtros
    let arrayFiltrado = array;
    
    // Filtro por partido específico
    if (selectedMatch) {
      arrayFiltrado = arrayFiltrado.filter(p => {
        const matchKey = `${p.nombre_local} vs ${p.nombre_visita}`;
        return matchKey === selectedMatch;
      });
    }
    
    // Filtro por usuario específico
    if (selectedUser) {
      arrayFiltrado = arrayFiltrado.filter(p => p.usuario === selectedUser);
    }

    // Agrupar por jugador
    const agrupados = {};
    arrayFiltrado.forEach(p => {
      if (!agrupados[p.usuario]) agrupados[p.usuario] = [];
      agrupados[p.usuario].push(p);
    });
    
    // Si no hay datos después del filtro
    if (Object.keys(agrupados).length === 0) {
      return [
        <tr key="no-data">
          <td colSpan={6} className="text-center text-muted">
            {selectedMatch 
              ? `No hay pronósticos para el partido: ${selectedMatch}` 
              : selectedUser
              ? `No hay pronósticos para el usuario: ${selectedUser}`
              : "No hay datos disponibles"}
          </td>
        </tr>
      ];
    }
    
    // Ordenar jugadores alfabéticamente
    const jugadores = Object.keys(agrupados).sort();
    const filas = [];
    jugadores.forEach((usuario, userIdx) => {
      const bloque = agrupados[usuario];
      const fotoPerfil = bloque[0]?.usuario_foto_perfil 
        ? (bloque[0].usuario_foto_perfil.startsWith('/') ? bloque[0].usuario_foto_perfil : `/perfil/${bloque[0].usuario_foto_perfil}`)
        : '/perfil/default.png';
      
      // Agregar fila de encabezado con jugador
      filas.push(
        <tr key={`header-${usuario}`} style={{ background: '#e3f2fd' }}>
          <td colSpan={5} className="py-2">
            <div className="d-flex align-items-center justify-content-center gap-2">
              <img 
                src={fotoPerfil} 
                alt={usuario}
                className="rounded-circle"
                style={{width: '35px', height: '35px', objectFit: 'cover'}}
                onError={(e) => { e.target.src = '/perfil/default.png'; }}
              />
              <span className="fw-bold fs-5">Jugador: {usuario}</span>
            </div>
          </td>
        </tr>
      );
      
      // Agregar fila de encabezados de columnas para este jugador
      filas.push(
        <tr key={`columns-${usuario}`} className="table-secondary text-center">
          <th>Partido</th>
          <th>Resultado real</th>
          <th>Mi resultado</th>
          <th>Bonus</th>
          <th>Puntos</th>
        </tr>
      );
      
      let total = 0;
      bloque.forEach((p, idx) => {
        total += p.puntos || 0;
        
        // Determinar color según puntos: verde para acierto, rojo para 0 puntos
        const claseColor = p.puntos > 0 ? 'table-success' : 'table-danger';
        
        filas.push(
          <tr key={`${usuario}-${idx}`} className={`text-center ${claseColor}`}>
            <td>
              <div className="d-flex align-items-center justify-content-center gap-2">
                <div className="d-flex align-items-center gap-1">
                  <img 
                    src={getLogoEquipo(p.nombre_local)} 
                    alt={p.nombre_local} 
                    style={{width: '20px', height: '20px', objectFit: 'contain'}}
                    onError={(e) => { e.target.style.display = 'none'; }}
                  />
                  <small>{p.nombre_local}</small>
                </div>
                <span>vs</span>
                <div className="d-flex align-items-center gap-1">
                  <small>{p.nombre_visita}</small>
                  <img 
                    src={getLogoEquipo(p.nombre_visita)} 
                    alt={p.nombre_visita} 
                    style={{width: '20px', height: '20px', objectFit: 'contain'}}
                    onError={(e) => { e.target.style.display = 'none'; }}
                  />
                </div>
              </div>
            </td>
            <td>
              {(p.real_local !== null && p.real_visita !== null && p.real_local !== undefined && p.real_visita !== undefined)
                ? `${p.real_local} - ${p.real_visita}`
                : "Pendiente"}
            </td>
            <td>
              {(p.goles_local !== null && p.goles_visita !== null && p.goles_local !== undefined && p.goles_visita !== undefined)
                ? `${p.goles_local} - ${p.goles_visita}`
                : "-"}
            </td>
            <td>{p.bonus ? `x${p.bonus}` : "x1"}</td>
            <td>{p.puntos ?? 0}</td>
          </tr>
        );
      });
      // Total por jugador
      filas.push(
        <tr key={`total-${usuario}`} className="text-center" style={{ fontWeight: "bold", background: "#fff6d6" }}>
          <td colSpan={4} className="text-end">
            Total {usuario} {(selectedMatch || selectedUser) ? '(filtrado)' : ''}:
          </td>
          <td>{total}</td>
        </tr>
      );
      // Fila negra divisoria entre jugadores
      if (userIdx < jugadores.length - 1) {
        filas.push(
          <tr key={`sep-${usuario}`}>
            <td colSpan={5} style={{ background: "#222", color: "white", height: 8, padding: 0 }}></td>
          </tr>
        );
      }
    });
    return filas;
  }

  return (
    <div id="top" className="app-dark-shell">
    <div className="container mt-4 pb-5">
      <h2 className="text-center font-extrabold text-ink-950 text-3xl mb-4">🎖️ Clasificación</h2>

      {/* Menú de accesos directos */}
      <AccesosDirectos />
      <CuentaRegresivaGlobal />

      {/* Menú de accesos directos internos de la página */}
      <div className="mb-3 d-flex flex-wrap gap-2 justify-content-center">
        <a href="#detalle-pronosticos" className="btn btn-outline-primary btn-sm">Detalle de Pronósticos</a>
        <a href="#ranking-jornada" className="btn btn-outline-primary btn-sm">Ranking Jornada</a>
        <a href="#ranking-acumulado" className="btn btn-outline-primary btn-sm">Ranking Acumulado</a>
        <a href="/simulador-resultados" className="btn btn-outline-success btn-sm">🎮 Simulador de Resultados</a>
      </div>

      {/* --- SELECTOR DE JORNADA --- */}
      <div className="mb-4 text-center rounded-xl2 border-2 border-ink-950 bg-ink-paper p-4 shadow-cardSm">
        <div className="d-flex flex-wrap justify-content-center gap-3 align-items-center">
          <div>
            <label className="form-label fw-bold">Selecciona Jornada:</label>
            <select
              className="form-select text-center"
              style={{ maxWidth: 300, display: "inline-block" }}
              value={jornadaActual}
              onChange={e => {
                setJornadaActual(e.target.value);
                setSelectedMatch(""); // Resetear filtro de partido al cambiar jornada
                setSelectedUser(""); // Resetear filtro de usuario al cambiar jornada
              }}
            >
              <option value="">-- Selecciona jornada --</option>
              {jornadas.map(j => {
                if (j.numero === 25) {
                  return [
                    <option key={j.numero} value={j.numero}>Jornada {j.numero}</option>,
                    <option key="999" value="999">Cuadro Final</option>
                  ];
                }
                return <option key={j.numero} value={j.numero}>Jornada {j.numero}</option>;
              }).flat()}
            </select>
          </div>
          
          {availableMatches.length > 0 && (
            <div>
              <label className="form-label fw-bold">Filtrar por partido:</label>
              <select
                className="form-select text-center"
                style={{ maxWidth: 350, display: "inline-block" }}
                value={selectedMatch}
                onChange={e => {
                  setSelectedMatch(e.target.value);
                  setSelectedUser(""); // Limpiar filtro de usuario al cambiar partido
                }}
              >
                <option value="">Todos los partidos</option>
                {availableMatches.map(match => (
                  <option key={match} value={match}>{match}</option>
                ))}
              </select>
            </div>
          )}
          
          {availableUsers.length > 0 && (
            <div>
              <label className="form-label fw-bold">Filtrar por usuario:</label>
              <select
                className="form-select text-center"
                style={{ maxWidth: 300, display: "inline-block" }}
                value={selectedUser}
                onChange={e => {
                  setSelectedUser(e.target.value);
                  setSelectedMatch(""); // Limpiar filtro de partido al cambiar usuario
                }}
              >
                <option value="">Todos los usuarios</option>
                {availableUsers.map(user => (
                  <option key={user} value={user}>{user}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Botones de Administración (Solo Admin) */}
      {isAdmin && jornadaActual && jornadaActual !== "999" && (
        <div className="text-center mb-4">
          <div className="d-flex justify-content-center gap-3 flex-wrap">
            {/* Botón Calcular Ganadores Jornada */}
            <Button
              variant="success"
              size="lg"
              onClick={calcularGanadoresJornada}
              disabled={calculandoGanadores}
            >
              {calculandoGanadores ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2"></span>
                  Calculando...
                </>
              ) : (
                '🏆 Calcular Ganadores Jornada'
              )}
            </Button>

            {/* Botón Ganador Ranking Acumulado */}
            <Button
              variant="gold"
              size="lg"
              onClick={calcularGanadoresAcumulado}
              disabled={calculandoGanadoresAcumulado}
            >
              {calculandoGanadoresAcumulado ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2"></span>
                  Calculando...
                </>
              ) : (
                <>👑 Ganador Ranking Acumulado</>
              )}
            </Button>

          </div>
          <p className="text-muted mt-2 mb-0">
            <small>Calcula ganadores de jornada y del ranking acumulado</small>
          </p>
        </div>
      )}

      {/* Mostrar Ganadores de la Jornada */}
      {mostrarGanadores && ganadores && (
        <>
          <FireworksEffect />
          <div 
            className="modal show d-block" 
            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
            onClick={() => setMostrarGanadores(false)}
          >
            <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
              <div className="modal-content">
                <div className="modal-header bg-warning text-dark">
                  <h5 className="modal-title">
                    🏆 {ganadores.ganadores && Array.isArray(ganadores.ganadores) && ganadores.ganadores.length === 1 ? 'Ganador' : 'Ganadores'} de la Jornada {jornadaActual}
                  </h5>
                  <button 
                    type="button" 
                    className="btn-close" 
                    onClick={() => setMostrarGanadores(false)}
                  ></button>
                </div>
                <div className="modal-body text-center py-4">
                  <div className="mb-4">
                    <h2 className="text-warning">🎉 ¡Felicitaciones! 🎉</h2>
                  </div>
                  {ganadores.ganadores.map((ganador, index) => (
                    <div key={index} className="alert alert-success mb-3">
                      {ganador.foto_perfil && (
                        <img
                          src={ganador.foto_perfil}
                          alt={ganador.nombre}
                          className="rounded-circle mb-2"
                          style={{ width: '80px', height: '80px', objectFit: 'cover' }}
                          onError={(e) => { e.target.src = '/perfil/default.png'; }}
                        />
                      )}
                      <h4 className="mb-0">
                        🏆 {ganador.nombre}
                      </h4>
                      <p className="mb-0 fs-5 fw-bold text-success">
                        {ganador.puntaje} puntos
                      </p>
                    </div>
                  ))}
                  <p className="text-muted mt-3">
                    {ganadores.mensaje}
                  </p>
                </div>
                <div className="modal-footer">
                  <button 
                    type="button" 
                    className="btn btn-primary" 
                    onClick={() => setMostrarGanadores(false)}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Mostrar ganadores guardados si existen (sin modal) */}
      {ganadores && Array.isArray(ganadores.ganadores) && ganadores.ganadores.length > 0 && !mostrarGanadores && (
        <div className="alert alert-info text-center mb-4">
          <h5 className="mb-3">
            🏆 {ganadores.ganadores.length === 1 ? 'Ganador' : 'Ganadores'} de la Jornada {jornadaActual}
          </h5>
          <div className="d-flex justify-content-center gap-3 flex-wrap">
            {ganadores.ganadores.map((ganador, index) => (
              <div key={index} className="text-center">
                {ganador.foto_perfil && (
                  <img
                    src={ganador.foto_perfil}
                    alt={ganador.nombre}
                    className="rounded-circle mb-2"
                    style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                    onError={(e) => { e.target.src = '/perfil/default.png'; }}
                  />
                )}
                <p className="mb-0 fw-bold">{ganador.nombre}</p>
                <span className="badge bg-warning text-dark">{ganador.puntaje} puntos</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Ganadores Ranking Acumulado */}
      {mostrarGanadoresAcumulado && ganadoresAcumulado && (
        <>
          <FireworksEffect />
          <div 
            className="modal show d-block" 
            style={{ backgroundColor: 'rgba(0,0,0,0.7)', zIndex: 2000 }}
            onClick={() => setMostrarGanadoresAcumulado(false)}
          >
            <div className="modal-dialog modal-dialog-centered modal-lg" onClick={(e) => e.stopPropagation()}>
              <div className="modal-content border-5 border-warning">
                <div className="modal-header bg-gradient" style={{ background: 'linear-gradient(135deg, #FFD700 0%, #FFA500 100%)' }}>
                  <h3 className="modal-title text-dark fw-bold w-100 text-center">
                    👑 TOP 3 DEL RANKING ACUMULADO 👑
                  </h3>
                  <button 
                    type="button" 
                    className="btn-close" 
                    onClick={() => setMostrarGanadoresAcumulado(false)}
                  ></button>
                </div>
                <div className="modal-body text-center py-5" style={{ background: 'linear-gradient(to bottom, #fff 0%, #fffaf0 100%)' }}>
                  <div className="mb-5">
                    <h1 className="display-3 mb-3">🎊 🎉 🎊</h1>
                    <h2 className="text-warning fw-bold" style={{ fontSize: '2.5rem', textShadow: '2px 2px 4px rgba(0,0,0,0.2)' }}>
                      ¡FELICITACIONES!
                    </h2>
                  </div>
                  {ganadoresAcumulado.ganadores.map((ganador, index) => (
                    <div key={index} className="alert alert-warning mb-4 border-3 border-warning shadow-lg position-relative" style={{ backgroundColor: '#FFF8DC' }}>
                      <div className="position-absolute top-0 start-0 m-2 bg-dark text-warning rounded-circle d-flex align-items-center justify-content-center fw-bold" style={{ width: '35px', height: '35px', fontSize: '18px' }}>
                        {ganador.posicion}°
                      </div>
                      <h1 className="mb-3" style={{ fontSize: '3rem' }}>👑</h1>
                      {ganador.foto_perfil && (
                        <img
                          src={ganador.foto_perfil}
                          alt={ganador.nombre}
                          className="rounded-circle mb-3"
                          style={{ width: '80px', height: '80px', objectFit: 'cover', border: '3px solid #FFD700' }}
                          onError={(e) => { e.target.src = '/perfil/default.png'; }}
                        />
                      )}
                      <h2 className="mb-2 fw-bold text-dark" style={{ fontSize: '2rem' }}>
                        {ganador.nombre.toUpperCase()}
                      </h2>
                      <p className="mb-0 fw-bold text-warning" style={{ fontSize: '1.8rem' }}>
                        {ganador.puntaje} PUNTOS
                      </p>
                    </div>
                  ))}
                  <div className="mt-4">
                    <p className="fs-5 fw-bold text-dark">
                      {ganadoresAcumulado.mensaje}
                    </p>
                  </div>
                  <div className="mt-4">
                    <h1>🏆 🥇 🏆</h1>
                  </div>
                </div>
                <div className="modal-footer bg-light">
                  <button 
                    type="button" 
                    className="btn btn-warning btn-lg fw-bold" 
                    onClick={() => setMostrarGanadoresAcumulado(false)}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Mostrar ganadores acumulado guardados si existen */}
      {ganadoresAcumulado && Array.isArray(ganadoresAcumulado.ganadores) && ganadoresAcumulado.ganadores.length > 0 && !mostrarGanadoresAcumulado && (
        <div className="alert alert-warning text-center border-3 border-warning shadow mb-4">
          <h4 className="mb-3">
            👑 TOP 3 DEL RANKING ACUMULADO 👑
          </h4>
          <div className="d-flex justify-content-center gap-4 flex-wrap mb-2">
            {ganadoresAcumulado.ganadores.map((ganador, index) => (
              <div key={index} className="text-center position-relative">
                <div className="position-absolute top-0 start-0 bg-dark text-warning rounded-circle d-flex align-items-center justify-content-center fw-bold" style={{ width: '28px', height: '28px', fontSize: '14px', zIndex: 1 }}>
                  {ganador.posicion}°
                </div>
                {ganador.foto_perfil && (
                  <img
                    src={ganador.foto_perfil}
                    alt={ganador.nombre}
                    className="rounded-circle mb-2"
                    style={{ width: '60px', height: '60px', objectFit: 'cover', border: '2px solid #FFD700' }}
                    onError={(e) => { e.target.src = '/perfil/default.png'; }}
                  />
                )}
                <p className="mb-0 fw-bold">{ganador.nombre.toUpperCase()}</p>
                <span className="badge bg-dark text-warning">{ganador.puntaje} PUNTOS</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. Detalle de pronósticos por jugador */}
      <div id="detalle-pronosticos" className="mt-5">
        <h4 className="text-center">
          📝 Detalle de Todos los Pronósticos (Jornada {jornadaActual})
          {(selectedMatch || selectedUser) && (
            <small className="d-block text-muted mt-1">
              {selectedMatch && `Filtrado por partido: ${selectedMatch}`}
              {selectedMatch && selectedUser && " • "}
              {selectedUser && `Filtrado por usuario: ${selectedUser}`}
            </small>
          )}
        </h4>
        {!isAdmin && !jornadaCerrada ? (
          <div className="mb-4">
            <div className="alert alert-info text-center">
              <h5>⏳ Jornada Abierta</h5>
              <p className="mb-0">Puedes ver tus propios pronósticos abajo. Los de los demás estarán disponibles cuando se cierre la jornada.</p>
            </div>
            
            {participantes.length > 0 && (
              <div className="card mb-3">
                <div className="card-header bg-primary text-white">
                  <h5 className="mb-0">✅ Participantes que ya subieron sus pronósticos ({participantes.length})</h5>
                </div>
                <div className="card-body">
                  <div className="row g-3">
                    {participantes.map(p => (
                      <div key={p.id} className="col-6 col-md-4 col-lg-3">
                        <div className="card h-100 shadow-sm">
                          <div className="card-body text-center p-2">
                            {p.foto_perfil ? (
                              <img 
                                src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                                alt={p.nombre}
                                className="rounded-circle mb-2"
                                style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                              />
                            ) : (
                              <div 
                                className="rounded-circle bg-secondary d-flex align-items-center justify-content-center mb-2 mx-auto"
                                style={{ width: '60px', height: '60px' }}
                              >
                                <span className="text-white fs-4">{(p.nombre || 'U').charAt(0).toUpperCase()}</span>
                              </div>
                            )}
                            <p className="mb-0 small fw-bold">{p.nombre || 'Usuario'}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {noParticipantes.length > 0 && (
              <div className="card">
                <div className="card-header bg-warning text-dark">
                  <h5 className="mb-0">⏳ Participantes que AÚN NO han ingresado pronósticos ({noParticipantes.length})</h5>
                </div>
                <div className="card-body">
                  <div className="row g-3">
                    {noParticipantes.map(p => (
                      <div key={p.id} className="col-6 col-md-4 col-lg-3">
                        <div className="card h-100 shadow-sm border-warning">
                          <div className="card-body text-center p-2">
                            {p.foto_perfil ? (
                              <img 
                                src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                                alt={p.nombre}
                                className="rounded-circle mb-2 opacity-50"
                                style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                              />
                            ) : (
                              <div 
                                className="rounded-circle bg-warning d-flex align-items-center justify-content-center mb-2 mx-auto opacity-50"
                                style={{ width: '60px', height: '60px' }}
                              >
                                <span className="text-dark fs-4">{(p.nombre || 'U').charAt(0).toUpperCase()}</span>
                              </div>
                            )}
                            <p className="mb-0 small fw-bold text-muted">{p.nombre || 'Usuario'}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}
        {detallePuntos.length > 0 ? (
          <table className="table table-bordered table-sm text-center">
            <tbody>
              {filasDetalleUnificado(detallePuntos)}
            </tbody>
          </table>
        ) : (!isAdmin && !jornadaCerrada ? (
          <div className="alert alert-info text-center">Aún no tienes pronósticos ingresados para esta jornada.</div>
        ) : null)}
        <a href="#top" className="btn btn-link">Volver arriba</a>
      </div>

      {/* CUADRO FINAL */}
      {jornadaActual === "999" && (
        <div className="mt-5">
          <h3 className="text-center mb-4">🏆 Cuadro Final del Campeonato</h3>
          
          {!cuadroFinalCerrado ? (
            <div className="alert alert-info text-center">
              <h5>⏳ Cuadro Final en Proceso</h5>
              <p>Los resultados del Cuadro Final se mostrarán una vez que el administrador cierre esta etapa.</p>
            </div>
          ) : (
            <>
              {/* Tabla de Predicciones Reales - Fija */}
              {Object.keys(prediccionesReales).length > 0 && (
                <div className="card mb-4" style={{ position: 'sticky', top: '10px', zIndex: 1000 }}>
                  <div className="card-header bg-primary text-white">
                    <h5 className="mb-0">📋 Resultados Oficiales del Campeonato</h5>
                  </div>
                  <div className="card-body bg-light">
                    <div className="row text-center">
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🥇 1° Lugar</strong><br />
                        <span className="badge bg-warning text-dark">{prediccionesReales.campeon || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🥈 2° Lugar</strong><br />
                        <span className="badge bg-secondary">{prediccionesReales.subcampeon || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🥉 3° Lugar</strong><br />
                        <span className="badge bg-info">{prediccionesReales.tercero || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>4° Lugar</strong><br />
                        <span className="badge bg-dark">{prediccionesReales.cuarto || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>5° Lugar</strong><br />
                        <span className="badge bg-dark">{prediccionesReales.quinto || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>6° Lugar</strong><br />
                        <span className="badge bg-dark">{prediccionesReales.sexto || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🔻 15° Lugar</strong><br />
                        <span className="badge bg-danger">{prediccionesReales.quinceto || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🔻 16° Lugar</strong><br />
                        <span className="badge bg-danger">{prediccionesReales.dieciseisavo || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🏆 Copa Chile</strong><br />
                        <span className="badge bg-primary">{prediccionesReales.copa_chile || "-"}</span>
                      </div>
                      <div className="col-md-2 col-6 mb-2">
                        <strong>🏆 Copa Liga</strong><br />
                        <span className="badge bg-primary">{prediccionesReales.copa_liga || "-"}</span>
                      </div>
                      <div className="col-md-4 col-12 mb-2">
                        <strong>⚽ Goleador</strong><br />
                        <span className="badge bg-success">{prediccionesReales.goleador || "-"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tabla de Predicciones de Usuarios */}
              {prediccionesUsuarios.length > 0 && (
                <div className="card">
                  <div className="card-header bg-info text-white">
                    <h5 className="mb-0">📊 Predicciones de Todos los Usuarios</h5>
                  </div>
                  <div className="card-body">
                    <div className="table-responsive">
                      <table className="table table-sm table-bordered">
                        <thead className="table-dark">
                          <tr className="text-center">
                            <th>Usuario</th>
                            <th>1° Lugar<br /><small>(15 pts)</small></th>
                            <th>2° Lugar<br /><small>(10 pts)</small></th>
                            <th>3° Lugar<br /><small>(5 pts)</small></th>
                            <th>4° Lugar<br /><small>(5 pts)</small></th>
                            <th>5° Lugar<br /><small>(5 pts)</small></th>
                            <th>6° Lugar<br /><small>(5 pts)</small></th>
                            <th>15° Lugar<br /><small>(5 pts)</small></th>
                            <th>16° Lugar<br /><small>(5 pts)</small></th>
                            <th>Copa Chile<br /><small>(5 pts)</small></th>
                            <th>Copa Liga<br /><small>(5 pts)</small></th>
                            <th>Goleador<br /><small>(6 pts)</small></th>
                            <th>Total Puntos</th>
                          </tr>
                        </thead>
                        <tbody>
                          {prediccionesUsuarios.map((prediccion) => {
                            const { aciertos, puntosTotales } = calcularAciertos(prediccion);
                            return (
                              <tr key={prediccion.jugador_id} className="text-center">
                                <td className="text-start">
                                  <strong>{prediccion.nombre}</strong>
                                </td>
                                <td className={aciertos.campeon ? "bg-success text-white" : ""}>
                                  {prediccion.campeon}
                                  {aciertos.campeon && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.campeon} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.subcampeon ? "bg-success text-white" : ""}>
                                  {prediccion.subcampeon}
                                  {aciertos.subcampeon && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.subcampeon} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.tercero ? "bg-success text-white" : ""}>
                                  {prediccion.tercero}
                                  {aciertos.tercero && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.tercero} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.cuarto ? "bg-success text-white" : ""}>
                                  {prediccion.cuarto}
                                  {aciertos.cuarto && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.cuarto} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.quinto ? "bg-success text-white" : ""}>
                                  {prediccion.quinto}
                                  {aciertos.quinto && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.quinto} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.sexto ? "bg-success text-white" : ""}>
                                  {prediccion.sexto}
                                  {aciertos.sexto && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.sexto} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.quinceto ? "bg-success text-white" : ""}>
                                  {prediccion.quinceto}
                                  {aciertos.quinceto && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.quinceto} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.dieciseisavo ? "bg-success text-white" : ""}>
                                  {prediccion.dieciseisavo}
                                  {aciertos.dieciseisavo && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.dieciseisavo} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.copa_chile ? "bg-success text-white" : ""}>
                                  {prediccion.copa_chile}
                                  {aciertos.copa_chile && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.copa_chile} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.copa_liga ? "bg-success text-white" : ""}>
                                  {prediccion.copa_liga}
                                  {aciertos.copa_liga && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.copa_liga} pts
                                    </div>
                                  )}
                                </td>
                                <td className={aciertos.goleador ? "bg-success text-white" : ""}>
                                  {prediccion.goleador}
                                  {aciertos.goleador && (
                                    <div style={{ fontSize: '0.75em', marginTop: '2px' }}>
                                      +{aciertos.goleador} pts
                                    </div>
                                  )}
                                </td>
                                <td className="table-warning">
                                  <strong style={{ fontSize: '1.1em', color: '#d63384' }}>
                                    {puntosTotales} pts
                                  </strong>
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
            </>
          )}
          
          <div className="text-center mt-4">
            <a href="#top" className="btn btn-outline-primary">Volver arriba</a>
          </div>
        </div>
      )}

      {/* Las secciones normales solo se muestran si NO es cuadro-final */}
      {jornadaActual !== "999" && (
        <>
          {/* 2. Ranking por jornada */}
          <div id="ranking-jornada" className="mt-5">
            <h4 className="text-center">🏆 Ranking Jornada {jornadaActual}</h4>
        <table className="table table-bordered text-center" style={{ marginBottom: "2rem" }}>
          <thead>
            <tr>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Posición</th>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Jugador</th>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Puntaje</th>
            </tr>
          </thead>
          <tbody>
            {rankingJornada.map((p, i) => {
              return (
                <tr key={i} className="text-center">
                  <td style={getJornadaCellStyle(i)}>{i + 1}</td>
                  <td style={getJornadaCellStyle(i)}>
                    <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {p.foto_perfil && (
                        <img
                          src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                          alt={`Foto de ${p.usuario}`}
                          style={{
                            width: '60px',
                            height: '60px',
                            borderRadius: '50%',
                            objectFit: 'cover',
                            marginRight: '10px',
                            border: '2px solid #ddd',
                            objectPosition: 'center 30%'
                          }}
                        />
                      )}
                      {p.usuario}
                    </span>
                  </td>
                  <td style={getJornadaCellStyle(i)}>{p.puntos_jornada ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <a href="#top" className="btn btn-link">Volver arriba</a>
      </div>

      {/* 3. Ranking acumulado */}
      <div id="ranking-acumulado" className="mt-5">
        <h4 className="text-center">📊 Ranking Acumulado</h4>
        <table className="table table-bordered text-center" style={{ marginBottom: "2rem" }}>
          <thead>
            <tr>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Posición</th>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Jugador</th>
              <th style={{ background: "#0b0b0b", color: "white", textAlign: "center" }}>Puntaje Total</th>
            </tr>
          </thead>
          <tbody>
            {rankingAcumulado.map((p, i) => (
              <tr key={i} className="text-center">
                <td style={getAcumuladoCellStyle(i)}>{i + 1}</td>
                <td style={getAcumuladoCellStyle(i)}>
                  <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {p.foto_perfil && (
                      <img
                        src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                        alt={`Foto de ${p.usuario}`}
                        style={{
                          width: '60px',
                          height: '60px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          marginRight: '10px',
                          border: '2px solid #ddd',
                          objectPosition: 'center 30%'
                        }}
                      />
                    )}
                    {p.usuario}
                  </span>
                </td>
                <td style={getAcumuladoCellStyle(i)}>{p.puntaje_total ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Calcular aciertos de tabla de posiciones (Admin, solo Jornada 30 =
            fin de temporada, cuando ya hay tabla real completa) */}
        {isAdmin && String(jornadaActual) === "30" && (
          <div className="text-center mb-4">
            <button
              className="btn btn-info text-dark fw-bold btn-lg px-4"
              onClick={calcularAciertosPosicion}
              disabled={calculandoAciertosPosicion}
            >
              {calculandoAciertosPosicion ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2"></span>
                  Calculando...
                </>
              ) : (
                '🎯 Calcular Aciertos de Tabla de Posiciones'
              )}
            </button>
            <p className="text-muted mt-2 mb-0">
              <small>Compara la tabla virtual de cada jugador contra la tabla real y suma puntos al Puntaje Total (1 pt por acierto, 10 pts el campeón, 4 pts cada descenso)</small>
            </p>
          </div>
        )}

        <a href="#top" className="btn btn-link">Volver arriba</a>
      </div>
        </>
      )}

      {/* Modal de Confirmación */}
      {showModal && (
        <div 
          className="modal fade show" 
          style={{ display: 'block', backgroundColor: 'rgba(0,0,0,0.5)' }}
          onClick={() => setShowModal(false)}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className={`modal-header ${
                modalType === 'success' ? 'bg-success text-white' :
                modalType === 'warning' ? 'bg-warning text-dark' :
                'bg-danger text-white'
              }`}>
                <h5 className="modal-title">
                  {modalType === 'success' ? '✅ Operación Exitosa' :
                   modalType === 'warning' ? '⚠️ Advertencia' :
                   '❌ Error'}
                </h5>
                <button 
                  type="button" 
                  className="btn-close" 
                  onClick={() => setShowModal(false)}
                  style={{ filter: modalType === 'warning' ? 'none' : 'invert(1)' }}
                ></button>
              </div>
              <div className="modal-body">
                <div style={{ whiteSpace: 'pre-line', fontSize: '16px' }}>
                  {modalMessage}
                </div>
              </div>
              <div className="modal-footer">
                <button 
                  type="button" 
                  className={`btn btn-lg ${
                    modalType === 'success' ? 'btn-success' :
                    modalType === 'warning' ? 'btn-warning' :
                    'btn-danger'
                  }`}
                  onClick={() => setShowModal(false)}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
