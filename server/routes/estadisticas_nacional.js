import express from 'express';
import { pool } from '../db/pool.js';
import { verifyToken } from '../middleware/verifyToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';

const router = express.Router();

// Tabla de posiciones REAL (todos los partidos ya jugados), aplicando los
// mismos desempates manuales que /tabla-posiciones. Factorizada acá para
// reutilizarla desde el cálculo de aciertos de posición (POST
// /calcular-aciertos-posicion) sin duplicar esta consulta.
async function calcularTablaReal() {
  const query = `
    WITH equipos_locales AS (
      SELECT
        nombre_local as equipo,
        COUNT(*) as partidos_local,
        SUM(CASE WHEN goles_local > goles_visita THEN 1 ELSE 0 END) as ganados_local,
        SUM(CASE WHEN goles_local = goles_visita THEN 1 ELSE 0 END) as empatados_local,
        SUM(CASE WHEN goles_local < goles_visita THEN 1 ELSE 0 END) as perdidos_local,
        COALESCE(SUM(goles_local), 0) as gf_local,
        COALESCE(SUM(goles_visita), 0) as gc_local
      FROM partidos
      WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
      GROUP BY nombre_local
    ),
    equipos_visitas AS (
      SELECT
        nombre_visita as equipo,
        COUNT(*) as partidos_visita,
        SUM(CASE WHEN goles_visita > goles_local THEN 1 ELSE 0 END) as ganados_visita,
        SUM(CASE WHEN goles_visita = goles_local THEN 1 ELSE 0 END) as empatados_visita,
        SUM(CASE WHEN goles_visita < goles_local THEN 1 ELSE 0 END) as perdidos_visita,
        COALESCE(SUM(goles_visita), 0) as gf_visita,
        COALESCE(SUM(goles_local), 0) as gc_visita
      FROM partidos
      WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
      GROUP BY nombre_visita
    ),
    todos_equipos AS (
      SELECT DISTINCT nombre_local as equipo FROM partidos
      UNION
      SELECT DISTINCT nombre_visita as equipo FROM partidos
    )
    SELECT
      te.equipo,
      COALESCE(el.partidos_local, 0) + COALESCE(ev.partidos_visita, 0) as partidos_jugados,
      COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0) as ganados,
      COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0) as empatados,
      COALESCE(el.perdidos_local, 0) + COALESCE(ev.perdidos_visita, 0) as perdidos,
      COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) as goles_favor,
      COALESCE(el.gc_local, 0) + COALESCE(ev.gc_visita, 0) as goles_contra,
      (COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0)) * 3 +
      (COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0)) as puntos,
      (COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) - COALESCE(el.gc_local, 0) - COALESCE(ev.gc_visita, 0)) as diferencia_goles
    FROM todos_equipos te
    LEFT JOIN equipos_locales el ON te.equipo = el.equipo
    LEFT JOIN equipos_visitas ev ON te.equipo = ev.equipo
  `;

  const result = await pool.query(query);

  const temporada = new Date().getFullYear();
  const desempatesResult = await pool.query(
    `SELECT equipos, orden FROM desempates_torneo_nacional
     WHERE temporada = $1
     ORDER BY aplicado_en DESC`,
    [temporada]
  );

  if (desempatesResult.rows.length > 0) {
    for (const desempate of desempatesResult.rows) {
      if (!desempate.orden) continue;

      const equiposDesempate = desempate.equipos.split(',').map(e => e.trim());
      const ordenFinal = desempate.orden.split(',').map(e => e.trim());

      const indices = [];
      for (const equipo of equiposDesempate) {
        const idx = result.rows.findIndex(r => r.equipo === equipo);
        if (idx !== -1) indices.push(idx);
      }

      if (indices.length > 0) {
        const equiposEmpatadosData = indices.map(i => result.rows[i]);
        const equiposOrdenados = ordenFinal
          .map(nombreEquipo => equiposEmpatadosData.find(e => e.equipo === nombreEquipo))
          .filter(e => e !== undefined);

        indices.sort((a, b) => a - b);
        equiposOrdenados.forEach((equipoData, i) => {
          result.rows[indices[i]] = equipoData;
        });
      }
    }
  }

  result.rows.sort((a, b) => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;

    const difA = a.goles_favor - a.goles_contra;
    const difB = b.goles_favor - b.goles_contra;
    if (difB !== difA) return difB - difA;

    if (b.ganados !== a.ganados) return b.ganados - a.ganados;
    if (b.goles_favor !== a.goles_favor) return b.goles_favor - a.goles_favor;

    return a.equipo.localeCompare(b.equipo);
  });

  return result.rows;
}

