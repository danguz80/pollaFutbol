import express from 'express';
import { pool } from '../db/pool.js';
import { verifyToken } from '../middleware/verifyToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { generarPdfResumenAnioBuffer } from '../utils/pdfResumenAnio.js';

const router = express.Router();

// Las 4 competencias "de jornadas" que tienen tablas de partidos/pronósticos
// propias. Copa Gino Pérez queda afuera (igual que en Ranking Unificado
// Histórico) y el Cuadro Final del Torneo Nacional no es una "competencia
// de jornadas" en este sentido, así que no se repite acá (ya aparece en el
// ranking acumulado del Torneo Nacional, que lo incluye).
const COMPETENCIAS = [
  {
    nombre: 'Torneo Nacional',
    activo: 'activo_torneo_nacional',
    tPron: 'pronosticos',
    tPartidos: 'partidos',
    tJornadas: 'jornadas'
  },
  {
    nombre: 'Copa Libertadores',
    activo: 'activo_libertadores',
    tPron: 'libertadores_pronosticos',
    tPartidos: 'libertadores_partidos',
    tJornadas: 'libertadores_jornadas'
  },
  {
    nombre: 'Copa Sudamericana',
    activo: 'activo_sudamericana',
    tPron: 'sudamericana_pronosticos',
    tPartidos: 'sudamericana_partidos',
    tJornadas: 'sudamericana_jornadas'
  },
  {
    nombre: 'Mundial de Fútbol',
    activo: 'activo_mundial',
    tPron: 'mundial_pronosticos',
    tPartidos: 'mundial_partidos',
    tJornadas: 'mundial_jornadas'
  }
];

// "Ganador de jornada" se define igual que lo hace cada competencia para
// guardar sus propios *_ganadores_jornada: solo puntos de partidos de esa
// jornada (sin bonus de clasificación/campeón, que se suman aparte al
// acumulado). Se calcula en vivo acá (no se lee de las tablas *_ganadores_*)
// para no depender de que el admin haya presionado "Calcular Ganadores" en
// cada jornada de cada competencia antes de generar este PDF.
async function topPorJornada(tPron, tPartidos, tJornadas) {
  const result = await pool.query(`
    SELECT jornada_numero, usuario_id, nombre, puntos_jornada, posicion
    FROM (
      SELECT
        j.numero AS jornada_numero,
        u.id AS usuario_id,
        u.nombre AS nombre,
        SUM(pr.puntos) AS puntos_jornada,
        -- Solo por puntos: si el ORDER BY de RANK() incluyera u.nombre como
        -- desempate, cada fila quedaría con una posición distinta aunque
        -- tengan los mismos puntos y nunca se detectaría un empate real.
        RANK() OVER (PARTITION BY j.numero ORDER BY SUM(pr.puntos) DESC) AS posicion
      FROM ${tPron} pr
      JOIN ${tPartidos} pa ON pr.partido_id = pa.id
      JOIN ${tJornadas} j ON pa.jornada_id = j.id
      JOIN usuarios u ON pr.usuario_id = u.id
      WHERE u.rol != 'admin'
      GROUP BY j.numero, u.id, u.nombre
    ) sub
    ORDER BY jornada_numero, posicion, nombre
  `);
  return result.rows.map(r => ({
    jornada_numero: r.jornada_numero,
    usuario_id: r.usuario_id,
    nombre: r.nombre,
    puntos_jornada: Number(r.puntos_jornada) || 0,
    posicion: Number(r.posicion)
  }));
}

