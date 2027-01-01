import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { getMundialLogoPorNombre } from '../utils/mundialLogos';
import NavegacionMundial from '../components/NavegacionMundial';
import FireworksEffect from '../components/FireworksEffect';
import { TEMPORADA_ACTUAL } from '../utils/temporada';
import ResultadoPendiente from '../components/ResultadoPendiente';
import { obtenerJornadaActual } from '../utils/jornadaActual';
const API_URL = import.meta.env.VITE_API_URL;

function useAuth() {
  try {
    const usuario = JSON.parse(localStorage.getItem("usuario"));
    return usuario;
  } catch {
    return null;
  }
}

export default function ClasificacionMundial() {
  const navigate = useNavigate();
  const usuario = useAuth();
  const [pronosticos, setPronosticos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [esAdmin, setEsAdmin] = useState(false);
  const [jornadaAbierta, setJornadaAbierta] = useState(false);
  const [participantes, setParticipantes] = useState([]);
  const [noParticipantes, setNoParticipantes] = useState([]);
  
  // Rankings
  const [rankingJornada, setRankingJornada] = useState([]);
  const [rankingAcumulado, setRankingAcumulado] = useState([]);
  
  // Ganadores y modal
  const [ganadores, setGanadores] = useState(null);
  const [mostrarGanadores, setMostrarGanadores] = useState(false);
  const [calculandoGanadores, setCalculandoGanadores] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [modalMessage, setModalMessage] = useState("");
  const [modalType, setModalType] = useState("success");
  
  // Filtros
  const [filtroNombre, setFiltroNombre] = useState('');
  const [filtroPartido, setFiltroPartido] = useState('');
  const [filtroJornada, setFiltroJornada] = useState('1');
  const [jornadaInicial, setJornadaInicial] = useState('1');

  // Clasificados J3 (16vos de final)
  const [clasificadosGuardados, setClasificadosGuardados] = useState({});
  const [cargandoClasificados, setCargandoClasificados] = useState(false);
  // Clasificados J4 (8vos de final → Octavos)
  const [clasificadosJ4, setClasificadosJ4] = useState({});
  const [cargandoClasificadosJ4, setCargandoClasificadosJ4] = useState(false);
  // Clasificados J5 (Octavos → Cuartos)
  const [clasificadosJ5, setClasificadosJ5] = useState({});
  const [cargandoClasificadosJ5, setCargandoClasificadosJ5] = useState(false);
  // Clasificados J6 (Cuartos → Semifinales)
  const [clasificadosJ6, setClasificadosJ6] = useState({});
  const [cargandoClasificadosJ6, setCargandoClasificadosJ6] = useState(false);
  // Cuadro Final J7
  const [cuadroFinalJ7, setCuadroFinalJ7] = useState(null);
  
  // Datos para los selectores
  const [partidos, setPartidos] = useState([]);
  const [jornadas, setJornadas] = useState([]);
  const [jugadores, setJugadores] = useState([]);

  useEffect(() => {
    // Verificar si es admin
    const usuario = JSON.parse(localStorage.getItem('usuario') || '{}');
    setEsAdmin(usuario.rol === 'admin');
    
    cargarDatosIniciales();
  }, []);

  useEffect(() => {
    if (jornadas.length === 0) return;
    cargarPronosticos();
    cargarRankings();
    if (filtroJornada) {
      const jornadaSel = jornadas.find(j => j.numero === parseInt(filtroJornada));
      if (jornadaSel?.cerrada) {
        cargarGanadoresJornada(filtroJornada);
        if (filtroJornada === '3') {
          cargarClasificadosGuardados();
        } else if (filtroJornada === '4') {
          cargarClasificadosJ4();
        } else if (filtroJornada === '5') {
          cargarClasificadosJ5();
        } else if (filtroJornada === '6') {
          cargarClasificadosJ6();
        } else if (filtroJornada === '7') {
          cargarCuadroFinalJ7();
        }
      } else {
        setGanadores(null);
        if (filtroJornada !== '3') setClasificadosGuardados({});
        if (filtroJornada !== '4') setClasificadosJ4({});
        if (filtroJornada !== '5') setClasificadosJ5({});
        if (filtroJornada !== '6') setClasificadosJ6({});
        if (filtroJornada !== '7') setCuadroFinalJ7(null);
      }
    }
  }, [filtroNombre, filtroPartido, filtroJornada, jornadas.length]);

  // Resetear filtro de partido cuando cambia la jornada
  useEffect(() => {
    setFiltroPartido('');
  }, [filtroJornada]);

  const cargarDatosIniciales = async () => {
    try {
      const token = localStorage.getItem('token');
      
      if (!token) {
        console.error('No hay token, redirigiendo a login');
        navigate('/login');
        return;
      }
      
      const headers = { Authorization: `Bearer ${token}` };

      // Cargar partidos, jornadas y jugadores en paralelo
      const [partidosRes, jornadasRes, jugadoresRes, jornadaActualRes] = await Promise.all([
        axios.get(`${API_URL}/api/mundial-clasificacion/partidos`, { headers }),
        axios.get(`${API_URL}/api/mundial-clasificacion/jornadas`, { headers }),
        axios.get(`${API_URL}/api/mundial-clasificacion/jugadores`, { headers }),
        obtenerJornadaActual('mundial')
      ]);

      setPartidos(partidosRes.data);
      setJornadas(jornadasRes.data);
      setFiltroJornada(String(jornadaActualRes.ver));
      setJornadaInicial(String(jornadaActualRes.ver));
      setJugadores(jugadoresRes.data);
    } catch (error) {
      console.error('Error cargando datos iniciales:', error);
      if (error.response?.status === 401 || error.response?.status === 403) {
        console.error('Token inválido o expirado, redirigiendo a login');
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        navigate('/login');
      }
    }
  };

  const cargarPronosticos = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      
      // Construir query params
      const params = new URLSearchParams();
      if (filtroNombre) params.append('usuario_id', filtroNombre);
      if (filtroPartido) params.append('partido_id', filtroPartido);
      if (filtroJornada) params.append('jornada_numero', filtroJornada);

      const response = await axios.get(
        `${API_URL}/api/mundial-clasificacion/pronosticos?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Leer estado del usuario directamente del localStorage (evita race conditions de estado React)
      const usuarioActual = JSON.parse(localStorage.getItem('usuario') || '{}');
      const esAdminLocal = usuarioActual.rol === 'admin';

      // Verificar si la jornada seleccionada está abierta (no cerrada)
      const jornadaSeleccionada = filtroJornada
        ? jornadas.find(j => j.numero === parseInt(filtroJornada))
        : null;
      // Si hay jornada específica: usar su estado. Si es "todas": abierta si alguna prediction viene de jornada no cerrada
      const estaAbierta = jornadaSeleccionada
        ? !jornadaSeleccionada.cerrada
        : response.data.some(p => !p.jornada.cerrada);
      setJornadaAbierta(!!estaAbierta);

      // Si no es admin y la jornada está abierta, ocultar predicciones y mostrar grids
      if (!esAdminLocal && estaAbierta) {
        const usuariosUnicos = [];
        const idsVistos = new Set();

        response.data.forEach(p => {
          if (!idsVistos.has(p.usuario.id)) {
            idsVistos.add(p.usuario.id);
            usuariosUnicos.push({
              id: p.usuario.id,
              nombre: p.usuario.nombre,
              foto_perfil: p.usuario.foto_perfil
            });
          }
        });

        setParticipantes(usuariosUnicos);
        setPronosticos(response.data.filter(p => p.usuario.id === usuarioActual.id));

        // Obtener todos los jugadores activos para mostrar quién no ha subido pronósticos
        try {
          const jugadoresRes = await axios.get(
            `${API_URL}/api/mundial-clasificacion/jugadores`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const usuariosSinPronosticos = jugadoresRes.data
            .filter(u => !idsVistos.has(u.id))
            .map(u => ({ id: u.id, nombre: u.nombre, foto_perfil: u.foto_perfil || null }));
          setNoParticipantes(usuariosSinPronosticos);
        } catch (err) {
          console.error('Error cargando usuarios para no participantes:', err);
          setNoParticipantes([]);
        }
      } else {
        setPronosticos(response.data);
        setParticipantes([]);
        setNoParticipantes([]);
      }
    } catch (error) {
      console.error('Error cargando pronósticos:', error);
    } finally {
      setLoading(false);
    }
  };

  const cargarRankings = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      
      // Cargar ranking de la jornada seleccionada
      if (filtroJornada) {
        const rankingJornadaRes = await axios.get(
          `${API_URL}/api/mundial-rankings/jornada/${filtroJornada}`,
          { headers }
        );
        // La respuesta es un array directamente con puntos_jornada
        setRankingJornada(rankingJornadaRes.data || []);
      }
      
      // Cargar ranking acumulado
      const rankingAcumuladoRes = await axios.get(
        `${API_URL}/api/mundial-rankings/actual`,
        { headers }
      );
      // La respuesta es { jornada: X, ranking: [...] } con puntos_acumulados
      setRankingAcumulado(rankingAcumuladoRes.data.ranking || []);
    } catch (error) {
      console.error('Error cargando rankings:', error);
    }
  };

  // Cargar ganadores de la jornada
  const cargarClasificadosGuardados = async () => {
    try {
      setCargandoClasificados(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(
        `${API_URL}/api/mundial-clasificados/clasificacion-guardada-todos`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const porUsuario = {};
      res.data.forEach(u => { porUsuario[u.usuario_id] = u; });
      setClasificadosGuardados(porUsuario);
    } catch (err) {
      console.error('Error cargando clasificados guardados:', err);
      setClasificadosGuardados({});
    } finally {
      setCargandoClasificados(false);
    }
  };

  const cargarClasificadosJ4 = async () => {
    try {
      setCargandoClasificadosJ4(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(
        `${API_URL}/api/mundial-clasificados/clasificacion-knockout/4`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const porUsuario = {};
      res.data.forEach(u => { porUsuario[u.usuario_id] = u; });
      setClasificadosJ4(porUsuario);
    } catch (err) {
      console.error('Error cargando clasificados J4:', err);
      setClasificadosJ4({});
    } finally {
      setCargandoClasificadosJ4(false);
    }
  };

  const cargarClasificadosJ5 = async () => {
    try {
      setCargandoClasificadosJ5(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/mundial-clasificados/clasificacion-knockout/5`, { headers: { Authorization: `Bearer ${token}` } });
      const porUsuario = {};
      res.data.forEach(u => { porUsuario[u.usuario_id] = u; });
      setClasificadosJ5(porUsuario);
    } catch (err) { console.error('Error cargando clasificados J5:', err); setClasificadosJ5({}); }
    finally { setCargandoClasificadosJ5(false); }
  };

  const cargarClasificadosJ6 = async () => {
    try {
      setCargandoClasificadosJ6(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/mundial-clasificados/clasificacion-knockout/6`, { headers: { Authorization: `Bearer ${token}` } });
      const porUsuario = {};
      res.data.forEach(u => { porUsuario[u.usuario_id] = u; });
      setClasificadosJ6(porUsuario);
    } catch (err) { console.error('Error cargando clasificados J6:', err); setClasificadosJ6({}); }
    finally { setCargandoClasificadosJ6(false); }
  };

  const cargarCuadroFinalJ7 = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/mundial-clasificados/clasificacion-final`, { headers: { Authorization: `Bearer ${token}` } });
      setCuadroFinalJ7(res.data);
    } catch (err) { console.error('Error cargando cuadro final J7:', err); setCuadroFinalJ7(null); }
  };

  const cargarGanadoresJornada = async (jornadaNumero) => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(
        `${API_URL}/api/mundial-ganadores-jornada/${jornadaNumero}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.ganadores && Array.isArray(response.data.ganadores) && response.data.ganadores.length > 0) {
        // Agregar puntaje a cada ganador para consistencia con calcular
        const ganadoresConPuntaje = response.data.ganadores.map(g => ({
          ...g,
          puntaje: g.puntos // El backend devuelve "puntos", pero el modal espera "puntaje"
        }));
        setGanadores({
          ...response.data,
          ganadores: ganadoresConPuntaje,
          mensaje: `Ganadores de la Jornada ${jornadaNumero} - Mundial ${TEMPORADA_ACTUAL}`
        });
      } else {
        setGanadores(null);
      }
    } catch (error) {
      console.error('Error cargando ganadores:', error);
      setGanadores(null);
    }
  };

  // Calcular ganadores de la jornada
  const calcularGanadoresJornada = async () => {
    if (!filtroJornada) {
      alert('Por favor selecciona una jornada primero');
      return;
    }

    if (!confirm(`¿Calcular los ganadores de la jornada ${filtroJornada} del Mundial y generar PDF con resultados?\n\nEl PDF incluirá: pronósticos, resultados reales, puntos, rankings y ganadores. Se enviará automáticamente por email.`)) {
      return;
    }

    try {
      setCalculandoGanadores(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const response = await axios.post(
        `${API_URL}/api/mundial-ganadores-jornada/${filtroJornada}`,
        {},
        { headers }
      );

      // Formatear ganadores para el modal
      if (response.data.ganadores && Array.isArray(response.data.ganadores)) {
        const ganadoresFormateados = response.data.ganadores.map(g => ({
          ...g,
          puntaje: g.puntaje || g.puntos
        }));
        setGanadores({
          ...response.data,
          ganadores: ganadoresFormateados
        });
        setMostrarGanadores(true);
      }
      
      // Recargar rankings
      await cargarRankings();
      
      // Mostrar mensaje con información del PDF en modal
      if (response.data.pdfGenerado) {
        setModalType("success");
        setModalMessage(
          `✅ ${response.data.mensaje}\n\n` +
          `📧 PDF enviado por email con:\n` +
          `• Ganadores de la jornada\n` +
          `• Ranking de la jornada\n` +
          `• Ranking acumulado\n` +
          `• Pronósticos y resultados\n` +
          `• Puntos por usuario`
        );
      } else {
        setModalType("warning");
        setModalMessage(
          `✅ ${response.data.mensaje}` +
          (response.data.pdfError ? `\n\n⚠️ Error en PDF: ${response.data.pdfError}` : '')
        );
      }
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

  const getResultadoClase = (pronostico) => {
    const { partido, pronostico: pron, puntos } = pronostico;
    
    // Si no hay resultado aún
    if (partido.resultado.local === null || partido.resultado.visita === null) {
      return 'table-secondary';
    }

    // Si acertó
    if (puntos > 0) {
      return 'table-success';
    }

    // Si falló
    return 'table-danger';
  };

  const formatearNombreEquipo = (nombre) => {
    return nombre || '-';
  };

  // Estilos de ranking
  const getJornadaCellStyle = (i) => {
    if (i === 0) return { background: "#ab402e", color: "white", fontWeight: "bold", fontSize: "1.25em", textAlign: "center" };
    if (i === 1) return { background: "#33b849", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    if (i === 2) return { background: "#569600", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    return { textAlign: "center" };
  };

  const getAcumuladoCellStyle = (i) => {
    if (i === 0) return { background: "#ffbe56", color: "white", fontWeight: "bold", fontSize: "1.25em", textAlign: "center" };
    if (i === 1) return { background: "#396366", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    if (i === 2) return { background: "#44777b", color: "white", fontWeight: "bold", fontSize: "1.15em", textAlign: "center" };
    return { textAlign: "center" };
  };

  // Agrupar pronósticos por jugador
  const agruparPronosticos = () => {
    const grupos = {};
    
    pronosticos.forEach(p => {
      const key = `${p.usuario.id}`;
      if (!grupos[key]) {
        grupos[key] = {
          usuario_id: p.usuario.id,
          jugador: p.usuario.nombre,
          foto_perfil: p.usuario.foto_perfil,
          jornada: parseInt(filtroJornada),
          pronosticos: []
        };
      }
      grupos[key].pronosticos.push(p);
    });
    
    // Calcular puntaje total para cada grupo y ordenar pronósticos
    Object.values(grupos).forEach(grupo => {
      grupo.puntosPartidos = grupo.pronosticos.reduce((sum, p) => sum + (p.puntos || 0), 0);
      
      // Ordenar pronósticos por fecha
      grupo.pronosticos.sort((a, b) => 
        new Date(a.partido.fecha) - new Date(b.partido.fecha)
      );
    });
    
    // Ordenar grupos por puntaje descendente
    return Object.values(grupos).sort((a, b) => b.puntosPartidos - a.puntosPartidos);
  };

  if (loading) {
    return (
      <div className="app-dark-shell">
        <div className="container mt-5 pb-5">
          <div className="text-center">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Cargando...</span>
            </div>
            <p className="mt-3">Cargando clasificación...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-dark-shell">
    <div className="container mt-4 mb-5" id="top">
      <div className="text-center mb-4">
        <h1 className="display-5 fw-bold text-ink-950">📋 Clasificación Mundial {TEMPORADA_ACTUAL}</h1>
        <p className="lead text-muted">Rankings y pronósticos del Mundial</p>
      </div>

      {/* Navegación Mundial */}
      <NavegacionMundial />

      {/* Botón Volver */}
      <div className="mb-4 text-center">
        <button
          className="btn btn-secondary"
          onClick={() => navigate('/mundial')}
        >
          ← Volver al Mundial
        </button>
      </div>

      {/* Botones de navegación rápida */}
      <div className="card mb-4 shadow-sm">
        <div className="card-body">
          <h5 className="card-title text-center mb-3">🔗 Accesos Directos</h5>
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <a href="#detalle-pronosticos" className="btn btn-outline-primary">
              📋 Detalle de Pronósticos
            </a>
            {filtroJornada === '3' && !jornadaAbierta && Object.keys(clasificadosGuardados).length > 0 && (
              <a href="#clasificados-16vos" className="btn btn-outline-warning">
                ⭐ Clasificados 16vos
              </a>
            )}
            {filtroJornada === '4' && !jornadaAbierta && Object.keys(clasificadosJ4).length > 0 && (
              <a href="#clasificados-8vos" className="btn btn-outline-primary">
                ⭐ Clasificados Octavos
              </a>
            )}
            {filtroJornada === '5' && !jornadaAbierta && Object.keys(clasificadosJ5).length > 0 && (
              <a href="#clasificados-cuartos" className="btn btn-outline-success">
                ⭐ Clasificados Cuartos
              </a>
            )}
            {filtroJornada === '6' && !jornadaAbierta && Object.keys(clasificadosJ6).length > 0 && (
              <a href="#clasificados-semis" className="btn btn-outline-warning">
                ⭐ Clasificados Semis
              </a>
            )}
            {filtroJornada === '7' && !jornadaAbierta && cuadroFinalJ7?.usuarios?.length > 0 && (
              <a href="#cuadro-final" className="btn btn-outline-danger">
                🏆 Cuadro Final
              </a>
            )}
            <a href="#ranking-jornada" className="btn btn-outline-success">
              🏆 Ranking Jornada
            </a>
            <a href="#ranking-acumulado" className="btn btn-outline-info">
              📊 Ranking Acumulado
            </a>
          </div>
        </div>
      </div>

      {/* Pódio Ranking Acumulado (top 3) */}
      {rankingAcumulado && rankingAcumulado.length > 0 && (
        <div className="mb-3 rounded shadow-sm overflow-hidden" style={{ background: 'linear-gradient(135deg,#e8f0fe,#fff,#dff0ff)', border: '2px solid #0d3b8e' }}>
          <div className="text-center py-2 fw-bold" style={{ background: 'linear-gradient(90deg,#0d3b8e,#1a5bc4,#0d3b8e)', color: '#fff', fontSize: '1rem', letterSpacing: '0.05em' }}>
            📊 Pódio Ranking Acumulado
          </div>
          <div className="d-flex justify-content-center align-items-end gap-5 py-4 flex-wrap px-3">
            {(() => {
              const top = rankingAcumulado.slice(0, 3);
              const cfgs = [
                { pos: 1, emoji: '🥇', borderColor: '#ffd700', size: 78, baseH: 28 },
                { pos: 2, emoji: '🥈', borderColor: '#c0c0c0', size: 64, baseH: 20 },
                { pos: 3, emoji: '🥉', borderColor: '#cd7f32', size: 56, baseH: 14 },
              ];
              // Orden visual: 2° | 1° | 3°
              const visualOrder = top.length === 1 ? [0] : top.length === 2 ? [1,0] : [1,0,2];
              return visualOrder.map(idx => {
                const g = top[idx];
                if (!g) return null;
                const cfg = cfgs[idx];
                const foto = g.foto_perfil ? (g.foto_perfil.startsWith('/') ? g.foto_perfil : `/perfil/${g.foto_perfil}`) : null;
                return (
                  <div key={idx} className="text-center d-flex flex-column align-items-center">
                    <span style={{ fontSize: '1.4rem' }}>{cfg.emoji}</span>
                    {foto ? (
                      <img src={foto} alt={g.nombre} className="rounded-circle my-1"
                        style={{ width: `${cfg.size}px`, height: `${cfg.size}px`, objectFit: 'cover', border: `3px solid ${cfg.borderColor}`, boxShadow: `0 0 10px ${cfg.borderColor}88` }}
                        onError={e => { e.target.src = '/perfil/default.png'; }} />
                    ) : (
                      <div className="rounded-circle d-flex align-items-center justify-content-center my-1 fw-bold"
                        style={{ width: `${cfg.size}px`, height: `${cfg.size}px`, background: '#0d3b8e', color: '#fff', fontSize: '1.5rem', border: `3px solid ${cfg.borderColor}` }}>
                        {g.nombre.charAt(0)}
                      </div>
                    )}
                    <div className="fw-bold" style={{ color: '#0d3b8e', fontSize: '0.85rem', maxWidth: '100px', wordBreak: 'break-word', lineHeight: 1.2 }}>{g.nombre}</div>
                    <span className="badge mt-1" style={{ background: cfg.borderColor, color: cfg.pos === 1 ? '#000' : '#fff', fontSize: '0.8rem' }}>{g.puntos_acumulados} pts</span>
                    <div className="rounded-top mt-1" style={{ width: '70px', height: `${cfg.baseH}px`, background: `linear-gradient(180deg,${cfg.borderColor}88,${cfg.borderColor}33)`, border: `1px solid ${cfg.borderColor}44` }} />
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Ganador(es) de la Jornada */}
      {ganadores && Array.isArray(ganadores.ganadores) && ganadores.ganadores.length > 0 && !mostrarGanadores && (
        <div className="alert alert-info text-center mb-4 shadow-sm">
          <h5 className="mb-3">
            🏆 {ganadores.ganadores.length === 1 ? 'Ganador' : 'Ganadores'} de la Jornada {filtroJornada}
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

      {/* Filtros */}
      <div id="detalle-pronosticos" className="text-center mb-3 mt-5">
        <h3 className="fw-bold">📋 Detalle de Pronósticos</h3>
        <p className="text-muted">Filtra y consulta los pronósticos de cada partido</p>
      </div>
      
      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <h5 className="card-title mb-3">🔍 Filtros</h5>
          <div className="row g-3">
            {/* Filtro por Nombre */}
            <div className="col-12 col-md-4">
              <label className="form-label fw-bold">Por Jugador</label>
              <select
                className="form-select"
                value={filtroNombre}
                onChange={(e) => setFiltroNombre(e.target.value)}
              >
                <option value="">Todos los jugadores</option>
                {jugadores.map(jugador => (
                  <option key={jugador.id} value={jugador.id}>
                    {jugador.nombre}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro por Jornada */}
            <div className="col-12 col-md-4">
              <label className="form-label fw-bold">Por Jornada</label>
              <select
                className="form-select"
                value={filtroJornada}
                onChange={(e) => setFiltroJornada(e.target.value)}
              >
                <option value="">Todas las jornadas</option>
                {jornadas.map(jornada => (
                  <option key={jornada.numero} value={jornada.numero}>
                    Jornada {jornada.numero} - {jornada.nombre}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro por Partido */}
            <div className="col-12 col-md-4">
              <label className="form-label fw-bold">Por Partido</label>
              <select
                className="form-select"
                value={filtroPartido}
                onChange={(e) => setFiltroPartido(e.target.value)}
              >
                <option value="">Todos los partidos</option>
                {partidos
                  .filter(p => !filtroJornada || p.jornada_numero == filtroJornada)
                  .map(partido => (
                    <option key={partido.id} value={partido.id}>
                      {partido.equipo_local} vs {partido.equipo_visitante}
                      {partido.grupo && ` (Grupo ${partido.grupo})`}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Botón Limpiar Filtros */}
          {(filtroNombre || filtroPartido || filtroJornada) && (
            <div className="mt-3">
              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() => {
                  setFiltroNombre('');
                  setFiltroPartido('');
                  setFiltroJornada(jornadaInicial);
                }}
              >
                🔄 Limpiar Filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabla de Pronósticos */}
          {/* Sección participantes - visible cuando jornada está abierta y no es admin */}
          {!esAdmin && jornadaAbierta && (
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
                  {participantes.map((participante) => (
                    <div key={participante.id} className="col-6 col-md-4 col-lg-3">
                      <div className="card h-100 shadow-sm">
                        <div className="card-body text-center p-2">
                          {participante.foto_perfil ? (
                            <img
                              src={participante.foto_perfil.startsWith('/') ? participante.foto_perfil : `/perfil/${participante.foto_perfil}`}
                              alt={participante.nombre}
                              className="rounded-circle mb-2"
                              style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                              onError={(e) => { e.target.src = '/perfil/default.png'; }}
                            />
                          ) : (
                            <div
                              className="rounded-circle bg-secondary d-flex align-items-center justify-content-center mb-2 mx-auto"
                              style={{ width: '60px', height: '60px' }}
                            >
                              <span className="text-white fs-4">{(participante.nombre || 'U').charAt(0).toUpperCase()}</span>
                            </div>
                          )}
                          <p className="mb-0 small fw-bold">{participante.nombre}</p>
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
                  {noParticipantes.map((p) => (
                    <div key={p.id} className="col-6 col-md-4 col-lg-3">
                      <div className="card h-100 shadow-sm border-warning">
                        <div className="card-body text-center p-2">
                          {p.foto_perfil ? (
                            <img
                              src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                              alt={p.nombre}
                              className="rounded-circle mb-2 opacity-50"
                              style={{ width: '60px', height: '60px', objectFit: 'cover' }}
                              onError={(e) => { e.target.src = '/perfil/default.png'; }}
                            />
                          ) : (
                            <div
                              className="rounded-circle bg-warning d-flex align-items-center justify-content-center mb-2 mx-auto opacity-50"
                              style={{ width: '60px', height: '60px' }}
                            >
                              <span className="text-dark fs-4">{(p.nombre || 'U').charAt(0).toUpperCase()}</span>
                            </div>
                          )}
                          <p className="mb-0 small fw-bold text-muted">{p.nombre}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
            </div>
          )}

          {pronosticos.length > 0 ? (
            <>
          {agruparPronosticos().map((grupo, grupoIndex) => (
            <div key={`grupo-${grupo.usuario_id}-${grupoIndex}`} className="mb-4">
              {/* Encabezado del Jugador */}
              <div className="d-flex align-items-center justify-content-center gap-3 mb-3 p-3 bg-light rounded">
                {grupo.foto_perfil && (
                  <img
                    src={grupo.foto_perfil}
                    alt={grupo.jugador}
                    className="rounded-circle"
                    style={{ width: '60px', height: '60px', objectFit: 'cover', border: '3px solid #0d6efd' }}
                    onError={(e) => { e.target.src = '/perfil/default.png'; }}
                  />
                )}
                <h4 className="mb-0">Jugador: {grupo.jugador}</h4>
              </div>

              {/* Tabla de pronósticos del jugador */}
              <div className="table-responsive">
                <table className="table table-bordered table-hover" style={{ fontSize: '1.1rem' }}>
                  <thead className="table-secondary">
                    <tr>
                      <th className="text-center">Partido</th>
                      <th className="text-center" style={{ width: '100px' }}>Resultado real</th>
                      <th className="text-center" style={{ width: '100px' }}>Mi resultado</th>
                      <th className="text-center" style={{ width: '80px' }}>Bonus</th>
                      <th className="text-center" style={{ width: '80px' }}>Puntos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.pronosticos.map((pronostico, index) => (
                      <tr key={`pronostico-${pronostico.id}-${index}`} className={pronostico.esVirtual ? '' : getResultadoClase(pronostico)}
                        style={(() => {
                          if (!pronostico.esVirtual) return {};
                          const userData = cuadroFinalJ7?.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                          const coincide = pronostico.partido.subtipo === 'final_virtual' ? userData?.finalCoincide : userData?.terceroCoincide;
                          if (coincide === false) return { background: '#f8d7da', borderLeft: '4px solid #dc3545' };
                          return pronostico.partido.subtipo === 'final_virtual' ? { background: '#fffde7', borderLeft: '4px solid #ffd700' } : { background: '#fdf5e6', borderLeft: '4px solid #cd7f32' };
                        })()}>
                        <td>
                          <div className="d-flex align-items-center justify-content-center gap-3">
                            <div className="d-flex align-items-center gap-2">
                              <img 
                                src={getMundialLogoPorNombre(pronostico.partido.local.nombre)} 
                                alt={pronostico.partido.local.nombre}
                                style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                                onError={(e) => { e.target.style.display = 'none'; }}
                              />
                              <span>{formatearNombreEquipo(pronostico.partido.local.nombre)}</span>
                            </div>
                            <span className="text-muted">vs</span>
                            <div className="d-flex align-items-center gap-2">
                              <span>{formatearNombreEquipo(pronostico.partido.visita.nombre)}</span>
                              <img 
                                src={getMundialLogoPorNombre(pronostico.partido.visita.nombre)} 
                                alt={pronostico.partido.visita.nombre}
                                style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                                onError={(e) => { e.target.style.display = 'none'; }}
                              />
                            </div>
                          </div>
                          {/* Badge para filas virtuales (no coincide) */}
                          {pronostico.esVirtual && filtroJornada === '7' && cuadroFinalJ7 && (() => {
                            const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                            if (!userData) return null;
                            const coincide = pronostico.partido.subtipo === 'final_virtual' ? userData.finalCoincide : userData.terceroCoincide;
                            const label = pronostico.partido.subtipo === 'final_virtual' ? '🏆 Final' : '🥉 3er Lugar';
                            return (
                              <div className="mt-1 text-center">
                                <span className={`badge ${coincide ? 'bg-success' : 'bg-danger'}`} style={{ fontSize: '0.75rem' }}>
                                  {coincide ? `✅ Partido coincide — ${label} aplicado` : `❌ Partido no coincide — 0 puntos`}
                                </span>
                              </div>
                            );
                          })()}
                          {/* Badge de coincidencia para partidos reales de Final y 3er Lugar de J7 */}
                          {(pronostico.partido.subtipo === 'final' || pronostico.partido.subtipo === 'tercero_lugar') && filtroJornada === '7' && cuadroFinalJ7 && (() => {
                            const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                            if (!userData) return null;
                            const coincide = pronostico.partido.subtipo === 'final' ? userData.finalCoincide : userData.terceroCoincide;
                            const label = pronostico.partido.subtipo === 'final' ? '🏆 Final' : '🥉 3er Lugar';
                            if (coincide === undefined || coincide === null) return null;
                            return (
                              <div className="mt-1 text-center">
                                <span className={`badge ${coincide ? 'bg-success' : 'bg-danger'}`} style={{ fontSize: '0.75rem' }}>
                                  {coincide ? `✅ Partido coincide — ${label} aplicado` : `❌ Partido no coincide — 0 puntos`}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        
                        <td className="text-center">
                          {(() => {
                            // Filas virtuales sin coincidencia: mostrar ----
                            if (pronostico.esVirtual && filtroJornada === '7' && cuadroFinalJ7) {
                              const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                              const coincide = pronostico.partido.subtipo === 'final_virtual' ? userData?.finalCoincide : userData?.terceroCoincide;
                              if (coincide === false) return <span className="text-muted">————</span>;
                            }
                            if (pronostico.partido.resultado.local !== null && pronostico.partido.resultado.visita !== null) {
                              return <span className="fw-bold">{pronostico.partido.resultado.local} - {pronostico.partido.resultado.visita}</span>;
                            }
                            return <ResultadoPendiente parcial={pronostico.partido.resultado.parcial} />;
                          })()}
                        </td>
                        
                        <td className="text-center fw-bold">
                          {pronostico.pronostico.local} - {pronostico.pronostico.visita}
                        </td>
                        
                        <td className="text-center">
                          <span className={`badge ${pronostico.partido.bonus >= 2 ? 'bg-warning text-dark' : 'bg-secondary'}`}>
                            x{pronostico.partido.bonus}
                          </span>
                        </td>
                        
                        <td className="text-center">
                          <strong className={pronostico.puntos > 0 ? 'text-success' : pronostico.puntos === null ? (() => {
                            // Virtuales sin coincidencia: mostrar 0 en rojo
                            if (pronostico.esVirtual && filtroJornada === '7' && cuadroFinalJ7) {
                              const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                              const coincide = pronostico.partido.subtipo === 'final_virtual' ? userData?.finalCoincide : userData?.terceroCoincide;
                              if (coincide === false) return 'text-danger';
                            }
                            return 'text-muted';
                          })() : 'text-danger'}>
                            {pronostico.puntos === null ? (() => {
                              if (pronostico.esVirtual && filtroJornada === '7' && cuadroFinalJ7) {
                                const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                                const coincide = pronostico.partido.subtipo === 'final_virtual' ? userData?.finalCoincide : userData?.terceroCoincide;
                                if (coincide === false) return 0;
                              }
                              return '—';
                            })() : (pronostico.puntos || 0)}
                          </strong>
                        </td>
                      </tr>
                    ))}
                    
                    {/* Fila de totales */}
                    <tr className="table-dark fw-bold">
                      <td colSpan="4" className="text-end">Total {grupo.jugador} :</td>
                      <td className="text-center">{grupo.puntosPartidos}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              
              {/* Botón volver arriba después de cada tabla */}
              <div className="text-center mt-3">
                <a href="#top" className="btn btn-outline-secondary btn-sm">
                  ⬆️ Volver arriba
                </a>
              </div>

              {/* Tabla de clasificados a 16vos cuando se ve J3 cerrada */}
              {filtroJornada === '3' && !jornadaAbierta && clasificadosGuardados[grupo.usuario_id] && (
                <div className="mt-3 mb-2">
                  <div className="d-flex align-items-center justify-content-center gap-3 mb-2 p-2 rounded" style={{ background: '#fff3cd' }}>
                    {grupo.foto_perfil && (
                      <img
                        src={grupo.foto_perfil}
                        alt={grupo.jugador}
                        className="rounded-circle"
                        style={{ width: '44px', height: '44px', objectFit: 'cover', border: '2px solid #ffc107' }}
                        onError={(e) => { e.target.src = '/perfil/default.png'; }}
                      />
                    )}
                    <h5 className="mb-0 text-warning-emphasis fw-bold">⭐ Equipos Clasificados — {grupo.jugador}</h5>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover" style={{ fontSize: '1.05rem' }}>
                      <thead className="table-warning">
                        <tr>
                          <th className="text-center">Clasificados Pronosticados</th>
                          <th className="text-center">Clasificados Reales</th>
                          <th className="text-center" style={{ width: '70px' }}>Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...clasificadosGuardados[grupo.usuario_id].clasificados]
                          .sort((a, b) => b.puntos - a.puntos || a.equipo_pronosticado.localeCompare(b.equipo_pronosticado))
                          .map((c, ci) => (
                          <tr key={ci} className={c.puntos > 0 ? 'table-success' : 'table-danger'}>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <img
                                  src={getMundialLogoPorNombre(c.equipo_pronosticado)}
                                  alt={c.equipo_pronosticado}
                                  style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                                  onError={(e) => { e.target.style.display = 'none'; }}
                                />
                                <span>{c.equipo_pronosticado}</span>
                              </div>
                            </td>
                            <td>
                              {c.puntos > 0 ? (
                                <div className="d-flex align-items-center gap-2">
                                  <img
                                    src={getMundialLogoPorNombre(c.equipo_pronosticado)}
                                    alt={c.equipo_pronosticado}
                                    style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                                    onError={(e) => { e.target.style.display = 'none'; }}
                                  />
                                  <span>{c.equipo_pronosticado} ✓</span>
                                </div>
                              ) : (
                                <span className="text-danger fst-italic">No clasificó</span>
                              )}
                            </td>
                            <td className="text-center">
                              <strong className={c.puntos > 0 ? 'text-success' : 'text-danger'}>{c.puntos}</strong>
                            </td>
                          </tr>
                        ))}
                        <tr className="table-dark fw-bold">
                          <td colSpan="2" className="text-end">TOTAL CLASIFICACIÓN {grupo.jugador} :</td>
                          <td className="text-center">{clasificadosGuardados[grupo.usuario_id].totalPuntos}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabla de clasificados a Octavos cuando se ve J4 cerrada */}
              {filtroJornada === '4' && !jornadaAbierta && clasificadosJ4[grupo.usuario_id] && (
                <div id="clasificados-8vos" className="mt-3 mb-2">
                  <div className="d-flex align-items-center justify-content-center gap-3 mb-2 p-2 rounded" style={{ background: '#cfe2ff' }}>
                    {grupo.foto_perfil && (
                      <img
                        src={grupo.foto_perfil}
                        alt={grupo.jugador}
                        className="rounded-circle"
                        style={{ width: '44px', height: '44px', objectFit: 'cover', border: '2px solid #0d6efd' }}
                        onError={(e) => { e.target.src = '/perfil/default.png'; }}
                      />
                    )}
                    <h5 className="mb-0 fw-bold" style={{ color: '#0d3b8e' }}>⭐ Equipos a Octavos de Final — {grupo.jugador}</h5>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover" style={{ fontSize: '1.05rem' }}>
                      <thead style={{ background: '#cfe2ff' }}>
                        <tr>
                          <th className="text-center">Pronosticado que avanza</th>
                          <th className="text-center">Real que avanzó</th>
                          <th className="text-center" style={{ width: '70px' }}>Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...clasificadosJ4[grupo.usuario_id].clasificados]
                          .sort((a, b) => b.puntos - a.puntos || a.equipo_pronosticado.localeCompare(b.equipo_pronosticado))
                          .map((c, ci) => (
                          <tr key={ci} className={c.puntos > 0 ? 'table-success' : 'table-danger'}>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{ width: '24px', height: '24px', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
                                <span>{c.equipo_pronosticado}</span>
                              </div>
                            </td>
                            <td>
                              {c.puntos > 0 ? (
                                <div className="d-flex align-items-center gap-2">
                                  <img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{ width: '24px', height: '24px', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none'; }} />
                                  <span>{c.equipo_pronosticado} ✓</span>
                                </div>
                              ) : (
                                <span className="text-danger fst-italic">{c.equipo_real || 'No avanzó'}</span>
                              )}
                            </td>
                            <td className="text-center">
                              <strong className={c.puntos > 0 ? 'text-success' : 'text-danger'}>{c.puntos}</strong>
                            </td>
                          </tr>
                        ))}
                        <tr className="table-dark fw-bold">
                          <td colSpan="2" className="text-end">TOTAL CLASIFICACIÓN {grupo.jugador} :</td>
                          <td className="text-center">{clasificadosJ4[grupo.usuario_id].totalPuntos}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabla de clasificados a Cuartos cuando se ve J5 cerrada */}
              {filtroJornada === '5' && !jornadaAbierta && clasificadosJ5[grupo.usuario_id] && (
                <div id="clasificados-cuartos" className="mt-3 mb-2">
                  <div className="d-flex align-items-center justify-content-center gap-3 mb-2 p-2 rounded" style={{ background: '#d1e7dd' }}>
                    {grupo.foto_perfil && (<img src={grupo.foto_perfil} alt={grupo.jugador} className="rounded-circle" style={{ width: '44px', height: '44px', objectFit: 'cover', border: '2px solid #198754' }} onError={(e) => { e.target.src = '/perfil/default.png'; }} />)}
                    <h5 className="mb-0 fw-bold" style={{ color: '#146c43' }}>⭐ Equipos a Cuartos de Final — {grupo.jugador}</h5>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover" style={{ fontSize: '1.05rem' }}>
                      <thead style={{ background: '#d1e7dd' }}>
                        <tr>
                          <th className="text-center">Pronosticado que avanza</th>
                          <th className="text-center">Real que avanzó</th>
                          <th className="text-center" style={{ width: '70px' }}>Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...clasificadosJ5[grupo.usuario_id].clasificados].sort((a,b)=>b.puntos-a.puntos||a.equipo_pronosticado.localeCompare(b.equipo_pronosticado)).map((c,ci)=>(
                          <tr key={ci} className={c.puntos>0?'table-success':'table-danger'}>
                            <td><div className="d-flex align-items-center gap-2"><img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{width:'24px',height:'24px',objectFit:'contain'}} onError={(e)=>{e.target.style.display='none'}}/><span>{c.equipo_pronosticado}</span></div></td>
                            <td>{c.puntos>0?(<div className="d-flex align-items-center gap-2"><img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{width:'24px',height:'24px',objectFit:'contain'}} onError={(e)=>{e.target.style.display='none'}}/><span>{c.equipo_pronosticado} ✓</span></div>):(<span className="text-danger fst-italic">{c.equipo_real||'No avanzó'}</span>)}</td>
                            <td className="text-center"><strong className={c.puntos>0?'text-success':'text-danger'}>{c.puntos}</strong></td>
                          </tr>
                        ))}
                        <tr className="table-dark fw-bold"><td colSpan="2" className="text-end">TOTAL CLASIFICACIÓN {grupo.jugador} :</td><td className="text-center">{clasificadosJ5[grupo.usuario_id].totalPuntos}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Tabla de clasificados a Semifinales cuando se ve J6 cerrada */}
              {filtroJornada === '6' && !jornadaAbierta && clasificadosJ6[grupo.usuario_id] && (
                <div id="clasificados-semis" className="mt-3 mb-2">
                  <div className="d-flex align-items-center justify-content-center gap-3 mb-2 p-2 rounded" style={{ background: '#fff3cd' }}>
                    {grupo.foto_perfil && (<img src={grupo.foto_perfil} alt={grupo.jugador} className="rounded-circle" style={{ width: '44px', height: '44px', objectFit: 'cover', border: '2px solid #ffc107' }} onError={(e) => { e.target.src = '/perfil/default.png'; }} />)}
                    <h5 className="mb-0 fw-bold" style={{ color: '#664d03' }}>⭐ Equipos a Semifinales — {grupo.jugador}</h5>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-bordered table-hover" style={{ fontSize: '1.05rem' }}>
                      <thead style={{ background: '#fff3cd' }}>
                        <tr>
                          <th className="text-center">Pronosticado que avanza</th>
                          <th className="text-center">Real que avanzó</th>
                          <th className="text-center" style={{ width: '70px' }}>Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...clasificadosJ6[grupo.usuario_id].clasificados].sort((a,b)=>b.puntos-a.puntos||a.equipo_pronosticado.localeCompare(b.equipo_pronosticado)).map((c,ci)=>(
                          <tr key={ci} className={c.puntos>0?'table-success':'table-danger'}>
                            <td><div className="d-flex align-items-center gap-2"><img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{width:'24px',height:'24px',objectFit:'contain'}} onError={(e)=>{e.target.style.display='none'}}/><span>{c.equipo_pronosticado}</span></div></td>
                            <td>{c.puntos>0?(<div className="d-flex align-items-center gap-2"><img src={getMundialLogoPorNombre(c.equipo_pronosticado)} alt={c.equipo_pronosticado} style={{width:'24px',height:'24px',objectFit:'contain'}} onError={(e)=>{e.target.style.display='none'}}/><span>{c.equipo_pronosticado} ✓</span></div>):(<span className="text-danger fst-italic">{c.equipo_real||'No avanzó'}</span>)}</td>
                            <td className="text-center"><strong className={c.puntos>0?'text-success':'text-danger'}>{c.puntos}</strong></td>
                          </tr>
                        ))}
                        <tr className="table-dark fw-bold"><td colSpan="2" className="text-end">TOTAL CLASIFICACIÓN {grupo.jugador} :</td><td className="text-center">{clasificadosJ6[grupo.usuario_id].totalPuntos}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Cuadro Final J7 */}
              {filtroJornada === '7' && !jornadaAbierta && cuadroFinalJ7 && (() => {
                const userData = cuadroFinalJ7.usuarios?.find(u => u.usuario_id === grupo.usuario_id);
                if (!userData) return null;
                const fr = cuadroFinalJ7.finalReal;
                const tr = cuadroFinalJ7.terceroReal;
                return (
                  <div id="cuadro-final" className="mt-3 mb-2">
                    <div className="d-flex align-items-center justify-content-center gap-3 mb-2 p-2 rounded" style={{ background: '#f8d7da' }}>
                      {grupo.foto_perfil && (<img src={grupo.foto_perfil} alt={grupo.jugador} className="rounded-circle" style={{ width: '44px', height: '44px', objectFit: 'cover', border: '2px solid #dc3545' }} onError={(e) => { e.target.src = '/perfil/default.png'; }} />)}
                      <h5 className="mb-0 fw-bold" style={{ color: '#842029' }}>🏆 Cuadro Final — {grupo.jugador}</h5>
                    </div>
                    <div className="table-responsive">
                      <table className="table table-bordered" style={{ fontSize: '1.05rem' }}>
                        <thead style={{ background: '#f8d7da' }}>
                          <tr>
                            <th>Concepto</th>
                            <th className="text-center">Predicción</th>
                            <th className="text-center">Real</th>
                            <th className="text-center" style={{ width: '60px' }}>Pts</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Finalista 1 */}
                          <tr className={userData.equipo_final_1 && fr && (fr.equipo_local === userData.equipo_final_1 || fr.equipo_visitante === userData.equipo_final_1) ? 'table-success' : fr ? 'table-danger' : ''}>
                            <td>Finalista 1</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_final_1)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_final_1||'—'}</div></td>
                            <td className="text-center">{fr ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(fr.equipo_local)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{fr.equipo_local}</div> : '—'}</td>
                            <td className="text-center"><strong className={(userData.equipo_final_1 && fr && (fr.equipo_local === userData.equipo_final_1 || fr.equipo_visitante === userData.equipo_final_1)) ? 'text-success' : 'text-danger'}>{(userData.equipo_final_1 && fr && (fr.equipo_local === userData.equipo_final_1 || fr.equipo_visitante === userData.equipo_final_1)) ? '5' : '0'}</strong></td>
                          </tr>
                          {/* Finalista 2 */}
                          <tr className={userData.equipo_final_2 && fr && (fr.equipo_local === userData.equipo_final_2 || fr.equipo_visitante === userData.equipo_final_2) ? 'table-success' : fr ? 'table-danger' : ''}>
                            <td>Finalista 2</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_final_2)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_final_2||'—'}</div></td>
                            <td className="text-center">{fr ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(fr.equipo_visitante)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{fr.equipo_visitante}</div> : '—'}</td>
                            <td className="text-center"><strong className={(userData.equipo_final_2 && fr && (fr.equipo_local === userData.equipo_final_2 || fr.equipo_visitante === userData.equipo_final_2)) ? 'text-success' : 'text-danger'}>{(userData.equipo_final_2 && fr && (fr.equipo_local === userData.equipo_final_2 || fr.equipo_visitante === userData.equipo_final_2)) ? '5' : '0'}</strong></td>
                          </tr>
                          {/* Campeón */}
                          <tr className={userData.pts.campeon > 0 ? 'table-success' : fr?.resultado_local !== null ? 'table-danger' : ''}>
                            <td>🥇 Campeón</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_final_1)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_final_1||'—'}</div></td>
                            <td className="text-center">{fr?.resultado_local !== null && fr?.resultado_local !== undefined ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(fr.resultado_local > fr.resultado_visitante ? fr.equipo_local : fr.equipo_visitante)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{fr.resultado_local > fr.resultado_visitante ? fr.equipo_local : fr.equipo_visitante}</div> : '—'}</td>
                            <td className="text-center"><strong className={userData.pts.campeon > 0 ? 'text-success' : 'text-danger'}>{userData.pts.campeon}</strong></td>
                          </tr>
                          {/* Subcampeón */}
                          <tr className={userData.pts.subcampeon > 0 ? 'table-success' : fr?.resultado_local !== null ? 'table-danger' : ''}>
                            <td>🥈 Subcampeón</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_final_2)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_final_2||'—'}</div></td>
                            <td className="text-center">{fr?.resultado_local !== null && fr?.resultado_local !== undefined ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(fr.resultado_local > fr.resultado_visitante ? fr.equipo_visitante : fr.equipo_local)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{fr.resultado_local > fr.resultado_visitante ? fr.equipo_visitante : fr.equipo_local}</div> : '—'}</td>
                            <td className="text-center"><strong className={userData.pts.subcampeon > 0 ? 'text-success' : 'text-danger'}>{userData.pts.subcampeon}</strong></td>
                          </tr>
                          {/* 3er Lugar */}
                          <tr className={userData.pts.tercero > 0 ? 'table-success' : tr?.resultado_local !== null ? 'table-danger' : ''}>
                            <td>🥉 3er Lugar</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_tercero_1)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_tercero_1||'—'}</div></td>
                            <td className="text-center">{tr && tr.resultado_local !== null ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(tr.resultado_local > tr.resultado_visitante ? tr.equipo_local : tr.equipo_visitante)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{tr.resultado_local > tr.resultado_visitante ? tr.equipo_local : tr.equipo_visitante}</div> : '—'}</td>
                            <td className="text-center"><strong className={userData.pts.tercero > 0 ? 'text-success' : 'text-danger'}>{userData.pts.tercero}</strong></td>
                          </tr>
                          {/* 4to Lugar */}
                          <tr className={(userData.pts.cuarto||0) > 0 ? 'table-success' : tr?.resultado_local !== null ? 'table-danger' : ''}>
                            <td>4° Lugar</td>
                            <td className="text-center"><div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(userData.equipo_tercero_2)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{userData.equipo_tercero_2||'—'}</div></td>
                            <td className="text-center">{tr && tr.resultado_local !== null ? <div className="d-flex align-items-center justify-content-center gap-1"><img src={getMundialLogoPorNombre(tr.resultado_local > tr.resultado_visitante ? tr.equipo_visitante : tr.equipo_local)} style={{width:'20px',height:'20px',objectFit:'contain'}} onError={e=>{e.target.style.display='none'}}/>{tr.resultado_local > tr.resultado_visitante ? tr.equipo_visitante : tr.equipo_local}</div> : '—'}</td>
                            <td className="text-center"><strong className={(userData.pts.cuarto||0) > 0 ? 'text-success' : 'text-danger'}>{userData.pts.cuarto||0}</strong></td>
                          </tr>
                        </tbody>
                        <tfoot>
                          {(() => {
                            const ptsFin1 = (userData.equipo_final_1 && fr && (fr.equipo_local === userData.equipo_final_1 || fr.equipo_visitante === userData.equipo_final_1)) ? 5 : 0;
                            const ptsFin2 = (userData.equipo_final_2 && fr && (fr.equipo_local === userData.equipo_final_2 || fr.equipo_visitante === userData.equipo_final_2)) ? 5 : 0;
                            const total = ptsFin1 + ptsFin2 + (userData.pts.campeon||0) + (userData.pts.subcampeon||0) + (userData.pts.tercero||0) + (userData.pts.cuarto||0);
                            return <tr className="table-dark fw-bold"><td colSpan="3" className="text-end">TOTAL CUADRO FINAL {grupo.jugador} :</td><td className="text-center">{total}</td></tr>;
                          })()}
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>
          ))}
        </>
          ) : (
            <div className="alert alert-info text-center">
              {!esAdmin && jornadaAbierta
                ? 'Aún no tienes pronósticos ingresados para esta jornada.'
                : '\u26a0\ufe0f Sin datos: No hay pronósticos con los filtros seleccionados.'}
            </div>
          )}

      {/* Rankings al final */}
      <div className="mt-5">
        {/* Botón Calcular Ganadores (solo para admin) */}
        {esAdmin && filtroJornada && (
          <div className="text-center mb-4">
            <button
              className="btn btn-warning btn-lg"
              onClick={calcularGanadoresJornada}
              disabled={calculandoGanadores}
            >
              {calculandoGanadores ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2"></span>
                  Calculando...
                </>
              ) : (
                <>🏆 Calcular Ganadores Jornada {filtroJornada}</>
              )}
            </button>
          </div>
        )}

        {/* Sección resumen Clasificados 16vos (solo J3 cerrada) */}
        {filtroJornada === '3' && !jornadaAbierta && (
          <div id="clasificados-16vos" className="mb-5">
            <h4 className="text-center mb-3">⭐ Clasificados a 16vos de Final</h4>
            {cargandoClasificados ? (
              <div className="text-center py-3">
                <div className="spinner-border text-warning" role="status"></div>
              </div>
            ) : Object.keys(clasificadosGuardados).length === 0 ? (
              <div className="alert alert-warning text-center">
                Aún no se han calculado los puntos de clasificación. El admin debe presionar "Calcular Ganadores J3".
              </div>
            ) : null}
          </div>
        )}

        {/* Ranking por Jornada */}
        <div id="ranking-jornada" className="mb-5">
          <h4 className="text-center mb-3">🏆 Ranking Jornada {filtroJornada || '1'}</h4>
          <div className="table-responsive">
            <table className="table table-bordered text-center">
              <thead>
                <tr>
                  <th style={{ background: "#305496", color: "white", textAlign: "center" }}>Posición</th>
                  <th style={{ background: "#305496", color: "white", textAlign: "center" }}>Jugador</th>
                  <th style={{ background: "#305496", color: "white", textAlign: "center" }}>Puntaje</th>
                </tr>
              </thead>
              <tbody>
                {rankingJornada && rankingJornada.length > 0 ? (
                  rankingJornada.map((p, i) => (
                    <tr key={i} className="text-center">
                      <td style={getJornadaCellStyle(i)}>{i + 1}</td>
                      <td style={getJornadaCellStyle(i)}>
                        <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {p.foto_perfil && (
                            <img
                              src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                              alt={`Foto de ${p.nombre}`}
                              style={{
                                width: '60px',
                                height: '60px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                marginRight: '10px',
                                border: '2px solid #ddd',
                                objectPosition: 'center 30%'
                              }}
                              onError={(e) => { e.target.src = '/perfil/default.png'; }}
                            />
                          )}
                          {p.nombre}
                        </span>
                      </td>
                      <td style={getJornadaCellStyle(i)}>{p.puntos_jornada || 0}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="3" className="text-center text-muted py-3">
                      No hay datos de ranking para esta jornada
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="text-center mt-3">
            <a href="#top" className="btn btn-outline-primary">
              ⬆️ Volver arriba
            </a>
          </div>
        </div>

        {/* Ranking Acumulado */}
        <div id="ranking-acumulado" className="mb-4">
          <h4 className="text-center mb-3">📊 Ranking Acumulado</h4>
          <div className="table-responsive">
            <table className="table table-bordered text-center">
              <thead>
                <tr>
                  <th style={{ background: "#4c929c", color: "white", textAlign: "center" }}>Posición</th>
                  <th style={{ background: "#4c929c", color: "white", textAlign: "center" }}>Jugador</th>
                  <th style={{ background: "#4c929c", color: "white", textAlign: "center" }}>Puntaje Total</th>
                </tr>
              </thead>
              <tbody>
                {rankingAcumulado && rankingAcumulado.length > 0 ? (
                  rankingAcumulado.map((p, i) => (
                    <tr key={i} className="text-center">
                      <td style={getAcumuladoCellStyle(i)}>{i + 1}</td>
                      <td style={getAcumuladoCellStyle(i)}>
                        <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {p.foto_perfil && (
                            <img
                              src={p.foto_perfil.startsWith('/') ? p.foto_perfil : `/perfil/${p.foto_perfil}`}
                              alt={`Foto de ${p.nombre}`}
                              style={{
                                width: '60px',
                                height: '60px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                marginRight: '10px',
                                border: '2px solid #ddd',
                                objectPosition: 'center 30%'
                              }}
                              onError={(e) => { e.target.src = '/perfil/default.png'; }}
                            />
                          )}
                          {p.nombre}
                        </span>
                      </td>
                      <td style={getAcumuladoCellStyle(i)}>{p.puntos_acumulados || 0}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="3" className="text-center text-muted py-3">
                      No hay datos de ranking acumulado
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="text-center mt-3">
            <a href="#top" className="btn btn-outline-info">
              ⬆️ Volver arriba
            </a>
          </div>
        </div>

        {/* Botones de navegación de jornadas */}
        <div className="text-center mb-3 d-flex gap-2 justify-content-center align-items-center">
          <button 
            className="btn btn-outline-secondary"
            onClick={() => {
              const jornadaActualNum = parseInt(filtroJornada);
              const jornadaAnterior = jornadas.find(j => j.numero === jornadaActualNum - 1);
              if (jornadaAnterior) setFiltroJornada(jornadaAnterior.numero.toString());
            }}
            disabled={!filtroJornada || parseInt(filtroJornada) === jornadas[0]?.numero}
          >
            ← Anterior
          </button>
          <span className="mx-2 fw-bold">
            {filtroJornada ? `Jornada ${filtroJornada}` : 'Todas las jornadas'}
          </span>
          <button 
            className="btn btn-outline-secondary"
            onClick={() => {
              const jornadaActualNum = parseInt(filtroJornada);
              const jornadaSiguiente = jornadas.find(j => j.numero === jornadaActualNum + 1);
              if (jornadaSiguiente) setFiltroJornada(jornadaSiguiente.numero.toString());
            }}
            disabled={!filtroJornada || parseInt(filtroJornada) === jornadas[jornadas.length - 1]?.numero}
          >
            Siguiente →
          </button>
        </div>
      </div>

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
                    🏆 {ganadores.ganadores && Array.isArray(ganadores.ganadores) && ganadores.ganadores.length === 1 ? 'Ganador' : 'Ganadores'} de la Jornada {filtroJornada}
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