// Tabla de posiciones VIRTUAL de un usuario (según sus propios pronósticos de
// partidos ya jugados), con los mismos 4 criterios automáticos de desempate
// que la tabla real (sin los manuales, que son específicos del torneo real).
async function calcularTablaVirtualUsuario(usuarioId) {
  const query = `
    WITH mis_pronosticos AS (
      SELECT
        pa.nombre_local,
        pa.nombre_visita,
        p.goles_local,
        p.goles_visita
      FROM pronosticos p
      JOIN partidos pa ON p.partido_id = pa.id
      WHERE p.usuario_id = $1
        AND p.goles_local IS NOT NULL
        AND p.goles_visita IS NOT NULL
        AND pa.goles_local IS NOT NULL
        AND pa.goles_visita IS NOT NULL
    ),
    equipos_locales AS (
      SELECT
        nombre_local as equipo,
        COUNT(*) as partidos_local,
        SUM(CASE WHEN goles_local > goles_visita THEN 1 ELSE 0 END) as ganados_local,
        SUM(CASE WHEN goles_local = goles_visita THEN 1 ELSE 0 END) as empatados_local,
        SUM(CASE WHEN goles_local < goles_visita THEN 1 ELSE 0 END) as perdidos_local,
        COALESCE(SUM(goles_local), 0) as gf_local,
        COALESCE(SUM(goles_visita), 0) as gc_local
      FROM mis_pronosticos
      GROUP BY nombre_local
    ),
    equipos_visitas AS (
      SELECT
        nombre_visita as equipo,
        COUNT(*) as partidos_visita,
        SUM(CASE WHEN goles_visita > goles_local THEN 1 ELSE 0 END) as ganados_visita,
        SUM(CASE WHEN goles_visita = goles_local THEN 1 ELSE 0 END) as empatados_visita,
        SUM(CASE WHEN goles_visita < goles_local THEN 1 ELSE 0 END) as perdidos_visita,
        COALESCE(SUM(goles_visita), 0) as gf_visita,
        COALESCE(SUM(goles_local), 0) as gc_visita
      FROM mis_pronosticos
      GROUP BY nombre_visita
    ),
    todos_equipos AS (
      SELECT DISTINCT nombre_local as equipo FROM mis_pronosticos
      UNION
      SELECT DISTINCT nombre_visita as equipo FROM mis_pronosticos
    )
    SELECT
      te.equipo,
      COALESCE(el.partidos_local, 0) + COALESCE(ev.partidos_visita, 0) as partidos_jugados,
      COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0) as ganados,
      COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0) as empatados,
      COALESCE(el.perdidos_local, 0) + COALESCE(ev.perdidos_visita, 0) as perdidos,
      COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) as goles_favor,
      COALESCE(el.gc_local, 0) + COALESCE(ev.gc_visita, 0) as goles_contra,
      (COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0)) * 3 +
      (COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0)) as puntos
    FROM todos_equipos te
    LEFT JOIN equipos_locales el ON te.equipo = el.equipo
    LEFT JOIN equipos_visitas ev ON te.equipo = ev.equipo
  `;

  const result = await pool.query(query, [usuarioId]);

  result.rows.sort((a, b) => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;

    const difA = a.goles_favor - a.goles_contra;
    const difB = b.goles_favor - b.goles_contra;
    if (difB !== difA) return difB - difA;

    if (b.ganados !== a.ganados) return b.ganados - a.ganados;
    if (b.goles_favor !== a.goles_favor) return b.goles_favor - a.goles_favor;

    return a.equipo.localeCompare(b.equipo);
  });

  return result.rows;
}

