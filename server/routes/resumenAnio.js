import express from 'express';
import { pool } from '../db/pool.js';
import { verifyToken } from '../middleware/verifyToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { generarPdfResumenAnioBuffer } from '../utils/pdfResumenAnio.js';
import {
  COMPETENCIAS,
  topPorJornada,
  RANKING_ACUMULADO_POR_COMPETENCIA,
  faseGruposMundial,
  asignarPosiciones,
  calcularTitulosPorCompetencia,
  calcularVergonzosa
} from '../utils/titulos.js';

const router = express.Router();

const NOMBRE_TORNEO = {
  torneo_nacional: 'Torneo Nacional',
  libertadores: 'Copa Libertadores',
  sudamericana: 'Copa Sudamericana',
  mundial: 'Mundial de Fútbol'
};

// Etiqueta de presentación para cada premio de acumulado, por posición.
// Independiente de `referencia` (que sigue siendo 'Acumulado Final' en la
// base de datos -- ver comentario en obtenerPremiosEntregadosRaw) para no
// tocar el matching del JOIN con tesoreria_premios_entregados.
const ETIQUETA_ACUMULADO = {
  acumulado_1: 'Ganador Ranking Acumulado',
  acumulado_2: 'Top 2 Ranking Acumulado',
  acumulado_3: 'Top 3 Ranking Acumulado'
};

// GET /api/ranking-unificado/actual - misma fórmula que rankingUnificado.js,
// duplicada acá porque ese endpoint solo devuelve el total combinado (no
// desglosado con posición por columna, que es lo que necesita este PDF).
async function obtenerUnificadoActual() {
  const result = await pool.query(`
    SELECT
      u.id, u.nombre,
      u.activo_torneo_nacional, u.activo_libertadores, u.activo_sudamericana, u.activo_mundial,
      COALESCE(nacional.total, 0) as puntos_nacional,
      COALESCE(libertadores.total, 0) as puntos_libertadores,
      COALESCE(sudamericana.total, 0) as puntos_sudamericana,
      COALESCE(mundial.total, 0) as puntos_mundial
    FROM usuarios u
    LEFT JOIN (
      SELECT p.usuario_id, SUM(p.puntos) as total FROM pronosticos p GROUP BY p.usuario_id
    ) nacional ON nacional.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT lp.usuario_id, SUM(lp.puntos) as total FROM libertadores_pronosticos lp GROUP BY lp.usuario_id
        UNION ALL
        SELECT lpc.usuario_id, SUM(lpc.puntos) as total FROM libertadores_puntos_clasificacion lpc
          WHERE lpc.fase_clasificado NOT IN ('CAMPEON', 'SUBCAMPEON') GROUP BY lpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos_campeon, 0) + COALESCE(puntos_subcampeon, 0) as total
          FROM libertadores_predicciones_campeon
      ) sub GROUP BY usuario_id
    ) libertadores ON libertadores.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT sp.usuario_id, SUM(sp.puntos) as total FROM sudamericana_pronosticos sp GROUP BY sp.usuario_id
        UNION ALL
        SELECT spc.usuario_id, SUM(spc.puntos) as total FROM sudamericana_puntos_clasificacion spc GROUP BY spc.usuario_id
      ) sub GROUP BY usuario_id
    ) sudamericana ON sudamericana.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT mp.usuario_id, SUM(mp.puntos) as total FROM mundial_pronosticos mp GROUP BY mp.usuario_id
        UNION ALL
        SELECT mpc.usuario_id, SUM(mpc.puntos) as total FROM mundial_puntos_clasificacion mpc GROUP BY mpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos, 0) as total FROM mundial_predicciones_campeon
      ) sub GROUP BY usuario_id
    ) mundial ON mundial.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (u.activo_torneo_nacional = true OR u.activo_libertadores = true
        OR u.activo_sudamericana = true OR u.activo_mundial = true)
  `);

  const jugadores = result.rows.map(row => {
    const puntos = ['puntos_nacional', 'puntos_libertadores', 'puntos_sudamericana', 'puntos_mundial']
      .reduce((sum, campo) => sum + (parseInt(row[campo]) || 0), 0);
    const competenciasJugadas = [
      row.activo_torneo_nacional, row.activo_libertadores, row.activo_sudamericana, row.activo_mundial
    ].filter(Boolean).length;
    return {
      nombre: row.nombre,
      puntos,
      promedio: competenciasJugadas > 0 ? Math.round((puntos / competenciasJugadas) * 100) / 100 : 0
    };
  });

  const porPuntos = [...jugadores].sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es'));
  const porPromedio = [...jugadores].sort((a, b) => b.promedio - a.promedio || a.nombre.localeCompare(b.nombre, 'es'));

  return {
    porPuntos: porPuntos.map((j, idx) => ({ posicion: idx + 1, nombre: j.nombre, puntos: j.puntos })),
    porPromedio: porPromedio.map((j, idx) => ({ posicion: idx + 1, nombre: j.nombre, promedio: j.promedio }))
  };
}

