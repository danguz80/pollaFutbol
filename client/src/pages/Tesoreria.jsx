// pages/Tesoreria.jsx
import { useState, useEffect, useCallback } from "react";
import {
  Container,
  Row,
  Col,
  Table,
  Badge,
  Button,
  Form,
  Card,
  Spinner,
  Alert,
} from "react-bootstrap";
import { TEMPORADA_ACTUAL } from "../utils/temporada";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

const TORNEOS = [
  { key: "torneo_nacional", label: "Torneo Nacional" },
  { key: "libertadores", label: "Copa Libertadores" },
  { key: "sudamericana", label: "Copa Sudamericana" },
  { key: "mundial", label: `Mundial ${TEMPORADA_ACTUAL}` },
];

// Mapea la clave de torneo que usa esta página a la clave que usa home_config
// (ver client/src/components/Home.jsx) -- son distintas solo para Torneo Nacional.
const CLAVE_HOME_CONFIG = {
  torneo_nacional: "campeonato",
  libertadores: "libertadores",
  sudamericana: "sudamericana",
  mundial: "mundial",
};

const TIPO_PREMIO_LABEL = {
  jornada: "Jornada",
  fase_grupos: "Fase de Grupos",
  acumulado_1: "Acumulado 1°",
  acumulado_2: "Acumulado 2°",
  acumulado_3: "Acumulado 3°",
};

const CAMPO_ACTIVO = {
  torneo_nacional: "activo_torneo_nacional",
  libertadores: "activo_libertadores",
  sudamericana: "activo_sudamericana",
  mundial: "activo_mundial",
};

const CAMPO_PAGO = {
  torneo_nacional: "pago_torneo_nacional",
  libertadores: "pago_libertadores",
  sudamericana: "pago_sudamericana",
  mundial: "pago_mundial",
};

function getToken() {
  return localStorage.getItem("token");
}