// GET: Obtener tabla de posiciones
router.get('/tabla-posiciones', async (req, res) => {
  try {
    // Consulta para calcular estadísticas de cada equipo
    const query = `
      WITH equipos_locales AS (
        SELECT 
          nombre_local as equipo,
          COUNT(*) as partidos_local,
          SUM(CASE WHEN goles_local > goles_visita THEN 1 ELSE 0 END) as ganados_local,
          SUM(CASE WHEN goles_local = goles_visita THEN 1 ELSE 0 END) as empatados_local,
          SUM(CASE WHEN goles_local < goles_visita THEN 1 ELSE 0 END) as perdidos_local,
          COALESCE(SUM(goles_local), 0) as gf_local,
          COALESCE(SUM(goles_visita), 0) as gc_local
        FROM partidos
        WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
        GROUP BY nombre_local
      ),
      equipos_visitas AS (
        SELECT 
          nombre_visita as equipo,
          COUNT(*) as partidos_visita,
          SUM(CASE WHEN goles_visita > goles_local THEN 1 ELSE 0 END) as ganados_visita,
          SUM(CASE WHEN goles_visita = goles_local THEN 1 ELSE 0 END) as empatados_visita,
          SUM(CASE WHEN goles_visita < goles_local THEN 1 ELSE 0 END) as perdidos_visita,
          COALESCE(SUM(goles_visita), 0) as gf_visita,
          COALESCE(SUM(goles_local), 0) as gc_visita
        FROM partidos
        WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
        GROUP BY nombre_visita
      ),
      todos_equipos AS (
        SELECT DISTINCT nombre_local as equipo FROM partidos
        UNION
        SELECT DISTINCT nombre_visita as equipo FROM partidos
      )
      SELECT 
        te.equipo,
        COALESCE(el.partidos_local, 0) + COALESCE(ev.partidos_visita, 0) as partidos_jugados,
        COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0) as ganados,
        COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0) as empatados,
        COALESCE(el.perdidos_local, 0) + COALESCE(ev.perdidos_visita, 0) as perdidos,
        COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) as goles_favor,
        COALESCE(el.gc_local, 0) + COALESCE(ev.gc_visita, 0) as goles_contra,
        (COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0)) * 3 + 
        (COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0)) as puntos,
        (COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) - COALESCE(el.gc_local, 0) - COALESCE(ev.gc_visita, 0)) as diferencia_goles
      FROM todos_equipos te
      LEFT JOIN equipos_locales el ON te.equipo = el.equipo
      LEFT JOIN equipos_visitas ev ON te.equipo = ev.equipo
      ORDER BY 
        puntos DESC,                    -- 1) Mayor cantidad de puntos
        diferencia_goles DESC,          -- 2) Mayor diferencia de goles
        ganados DESC,                   -- 3) Mayor cantidad de partidos ganados
        goles_favor DESC,               -- 4) Mayor cantidad de goles marcados
        equipo ASC                      -- Alfabético como último recurso
    `;

    const result = await pool.query(query);

    // Obtener desempates aplicados para la temporada actual
    const temporada = new Date().getFullYear();
    const desempatesResult = await pool.query(
      `SELECT equipos, orden FROM desempates_torneo_nacional 
       WHERE temporada = $1 
       ORDER BY aplicado_en DESC`,
      [temporada]
    );

    // Aplicar desempates manuales si existen
    if (desempatesResult.rows.length > 0) {
      for (const desempate of desempatesResult.rows) {
        // Verificar que el desempate tenga orden definido
        if (!desempate.orden) continue;
        
        const equiposDesempate = desempate.equipos.split(',').map(e => e.trim());
        const ordenFinal = desempate.orden.split(',').map(e => e.trim());
        
        // Encontrar índices de los equipos empatados en la tabla
        const indices = [];
        for (const equipo of equiposDesempate) {
          const idx = result.rows.findIndex(r => r.equipo === equipo);
          if (idx !== -1) indices.push(idx);
        }
        
        if (indices.length > 0) {
          // Extraer equipos empatados
          const equiposEmpatadosData = indices.map(i => result.rows[i]);
          
          // Reordenar según el orden definido por el admin
          const equiposOrdenados = ordenFinal
            .map(nombreEquipo => equiposEmpatadosData.find(e => e.equipo === nombreEquipo))
            .filter(e => e !== undefined);
          
          // Reemplazar en la tabla con el nuevo orden
          indices.sort((a, b) => a - b);
          equiposOrdenados.forEach((equipoData, i) => {
            result.rows[indices[i]] = equipoData;
          });
        }
      }
    }

    // Ordenar la tabla final según los criterios de desempate
    result.rows.sort((a, b) => {
      // 1) Mayor cantidad de puntos
      if (b.puntos !== a.puntos) return b.puntos - a.puntos;
      
      // 2) Mayor diferencia de goles
      const difA = a.goles_favor - a.goles_contra;
      const difB = b.goles_favor - b.goles_contra;
      if (difB !== difA) return difB - difA;
      
      // 3) Mayor cantidad de partidos ganados
      if (b.ganados !== a.ganados) return b.ganados - a.ganados;
      
      // 4) Mayor cantidad de goles marcados
      if (b.goles_favor !== a.goles_favor) return b.goles_favor - a.goles_favor;
      
      // Alfabético como último recurso
      return a.equipo.localeCompare(b.equipo);
    });

    // Detectar empates que aún requieren criterios adicionales (5-8)
    const equiposEmpatados = [];
    for (let i = 0; i < result.rows.length - 1; i++) {
      const actual = result.rows[i];
      const siguiente = result.rows[i + 1];
      
      if (actual.puntos === siguiente.puntos &&
          actual.diferencia_goles === siguiente.diferencia_goles &&
          actual.ganados === siguiente.ganados &&
          actual.goles_favor === siguiente.goles_favor) {
        
        // Verificar si ya existe un desempate aplicado para estos equipos
        const equiposStr = [actual.equipo, siguiente.equipo].sort().join(',');
        const tieneDesempate = desempatesResult.rows.some(d => {
          const equiposD = d.equipos.split(',').map(e => e.trim()).sort().join(',');
          return equiposStr === equiposD || equiposD.includes(actual.equipo) && equiposD.includes(siguiente.equipo);
        });
        
        if (!tieneDesempate) {
          if (!equiposEmpatados.includes(actual.equipo)) {
            equiposEmpatados.push(actual.equipo);
          }
          if (!equiposEmpatados.includes(siguiente.equipo)) {
            equiposEmpatados.push(siguiente.equipo);
          }
        }
      }
    }

    res.json({
      tabla: result.rows,
      empates_pendientes: equiposEmpatados.length > 0 ? equiposEmpatados : null
    });

  } catch (error) {
    console.error('Error obteniendo tabla de posiciones:', error);
    res.status(500).json({ 
      error: 'Error obteniendo tabla de posiciones',
      details: error.message 
    });
  }
});