// GET /api/rankings-historicos/unificado-historico - misma lógica que
// rankingsHistoricos.js, duplicada acá por el mismo motivo que arriba.
async function obtenerUnificadoHistorico() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rankings_historicos_totales (
      id SERIAL PRIMARY KEY,
      anio INTEGER NOT NULL,
      competencia TEXT NOT NULL,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      puntos INTEGER NOT NULL DEFAULT 0,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(anio, competencia, usuario_id)
    )
  `);
  const anioActual = new Date().getFullYear();

  const historicoResult = await pool.query(`
    SELECT rht.anio, rht.competencia, rht.usuario_id, rht.puntos, u.nombre as usuario_nombre
    FROM rankings_historicos_totales rht
    JOIN usuarios u ON rht.usuario_id = u.id
  `);

  const actualResult = await pool.query(`
    SELECT
      u.id as usuario_id, u.nombre as usuario_nombre,
      u.activo_torneo_nacional, u.activo_libertadores, u.activo_sudamericana, u.activo_mundial,
      COALESCE(nacional.total, 0) as puntos_nacional,
      COALESCE(libertadores.total, 0) as puntos_libertadores,
      COALESCE(sudamericana.total, 0) as puntos_sudamericana,
      COALESCE(mundial.total, 0) as puntos_mundial
    FROM usuarios u
    LEFT JOIN (
      SELECT p.usuario_id, SUM(p.puntos) as total FROM pronosticos p GROUP BY p.usuario_id
    ) nacional ON nacional.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT lp.usuario_id, SUM(lp.puntos) as total FROM libertadores_pronosticos lp GROUP BY lp.usuario_id
        UNION ALL
        SELECT lpc.usuario_id, SUM(lpc.puntos) as total FROM libertadores_puntos_clasificacion lpc
          WHERE lpc.fase_clasificado NOT IN ('CAMPEON', 'SUBCAMPEON') GROUP BY lpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos_campeon, 0) + COALESCE(puntos_subcampeon, 0) as total
          FROM libertadores_predicciones_campeon
      ) sub GROUP BY usuario_id
    ) libertadores ON libertadores.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT sp.usuario_id, SUM(sp.puntos) as total FROM sudamericana_pronosticos sp GROUP BY sp.usuario_id
        UNION ALL
        SELECT spc.usuario_id, SUM(spc.puntos) as total FROM sudamericana_puntos_clasificacion spc GROUP BY spc.usuario_id
      ) sub GROUP BY usuario_id
    ) sudamericana ON sudamericana.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT mp.usuario_id, SUM(mp.puntos) as total FROM mundial_pronosticos mp GROUP BY mp.usuario_id
        UNION ALL
        SELECT mpc.usuario_id, SUM(mpc.puntos) as total FROM mundial_puntos_clasificacion mpc GROUP BY mpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos, 0) as total FROM mundial_predicciones_campeon
      ) sub GROUP BY usuario_id
    ) mundial ON mundial.usuario_id = u.id
    WHERE u.rol != 'admin'
  `);

  const jugadoresPorId = {};
  const obtenerJugador = (id, nombre) => {
    if (!jugadoresPorId[id]) {
      jugadoresPorId[id] = { usuario_id: id, nombre, puntos: {}, competencias_jugadas: 0 };
    }
    return jugadoresPorId[id];
  };

  historicoResult.rows.forEach(row => {
    const key = `${row.anio}|${row.competencia}`;
    const jugador = obtenerJugador(row.usuario_id, row.usuario_nombre);
    jugador.puntos[key] = (jugador.puntos[key] || 0) + Number(row.puntos || 0);
    jugador.competencias_jugadas += 1;
  });

  const competenciasActuales = [
    { activo: 'activo_torneo_nacional', campo: 'puntos_nacional', nombre: 'Torneo Nacional' },
    { activo: 'activo_libertadores', campo: 'puntos_libertadores', nombre: 'Copa Libertadores' },
    { activo: 'activo_sudamericana', campo: 'puntos_sudamericana', nombre: 'Copa Sudamericana' },
    { activo: 'activo_mundial', campo: 'puntos_mundial', nombre: 'Mundial' }
  ];

  actualResult.rows.forEach(row => {
    competenciasActuales.forEach(({ nombre, activo, campo }) => {
      if (!row[activo]) return;
      const key = `${anioActual}|${nombre}`;
      const jugador = obtenerJugador(row.usuario_id, row.usuario_nombre);
      jugador.puntos[key] = (jugador.puntos[key] || 0) + Number(row[campo] || 0);
      jugador.competencias_jugadas += 1;
    });
  });

  const jugadores = Object.values(jugadoresPorId).map(j => {
    const puntos_totales = Object.values(j.puntos).reduce((sum, p) => sum + p, 0);
    return {
      nombre: j.nombre,
      puntos: puntos_totales,
      promedio: j.competencias_jugadas > 0 ? Math.round((puntos_totales / j.competencias_jugadas) * 100) / 100 : 0
    };
  });

  const porPuntos = [...jugadores].sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es'));
  const porPromedio = [...jugadores].sort((a, b) => b.promedio - a.promedio || a.nombre.localeCompare(b.nombre, 'es'));

  return {
    porPuntos: porPuntos.map((j, idx) => ({ posicion: idx + 1, nombre: j.nombre, puntos: j.puntos })),
    porPromedio: porPromedio.map((j, idx) => ({ posicion: idx + 1, nombre: j.nombre, promedio: j.promedio }))
  };
}

// Consulta cruda de premios entregados: une los mismos 8 orígenes de
// ganadores que ya usa GET /api/tesoreria/premios (acumulado_1/2/3 por
// ranking de puntaje para Torneo Nacional/Libertadores/Sudamericana, y por
// columna `posicion` para Mundial, que sí la guarda), filtrando a lo
// efectivamente entregado (entregado = true). El tipo tiene que coincidir
// carácter a carácter con el que usa tesoreria.js al grabar
// tesoreria_premios_entregados ('acumulado_1'/'acumulado_2'/'acumulado_3',
// no 'acumulado' a secas) o el JOIN no encuentra nada y los montos de
// acumulado quedan invisibles. Devuelve las filas crudas (torneo, tipo,
// referencia, usuario_nombre, monto); tanto la tabla de "Montos de Dinero
// Entregados" como la tabla "Balance" se arman a partir de esto mismo, para
// que ambas siempre cuadren entre sí.
async function obtenerPremiosEntregadosRaw() {
  const tablas = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'ganadores_jornada','ganadores_acumulado',
        'libertadores_ganadores_jornada','libertadores_ganadores_acumulado',
        'sudamericana_ganadores_jornada','sudamericana_ganadores_acumulado',
        'mundial_ganadores_jornada','mundial_ganadores_acumulado',
        'mundial_ganadores_fase_grupos'
      )
  `);
  const existentes = new Set(tablas.rows.map(r => r.table_name));
  const partes = [];

  if (existentes.has('ganadores_jornada')) {
    partes.push(`
      SELECT 'torneo_nacional' AS torneo, 'jornada' AS tipo, 'Jornada ' || j.numero AS referencia,
        gj.jugador_id AS usuario_id
      FROM ganadores_jornada gj JOIN jornadas j ON j.id = gj.jornada_id
    `);
  }
  if (existentes.has('ganadores_acumulado')) {
    // El literal de `referencia` acá tiene que seguir siendo 'Acumulado
    // Final' -- es lo que graba tesoreria.js en tesoreria_premios_entregados
    // al marcar un premio como entregado, y el JOIN de abajo empareja por
    // (usuario_id, torneo, tipo, referencia). La etiqueta diferenciada por
    // posición (Ganador/Top 2/Top 3) se arma aparte, a partir de `tipo`, en
    // construirFilasTesoreria() -- cambiarla acá rompe el JOIN y hace
    // desaparecer los premios de acumulado ya entregados.
    partes.push(`SELECT 'torneo_nacional' AS torneo, 'acumulado_1' AS tipo, 'Acumulado Final' AS referencia, ga.usuario_id FROM (SELECT * FROM ganadores_acumulado ORDER BY puntaje DESC LIMIT 1) ga`);
    partes.push(`SELECT 'torneo_nacional' AS torneo, 'acumulado_2' AS tipo, 'Acumulado Final' AS referencia, ga.usuario_id FROM (SELECT * FROM ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 1) ga`);
    partes.push(`SELECT 'torneo_nacional' AS torneo, 'acumulado_3' AS tipo, 'Acumulado Final' AS referencia, ga.usuario_id FROM (SELECT * FROM ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 2) ga`);
  }
  if (existentes.has('libertadores_ganadores_jornada')) {
    partes.push(`SELECT 'libertadores' AS torneo, 'jornada' AS tipo, 'Jornada ' || lgj.jornada_numero AS referencia, lgj.usuario_id FROM libertadores_ganadores_jornada lgj`);
  }
  if (existentes.has('libertadores_ganadores_acumulado')) {
    partes.push(`SELECT 'libertadores' AS torneo, 'acumulado_1' AS tipo, 'Acumulado Final' AS referencia, lga.usuario_id FROM (SELECT * FROM libertadores_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1) lga`);
    partes.push(`SELECT 'libertadores' AS torneo, 'acumulado_2' AS tipo, 'Acumulado Final' AS referencia, lga.usuario_id FROM (SELECT * FROM libertadores_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 1) lga`);
    partes.push(`SELECT 'libertadores' AS torneo, 'acumulado_3' AS tipo, 'Acumulado Final' AS referencia, lga.usuario_id FROM (SELECT * FROM libertadores_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 2) lga`);
  }
  if (existentes.has('sudamericana_ganadores_jornada')) {
    partes.push(`SELECT 'sudamericana' AS torneo, 'jornada' AS tipo, 'Jornada ' || sgj.jornada_numero AS referencia, sgj.usuario_id FROM sudamericana_ganadores_jornada sgj`);
  }
  if (existentes.has('sudamericana_ganadores_acumulado')) {
    partes.push(`SELECT 'sudamericana' AS torneo, 'acumulado_1' AS tipo, 'Acumulado Final' AS referencia, sga.usuario_id FROM (SELECT * FROM sudamericana_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1) sga`);
    partes.push(`SELECT 'sudamericana' AS torneo, 'acumulado_2' AS tipo, 'Acumulado Final' AS referencia, sga.usuario_id FROM (SELECT * FROM sudamericana_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 1) sga`);
    partes.push(`SELECT 'sudamericana' AS torneo, 'acumulado_3' AS tipo, 'Acumulado Final' AS referencia, sga.usuario_id FROM (SELECT * FROM sudamericana_ganadores_acumulado ORDER BY puntaje DESC LIMIT 1 OFFSET 2) sga`);
  }
  if (existentes.has('mundial_ganadores_jornada')) {
    partes.push(`SELECT 'mundial' AS torneo, 'jornada' AS tipo, 'Jornada ' || mgj.jornada_numero AS referencia, mgj.usuario_id FROM mundial_ganadores_jornada mgj WHERE mgj.posicion = 1`);
  }
  if (existentes.has('mundial_ganadores_acumulado')) {
    partes.push(`
      SELECT 'mundial' AS torneo,
        CASE mga.posicion WHEN 1 THEN 'acumulado_1' WHEN 2 THEN 'acumulado_2' WHEN 3 THEN 'acumulado_3' ELSE 'acumulado_1' END AS tipo,
        'Acumulado Final' AS referencia, mga.usuario_id
      FROM mundial_ganadores_acumulado mga
      WHERE mga.posicion IN (1,2,3) AND mga.definitivo = TRUE
    `);
  }
  if (existentes.has('mundial_ganadores_fase_grupos')) {
    partes.push(`SELECT 'mundial' AS torneo, 'fase_grupos' AS tipo, 'Fase de Grupos' AS referencia, mfg.usuario_id FROM mundial_ganadores_fase_grupos mfg WHERE mfg.posicion = 1`);
  }

  if (partes.length === 0) return [];

  const unionQuery = partes.join('\nUNION ALL\n');
  const result = await pool.query(`
    WITH ganadores AS (${unionQuery})
    SELECT g.torneo, g.tipo, g.referencia, u.nombre AS usuario_nombre, pe.monto
    FROM ganadores g
    JOIN usuarios u ON u.id = g.usuario_id
    JOIN tesoreria_premios_entregados pe
      ON pe.usuario_id = g.usuario_id AND pe.torneo = g.torneo AND pe.tipo = g.tipo AND pe.referencia = g.referencia
    -- monto > 0: un "entregado" en $0 es un toggle accidental (el admin
    -- marcó el premio como entregado antes de cargarle el monto real), no
    -- un pago real -- no debe aparecer en el informe.
    WHERE pe.entregado = true AND pe.monto > 0
    ORDER BY u.nombre, g.torneo, g.tipo, g.referencia
  `);

  return result.rows;
}

