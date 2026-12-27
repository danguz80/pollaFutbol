import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TEMPORADA_ACTUAL } from "../../utils/temporada";

// Accede a la variable de entorno
const API_BASE_URL = import.meta.env.VITE_API_URL;

const equipos = [
  "Colo Colo", "Universidad de Chile", "Universidad Católica", "Palestino",
  "Cobresal", "Everton", "Audax Italiano", "Deportes Iquique",
  "Ñublense", "Huachipato", "Unión La Calera", "Coquimbo Unido",
  "Unión Española", "La Serena", "Deportes Limache", "O'Higgins"
];

const goleadores = [
  "Sebastián Sáez (Unión La Calera)",
  "Diego Coelho (Cobresal)",
  "Daniel Castro (Deportes Limache)",
  "Lucas Di Yorio (Universidad de Chile)",
  "Rodrigo Contreras (Universidad de Chile)",
  "Javier Correa (Colo Colo)",
  "Lionel Altamirano (Huachipato)",
  "Leonardo Valencia (Audax Italiano)",
  "Fernando Zampedri (Universidad Católica)"
];

export default function AdminPanel() {
  const navigate = useNavigate();
  const [jornadas, setJornadas] = useState([]);
  const [jornadaSeleccionada, setJornadaSeleccionada] = useState("");
  const [partidos, setPartidos] = useState([]);
  const [jornadaCerrada, setJornadaCerrada] = useState(false); // <--- CORREGIDO
  const [fechaCierre, setFechaCierre] = useState(""); // Fecha y hora de cierre automático
  const [jornadaId, setJornadaId] = useState(null);
  
  const [generandoResumen, setGenerandoResumen] = useState(false);
  const [generandoDiagnostico, setGenerandoDiagnostico] = useState(false);
  const [homeConfig, setHomeConfig] = useState({});
  const [guardandoHomeConfig, setGuardandoHomeConfig] = useState(null);

  const TORNEOS_HOME = [
    { clave: "campeonato", label: "🏆 Campeonato Nacional" },
    { clave: "libertadores", label: "🔴 Copa Libertadores" },
    { clave: "sudamericana", label: "🟢 Copa Sudamericana" },
    { clave: "mundial", label: "🌍 Mundial" },
    { clave: "ranking_unificado", label: "🏅 Ranking Unificado" },
    { clave: "ranking_vergonzoso", label: "🙈 Ranking de la Vergüenza" },
    { clave: "copa_gino_perez", label: "⚽ Copa Gino Pérez" },
  ];

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/home-config`)
      .then((res) => res.json())
      .then((data) => setHomeConfig(data))
      .catch(() => setHomeConfig({}));
  }, []);

  const toggleHomeConfig = async (clave) => {
    const nuevoValor = !(homeConfig[clave] !== false);
    setGuardandoHomeConfig(clave);
    try {
      const token = localStorage.getItem("token");
      await fetch(`${API_BASE_URL}/api/home-config/${clave}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ visible: nuevoValor }),
      });
      setHomeConfig((prev) => ({ ...prev, [clave]: nuevoValor }));
    } catch (err) {
      console.error("Error al actualizar home_config:", err);
      alert("No se pudo guardar el cambio. Intenta de nuevo.");
    } finally {
      setGuardandoHomeConfig(null);
    }
  };

  // Obtener jornadas al montar
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/jornadas`)
      .then((res) => res.json())
      .then((data) => setJornadas(data))
      .catch((err) => console.error("Error al cargar jornadas:", err));
  }, []);

  // Cargar partidos y estado cerrada al seleccionar jornada
  useEffect(() => {
    if (!jornadaSeleccionada) return;
    fetchPartidos(jornadaSeleccionada);
    fetchJornadaInfo(jornadaSeleccionada);
  }, [jornadaSeleccionada]);

  const fetchPartidos = async (numero) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${numero}/partidos`);
      const data = await res.json();
      const partidosConGoles = data.map(p => ({
        id: p.id,
        local: p.local,
        visita: p.visita,
        golesLocal: p.goles_local ?? "",
        golesVisita: p.goles_visita ?? "",
        bonus: p.bonus ?? 1,
      }));
      setPartidos(partidosConGoles);
    } catch (err) {
      console.error("Error al cargar partidos:", err);
    }
  };

  // Traer info si está cerrada la jornada
  const fetchJornadaInfo = async (numero) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${numero}`);
      const data = await res.json();
      setJornadaCerrada(!!data.cerrada); // <--- CORREGIDO
      setJornadaId(data.id);
      // Convertir fecha_cierre a formato datetime-local (yyyy-MM-ddTHH:mm)
      if (data.fecha_cierre) {
        const fecha = new Date(data.fecha_cierre);
        const fechaLocal = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setFechaCierre(fechaLocal);
      } else {
        setFechaCierre("");
      }
    } catch (err) {
      setJornadaCerrada(false); // <--- CORREGIDO
      setFechaCierre("");
      setJornadaId(null);
    }
  };

  const handleCambiarGoles = (id, campo, valor) => {
    setPartidos(partidos.map(p =>
      p.id === id ? { ...p, [campo]: valor } : p
    ));
  };

  const handleCambiarBonus = (id, valor) => {
    setPartidos(partidos.map(p =>
      p.id === id ? { ...p, bonus: Number(valor) } : p
    ));
  };

  // PATCH para guardar goles y bonus
  const guardarResultados = async () => {
    if (!jornadaSeleccionada) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${jornadaSeleccionada}/partidos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partidos }),
      });
      const data = await res.json();
      alert(data.mensaje || "Resultados guardados en la base de datos");
      fetchPartidos(jornadaSeleccionada);
    } catch (error) {
      console.error("Error al guardar resultados:", error);
      alert("❌ Error al guardar resultados");
    }
  };

  // PATCH para actualizar desde API
  const actualizarDesdeAPI = async () => {
    if (!jornadaSeleccionada) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${jornadaSeleccionada}/resultados`, {
        method: "PATCH"
      });
      const data = await res.json();
      alert(`✅ ${data.mensaje}: ${data.actualizados ?? ""} partidos actualizados.`);
      fetchPartidos(jornadaSeleccionada);
    } catch (error) {
      alert("❌ Error al actualizar desde la API");
      console.error(error);
    }
  };

  // POST para calcular puntajes de la jornada seleccionada
  const calcularPuntajes = async () => {
    if (!jornadaSeleccionada) return;
    if (!confirm("¿Calcular puntajes de esta jornada y generar PDF con resultados completos?\n\nEl PDF incluirá: pronósticos, resultados reales, puntos, rankings y ganadores. Se enviará automáticamente por email.")) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/pronosticos/calcular/${jornadaSeleccionada}`, {
        method: "POST"
      });
      const data = await res.json();
      alert(data.mensaje || `✅ Puntajes recalculados: ${data.actualizados ?? ""} pronósticos actualizados`);
    } catch (error) {
      alert("❌ Error al recalcular puntajes");
      console.error(error);
    }
  };

  // PATCH para actualizar resultados + puntajes
  const actualizarResultadosYPuntajes = async () => {
    if (!jornadaSeleccionada) return;
    try {
      const res1 = await fetch(`${API_BASE_URL}/api/jornadas/${jornadaSeleccionada}/resultados`, {
        method: "PATCH"
      });
      const data1 = await res1.json();

      const res2 = await fetch(`${API_BASE_URL}/api/pronosticos/calcular/${jornadaSeleccionada}`, {
        method: "POST"
      });
      const data2 = await res2.json();

      alert(
        `✅ Resultados actualizados: ${data1.actualizados ?? ""}\n` +
        `✅ Puntajes recalculados: ${data2.actualizados ?? ""} pronósticos actualizados`
      );
      fetchPartidos(jornadaSeleccionada);
    } catch (error) {
      alert("❌ Error al actualizar resultados y puntajes");
      console.error(error);
    }
  };

  // PATCH cerrar/abrir jornada
  const toggleCierreJornada = async () => {
    if (!jornadaSeleccionada) return;
    try {
      const jornada = jornadas.find(j => String(j.numero) === String(jornadaSeleccionada));
      if (!jornada) {
        alert("No se encontró la jornada");
        return;
      }
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${jornada.id}/cerrar`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cerrada: !jornadaCerrada }) // <--- CORREGIDO
      });
      const data = await res.json();
      setJornadaCerrada(!!data.jornada?.cerrada); // <--- CORREGIDO
      if (data.jornada?.cerrada) {
        alert("🔒 Jornada cerrada");
      } else {
        alert("🔓 Jornada abierta");
      }
    } catch (error) {
      alert("❌ Error al cerrar/abrir la jornada");
      console.error(error);
    }
  };

  // Actualizar fecha de cierre automático
  const actualizarFechaCierre = async () => {
    if (!jornadaId || !fechaCierre) {
      alert("❌ Selecciona una jornada y una fecha válida");
      return;
    }
    try {
      const fechaISO = new Date(fechaCierre).toISOString();
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${jornadaId}/fecha-cierre`, {
        method: "PATCH",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ fecha_cierre: fechaISO })
      });
      
      if (res.ok) {
        alert("✅ Fecha de cierre actualizada");
      } else {
        alert("❌ Error al actualizar fecha de cierre");
      }
    } catch (error) {
      alert("❌ Error al actualizar fecha de cierre");
      console.error(error);
    }
  };

  // Enviar mensaje por email manualmente
  const enviarNotificacionEmail = async () => {
    if (!jornadaSeleccionada || jornadaSeleccionada === "999") {
      alert("❌ Selecciona una jornada válida");
      return;
    }

    const confirmacion = confirm(`¿Enviar email con los pronósticos de la Jornada ${jornadaSeleccionada}?`);
    if (!confirmacion) return;

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE_URL}/api/whatsapp/enviar-jornada`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ numeroJornada: parseInt(jornadaSeleccionada) })
      });
      
      const data = await res.json();
      
      if (res.ok && data.success) {
        alert(`✅ ${data.mensaje}`);
      } else {
        alert(`❌ Error: ${data.error || 'No se pudo enviar el email'}`);
      }
    } catch (error) {
      alert("❌ Error al enviar email");
      console.error(error);
    }
  };

  // PATCH actualizar ganadores
  const actualizarGanadores = async () => {
    if (!jornadaSeleccionada) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/jornadas/${jornadaSeleccionada}/ganadores`, {
        method: "PATCH"
      });
      const data = await res.json();
      if (res.ok) {
        alert("✅ Ganadores recalculados y guardados correctamente");
      } else {
        alert(data.error || "❌ Error al actualizar ganadores");
      }
    } catch (error) {
      alert("❌ Error de conexión al actualizar ganadores");
      console.error(error);
    }
  };

  // Descargar el PDF "Resumen del Año" (todas las competencias del año en
  // curso, ranking de la vergüenza, ranking unificado y tesorería).
  const generarResumenAnio = async () => {
    const token = localStorage.getItem("token");
    const anio = new Date().getFullYear();
    if (!confirm(`¿Generar el PDF de Resumen del Año ${anio}? Puede tardar algunos segundos.`)) return;

    setGenerandoResumen(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/resumen-anio/${anio}/pdf`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Error al generar el PDF");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ResumenDelAnio_${anio}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      alert(`❌ ${error.message || "Error al generar el Resumen del Año"}`);
      console.error(error);
    } finally {
      setGenerandoResumen(false);
    }
  };

  // Descargar el reporte de texto "Diagnóstico de Títulos": qué ganó (o no)
  // cada usuario, categoría por categoría, para revisar casos puntuales.
  const generarDiagnosticoTitulos = async () => {
    const token = localStorage.getItem("token");
    setGenerandoDiagnostico(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/resumen-anio/diagnostico`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Error al generar el diagnóstico");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `DiagnosticoTitulos_${new Date().toISOString().split("T")[0]}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      alert(`❌ ${error.message || "Error al generar el diagnóstico de títulos"}`);
      console.error(error);
    } finally {
      setGenerandoDiagnostico(false);
    }
  };

  return (
    <div className="app-dark-shell">
    <div className="container mt-4 pb-5">
      <h2>⚙️ Panel de Administración</h2>
      <div className="mb-3 d-flex gap-2 flex-wrap">
        <button onClick={() => navigate("/admin/torneo-nacional")} className="btn btn-primary">
          ⚽ Torneo Nacional
        </button>
        <button onClick={() => navigate("/admin/libertadores")} className="btn btn-warning">
          🏆 Copa Libertadores {TEMPORADA_ACTUAL}
        </button>
        <button onClick={() => navigate("/admin/sudamericana")} className="btn btn-info">
          🏆 Copa Sudamericana {TEMPORADA_ACTUAL}
        </button>
        <button onClick={() => navigate("/admin/mundial")} className="btn btn-success">
          🌍 Mundial {TEMPORADA_ACTUAL}
        </button>
        <button onClick={() => navigate("/admin/notificaciones")} className="btn btn-secondary">
          🔔 Gestión de Notificaciones
        </button>
      </div>
      <div className="mb-3 d-flex gap-2 flex-wrap">
        <button onClick={generarResumenAnio} className="btn btn-dark" disabled={generandoResumen}>
          {generandoResumen ? "Generando..." : "📊 Resumen del Año"}
        </button>
        <button onClick={generarDiagnosticoTitulos} className="btn btn-outline-dark" disabled={generandoDiagnostico}>
          {generandoDiagnostico ? "Generando..." : "🔍 Diagnóstico de Títulos"}
        </button>
      </div>

      {/* Mostrar/ocultar torneos en el Home */}
      <div className="mb-3 p-3 border rounded bg-light">
        <h6>👁️ Mostrar/Ocultar en el Home</h6>
        <small className="text-muted d-block mb-2">
          Los torneos desmarcados dejan de aparecer como acceso directo en el Home para todos los usuarios (útil cuando una competencia ya terminó).
        </small>
        <div className="d-flex gap-3 flex-wrap">
          {TORNEOS_HOME.map((t) => (
            <label key={t.clave} className="d-flex align-items-center gap-2" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={homeConfig[t.clave] !== false}
                disabled={guardandoHomeConfig === t.clave}
                onChange={() => toggleHomeConfig(t.clave)}
              />
              {t.label}
            </label>
          ))}
        </div>
      </div>

      {/* Fecha de cierre automático */}
      {jornadaSeleccionada && jornadaSeleccionada !== "999" && (
        <div className="mb-3 p-3 border rounded bg-light">
          <h6>⏰ Cierre Automático</h6>
          <div className="d-flex gap-2 align-items-center">
            <label className="form-label mb-0">Fecha y hora de cierre:</label>
            <input
              type="datetime-local"
              className="form-control w-auto"
              value={fechaCierre}
              onChange={(e) => setFechaCierre(e.target.value)}
            />
            <button className="btn btn-primary" onClick={actualizarFechaCierre}>
              💾 Guardar
            </button>
          </div>
          {fechaCierre && (
            <small className="text-muted">
              La jornada se cerrará automáticamente en esta fecha y se enviará un email
            </small>
          )}
        </div>
      )}

      {/* Botón cerrar/abrir jornada */}
      {jornadaSeleccionada && (
        <div className="mb-3">
          <button
            className={`btn ${jornadaCerrada ? "btn-danger" : "btn-outline-success"}`}
            onClick={toggleCierreJornada}
          >
            {jornadaCerrada ? "🔓 Abrir Jornada" : "🔒 Cerrar Jornada"}
          </button>
        </div>
      )}

      {/* Tabla de resultados */}
      {partidos.length > 0 && (
        <>
          <h5 className="mt-4">Resultados de Partidos</h5>
          <table className="table table-bordered text-center align-middle">
            <thead className="table-secondary">
              <tr>
                <th>Local</th>
                <th>Marcador</th>
                <th>Visita</th>
                <th>Bonus</th>
              </tr>
            </thead>
            <tbody>
              {partidos.map((p) => (
                <tr key={p.id}>
                  <td>{p.local}</td>
                  <td className="d-flex justify-content-center align-items-center gap-2">
                    <input
                      type="number"
                      className="form-control text-end"
                      style={{ width: "60px" }}
                      value={p.golesLocal ?? ""}
                      onChange={(e) => handleCambiarGoles(p.id, "golesLocal", e.target.value)}
                    />
                    <span>-</span>
                    <input
                      type="number"
                      className="form-control text-start"
                      style={{ width: "60px" }}
                      value={p.golesVisita ?? ""}
                      onChange={(e) => handleCambiarGoles(p.id, "golesVisita", e.target.value)}
                    />
                  </td>
                  <td>{p.visita}</td>
                  <td>
                    <select
                      className="form-select"
                      style={{ width: "80px" }}
                      value={p.bonus ?? 1}
                      onChange={e => handleCambiarBonus(p.id, e.target.value)}
                    >
                      <option value={1}>x1</option>
                      <option value={2}>x2</option>
                      <option value={3}>x3</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="d-flex justify-content-between mt-3 gap-2 flex-wrap">
            <button className="btn btn-warning" onClick={actualizarDesdeAPI}>
              🔄 Actualizar Resultados desde API
            </button>
            <button className="btn btn-primary" onClick={calcularPuntajes}>
              🧮 Calcular Puntaje Jornada
            </button>
            <button className="btn btn-success" onClick={guardarResultados}>
              ✅ Guardar Resultados Manuales
            </button>
            <button className="btn btn-dark" onClick={actualizarGanadores}>
              🏆 Actualizar Ganadores de la Jornada
            </button>
            <button className="btn btn-info" onClick={enviarNotificacionEmail}>
              📧 Enviar Email
            </button>
          </div>
        </>
      )}
    </div>
    </div>
  );
}