// GET: Obtener tabla de posiciones VIRTUAL del usuario logueado,
// calculada con sus propios pronósticos (solo partidos ya jugados)
router.get('/tabla-posiciones-virtual', verifyToken, async (req, res) => {
  const usuarioId = req.usuario.id;

  try {
    // Solo se consideran partidos que ya tienen resultado real Y para los
    // cuales el usuario efectivamente entregó un pronóstico
    const query = `
      WITH mis_pronosticos AS (
        SELECT
          pa.nombre_local,
          pa.nombre_visita,
          p.goles_local,
          p.goles_visita
        FROM pronosticos p
        JOIN partidos pa ON p.partido_id = pa.id
        WHERE p.usuario_id = $1
          AND p.goles_local IS NOT NULL
          AND p.goles_visita IS NOT NULL
          AND pa.goles_local IS NOT NULL
          AND pa.goles_visita IS NOT NULL
      ),
      equipos_locales AS (
        SELECT
          nombre_local as equipo,
          COUNT(*) as partidos_local,
          SUM(CASE WHEN goles_local > goles_visita THEN 1 ELSE 0 END) as ganados_local,
          SUM(CASE WHEN goles_local = goles_visita THEN 1 ELSE 0 END) as empatados_local,
          SUM(CASE WHEN goles_local < goles_visita THEN 1 ELSE 0 END) as perdidos_local,
          COALESCE(SUM(goles_local), 0) as gf_local,
          COALESCE(SUM(goles_visita), 0) as gc_local
        FROM mis_pronosticos
        GROUP BY nombre_local
      ),
      equipos_visitas AS (
        SELECT
          nombre_visita as equipo,
          COUNT(*) as partidos_visita,
          SUM(CASE WHEN goles_visita > goles_local THEN 1 ELSE 0 END) as ganados_visita,
          SUM(CASE WHEN goles_visita = goles_local THEN 1 ELSE 0 END) as empatados_visita,
          SUM(CASE WHEN goles_visita < goles_local THEN 1 ELSE 0 END) as perdidos_visita,
          COALESCE(SUM(goles_visita), 0) as gf_visita,
          COALESCE(SUM(goles_local), 0) as gc_visita
        FROM mis_pronosticos
        GROUP BY nombre_visita
      ),
      todos_equipos AS (
        SELECT DISTINCT nombre_local as equipo FROM mis_pronosticos
        UNION
        SELECT DISTINCT nombre_visita as equipo FROM mis_pronosticos
      )
      SELECT
        te.equipo,
        COALESCE(el.partidos_local, 0) + COALESCE(ev.partidos_visita, 0) as partidos_jugados,
        COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0) as ganados,
        COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0) as empatados,
        COALESCE(el.perdidos_local, 0) + COALESCE(ev.perdidos_visita, 0) as perdidos,
        COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) as goles_favor,
        COALESCE(el.gc_local, 0) + COALESCE(ev.gc_visita, 0) as goles_contra,
        (COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0)) * 3 +
        (COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0)) as puntos
      FROM todos_equipos te
      LEFT JOIN equipos_locales el ON te.equipo = el.equipo
      LEFT JOIN equipos_visitas ev ON te.equipo = ev.equipo
    `;

    const result = await pool.query(query, [usuarioId]);

    // Aplicar los mismos 4 criterios automáticos de desempate que la tabla real
    // (los criterios 5-8, manuales, no aplican aquí: son específicos del torneo real)
    result.rows.sort((a, b) => {
      if (b.puntos !== a.puntos) return b.puntos - a.puntos;

      const difA = a.goles_favor - a.goles_contra;
      const difB = b.goles_favor - b.goles_contra;
      if (difB !== difA) return difB - difA;

      if (b.ganados !== a.ganados) return b.ganados - a.ganados;
      if (b.goles_favor !== a.goles_favor) return b.goles_favor - a.goles_favor;

      return a.equipo.localeCompare(b.equipo);
    });

    // Cantidad de partidos ya jugados en el torneo (para dar contexto de cobertura)
    const totalPartidosJugadosResult = await pool.query(
      `SELECT COUNT(*) as total FROM partidos WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL`
    );
    const totalPartidosJugados = parseInt(totalPartidosJugadosResult.rows[0].total, 10);
    const partidosPronosticados = result.rows.reduce((acc, r) => acc + parseInt(r.partidos_jugados, 10), 0) / 2;

    res.json({
      tabla: result.rows,
      partidos_pronosticados: partidosPronosticados,
      total_partidos_jugados: totalPartidosJugados
    });

  } catch (error) {
    console.error('Error obteniendo tabla de posiciones virtual:', error);
    res.status(500).json({
      error: 'Error obteniendo tabla de posiciones virtual',
      details: error.message
    });
  }
});