// Arma la tabla de "Montos de Dinero Entregados": un encabezado de usuario
// (banda negra con su nombre) abre cada grupo, seguido de una fila por
// competencia de ese usuario y una fila-resumen de Total General al cierre
// del grupo -- así el nombre no se repite en cada fila de competencia. Se
// agrega al final una fila con la Suma Total de Premios (todas las
// competencias, todos los usuarios) -- ese mismo total es el que usa la
// tabla Balance para cuadrar contra las cuotas recibidas.
function construirFilasTesoreria(rows) {
  // Una fila por usuario+torneo (se arma el detalle de jornadas/acumulados
  // de ESE torneo), pero el total general es por usuario, sumando TODOS
  // sus torneos -- se calcula en una segunda pasada.
  const porUsuarioTorneo = {};
  const totalPorUsuario = {};
  let sumaTotalPremios = 0;
  rows.forEach(row => {
    const key = `${row.usuario_nombre}|${row.torneo}`;
    if (!porUsuarioTorneo[key]) {
      porUsuarioTorneo[key] = { usuario: row.usuario_nombre, torneo: row.torneo, jornadas: [], acumulados: [], total: 0 };
    }
    const monto = Number(row.monto) || 0;
    porUsuarioTorneo[key].total += monto;
    totalPorUsuario[row.usuario_nombre] = (totalPorUsuario[row.usuario_nombre] || 0) + monto;
    sumaTotalPremios += monto;
    const etiqueta = ETIQUETA_ACUMULADO[row.tipo] || row.referencia;
    const texto = `${etiqueta}: $${monto.toLocaleString('es-CL')}`;
    if (row.tipo === 'jornada') porUsuarioTorneo[key].jornadas.push(texto);
    else porUsuarioTorneo[key].acumulados.push(texto);
  });

  // El total de cada fila (usuario+competencia) va en su propia columna
  // "Total"; el total general del usuario (suma de todos sus "Total") se
  // agrega como una fila aparte al cierre de su grupo, no repetido en cada
  // fila de competencia.
  const filas = Object.values(porUsuarioTorneo).map(v => ({
    usuario: v.usuario,
    competencia: NOMBRE_TORNEO[v.torneo] || v.torneo,
    montosTexto: [...v.jornadas, ...v.acumulados].join('\n'),
    montoTotal: v.total
  }));

  // De los que ganaron más plata a los que ganaron menos (por el total
  // general del jugador, no por torneo); dentro de un mismo jugador, el
  // torneo con más plata primero.
  filas.sort((a, b) =>
    totalPorUsuario[b.usuario] - totalPorUsuario[a.usuario] ||
    a.usuario.localeCompare(b.usuario, 'es') ||
    b.montoTotal - a.montoTotal
  );

  // Abre cada grupo de usuario con un encabezado (banda negra con su
  // nombre) y lo cierra con una fila-resumen con el Total General de ese
  // jugador (suma de todas sus competencias).
  const filasConTotal = [];
  let i = 0;
  while (i < filas.length) {
    const usuario = filas[i].usuario;
    filasConTotal.push({ tipo: 'usuario', usuario });
    while (i < filas.length && filas[i].usuario === usuario) {
      filasConTotal.push({ tipo: 'detalle', ...filas[i] });
      i++;
    }
    filasConTotal.push({ tipo: 'totalGeneral', usuario, montoTotalGeneral: totalPorUsuario[usuario] });
  }

  // Fila final de la tabla completa: suma de todos los premios entregados,
  // de todos los usuarios y todas las competencias.
  filasConTotal.push({ tipo: 'sumaTotalPremios', montoTotal: sumaTotalPremios });

  return filasConTotal;
}