function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` };
}

// Formato CLP: 10000 → "10.000"
const formatCLP = (valor) => {
  const num = parseInt(valor, 10);
  if (isNaN(num)) return "";
  return num.toLocaleString("es-CL", { maximumFractionDigits: 0 });
};

// Parseo CLP: "10.000" → 10000
const parseCLP = (str) => {
  const limpio = String(str).replace(/\./g, "").replace(/[^0-9]/g, "");
  return limpio === "" ? "" : parseInt(limpio, 10);
};

export default function Tesoreria() {
  const [usuarios, setUsuarios] = useState([]);
  const [configuracion, setConfiguracion] = useState({});
  const [premios, setPremios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [mensajeOk, setMensajeOk] = useState("");

  // ─── Respaldo y limpieza de temporada ────────────────────
  const [anioRespaldo, setAnioRespaldo] = useState(TEMPORADA_ACTUAL);
  const [aniosRespaldados, setAniosRespaldados] = useState([]);
  const [respaldando, setRespaldando] = useState(false);
  const [limpiando, setLimpiando] = useState(false);
  const [mensajeRespaldo, setMensajeRespaldo] = useState("");
  const [anioVer, setAnioVer] = useState(null);
  const [detalleHistorico, setDetalleHistorico] = useState({ pagos: [], premios: [] });
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [cargandoHistorico, setCargandoHistorico] = useState(false);
  const [homeConfig, setHomeConfig] = useState(null);

  // ─── Cargar datos iniciales ───────────────────────────────
  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [resUsuarios, resConfig, resPremios] = await Promise.all([
        fetch(`${API_URL}/api/tesoreria/usuarios`, { headers: authHeaders() }),
        fetch(`${API_URL}/api/tesoreria/configuracion`, { headers: authHeaders() }),
        fetch(`${API_URL}/api/tesoreria/premios`, { headers: authHeaders() }),
      ]);

      if (!resUsuarios.ok || !resConfig.ok || !resPremios.ok) {
        throw new Error("Error al cargar datos de tesorería");
      }

      const [dataUsuarios, dataConfig, dataPremios] = await Promise.all([
        resUsuarios.json(),
        resConfig.json(),
        resPremios.json(),
      ]);

      setUsuarios(dataUsuarios);
      // Convertir array de configuración a objeto por torneo
      const cfgMap = {};
      dataConfig.forEach((c) => {
        cfgMap[c.torneo] = {
          cuota: c.cuota ?? 0,
          premio_jornada: c.premio_jornada ?? 0,
          premio_acumulado_1: c.premio_acumulado_1 ?? 0,
          premio_acumulado_2: c.premio_acumulado_2 ?? 0,
          premio_acumulado_3: c.premio_acumulado_3 ?? 0,
          premio_fase_grupos: c.premio_fase_grupos ?? 0,
        };
      });
      setConfiguracion(cfgMap);
      setPremios(dataPremios);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const cargarAniosRespaldados = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/respaldo-anios`, { headers: authHeaders() });
      if (res.ok) setAniosRespaldados(await res.json());
    } catch {
      // No bloquea el resto de la página si falla
    }
  }, []);

  useEffect(() => {
    cargarAniosRespaldados();
  }, [cargarAniosRespaldados]);

  useEffect(() => {
    fetch(`${API_URL}/api/home-config`)
      .then((res) => res.json())
      .then(setHomeConfig)
      .catch(() => setHomeConfig({}));
  }, []);

  // Solo se muestran los torneos que no están ocultos en el Home: no tiene
  // sentido mostrar cuotas, premios o respaldos de una copa que hoy no
  // aparece como acceso para los jugadores.
  const TORNEOS_VISIBLES = TORNEOS.filter(
    (t) => !homeConfig || homeConfig[CLAVE_HOME_CONFIG[t.key]] !== false
  );

  const anioYaRespaldado = aniosRespaldados.some((a) => a.anio === anioRespaldo);

  const respaldarAnio = async () => {
    if (!window.confirm(`¿Respaldar el estado actual de pagos y premios bajo el año ${anioRespaldo}?`)) return;
    setRespaldando(true);
    setMensajeRespaldo("");
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/respaldar`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ anio: anioRespaldo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al respaldar");
      setMensajeRespaldo(data.mensaje);
      await cargarAniosRespaldados();
    } catch (err) {
      setMensajeRespaldo(`❌ ${err.message}`);
    } finally {
      setRespaldando(false);
    }
  };

  const limpiarAnio = async () => {
    if (!window.confirm(
      `Esto borrará TODOS los pagos y premios entregados actuales para empezar la temporada ${anioRespaldo + 1} de cero. ` +
      `¿Confirmas que ya respaldaste el año ${anioRespaldo} y quieres continuar?`
    )) return;
    setLimpiando(true);
    setMensajeRespaldo("");
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/limpiar?anio=${anioRespaldo}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al limpiar");
      setMensajeRespaldo(data.mensaje);
      await cargarDatos();
    } catch (err) {
      setMensajeRespaldo(`❌ ${err.message}`);
    } finally {
      setLimpiando(false);
    }
  };

  const verHistorico = async (anio) => {
    setAnioVer(anio);
    setCargandoHistorico(true);
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/historico?anio=${anio}`, { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al obtener el histórico");
      setDetalleHistorico(data);
    } catch (err) {
      setMensajeRespaldo(`❌ ${err.message}`);
      setDetalleHistorico({ pagos: [], premios: [] });
    } finally {
      setCargandoHistorico(false);
    }
  };

  const descargarPdf = async (anio) => {
    setDescargandoPdf(true);
    setMensajeRespaldo("");
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/historico/${anio}/pdf`, { headers: authHeaders() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Error al generar el PDF");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `TesoreriaRespaldo_${anio}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setMensajeRespaldo(`❌ ${err.message}`);
    } finally {
      setDescargandoPdf(false);
    }
  };

  // ─── Guardar configuración de un torneo ──────────────────
  const guardarConfiguracion = async (torneo) => {
    setGuardando(true);
    setMensajeOk("");
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/configuracion/${torneo}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(configuracion[torneo] || {}),
      });
      if (!res.ok) throw new Error("Error al guardar");
      setMensajeOk(`✅ Configuración de ${TORNEOS.find((t) => t.key === torneo)?.label} guardada`);
      setTimeout(() => setMensajeOk(""), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const handleConfigChange = (torneo, campo, valor) => {
    setConfiguracion((prev) => ({
      ...prev,
      [torneo]: { ...(prev[torneo] || {}), [campo]: valor },
    }));
  };

  // ─── Toggle pago de cuota ────────────────────────────────
  const togglePago = async (usuario_id, torneo) => {
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/pagos`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ usuario_id, torneo }),
      });
      if (!res.ok) throw new Error("Error al actualizar pago");
      const data = await res.json();
      // Actualizar estado local
      setUsuarios((prev) =>
        prev.map((u) => {
          if (u.id !== usuario_id) return u;
          return { ...u, [CAMPO_PAGO[torneo]]: data.pago.cuota_pagada };
        })
      );
    } catch (err) {
      alert("Error: " + err.message);
    }
  };

  // ─── Marcar todo pagado (columna o fila) ─────────────────
  const pagarTodo = async (pares) => {
    if (pares.length === 0) return;
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/pagos/bulk`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ pares }),
      });
      if (!res.ok) throw new Error("Error al marcar pagos");
      // Actualizar estado local
      setUsuarios((prev) =>
        prev.map((u) => {
          const torneosPago = pares.filter((p) => p.usuario_id === u.id).map((p) => p.torneo);
          if (torneosPago.length === 0) return u;
          const updates = {};
          torneosPago.forEach((t) => { updates[CAMPO_PAGO[t]] = true; });
          return { ...u, ...updates };
        })
      );
    } catch (err) {
      alert("Error: " + err.message);
    }
  };

  // Marcar toda una columna (torneo) como pagada
  const pagarColumna = (torneo) => {
    const pares = usuarios
      .filter((u) => u[CAMPO_ACTIVO[torneo]] && !u[CAMPO_PAGO[torneo]])
      .map((u) => ({ usuario_id: u.id, torneo }));
    pagarTodo(pares);
  };

  // Marcar toda una fila (usuario) como pagada
  const pagarFila = (usuario) => {
    const pares = TORNEOS_VISIBLES
      .filter((t) => usuario[CAMPO_ACTIVO[t.key]] && !usuario[CAMPO_PAGO[t.key]])
      .map((t) => ({ usuario_id: usuario.id, torneo: t.key }));
    pagarTodo(pares);
  };

  // ─── Toggle entrega de premio (por clave compuesta) ──────────────────────
  const togglePremioEntregado = async (p) => {
    try {
      const res = await fetch(`${API_URL}/api/tesoreria/premios/toggle`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          usuario_id: p.usuario_id,
          torneo: p.torneo,
          tipo: p.tipo,
          referencia: p.referencia,
          monto: p.monto ?? montoSugerido(p.torneo, p.tipo) ?? 0,
        }),
      });
      if (!res.ok) throw new Error("Error al actualizar premio");
      const data = await res.json();
      setPremios((prev) =>
        prev.map((x) =>
          x.torneo === p.torneo && x.tipo === p.tipo && x.referencia === p.referencia && x.usuario_id === p.usuario_id
            ? { ...x, entregado: data.premio.entregado, fecha_entrega: data.premio.fecha_entrega, premio_id: data.premio.id, monto: data.premio.monto }
            : x
        )
      );
    } catch (err) {
      alert("Error: " + err.message);
    }
  };


  // ─── Monto sugerido según tipo/torneo ─────────────────────
  const montoSugerido = (torneo, tipo) => {
    const cfg = configuracion[torneo] || {};
    const mapa = {
      jornada: cfg.premio_jornada,
      acumulado_1: cfg.premio_acumulado_1,
      acumulado_2: cfg.premio_acumulado_2,
      acumulado_3: cfg.premio_acumulado_3,
      fase_grupos: cfg.premio_fase_grupos,
    };
    return mapa[tipo] ?? "";
  };

  // ─── Estadísticas rápidas ────────────────────────────────
  const stats = TORNEOS_VISIBLES.map((t) => {
    const participantes = usuarios.filter((u) => u[CAMPO_ACTIVO[t.key]]);
    const pagaron = participantes.filter((u) => u[CAMPO_PAGO[t.key]]);
    return { ...t, total: participantes.length, pagaron: pagaron.length };
  });

  // ─── Resumen financiero ──────────────────────────────────
  const finanzas = TORNEOS_VISIBLES.map((t) => {
    const cfg = configuracion[t.key] || {};
    const pagaron = usuarios.filter((u) => u[CAMPO_ACTIVO[t.key]] && u[CAMPO_PAGO[t.key]]).length;
    const ingresos = pagaron * (cfg.cuota || 0);
    const premiosEntregados = premios
      .filter((p) => p.torneo === t.key && p.entregado)
      .reduce((acc, p) => acc + (p.monto || 0), 0);
    return { ...t, ingresos, premiosEntregados, saldo: ingresos - premiosEntregados };
  });
  const totalIngresos = finanzas.reduce((acc, f) => acc + f.ingresos, 0);
  const totalPremios = finanzas.reduce((acc, f) => acc + f.premiosEntregados, 0);
  const totalSaldo = totalIngresos - totalPremios;

  const clavesTorneosVisibles = new Set(TORNEOS_VISIBLES.map((t) => t.key));
  const premiosVisibles = premios.filter((p) => clavesTorneosVisibles.has(p.torneo));

  // ─── Render ──────────────────────────────────────────────
  if (cargando) {
    return (
      <div className="app-dark-shell">
      <Container className="py-5 text-center">
        <Spinner animation="border" variant="warning" />
        <p className="mt-3">Cargando tesorería...</p>
      </Container>
      </div>
    );
  }

  return (
    <div className="app-dark-shell">
    <Container fluid className="py-4">
      <h2 className="mb-1">💰 Tesorería</h2>
      <p className="text-muted mb-4">Gestión de cuotas, pagos y premios del campeonato</p>

      {error && <Alert variant="danger" onClose={() => setError(null)} dismissible>{error}</Alert>}
      {mensajeOk && <Alert variant="success">{mensajeOk}</Alert>}

      {/* ── RESUMEN FINANCIERO ───────────────────────────── */}
      <Card className="mb-4 border-0 shadow-sm">
        <Card.Header className="bg-success text-white fw-bold">
          📊 Resumen Financiero
        </Card.Header>
        <Card.Body className="p-0">
          <Table bordered hover className="mb-0 align-middle" size="sm">
            <thead className="table-dark">
              <tr>
                <th>Torneo</th>
                <th className="text-end">Ingresos (cuotas)</th>
                <th className="text-end">Premios entregados</th>
                <th className="text-end">Saldo remanente</th>
              </tr>
            </thead>
            <tbody>
              {finanzas.map((f) => (
                <tr key={f.key}>
                  <td className="fw-semibold">{f.label}</td>
                  <td className="text-end text-success fw-semibold">${formatCLP(f.ingresos)}</td>
                  <td className="text-end text-danger">${formatCLP(f.premiosEntregados)}</td>
                  <td className={`text-end fw-bold ${f.saldo >= 0 ? "text-success" : "text-danger"}`}>
                    ${formatCLP(f.saldo)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="table-secondary fw-bold">
              <tr>
                <td>TOTAL</td>
                <td className="text-end text-success">${formatCLP(totalIngresos)}</td>
                <td className="text-end text-danger">${formatCLP(totalPremios)}</td>
                <td className={`text-end ${totalSaldo >= 0 ? "text-success" : "text-danger"}`}>
                  ${formatCLP(totalSaldo)}
                </td>
              </tr>
            </tfoot>
          </Table>
        </Card.Body>
      </Card>

      {/* ── RESUMEN RÁPIDO ───────────────────────────────── */}
      <Row className="mb-4 g-3">
        {stats.map((s) => (
          <Col key={s.key} xs={6} md={3}>
            <Card className="text-center h-100 border-warning">
              <Card.Body>
                <Card.Title className="fs-6 fw-bold">{s.label}</Card.Title>
                <div className="fs-4 fw-bold text-warning">{s.pagaron}/{s.total}</div>
                <small className="text-muted">pagaron cuota</small>
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>

      {/* ── CONFIGURACIÓN DE CUOTAS Y PREMIOS ────────────── */}
      <Card className="mb-4 border-0 shadow-sm">
        <Card.Header className="bg-dark text-white fw-bold">
          ⚙️ Configuración de Cuotas y Premios
        </Card.Header>
        <Card.Body>
          <Row className="g-4">
            {TORNEOS_VISIBLES.map((t) => {
              const cfg = configuracion[t.key] || {};
              const esMundial = t.key === "mundial";
              return (
                <Col key={t.key} xs={12} md={6} xl={3}>
                  <Card className="h-100 border-secondary">
                    <Card.Header className="fw-semibold">{t.label}</Card.Header>
                    <Card.Body className="d-flex flex-column gap-2">
                      <Form.Group>
                        <Form.Label className="small mb-1">Cuota inscripción ($)</Form.Label>
                        <Form.Control
                          type="text"
                          inputMode="numeric"
                          value={formatCLP(cfg.cuota)}
                          onChange={(e) => handleConfigChange(t.key, "cuota", parseCLP(e.target.value))}
                          size="sm"
                        />
                      </Form.Group>
                      <Form.Group>
                        <Form.Label className="small mb-1">Premio por jornada ($)</Form.Label>
                        <Form.Control
                          type="text"
                          inputMode="numeric"
                          value={formatCLP(cfg.premio_jornada)}
                          onChange={(e) => handleConfigChange(t.key, "premio_jornada", parseCLP(e.target.value))}
                          size="sm"
                        />
                      </Form.Group>
                      {esMundial ? (
                        <>
                          <Form.Group>
                            <Form.Label className="small mb-1">🥇 Premio acumulado 1° ($)</Form.Label>
                            <Form.Control
                              type="text"
                              inputMode="numeric"
                              value={formatCLP(cfg.premio_acumulado_1)}
                              onChange={(e) => handleConfigChange(t.key, "premio_acumulado_1", parseCLP(e.target.value))}
                              size="sm"
                            />
                          </Form.Group>
                          <Form.Group>
                            <Form.Label className="small mb-1">🥈 Premio acumulado 2° ($)</Form.Label>
                            <Form.Control
                              type="text"
                              inputMode="numeric"
                              value={formatCLP(cfg.premio_acumulado_2)}
                              onChange={(e) => handleConfigChange(t.key, "premio_acumulado_2", parseCLP(e.target.value))}
                              size="sm"
                            />
                          </Form.Group>
                          <Form.Group>
                            <Form.Label className="small mb-1">🥉 Premio acumulado 3° ($)</Form.Label>
                            <Form.Control
                              type="text"
                              inputMode="numeric"
                              value={formatCLP(cfg.premio_acumulado_3)}
                              onChange={(e) => handleConfigChange(t.key, "premio_acumulado_3", parseCLP(e.target.value))}
                              size="sm"
                            />
                          </Form.Group>
                          <Form.Group>
                            <Form.Label className="small mb-1">🏅 Premio ganador fase de grupos ($)</Form.Label>
                            <Form.Control
                              type="text"
                              inputMode="numeric"
                              value={formatCLP(cfg.premio_fase_grupos)}
                              onChange={(e) => handleConfigChange(t.key, "premio_fase_grupos", parseCLP(e.target.value))}
                              size="sm"
                            />
                          </Form.Group>
                        </>
                      ) : (
                        <Form.Group>
                          <Form.Label className="small mb-1">Premio acumulado ($)</Form.Label>
                          <Form.Control
                            type="text"
                            inputMode="numeric"
                            value={formatCLP(cfg.premio_acumulado_1)}
                            onChange={(e) => handleConfigChange(t.key, "premio_acumulado_1", parseCLP(e.target.value))}
                            size="sm"
                          />
                        </Form.Group>
                      )}
                      <Button
                        variant="warning"
                        size="sm"
                        className="mt-auto fw-bold"
                        disabled={guardando}
                        onClick={() => guardarConfiguracion(t.key)}
                      >
                        Guardar
                      </Button>
                    </Card.Body>
                  </Card>
                </Col>
              );
            })}
          </Row>
        </Card.Body>
      </Card>

      {/* ── TABLA DE PAGOS DE USUARIOS ────────────────────── */}
      <Card className="mb-4 border-0 shadow-sm">
        <Card.Header className="bg-dark text-white fw-bold">
          👥 Estado de Pagos por Usuario
        </Card.Header>
        <Card.Body className="p-0">
          <div className="table-responsive">
            <Table striped bordered hover className="mb-0 align-middle" size="sm">
              <thead className="table-dark">
                <tr>
                  <th>Usuario</th>
                  {TORNEOS_VISIBLES.map((t) => {
                    const pendientesCol = usuarios.filter(
                      (u) => u[CAMPO_ACTIVO[t.key]] && !u[CAMPO_PAGO[t.key]]
                    ).length;
                    return (
                      <th key={t.key} className="text-center">
                        <div>{t.label}</div>
                        {pendientesCol > 0 && (
                          <Button
                            variant="outline-warning"
                            size="sm"
                            className="mt-1 py-0 px-1"
                            style={{ fontSize: "0.7rem", whiteSpace: "nowrap" }}
                            onClick={() => pagarColumna(t.key)}
                            title={`Marcar ${pendientesCol} pendiente(s) como pagado`}
                          >
                            ✔ Todo pagado
                          </Button>
                        )}
                      </th>
                    );
                  })}
                  <th className="text-center">Acción fila</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.length === 0 && (
                  <tr>
                    <td colSpan={TORNEOS_VISIBLES.length + 2} className="text-center text-muted py-3">
                      No hay usuarios registrados
                    </td>
                  </tr>
                )}
                {usuarios.map((u) => {
                  const pendientesFila = TORNEOS_VISIBLES.filter(
                    (t) => u[CAMPO_ACTIVO[t.key]] && !u[CAMPO_PAGO[t.key]]
                  ).length;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="fw-semibold">{u.nombre}</div>
                        <small className="text-muted">{u.email}</small>
                      </td>
                      {TORNEOS_VISIBLES.map((t) => {
                        const participa = u[CAMPO_ACTIVO[t.key]];
                        const pago = u[CAMPO_PAGO[t.key]];
                        return (
                          <td key={t.key} className="text-center">
                            {participa ? (
                              <Button
                                variant={pago ? "success" : "outline-danger"}
                                size="sm"
                                onClick={() => togglePago(u.id, t.key)}
                                title={pago ? "Marcar como no pagado" : "Marcar como pagado"}
                              >
                                {pago ? "✅ Pagado" : "❌ Pendiente"}
                              </Button>
                            ) : (
                              <span className="text-muted small">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="text-center">
                        {pendientesFila > 0 ? (
                          <Button
                            variant="outline-warning"
                            size="sm"
                            onClick={() => pagarFila(u)}
                            title={`Marcar ${pendientesFila} torneo(s) pendiente(s) como pagado`}
                          >
                            ✔ Todo pagado
                          </Button>
                        ) : (
                          <span className="text-success small fw-bold">✅ Al día</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </Card.Body>
      </Card>

      {/* ── PREMIOS (auto-generados desde ganadores reales) ── */}
      <Card className="border-0 shadow-sm">
        <Card.Header className="bg-dark text-white fw-bold">
          🏆 Premios por Entregar — generados automáticamente desde ganadores registrados
        </Card.Header>
        <Card.Body className="p-0">
          {premiosVisibles.length === 0 ? (
            <div className="text-center text-muted py-4">
              Aún no hay ganadores registrados en ningún torneo.
            </div>
          ) : (
            <TablaPremiosPorTorneo
              premios={premiosVisibles}
              configuracion={configuracion}
              montoSugerido={montoSugerido}
              togglePremioEntregado={togglePremioEntregado}
            />
          )}
        </Card.Body>
      </Card>

      {/* ── RESPALDO Y LIMPIEZA DE TEMPORADA ── */}
      <Card className="mt-4 border-0 shadow-sm">
        <Card.Header className="bg-dark text-white fw-bold">
          📦 Respaldar y Limpiar Temporada
        </Card.Header>
        <Card.Body>
          <p className="text-muted mb-3">
            Antes de empezar a trabajar un año nuevo: primero respalda los pagos y premios
            entregados del año que termina, y recién después limpia los datos actuales para
            partir de cero (la configuración de cuotas y premios no se borra).
          </p>
          <Row className="align-items-end g-3">
            <Col xs="auto">
              <Form.Label className="mb-1">Año a respaldar</Form.Label>
              <Form.Control
                type="number"
                style={{ width: 120 }}
                value={anioRespaldo}
                onChange={(e) => setAnioRespaldo(parseInt(e.target.value, 10) || TEMPORADA_ACTUAL)}
              />
            </Col>
            <Col xs="auto">
              <Button variant="secondary" onClick={respaldarAnio} disabled={respaldando || limpiando}>
                {respaldando ? "Respaldando..." : `💾 Respaldar año ${anioRespaldo}`}
              </Button>
            </Col>
            <Col xs="auto">
              <Button
                variant="danger"
                onClick={limpiarAnio}
                disabled={!anioYaRespaldado || respaldando || limpiando}
                title={!anioYaRespaldado ? `Primero debes respaldar el año ${anioRespaldo}` : undefined}
              >
                {limpiando ? "Limpiando..." : "🗑️ Limpiar datos y empezar temporada nueva"}
              </Button>
            </Col>
          </Row>
          {!anioYaRespaldado && (
            <small className="text-muted d-block mt-2">
              El botón de limpiar se habilita una vez que el año {anioRespaldo} quede respaldado.
            </small>
          )}
          {mensajeRespaldo && (
            <Alert
              variant={mensajeRespaldo.startsWith("❌") ? "danger" : "success"}
              className="mt-3 mb-0"
            >
              {mensajeRespaldo}
            </Alert>
          )}
          {aniosRespaldados.length > 0 && (
            <div className="mt-3">
              <strong>Años ya respaldados (clic para ver el detalle):</strong>{" "}
              {aniosRespaldados.map((a) => (
                <Badge
                  bg={anioVer === a.anio ? "primary" : "secondary"}
                  className="me-1"
                  style={{ cursor: "pointer" }}
                  key={a.anio}
                  onClick={() => verHistorico(a.anio)}
                >
                  {a.anio} ({a.registros})
                </Badge>
              ))}
            </div>
          )}

          {cargandoHistorico && (
            <div className="text-center mt-3">
              <Spinner animation="border" size="sm" variant="secondary" />
            </div>
          )}

          {anioVer && !cargandoHistorico && (
            <div className="mt-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="mb-0">Detalle respaldado de {anioVer}</h6>
                <Button
                  variant="outline-dark"
                  size="sm"
                  onClick={() => descargarPdf(anioVer)}
                  disabled={descargandoPdf}
                >
                  {descargandoPdf ? "Generando..." : "📄 Descargar PDF"}
                </Button>
              </div>

              {detalleHistorico.pagos.length === 0 && detalleHistorico.premios.length === 0 ? (
                <p className="text-muted">No hay registros respaldados para este año.</p>
              ) : (
                <>
                  <strong className="d-block mb-1">Cuotas</strong>
                  {detalleHistorico.pagos.length === 0 ? (
                    <p className="text-muted">No hay cuotas respaldadas.</p>
                  ) : (
                    TORNEOS_VISIBLES.filter((t) => detalleHistorico.pagos.some((p) => p.torneo === t.key)).map((t) => (
                      <div key={t.key} className="table-responsive mb-3">
                        <div className="fw-semibold small text-muted mb-1">{t.label}</div>
                        <Table striped bordered hover size="sm" className="mb-0">
                          <thead className="table-secondary">
                            <tr>
                              <th>Jugador</th>
                              <th className="text-end">Monto</th>
                              <th className="text-center">Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detalleHistorico.pagos.filter((p) => p.torneo === t.key).map((h) => (
                              <tr key={h.id}>
                                <td>{h.usuario_nombre}</td>
                                <td className="text-end">${formatCLP(h.monto)}</td>
                                <td className="text-center">
                                  {h.estado ? <Badge bg="success">Pagado</Badge> : <Badge bg="warning" text="dark">Pendiente</Badge>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      </div>
                    ))
                  )}

                  <strong className="d-block mb-1">Premios</strong>
                  {detalleHistorico.premios.length === 0 ? (
                    <p className="text-muted">No hay premios respaldados.</p>
                  ) : (
                    TORNEOS_VISIBLES.filter((t) => detalleHistorico.premios.some((p) => p.torneo === t.key)).map((t) => (
                      <div key={t.key} className="table-responsive mb-3">
                        <div className="fw-semibold small text-muted mb-1">{t.label}</div>
                        <Table striped bordered hover size="sm" className="mb-0">
                          <thead className="table-secondary">
                            <tr>
                              <th>Concepto</th>
                              <th>Jugador</th>
                              <th className="text-end">Monto</th>
                              <th className="text-center">Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detalleHistorico.premios.filter((p) => p.torneo === t.key).map((h) => (
                              <tr key={h.id}>
                                <td>{TIPO_PREMIO_LABEL[h.subtipo] || h.subtipo} - {h.referencia}</td>
                                <td>{h.usuario_nombre}</td>
                                <td className="text-end">${formatCLP(h.monto)}</td>
                                <td className="text-center">
                                  {h.estado ? <Badge bg="success">Entregado</Badge> : <Badge bg="warning" text="dark">Pendiente</Badge>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          )}
        </Card.Body>
      </Card>
    </Container>
    </div>
  );
}

// ── Sub-componente: agrupa premios por torneo y muestra tabla ─────────────
function TablaPremiosPorTorneo({ premios, configuracion, montoSugerido, togglePremioEntregado }) {
  const TORNEOS_LABEL = {
    torneo_nacional: "Torneo Nacional",
    libertadores: "Copa Libertadores",
    sudamericana: "Copa Sudamericana",
    mundial: `Mundial ${TEMPORADA_ACTUAL}`,
  };

  const TIPO_ORDEN = { jornada: 0, fase_grupos: 1, acumulado_1: 2, acumulado_2: 3, acumulado_3: 4 };

  // Clave de ordenamiento: jornadas por número, fase_grupos entre J3 y J4
  const getSortKey = (p) => {
    if (p.tipo === 'jornada') {
      const n = parseInt(p.referencia.replace(/\D/g, ''), 10) || 0;
      return n * 100;
    }
    if (p.tipo === 'fase_grupos') return 350; // entre J3(300) y J4(400)
    if (p.tipo === 'acumulado_1') return 10000;
    if (p.tipo === 'acumulado_2') return 10001;
    if (p.tipo === 'acumulado_3') return 10002;
    return 9999;
  };

  // Agrupar por torneo
  const porTorneo = {};
  premios.forEach((p) => {
    if (!porTorneo[p.torneo]) porTorneo[p.torneo] = [];
    porTorneo[p.torneo].push(p);
  });

  return (
    <>
      {Object.entries(porTorneo).map(([torneo, filas]) => {
        const pendientes = filas.filter((f) => !f.entregado).length;
        return (
          <div key={torneo} className="mb-0">
            <div className="px-3 pt-3 pb-1 d-flex align-items-center gap-2">
              <span className="fw-bold fs-6">{TORNEOS_LABEL[torneo] || torneo}</span>
              {pendientes > 0 ? (
                <Badge bg="warning" text="dark">{pendientes} pendiente{pendientes > 1 ? "s" : ""}</Badge>
              ) : (
                <Badge bg="success">Todo entregado ✅</Badge>
              )}
            </div>
            <div className="table-responsive">
              <Table striped bordered hover className="mb-0 align-middle" size="sm">
                <thead className="table-secondary">
                  <tr>
                    <th>Tipo</th>
                    <th>Referencia</th>
                    <th>Ganador</th>
                    <th className="text-end">Monto</th>
                    <th className="text-center">Estado entrega</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    // Contar ganadores por referencia (para dividir el monto)
                    const ganadoresPorRef = {};
                    filas.forEach((p) => {
                      const k = `${p.tipo}|${p.referencia}`;
                      ganadoresPorRef[k] = (ganadoresPorRef[k] || 0) + 1;
                    });
                    // Ordenar: por tipo, luego por número en referencia
                    const filasOrdenadas = [...filas].sort((a, b) => {
                      const ka = getSortKey(a);
                      const kb = getSortKey(b);
                      if (ka !== kb) return ka - kb;
                      return (a.ganador_nombre || "").localeCompare(b.ganador_nombre || "");
                    });
                    return filasOrdenadas.map((p, i) => {
                      const k = `${p.tipo}|${p.referencia}`;
                      const nGanadores = ganadoresPorRef[k] || 1;
                      // Solo se considera "ya guardado" si el premio está entregado Y tiene monto.
                      // Si está pendiente (entregado=false), siempre recalcula desde la configuración.
                      const montoYaGuardado = p.entregado && p.monto != null && Number(p.monto) > 0;
                      const montoBase = montoYaGuardado
                        ? Number(p.monto)
                        : Number(montoSugerido(p.torneo, p.tipo) || 0);
                      // Solo dividir cuando NO hay monto guardado (usamos el sugerido de config)
                      const montoPorGanador = (!montoYaGuardado && nGanadores > 1)
                        ? Math.floor(montoBase / nGanadores)
                        : montoBase;
                      const mostrarDivision = !montoYaGuardado && nGanadores > 1;
                      return (
                        <tr key={i} className={p.entregado ? "table-success" : ""}>
                          <td><TipoPremioLabel tipo={p.tipo} /></td>
                          <td>{p.referencia}</td>
                          <td className="fw-semibold">{p.ganador_nombre}</td>
                          <td className="text-end">
                            {montoPorGanador > 0 ? (
                              <>
                                ${montoPorGanador.toLocaleString("es-CL", { maximumFractionDigits: 0 })}
                                {mostrarDivision && (
                                  <span className="text-muted small ms-1">(÷{nGanadores})</span>
                                )}
                              </>
                            ) : (
                              <span className="text-muted small">sin configurar</span>
                            )}
                          </td>
                          <td className="text-center">
                            <Button
                              variant={p.entregado ? "success" : "outline-warning"}
                              size="sm"
                              onClick={() => togglePremioEntregado({ ...p, monto: montoPorGanador })}
                            >
                              {p.entregado ? "✅ Entregado" : "⏳ Pendiente"}
                            </Button>
                            {p.entregado && p.fecha_entrega && (
                              <div className="text-muted" style={{ fontSize: "0.7rem" }}>
                                {new Date(p.fecha_entrega).toLocaleDateString("es-CL")}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </Table>
            </div>
          </div>
        );
      })}
    </>
  );
}

function TipoPremioLabel({ tipo }) {
  const map = {
    jornada: "🏅 Jornada",
    fase_grupos: "🌟 Ganador Fase de Grupos",
    acumulado_1: "🥇 Acumulado 1°",
    acumulado_2: "🥈 Acumulado 2°",
    acumulado_3: "🥉 Acumulado 3°",
  };
  return <span>{map[tipo] || tipo}</span>;
}