// POST: Calcular aciertos de posición (Admin) -- compara, para CADA usuario
// activo en Torneo Nacional, su tabla de posiciones virtual (propios
// pronósticos) contra la tabla real, y guarda puntos por cada acierto de
// posición exacta: 1 pt normal, 10 pts el campeón (posición 1), 4 pts cada
// uno de los 2 descensos (las 2 últimas posiciones de la tabla real). Estos
// puntos se suman al Puntaje Total / Ranking Acumulado de Torneo Nacional
// (ver GET /api/pronosticos/ranking/general).
router.post('/calcular-aciertos-posicion', verifyToken, authorizeRoles('admin'), async (req, res) => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tabla_posiciones_puntos (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        equipo TEXT NOT NULL,
        posicion_pronosticada INTEGER NOT NULL,
        posicion_real INTEGER,
        puntos INTEGER NOT NULL DEFAULT 0,
        calculado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const tablaReal = await calcularTablaReal();
    if (tablaReal.length === 0) {
      return res.status(400).json({ error: 'No hay partidos jugados para calcular la tabla real' });
    }

    const posicionRealPorEquipo = {};
    tablaReal.forEach((e, idx) => {
      posicionRealPorEquipo[e.equipo] = idx + 1;
    });

    const totalEquiposReal = tablaReal.length;
    const posicionesDescenso = new Set([totalEquiposReal - 1, totalEquiposReal]);

    const usuariosResult = await pool.query(
      `SELECT id, nombre FROM usuarios WHERE activo_torneo_nacional = true AND rol != 'admin'`
    );

    await pool.query('DELETE FROM tabla_posiciones_puntos');

    const resumen = [];
    for (const usuario of usuariosResult.rows) {
      const tablaVirtual = await calcularTablaVirtualUsuario(usuario.id);
      let totalPuntos = 0;

      for (let idx = 0; idx < tablaVirtual.length; idx++) {
        const equipo = tablaVirtual[idx];
        const posicionVirtual = idx + 1;
        const posicionReal = posicionRealPorEquipo[equipo.equipo] ?? null;
        const acierto = posicionReal !== null && posicionReal === posicionVirtual;

        let puntos = 0;
        if (acierto) {
          if (posicionVirtual === 1) puntos = 10;
          else if (posicionesDescenso.has(posicionVirtual)) puntos = 4;
          else puntos = 1;
          totalPuntos += puntos;
        }

        await pool.query(
          `INSERT INTO tabla_posiciones_puntos
            (usuario_id, equipo, posicion_pronosticada, posicion_real, puntos)
           VALUES ($1, $2, $3, $4, $5)`,
          [usuario.id, equipo.equipo, posicionVirtual, posicionReal, puntos]
        );
      }

      resumen.push({ usuario_id: usuario.id, usuario: usuario.nombre, puntos: totalPuntos });
    }

    resumen.sort((a, b) => b.puntos - a.puntos);

    res.json({
      mensaje: `Aciertos de tabla de posiciones calculados para ${resumen.length} jugadores`,
      resumen
    });
  } catch (error) {
    console.error('Error calculando aciertos de posición:', error);
    res.status(500).json({
      error: 'Error calculando aciertos de posición',
      details: error.message
    });
  }
});

