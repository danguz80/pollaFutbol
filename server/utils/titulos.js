import { pool } from '../db/pool.js';

// Cálculo de "títulos" (jornadas ganadas, acumulado final, Fase de Grupos
// del Mundial) compartido entre el PDF "Resumen del Año" (resumenAnio.js) y
// el Ranking de la Vergüenza en vivo (rankingUnificado.js), para que ambos
// usen siempre la misma definición de "quién ganó qué" y nunca queden
// desincronizados entre sí.

// Las 4 competencias "de jornadas" que tienen tablas de partidos/pronósticos
// propias. Copa Gino Pérez queda siempre afuera de este cálculo (no es una
// "competencia de jornadas" en este sentido) y el Cuadro Final del Torneo
// Nacional no se repite acá (ya aparece en el ranking acumulado del Torneo
// Nacional, que lo incluye).
export const COMPETENCIAS = [
  {
    nombre: 'Torneo Nacional',
    activo: 'activo_torneo_nacional',
    torneoKey: 'torneo_nacional',
    tPron: 'pronosticos',
    tPartidos: 'partidos',
    tJornadas: 'jornadas'
  },
  {
    nombre: 'Copa Libertadores',
    activo: 'activo_libertadores',
    torneoKey: 'libertadores',
    tPron: 'libertadores_pronosticos',
    tPartidos: 'libertadores_partidos',
    tJornadas: 'libertadores_jornadas'
  },
  {
    nombre: 'Copa Sudamericana',
    activo: 'activo_sudamericana',
    torneoKey: 'sudamericana',
    tPron: 'sudamericana_pronosticos',
    tPartidos: 'sudamericana_partidos',
    tJornadas: 'sudamericana_jornadas'
  },
  {
    nombre: 'Mundial de Fútbol',
    activo: 'activo_mundial',
    torneoKey: 'mundial',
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
// cada jornada de cada competencia.
export async function topPorJornada(tPron, tPartidos, tJornadas) {
  const result = await pool.query(`
    SELECT jornada_numero, usuario_id, nombre, foto_perfil, puntos_jornada, posicion
    FROM (
      SELECT
        j.numero AS jornada_numero,
        u.id AS usuario_id,
        u.nombre AS nombre,
        u.foto_perfil AS foto_perfil,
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
      GROUP BY j.numero, u.id, u.nombre, u.foto_perfil
    ) sub
    ORDER BY jornada_numero, posicion, nombre
  `);
  return result.rows.map(r => ({
    jornada_numero: r.jornada_numero,
    usuario_id: r.usuario_id,
    nombre: r.nombre,
    foto_perfil: r.foto_perfil,
    puntos_jornada: Number(r.puntos_jornada) || 0,
    posicion: Number(r.posicion)
  }));
}

// Ranking acumulado final de una competencia: misma fórmula, subquery por
// subquery, que ya usa /api/ranking-unificado/actual para esa competencia
// (evita recalcular con otra lógica y volver a introducir el doble conteo
// que ya se corrigió ahí para Libertadores).
// activo_<competencia>=true O con puntos reales registrados: un usuario que
// ya fue desactivado (limpieza de admin tras pagar los premios) no debe
// desaparecer del resumen de un año en el que sí jugó y ganó algo.
export async function rankingAcumuladoNacional() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, u.foto_perfil,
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

export async function rankingAcumuladoLibertadores() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, u.foto_perfil, COALESCE(libertadores.total, 0) as puntos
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

export async function rankingAcumuladoSudamericana() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, u.foto_perfil, COALESCE(sudamericana.total, 0) as puntos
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

export async function rankingAcumuladoMundial() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, u.foto_perfil, COALESCE(mundial.total, 0) as puntos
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
export async function faseGruposMundial() {
  const r = await pool.query(`
    SELECT u.id as usuario_id, u.nombre, u.foto_perfil,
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

export const RANKING_ACUMULADO_POR_COMPETENCIA = {
  'Torneo Nacional': rankingAcumuladoNacional,
  'Copa Libertadores': rankingAcumuladoLibertadores,
  'Copa Sudamericana': rankingAcumuladoSudamericana,
  'Mundial de Fútbol': rankingAcumuladoMundial
};

export function asignarPosiciones(filas) {
  // Empates comparten posición (igual que "los invitados" en el resto del
  // sistema: ganadores_jornada/acumulado permiten más de un "1er lugar").
  let posicion = 0;
  let anterior = null;
  return filas.map((f, idx) => {
    if (anterior === null || f.puntos !== anterior) {
      posicion = idx + 1;
    }
    anterior = f.puntos;
    return { ...f, posicion, puntos: Number(f.puntos) || 0 };
  });
}

// Corre el cálculo de jornadas ganadas + acumulado final (+ Fase de Grupos
// para el Mundial) de las 4 competencias una sola vez. La usan tanto el PDF
// como calcularVergonzosa() más abajo.
export async function calcularTitulosPorCompetencia() {
  const competencias = [];
  const jornadaWinnersPorCompetencia = {}; // nombre competencia -> Set<usuario_id>
  const acumuladoPorCompetencia = {}; // nombre competencia -> filas con posicion
  const titulosFaseGruposIds = new Set(); // usuario_id de ganador(es) de Fase de Grupos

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
          .map(f => ({ posicion: f.posicion, usuario_id: f.usuario_id, nombre: f.nombre, puntos: f.puntos_jornada }))
      }));

    const ganadoresPorJornadaArr = topPorJornadaArr
      .map(j => ({
        jornada: j.jornada,
        ganadores: j.filas.filter(f => f.posicion === 1).map(f => ({ usuario_id: f.usuario_id, nombre: f.nombre }))
      }))
      .filter(j => j.ganadores.length > 0);

    const ganadoresIds = new Set();
    const conteoJornadasGanadas = {}; // usuario_id -> { nombre, total }
    ganadoresPorJornadaArr.forEach(j => {
      j.ganadores.forEach(g => {
        ganadoresIds.add(g.usuario_id);
        if (!conteoJornadasGanadas[g.usuario_id]) {
          conteoJornadasGanadas[g.usuario_id] = { nombre: g.nombre, total: 0 };
        }
        conteoJornadasGanadas[g.usuario_id].total += 1;
      });
    });
    jornadaWinnersPorCompetencia[comp.nombre] = ganadoresIds;

    const totalJornadasGanadas = Object.values(conteoJornadasGanadas)
      .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));

    const acumuladoRaw = await RANKING_ACUMULADO_POR_COMPETENCIA[comp.nombre]();
    const rankingAcumulado = asignarPosiciones(acumuladoRaw);
    acumuladoPorCompetencia[comp.nombre] = rankingAcumulado;

    const competenciaInfo = {
      nombre: comp.nombre,
      topPorJornada: topPorJornadaArr,
      ganadoresPorJornada: ganadoresPorJornadaArr.map(j => ({ jornada: j.jornada, nombres: j.ganadores.map(g => g.nombre) })),
      totalJornadasGanadas,
      rankingAcumulado
    };

    // "Fase de Grupos" del Mundial es un premio aparte del acumulado final
    // (jornadas 1-3 + clasificación 16vos): cuenta como título propio, no
    // solo como un monto entregado en la tabla de tesorería.
    if (comp.nombre === 'Mundial de Fútbol') {
      const faseGruposRaw = await faseGruposMundial();
      const faseGruposRanking = asignarPosiciones(faseGruposRaw);
      competenciaInfo.faseGrupos = faseGruposRanking.filter(f => f.posicion <= 3);
      faseGruposRanking.filter(f => f.posicion === 1).forEach(f => titulosFaseGruposIds.add(f.usuario_id));
    }

    competencias.push(competenciaInfo);
  }

  return { competencias, jornadaWinnersPorCompetencia, acumuladoPorCompetencia, titulosFaseGruposIds };
}

// Ranking de la Vergüenza: jugadores activos (en alguna de las 4
// competencias "de jornadas"; Copa Gino Pérez queda siempre afuera de este
// cálculo) sin ningún título -- ni jornada, ni acumulado final en el 1er
// lugar, ni Fase de Grupos del Mundial -- más el último lugar del acumulado
// final de cada competencia (sea o no que ese jugador tenga algún título en
// otra competencia: el último lugar es vergonzoso por sí mismo).
// `titulosPrecalculados`, si se pasa, evita repetir las consultas de
// calcularTitulosPorCompetencia() cuando el caller ya las corrió (el PDF).
export async function calcularVergonzosa(titulosPrecalculados) {
  const { acumuladoPorCompetencia, jornadaWinnersPorCompetencia, titulosFaseGruposIds } =
    titulosPrecalculados || await calcularTitulosPorCompetencia();

  const usuariosActivosResult = await pool.query(`
    SELECT id, nombre, foto_perfil FROM usuarios
    WHERE rol != 'admin'
      AND (activo_torneo_nacional = true OR activo_libertadores = true
        OR activo_sudamericana = true OR activo_mundial = true)
  `);

  const conTituloIds = new Set();
  Object.values(jornadaWinnersPorCompetencia).forEach(set => set.forEach(id => conTituloIds.add(id)));
  Object.values(acumuladoPorCompetencia).forEach(filas => {
    filas.filter(f => f.posicion === 1).forEach(f => conTituloIds.add(f.usuario_id));
  });
  titulosFaseGruposIds.forEach(id => conTituloIds.add(id));

  const sinTitulo = usuariosActivosResult.rows
    .filter(u => !conTituloIds.has(u.id))
    .map(u => ({ id: u.id, nombre: u.nombre, foto_perfil: u.foto_perfil }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const ultimosLugares = [];
  Object.entries(acumuladoPorCompetencia).forEach(([competencia, filas]) => {
    if (filas.length === 0) return;
    const maxPos = Math.max(...filas.map(f => f.posicion));
    filas.filter(f => f.posicion === maxPos).forEach(f => {
      ultimosLugares.push({
        competencia,
        id: f.usuario_id,
        nombre: f.nombre,
        foto_perfil: f.foto_perfil ?? null,
        puntos: f.puntos
      });
    });
  });

  return { sinTitulo, ultimosLugares };
}