// Ranking acumulado final de una competencia: misma fórmula, subquery por
// subquery, que ya usa /api/ranking-unificado/actual para esa competencia
// (evita recalcular con otra lógica y volver a introducir el doble conteo
// que ya se corrigió ahí para Libertadores).
async function rankingAcumuladoNacional() {
  // activo_torneo_nacional=true O con puntos reales registrados: un usuario
  // que ya fue desactivado (limpieza de admin tras pagar los premios) no
  // debe desaparecer del resumen de UN año en el que sí jugó y ganó algo.
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre,
      COALESCE(nacional.total, 0) + COALESCE(tp.total, 0) as puntos
    FROM usuarios u
    LEFT JOIN (
      SELECT p.usuario_id, SUM(p.puntos) as total FROM pronosticos p GROUP BY p.usuario_id
    ) nacional ON nacional.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(puntos) as total FROM tabla_posiciones_puntos GROUP BY usuario_id
    ) tp ON tp.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (u.activo_torneo_nacional = true OR nacional.total IS NOT NULL OR tp.total IS NOT NULL)
    ORDER BY puntos DESC, u.nombre ASC
  `);
  return r.rows;
}

async function rankingAcumuladoLibertadores() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, COALESCE(libertadores.total, 0) as puntos
    FROM usuarios u
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT lp.usuario_id, SUM(lp.puntos) as total
        FROM libertadores_pronosticos lp
        GROUP BY lp.usuario_id
        UNION ALL
        SELECT lpc.usuario_id, SUM(lpc.puntos) as total
        FROM libertadores_puntos_clasificacion lpc
        WHERE lpc.fase_clasificado NOT IN ('CAMPEON', 'SUBCAMPEON')
        GROUP BY lpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos_campeon, 0) + COALESCE(puntos_subcampeon, 0) as total
        FROM libertadores_predicciones_campeon
      ) sub
      GROUP BY usuario_id
    ) libertadores ON libertadores.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (u.activo_libertadores = true OR libertadores.total IS NOT NULL)
    ORDER BY puntos DESC, u.nombre ASC
  `);
  return r.rows;
}

async function rankingAcumuladoSudamericana() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, COALESCE(sudamericana.total, 0) as puntos
    FROM usuarios u
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT sp.usuario_id, SUM(sp.puntos) as total
        FROM sudamericana_pronosticos sp
        GROUP BY sp.usuario_id
        UNION ALL
        SELECT spc.usuario_id, SUM(spc.puntos) as total
        FROM sudamericana_puntos_clasificacion spc
        GROUP BY spc.usuario_id
      ) sub
      GROUP BY usuario_id
    ) sudamericana ON sudamericana.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (u.activo_sudamericana = true OR sudamericana.total IS NOT NULL)
    ORDER BY puntos DESC, u.nombre ASC
  `);
  return r.rows;
}

async function rankingAcumuladoMundial() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, COALESCE(mundial.total, 0) as puntos
    FROM usuarios u
    LEFT JOIN (
      SELECT usuario_id, SUM(total) as total FROM (
        SELECT mp.usuario_id, SUM(mp.puntos) as total
        FROM mundial_pronosticos mp
        GROUP BY mp.usuario_id
        UNION ALL
        SELECT mpc.usuario_id, SUM(mpc.puntos) as total
        FROM mundial_puntos_clasificacion mpc
        GROUP BY mpc.usuario_id
        UNION ALL
        SELECT usuario_id, COALESCE(puntos, 0) as total
        FROM mundial_predicciones_campeon
      ) sub
      GROUP BY usuario_id
    ) mundial ON mundial.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (u.activo_mundial = true OR mundial.total IS NOT NULL)
    ORDER BY puntos DESC, u.nombre ASC
  `);
  return r.rows;
}