// GET: Obtener solo equipos empatados que requieren desempate manual
router.get('/empates-pendientes', async (req, res) => {
  try {
    const query = `
      WITH equipos_locales AS (
        SELECT 
          nombre_local as equipo,
          COUNT(*) as partidos_local,
          SUM(CASE WHEN goles_local > goles_visita THEN 1 ELSE 0 END) as ganados_local,
          SUM(CASE WHEN goles_local = goles_visita THEN 1 ELSE 0 END) as empatados_local,
          SUM(CASE WHEN goles_local < goles_visita THEN 1 ELSE 0 END) as perdidos_local,
          COALESCE(SUM(goles_local), 0) as gf_local,
          COALESCE(SUM(goles_visita), 0) as gc_local
        FROM partidos
        WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
        GROUP BY nombre_local
      ),
      equipos_visitas AS (
        SELECT 
          nombre_visita as equipo,
          COUNT(*) as partidos_visita,
          SUM(CASE WHEN goles_visita > goles_local THEN 1 ELSE 0 END) as ganados_visita,
          SUM(CASE WHEN goles_visita = goles_local THEN 1 ELSE 0 END) as empatados_visita,
          SUM(CASE WHEN goles_visita < goles_local THEN 1 ELSE 0 END) as perdidos_visita,
          COALESCE(SUM(goles_visita), 0) as gf_visita,
          COALESCE(SUM(goles_local), 0) as gc_visita
        FROM partidos
        WHERE goles_local IS NOT NULL AND goles_visita IS NOT NULL
        GROUP BY nombre_visita
      ),
      todos_equipos AS (
        SELECT DISTINCT nombre_local as equipo FROM partidos
        UNION
        SELECT DISTINCT nombre_visita as equipo FROM partidos
      )
      SELECT 
        te.equipo,
        COALESCE(el.partidos_local, 0) + COALESCE(ev.partidos_visita, 0) as partidos_jugados,
        COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0) as ganados,
        COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0) as empatados,
        COALESCE(el.perdidos_local, 0) + COALESCE(ev.perdidos_visita, 0) as perdidos,
        COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) as goles_favor,
        COALESCE(el.gc_local, 0) + COALESCE(ev.gc_visita, 0) as goles_contra,
        (COALESCE(el.ganados_local, 0) + COALESCE(ev.ganados_visita, 0)) * 3 + 
        (COALESCE(el.empatados_local, 0) + COALESCE(ev.empatados_visita, 0)) as puntos,
        (COALESCE(el.gf_local, 0) + COALESCE(ev.gf_visita, 0) - COALESCE(el.gc_local, 0) - COALESCE(ev.gc_visita, 0)) as diferencia_goles
      FROM todos_equipos te
      LEFT JOIN equipos_locales el ON te.equipo = el.equipo
      LEFT JOIN equipos_visitas ev ON te.equipo = ev.equipo
      ORDER BY 
        puntos DESC,
        diferencia_goles DESC,
        ganados DESC,
        goles_favor DESC,
        equipo ASC
    `;

    const result = await pool.query(query);

    // Obtener desempates aplicados para la temporada actual
    const temporada = new Date().getFullYear();
    const desempatesResult = await pool.query(
      `SELECT equipos, orden FROM desempates_torneo_nacional 
       WHERE temporada = $1 
       ORDER BY aplicado_en DESC`,
      [temporada]
    );

    // Detectar empates que requieren criterios adicionales (5-8)
    const equiposEmpatados = [];
    for (let i = 0; i < result.rows.length - 1; i++) {
      const actual = result.rows[i];
      const siguiente = result.rows[i + 1];
      
      if (actual.puntos === siguiente.puntos &&
          actual.diferencia_goles === siguiente.diferencia_goles &&
          actual.ganados === siguiente.ganados &&
          actual.goles_favor === siguiente.goles_favor) {
        
        // Verificar si ya existe un desempate aplicado para estos equipos
        const equiposStr = [actual.equipo, siguiente.equipo].sort().join(',');
        const tieneDesempate = desempatesResult.rows.some(d => {
          const equiposD = d.equipos.split(',').map(e => e.trim()).sort().join(',');
          return equiposStr === equiposD || (equiposD.includes(actual.equipo) && equiposD.includes(siguiente.equipo));
        });
        
        if (!tieneDesempate) {
          if (!equiposEmpatados.includes(actual.equipo)) {
            equiposEmpatados.push(actual.equipo);
          }
          if (!equiposEmpatados.includes(siguiente.equipo)) {
            equiposEmpatados.push(siguiente.equipo);
          }
        }
      }
    }

    res.json({
      equiposEmpatados: equiposEmpatados
    });

  } catch (error) {
    console.error('Error obteniendo empates pendientes:', error);
    res.status(500).json({ 
      error: 'Error obteniendo empates pendientes',
      details: error.message 
    });
  }
});