// Balance: cuadra el dinero recibido como cuota de cada competencia contra
// el dinero entregado como premios en esa misma competencia. Copa Gino
// Pérez no participa de este cuadre (no tiene cuota propia acá, igual que
// no tiene su propia sección en el resto de este informe).
async function construirBalance(premiosRaw, participantesPorCompetencia) {
  const [configResult, pagosResult] = await Promise.all([
    pool.query(`SELECT torneo, cuota FROM tesoreria_configuracion`),
    pool.query(`SELECT torneo, COUNT(*) AS pagados FROM tesoreria_pagos WHERE cuota_pagada = true GROUP BY torneo`)
  ]);

  const cuotaPorTorneo = {};
  configResult.rows.forEach(r => { cuotaPorTorneo[r.torneo] = Number(r.cuota) || 0; });

  const pagadosPorTorneo = {};
  pagosResult.rows.forEach(r => { pagadosPorTorneo[r.torneo] = Number(r.pagados) || 0; });

  const premiosPorTorneo = {};
  premiosRaw.forEach(row => {
    premiosPorTorneo[row.torneo] = (premiosPorTorneo[row.torneo] || 0) + (Number(row.monto) || 0);
  });

  const filas = COMPETENCIAS.map(comp => {
    const cuota = cuotaPorTorneo[comp.torneoKey] || 0;
    const pagados = pagadosPorTorneo[comp.torneoKey] || 0;
    return {
      competencia: comp.nombre,
      participantes: participantesPorCompetencia[comp.nombre] || 0,
      cuota,
      totalCuotas: pagados * cuota,
      totalPremios: premiosPorTorneo[comp.torneoKey] || 0
    };
  });

  const totalCuotas = filas.reduce((sum, f) => sum + f.totalCuotas, 0);
  const totalPremios = filas.reduce((sum, f) => sum + f.totalPremios, 0);

  return { filas, totalCuotas, totalPremios, diferencia: totalCuotas - totalPremios };
}