// Ganador(es) de "Fase de Grupos" del Mundial: premio aparte del acumulado
// final, igual fórmula que usa POST /api/mundial-calcular/ganador-fase-grupos
// (suma de jornadas 1-3 + puntos de clasificación 16VOS), pero calculado en
// vivo acá -- no depende de que el admin haya presionado ese botón (y
// tampoco de mundial_ganadores_fase_grupos, que solo guarda una foto fija
// del momento en que se calculó).
async function faseGruposMundial() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre,
      COALESCE(partidos.total, 0) + COALESCE(clasificacion.total, 0) as puntos
    FROM usuarios u
    LEFT JOIN (
      SELECT mp.usuario_id, SUM(mp.puntos) as total
      FROM mundial_pronosticos mp
      INNER JOIN mundial_jornadas mj ON mp.jornada_id = mj.id
      WHERE mj.numero IN (1, 2, 3)
      GROUP BY mp.usuario_id
    ) partidos ON partidos.usuario_id = u.id
    LEFT JOIN (
      SELECT usuario_id, SUM(puntos) as total
      FROM mundial_puntos_clasificacion
      WHERE fase LIKE '16VOS_%'
      GROUP BY usuario_id
    ) clasificacion ON clasificacion.usuario_id = u.id
    WHERE u.rol != 'admin'
      AND (partidos.total IS NOT NULL OR clasificacion.total IS NOT NULL)
    ORDER BY puntos DESC, u.nombre ASC
  `);
  return r.rows;
}

const RANKING_ACUMULADO_POR_COMPETENCIA = {
  'Torneo Nacional': rankingAcumuladoNacional,
  'Copa Libertadores': rankingAcumuladoLibertadores,
  'Copa Sudamericana': rankingAcumuladoSudamericana,
  'Mundial de Fútbol': rankingAcumuladoMundial
};

function asignarPosiciones(filas) {
  // Empates comparten posición (igual que "los invitados" en el resto del
  // sistema: ganadores_jornada/acumulado permiten más de un "1er lugar").
  let posicion = 0;
  let anterior = null;
  return filas.map((f, idx) => {
    if (anterior === null || f.puntos !== anterior) {
      posicion = idx + 1;
    }
    anterior = f.puntos;
    return { posicion, nombre: f.nombre, puntos: Number(f.puntos) || 0 };
  });
}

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

// Tabla de montos entregados: une los mismos 8 orígenes de ganadores que ya
// usa GET /api/tesoreria/premios (acumulado_1/2/3 por ranking de puntaje
// para Torneo Nacional/Libertadores/Sudamericana, y por columna `posicion`
// para Mundial, que sí la guarda), filtrando a lo efectivamente entregado
// (entregado = true). El tipo tiene que coincidir carácter a carácter con
// el que usa tesoreria.js al grabar tesoreria_premios_entregados
// ('acumulado_1'/'acumulado_2'/'acumulado_3', no 'acumulado' a secas) o el
// JOIN no encuentra nada y los montos de acumulado quedan invisibles.
async function obtenerTesoreria() {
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

  const nombreTorneo = {
    torneo_nacional: 'Torneo Nacional',
    libertadores: 'Copa Libertadores',
    sudamericana: 'Copa Sudamericana',
    mundial: 'Mundial de Fútbol'
  };

  // Una fila por usuario+torneo (se arma el detalle de jornadas/acumulados
  // de ESE torneo), pero el total general es por usuario, sumando TODOS
  // sus torneos -- se calcula en una segunda pasada.
  const porUsuarioTorneo = {};
  const totalPorUsuario = {};
  result.rows.forEach(row => {
    const key = `${row.usuario_nombre}|${row.torneo}`;
    if (!porUsuarioTorneo[key]) {
      porUsuarioTorneo[key] = { usuario: row.usuario_nombre, torneo: row.torneo, jornadas: [], acumulados: [], total: 0 };
    }
    const monto = Number(row.monto) || 0;
    porUsuarioTorneo[key].total += monto;
    totalPorUsuario[row.usuario_nombre] = (totalPorUsuario[row.usuario_nombre] || 0) + monto;
    const texto = `${row.referencia}: $${monto.toLocaleString('es-CL')}`;
    if (row.tipo === 'jornada') porUsuarioTorneo[key].jornadas.push(texto);
    else porUsuarioTorneo[key].acumulados.push(texto);
  });

  // El total de cada fila (usuario+competencia) va en su propia columna
  // "Total"; el total general del usuario (suma de todos sus "Total") se
  // agrega como una fila aparte al cierre de su grupo, no repetido en cada
  // fila de competencia.
  const filas = Object.values(porUsuarioTorneo).map(v => ({
    usuario: v.usuario,
    competencia: nombreTorneo[v.torneo] || v.torneo,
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

  // Intercala, al cierre de cada grupo de usuario, una fila-resumen con el
  // Total General de ese jugador (suma de todas sus competencias).
  const filasConTotal = [];
  let i = 0;
  while (i < filas.length) {
    const usuario = filas[i].usuario;
    while (i < filas.length && filas[i].usuario === usuario) {
      filasConTotal.push({ tipo: 'detalle', ...filas[i] });
      i++;
    }
    filasConTotal.push({ tipo: 'totalGeneral', usuario, montoTotalGeneral: totalPorUsuario[usuario] });
  }

  return filasConTotal;
}

async function construirDatosResumenAnio(anio) {
  const competenciasPdf = [];
  const jornadaWinnersPorCompetencia = {}; // nombre -> Set(nombre jugador)
  const acumuladoPorCompetencia = {}; // nombre -> filas con posicion
  const faseGruposGanadores = new Set(); // ganador(es) de Fase de Grupos (Mundial)

  for (const comp of COMPETENCIAS) {
    const top = await topPorJornada(comp.tPron, comp.tPartidos, comp.tJornadas);

    const porJornada = {};
    top.forEach(f => {
      if (!porJornada[f.jornada_numero]) porJornada[f.jornada_numero] = [];
      porJornada[f.jornada_numero].push(f);
    });

    const topPorJornadaArr = Object.keys(porJornada)
      .map(Number)
      .sort((a, b) => a - b)
      .map(jornada => ({
        jornada,
        filas: porJornada[jornada]
          .filter(f => f.posicion <= 3)
          .map(f => ({ posicion: f.posicion, nombre: f.nombre, puntos: f.puntos_jornada }))
      }));

    const ganadoresPorJornadaArr = topPorJornadaArr
      .map(j => ({ jornada: j.jornada, nombres: j.filas.filter(f => f.posicion === 1).map(f => f.nombre) }))
      .filter(j => j.nombres.length > 0);

    const ganadoresSet = new Set();
    const conteoJornadasGanadas = {};
    ganadoresPorJornadaArr.forEach(j => {
      j.nombres.forEach(nombre => {
        ganadoresSet.add(nombre);
        conteoJornadasGanadas[nombre] = (conteoJornadasGanadas[nombre] || 0) + 1;
      });
    });
    jornadaWinnersPorCompetencia[comp.nombre] = ganadoresSet;

    const totalJornadasGanadas = Object.entries(conteoJornadasGanadas)
      .map(([nombre, total]) => ({ nombre, total }))
      .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));

    const acumuladoRaw = await RANKING_ACUMULADO_POR_COMPETENCIA[comp.nombre]();
    const rankingAcumulado = asignarPosiciones(acumuladoRaw);
    acumuladoPorCompetencia[comp.nombre] = rankingAcumulado;

    const competenciaPdf = {
      nombre: comp.nombre,
      topPorJornada: topPorJornadaArr,
      ganadoresPorJornada: ganadoresPorJornadaArr,
      totalJornadasGanadas,
      rankingAcumulado
    };

    // "Fase de Grupos" del Mundial es un premio aparte del acumulado final
    // (jornadas 1-3 + clasificación 16vos): cuenta como título propio, no
    // solo como un monto entregado en la tabla de tesorería.
    if (comp.nombre === 'Mundial de Fútbol') {
      const faseGruposRaw = await faseGruposMundial();
      const faseGruposRanking = asignarPosiciones(faseGruposRaw);
      competenciaPdf.faseGrupos = faseGruposRanking.filter(f => f.posicion <= 3);
      faseGruposRanking.filter(f => f.posicion === 1).forEach(f => faseGruposGanadores.add(f.nombre));
    }

    competenciasPdf.push(competenciaPdf);
  }

  // ---- Ranking de la Vergüenza extendido ----
  const usuariosActivosResult = await pool.query(`
    SELECT nombre FROM usuarios
    WHERE rol != 'admin'
      AND (activo_torneo_nacional = true OR activo_libertadores = true
        OR activo_sudamericana = true OR activo_mundial = true)
  `);

  const conTitulo = new Set();
  Object.values(jornadaWinnersPorCompetencia).forEach(set => set.forEach(n => conTitulo.add(n)));
  Object.values(acumuladoPorCompetencia).forEach(filas => {
    filas.filter(f => f.posicion === 1).forEach(f => conTitulo.add(f.nombre));
  });
  faseGruposGanadores.forEach(n => conTitulo.add(n));

  const sinTitulo = usuariosActivosResult.rows
    .filter(u => !conTitulo.has(u.nombre))
    .map(u => ({ nombre: u.nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const ultimosLugares = [];
  Object.entries(acumuladoPorCompetencia).forEach(([competencia, filas]) => {
    if (filas.length === 0) return;
    const maxPos = Math.max(...filas.map(f => f.posicion));
    filas.filter(f => f.posicion === maxPos).forEach(f => {
      ultimosLugares.push({ competencia, nombre: f.nombre, puntos: f.puntos });
    });
  });

  const [unificadoActual, unificadoHistorico, tesoreria] = await Promise.all([
    obtenerUnificadoActual(),
    obtenerUnificadoHistorico(),
    obtenerTesoreria()
  ]);

  return {
    anio,
    competencias: competenciasPdf,
    vergonzosa: { sinTitulo, ultimosLugares },
    unificadoActual,
    unificadoHistorico,
    tesoreria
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