// GET: Obtener historial de últimos 5 partidos de cada equipo
router.get('/ultimos-partidos', async (req, res) => {
  try {
    // Obtener todos los equipos
    const equiposQuery = `
      SELECT DISTINCT equipo FROM (
        SELECT nombre_local as equipo FROM partidos
        UNION
        SELECT nombre_visita as equipo FROM partidos
      ) equipos
      ORDER BY equipo
    `;
    
    const equiposResult = await pool.query(equiposQuery);
    const equipos = equiposResult.rows.map(row => row.equipo);
    
    // Para cada equipo, obtener sus últimos 5 partidos
    const historiales = await Promise.all(
      equipos.map(async (equipo) => {
        const query = `
          SELECT 
            id,
            fecha,
            nombre_local,
            nombre_visita,
            goles_local,
            goles_visita,
            CASE 
              WHEN nombre_local = $1 AND goles_local > goles_visita THEN 'V'
              WHEN nombre_visita = $1 AND goles_visita > goles_local THEN 'V'
              WHEN goles_local = goles_visita THEN 'E'
              ELSE 'D'
            END as resultado
          FROM partidos
          WHERE (nombre_local = $1 OR nombre_visita = $1)
            AND goles_local IS NOT NULL 
            AND goles_visita IS NOT NULL
          ORDER BY COALESCE(fecha, '1900-01-01'::timestamp) DESC, id DESC
          LIMIT 5
        `;
        
        const result = await pool.query(query, [equipo]);
        
        return {
          equipo,
          ultimos_partidos: result.rows.map(p => p.resultado)
        };
      })
    );
    
    res.json(historiales);
    
  } catch (error) {
    console.error('Error obteniendo historial de partidos:', error);
    res.status(500).json({ 
      error: 'Error obteniendo historial de partidos',
      details: error.message 
    });
  }
});

export default router;