async function construirDatosResumenAnio(anio) {
  const titulos = await calcularTitulosPorCompetencia();
  const vergonzosa = await calcularVergonzosa(titulos);

  const [unificadoActual, unificadoHistorico, premiosRaw] = await Promise.all([
    obtenerUnificadoActual(),
    obtenerUnificadoHistorico(),
    obtenerPremiosEntregadosRaw()
  ]);

  const participantesPorCompetencia = {};
  Object.entries(titulos.acumuladoPorCompetencia).forEach(([nombre, filas]) => {
    participantesPorCompetencia[nombre] = filas.length;
  });

  const tesoreria = construirFilasTesoreria(premiosRaw);
  const balance = await construirBalance(premiosRaw, participantesPorCompetencia);

  return {
    anio,
    competencias: titulos.competencias,
    vergonzosa,
    unificadoActual,
    unificadoHistorico,
    tesoreria,
    balance
  };
}

// Diagnóstico: detalle de qué ganó (o no) cada usuario, categoría por
// categoría, para poder revisar casos puntuales sin acceso directo a la
// base de datos de producción. Reutiliza exactamente las mismas funciones
// que arman el PDF, así que el resultado coincide con lo que el PDF
// terminaría mostrando.
async function construirDiagnostico() {
  const usuariosResult = await pool.query(`
    SELECT nombre, activo_torneo_nacional, activo_libertadores, activo_sudamericana, activo_mundial
    FROM usuarios WHERE rol != 'admin' ORDER BY nombre ASC
  `);

  const porUsuario = {};
  usuariosResult.rows.forEach(u => {
    porUsuario[u.nombre] = {
      nombre: u.nombre,
      activo: {
        'Torneo Nacional': u.activo_torneo_nacional,
        'Copa Libertadores': u.activo_libertadores,
        'Copa Sudamericana': u.activo_sudamericana,
        'Mundial de Fútbol': u.activo_mundial
      },
      competencias: {},
      faseGrupos: null,
      tieneTitulo: false
    };
  });

  for (const comp of COMPETENCIAS) {
    const top = await topPorJornada(comp.tPron, comp.tPartidos, comp.tJornadas);
    const jornadasGanadasPorNombre = {};
    top.filter(f => f.posicion === 1).forEach(f => {
      if (!jornadasGanadasPorNombre[f.nombre]) jornadasGanadasPorNombre[f.nombre] = [];
      jornadasGanadasPorNombre[f.nombre].push(f.jornada_numero);
    });

    const acumuladoRaw = await RANKING_ACUMULADO_POR_COMPETENCIA[comp.nombre]();
    const acumulado = asignarPosiciones(acumuladoRaw);

    const nombresVistos = new Set();
    acumulado.forEach(f => {
      if (!porUsuario[f.nombre]) return;
      nombresVistos.add(f.nombre);
      porUsuario[f.nombre].competencias[comp.nombre] = {
        jornadasGanadas: jornadasGanadasPorNombre[f.nombre] || [],
        acumuladoPosicion: f.posicion,
        acumuladoPuntos: f.puntos
      };
      if (f.posicion === 1 || (jornadasGanadasPorNombre[f.nombre] || []).length > 0) {
        porUsuario[f.nombre].tieneTitulo = true;
      }
    });

    // Por si alguien ganó una jornada pero no quedó en el ranking acumulado
    // de esa competencia (no debería pasar tras el fix de activos, pero se
    // deja registrado para que el diagnóstico no lo esconda).
    Object.keys(jornadasGanadasPorNombre).forEach(nombre => {
      if (!porUsuario[nombre] || nombresVistos.has(nombre)) return;
      porUsuario[nombre].competencias[comp.nombre] = {
        jornadasGanadas: jornadasGanadasPorNombre[nombre],
        acumuladoPosicion: null,
        acumuladoPuntos: null
      };
      porUsuario[nombre].tieneTitulo = true;
    });
  }

  const faseGruposRanking = asignarPosiciones(await faseGruposMundial());
  faseGruposRanking.forEach(f => {
    if (!porUsuario[f.nombre]) return;
    porUsuario[f.nombre].faseGrupos = { posicion: f.posicion, puntos: f.puntos };
    if (f.posicion === 1) porUsuario[f.nombre].tieneTitulo = true;
  });

  return Object.values(porUsuario).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

const INTRO_TEXTO = (anio) =>
  `Dejamos ante ustedes el informe final de la temporada ${anio}: un año en que reímos, nos burlamos sin piedad, celebramos como corresponde y, algunos, sufrimos en silencio (o no tanto). Pero lo más importante —y que quede grabado en piedra— es que fuimos testigos del Torneo de Competencias más transparente de la historia. Así será recordado. Por los siglos de los siglos.`;

const OUTRO_TEXTO =
  `Quedan todos cordialmente invitados a participar el próximo año, para que puedan ser parte, una vez más, de este Torneo tan merecidamente premiado por su intachable transparencia.`;

// GET /api/resumen-anio/diagnostico (admin) - reporte de texto plano,
// usuario por usuario, de qué títulos ganó (jornada/acumulado/fase de
// grupos) en cada competencia. Pensado para revisar casos puntuales sin
// necesitar acceso directo a la base de datos.
router.get('/diagnostico', verifyToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const datos = await construirDiagnostico();
    const lineas = [];
    const fecha = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
    lineas.push(`DIAGNÓSTICO DE TÍTULOS — generado ${fecha}`);
    lineas.push('='.repeat(70));

    datos.forEach(u => {
      lineas.push('');
      lineas.push(`--- ${u.nombre} ---`);
      const activos = Object.entries(u.activo).filter(([, v]) => v).map(([k]) => k);
      lineas.push(`  Activo en: ${activos.length ? activos.join(', ') : '(ninguna)'}`);

      COMPETENCIAS.forEach(({ nombre }) => {
        const c = u.competencias[nombre];
        if (!c) {
          lineas.push(`  ${nombre}: sin participación registrada`);
          return;
        }
        const jornadasTxt = c.jornadasGanadas.length > 0
          ? `jornadas ganadas: ${c.jornadasGanadas.join(', ')}`
          : 'ninguna jornada ganada';
        const acumuladoTxt = c.acumuladoPosicion != null
          ? `acumulado: ${c.acumuladoPosicion}° lugar (${c.acumuladoPuntos} pts)`
          : 'sin ranking acumulado';
        lineas.push(`  ${nombre}: ${jornadasTxt} | ${acumuladoTxt}`);
      });

      if (u.faseGrupos) {
        lineas.push(`  Mundial - Fase de Grupos: ${u.faseGrupos.posicion}° lugar (${u.faseGrupos.puntos} pts)`);
      }

      lineas.push(`  >>> TIENE TÍTULO: ${u.tieneTitulo ? 'SÍ' : 'NO'}`);
    });

    const sinTitulo = datos.filter(u => !u.tieneTitulo);
    lineas.push('');
    lineas.push('='.repeat(70));
    lineas.push(`USUARIOS SIN NINGÚN TÍTULO (${sinTitulo.length}):`);
    if (sinTitulo.length === 0) {
      lineas.push('  Ninguno: todos ganaron al menos un título.');
    } else {
      sinTitulo.forEach(u => {
        const activoEnAlguna = Object.values(u.activo).some(Boolean);
        lineas.push(`  - ${u.nombre}${activoEnAlguna ? '' : ' (inactivo en todas las competencias -- no aparece en el PDF)'}`);
      });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(lineas.join('\n'));
  } catch (error) {
    console.error('Error generando diagnóstico:', error);
    res.status(500).json({ error: 'Error generando diagnóstico', details: error.message });
  }
});

// GET /api/resumen-anio/:anio/pdf (admin)
router.get('/:anio/pdf', verifyToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const anio = parseInt(req.params.anio, 10) || new Date().getFullYear();
    console.log(`📄 Generando Resumen del Año ${anio}...`);

    const datos = await construirDatosResumenAnio(anio);
    const pdfBuffer = await generarPdfResumenAnioBuffer({
      anio,
      introTexto: INTRO_TEXTO(anio),
      outroTexto: OUTRO_TEXTO,
      ...datos
    });

    const nombreArchivo = `ResumenDelAnio_${anio}_${new Date().toISOString().split('T')[0]}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Error generando Resumen del Año:', error);
    res.status(500).json({ error: 'Error generando Resumen del Año', details: error.message });
  }
});

export default router;
