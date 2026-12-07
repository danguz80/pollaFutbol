import express from "express";
import { pool } from "../db/pool.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";

const router = express.Router();

// 📊 GET - Obtener todos los rankings históricos agrupados por año y tipo
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        rh.*,
        u.nombre as usuario_nombre,
        u.foto_perfil
      FROM rankings_historicos rh
      LEFT JOIN usuarios u ON rh.usuario_id = u.id
      ORDER BY rh.anio DESC, rh.competencia, rh.posicion ASC, rh.categoria
    `);

    // Agrupar por año y tipo
    const rankings = {
      2024: { mayor: [], estandar: [] },
      2025: { mayor: [], estandar: [] },
      2026: { mayor: [], estandar: [] }
    };

    result.rows.forEach(row => {
      if (!rankings[row.anio]) {
        rankings[row.anio] = { mayor: [], estandar: [] };
      }
      rankings[row.anio][row.tipo].push(row);
    });

    res.json(rankings);
  } catch (err) {
    console.error("Error al obtener rankings históricos:", err);
    res.status(500).json({ error: "Error al obtener rankings históricos" });
  }
});

// 📊 GET - Obtener rankings de una competencia específica
router.get("/:anio/:competencia", async (req, res) => {
  const { anio, competencia } = req.params;
  
  try {
    const result = await pool.query(`
      SELECT 
        rh.*,
        u.nombre as usuario_nombre,
        u.foto_perfil
      FROM rankings_historicos rh
      LEFT JOIN usuarios u ON rh.usuario_id = u.id
      WHERE rh.anio = $1 AND rh.competencia = $2
      ORDER BY rh.posicion ASC, rh.categoria
    `, [anio, competencia]);

    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener ranking de competencia:", err);
    res.status(500).json({ error: "Error al obtener ranking" });
  }
});

// 📝 POST - Crear/Actualizar ranking (ADMIN)
router.post("/", verifyToken, authorizeRoles("admin"), async (req, res) => {
  const { anio, competencia, tipo, categoria, usuario_id, nombre_manual, posicion, puntos } = req.body;

  try {
    // Validaciones
    if (!anio || !competencia || !tipo) {
      return res.status(400).json({ error: "Faltan campos obligatorios" });
    }

    if (!usuario_id && !nombre_manual) {
      return res.status(400).json({ error: "Debe especificar usuario_id o nombre_manual" });
    }

    const result = await pool.query(`
      INSERT INTO rankings_historicos 
        (anio, competencia, tipo, categoria, usuario_id, nombre_manual, posicion, puntos)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (anio, competencia, categoria, usuario_id, nombre_manual, posicion)
      DO UPDATE SET 
        puntos = EXCLUDED.puntos,
        actualizado_en = CURRENT_TIMESTAMP
      RETURNING *
    `, [anio, competencia, tipo, categoria, usuario_id, nombre_manual, posicion, puntos]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("Error al guardar ranking:", err);
    res.status(500).json({ error: "Error al guardar ranking" });
  }
});

// 🗑️ DELETE - Eliminar un ranking (ADMIN)
router.delete("/:id", verifyToken, authorizeRoles("admin"), async (req, res) => {
  const { id } = req.params;

  try {
    const result = await pool.query(`
      DELETE FROM rankings_historicos WHERE id = $1 RETURNING *
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Ranking no encontrado" });
    }

    res.json({ message: "Ranking eliminado exitosamente", ranking: result.rows[0] });
  } catch (err) {
    console.error("Error al eliminar ranking:", err);
    res.status(500).json({ error: "Error al eliminar ranking" });
  }
});


// 🗑️ DELETE - Eliminar todos los registros de una competencia específica (ADMIN)
router.delete("/competencia/:anio/:competencia/:tipo", verifyToken, authorizeRoles("admin"), async (req, res) => {
  const { anio, competencia, tipo } = req.params;
  
  try {
    const result = await pool.query(`
      DELETE FROM rankings_historicos 
      WHERE anio = $1 AND competencia = $2 AND tipo = $3
      RETURNING *
    `, [anio, competencia, tipo]);

    res.json({ 
      message: `Se eliminaron ${result.rows.length} registros de "${competencia}" ${anio} (${tipo})`,
      registros_eliminados: result.rows.length
    });
  } catch (err) {
    console.error("Error al eliminar competencia:", err);
    res.status(500).json({ error: "Error al eliminar competencia" });
  }
});

router.get("/estadisticas/usuarios", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        COALESCE(u.nombre, rh.nombre_manual) as nombre,
        u.foto_perfil,
        COUNT(*) as total_titulos,
        COUNT(*) FILTER (WHERE rh.tipo = 'mayor') as titulos_mayor,
        COUNT(*) FILTER (WHERE rh.tipo = 'estandar') as titulos_estandar,
        COUNT(*) FILTER (WHERE rh.posicion = 1) as primeros_lugares
      FROM rankings_historicos rh
      LEFT JOIN usuarios u ON rh.usuario_id = u.id
      GROUP BY u.id, u.nombre, u.foto_perfil, rh.nombre_manual
      ORDER BY titulos_mayor DESC, primeros_lugares DESC, total_titulos DESC
    `);

    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener estadísticas:", err);
    res.status(500).json({ error: "Error al obtener estadísticas" });
  }
});

// 📊 GET - Obtener ganadores de jornadas del Torneo Nacional 2025 (J11-J30 + Cuadro Final)
router.get("/torneo-nacional-2025", async (req, res) => {
  try {
    // Ganadores por jornada (J11 a J30) - LEER DE RANKINGS_HISTORICOS
    const ganadoresJornadas = await pool.query(`
      SELECT 
        rh.categoria::integer as jornada_numero,
        u.id as usuario_id,
        u.nombre,
        u.foto_perfil
      FROM rankings_historicos rh
      JOIN usuarios u ON rh.usuario_id = u.id
      WHERE rh.anio = 2025
        AND rh.competencia = 'Torneo Nacional'
        AND rh.tipo = 'estandar'
        AND rh.categoria ~ '^[0-9]+$'
        AND rh.categoria::integer BETWEEN 11 AND 30
      ORDER BY rh.categoria::integer, u.nombre
    `);

    // Ganadores del cuadro final (categoria = '999') - LEER DE RANKINGS_HISTORICOS
    const ganadoresCuadroFinal = await pool.query(`
      SELECT 
        u.id as usuario_id,
        u.nombre,
        u.foto_perfil,
        rh.puntos
      FROM rankings_historicos rh
      JOIN usuarios u ON rh.usuario_id = u.id
      WHERE rh.anio = 2025
        AND rh.competencia = 'Torneo Nacional'
        AND rh.tipo = 'estandar'
        AND rh.categoria = '999'
      ORDER BY u.nombre
    `);

    // Top 3 del ranking acumulado - LEER DE RANKINGS_HISTORICOS
    const rankingAcumulado = await pool.query(`
      SELECT 
        u.id as usuario_id,
        u.nombre,
        u.foto_perfil,
        rh.puntos
      FROM rankings_historicos rh
      JOIN usuarios u ON rh.usuario_id = u.id
      WHERE rh.anio = 2025
        AND rh.competencia = 'Torneo Nacional'
        AND rh.tipo = 'mayor'
      ORDER BY rh.posicion
      LIMIT 3
    `);

    res.json({
      jornadas: ganadoresJornadas.rows,
      cuadroFinal: ganadoresCuadroFinal.rows,
      rankingAcumulado: rankingAcumulado.rows
    });
  } catch (err) {
    console.error("Error al obtener ganadores torneo nacional:", err);
    res.status(500).json({ error: "Error al obtener ganadores del torneo nacional", details: err.message });
  }
});

// 🔄 POST - Detectar y actualizar nuevos ganadores automáticamente (ADMIN)
router.post("/actualizar", verifyToken, authorizeRoles("admin"), async (req, res) => {
  try {
    // Obtener temporada del query param o usar año actual
    const temporada = parseInt(req.query.temporada) || new Date().getFullYear();
    const competenciaParam = req.query.competencia || 'todas'; // 'todas', 'libertadores', 'nacional'
    
    const nuevosRegistros = [];
    
    // ============================================
    // 1. TORNEO NACIONAL - Ganadores de Jornadas (Estándar)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'nacional') {
      const ganadoresJornadasNacional = await pool.query(`
        SELECT
          $1::integer as anio,
          'Torneo Nacional' as competencia,
          'estandar' as tipo,
          j.numero::text as categoria,
          u.id as usuario_id,
          NULL as nombre_manual,
          ROW_NUMBER() OVER (PARTITION BY j.numero ORDER BY u.nombre) as posicion,
          0 as puntos
        FROM ganadores_jornada gj
        JOIN jornadas j ON gj.jornada_id = j.id
        JOIN usuarios u ON gj.jugador_id = u.id
        WHERE NOT EXISTS (
          SELECT 1 FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Torneo Nacional'
            AND rh.tipo = 'estandar'
            AND rh.categoria = j.numero::text
            AND rh.usuario_id = u.id
        )
      `, [temporada]);
      
      nuevosRegistros.push(...ganadoresJornadasNacional.rows);
    }
    
    // ============================================
    // 2. TORNEO NACIONAL - Ganador Acumulado (Mayor)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'nacional') {
      const ganadorAcumuladoNacional = await pool.query(`
        SELECT * FROM (
          SELECT 
            $1::integer as anio,
            'Torneo Nacional' as competencia,
            'mayor' as tipo,
            NULL::text as categoria,
            u.id as usuario_id,
            NULL as nombre_manual,
            ROW_NUMBER() OVER (ORDER BY COALESCE(SUM(p.puntos), 0) DESC, u.nombre ASC) as posicion,
            COALESCE(SUM(p.puntos), 0) as puntos
          FROM usuarios u
          LEFT JOIN pronosticos p ON u.id = p.usuario_id
          LEFT JOIN jornadas j ON p.jornada_id = j.id
          WHERE j.cerrada = true
          GROUP BY u.id
          HAVING COALESCE(SUM(p.puntos), 0) > 0
          ORDER BY COALESCE(SUM(p.puntos), 0) DESC, u.nombre ASC
          LIMIT 3
        ) ranking
        WHERE NOT EXISTS (
          SELECT 1 FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Torneo Nacional'
            AND rh.tipo = 'mayor'
            AND rh.usuario_id = ranking.usuario_id
            AND rh.posicion = ranking.posicion
        )
      `, [temporada]);
      
      nuevosRegistros.push(...ganadorAcumuladoNacional.rows);
    }

    // ============================================
    // 3. LIBERTADORES - Ganadores de Jornadas (Estándar)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'libertadores') {
      const ganadoresJornadasLibertadores = await pool.query(`
        SELECT
          $1::integer as anio,
          'Copa Libertadores' as competencia,
          'estandar' as tipo,
          lgj.jornada_numero::text as categoria,
          u.id as usuario_id,
          NULL as nombre_manual,
          ROW_NUMBER() OVER (PARTITION BY lgj.jornada_numero ORDER BY lgj.puntaje DESC, u.nombre) as posicion,
          lgj.puntaje as puntos
        FROM libertadores_ganadores_jornada lgj
        JOIN usuarios u ON lgj.usuario_id = u.id
        WHERE NOT EXISTS (
          SELECT 1 FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Copa Libertadores'
            AND rh.tipo = 'estandar'
            AND rh.categoria = lgj.jornada_numero::text
            AND rh.usuario_id = u.id
        )
      `, [temporada]);
      
      nuevosRegistros.push(...ganadoresJornadasLibertadores.rows);
    }

    // ============================================
    // 4. LIBERTADORES - Ganador Acumulado (Mayor)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'libertadores') {
      const ganadorAcumuladoLibertadores = await pool.query(`
        SELECT * FROM (
          SELECT
            $1::integer as anio,
            'Copa Libertadores' as competencia,
            'mayor' as tipo,
            NULL as categoria,
            lga.usuario_id,
            NULL as nombre_manual,
            ROW_NUMBER() OVER (ORDER BY lga.puntaje DESC, u.nombre) as posicion,
            lga.puntaje as puntos
          FROM libertadores_ganadores_acumulado lga
          JOIN usuarios u ON lga.usuario_id = u.id
          ORDER BY lga.puntaje DESC, u.nombre
          LIMIT 3
        ) ranking
        WHERE NOT EXISTS (
          SELECT 1 FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Copa Libertadores'
            AND rh.tipo = 'mayor'
            AND rh.usuario_id = ranking.usuario_id
        )
      `, [temporada]);
      
      nuevosRegistros.push(...ganadorAcumuladoLibertadores.rows);
    }

    // ============================================
    // 5. SUDAMERICANA - Ganadores de Jornadas (Estándar)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'sudamericana') {
      // Limpieza: sudamericana_ganadores_jornada se recalcula cada vez que el
      // admin corre "Calcular Ganadores Jornada" (p.ej. después de corregir
      // un bug de puntaje) -- pero el histórico solo AGREGA ganadores
      // nuevos, nunca saca a los que dejaron de serlo. Sin esto, un ganador
      // viejo e incorrecto queda pegado para siempre en rankings_historicos
      // aunque sudamericana_ganadores_jornada ya se haya corregido.
      await pool.query(`
        DELETE FROM rankings_historicos rh
        WHERE rh.anio = $1::integer
          AND rh.competencia = 'Copa Sudamericana'
          AND rh.tipo = 'estandar'
          AND NOT EXISTS (
            SELECT 1 FROM sudamericana_ganadores_jornada sgj
            WHERE sgj.jornada_numero::text = rh.categoria
              AND sgj.usuario_id = rh.usuario_id
          )
      `, [temporada]);

      const ganadoresJornadasSudamericana = await pool.query(`
        SELECT
          $1::integer as anio,
          'Copa Sudamericana' as competencia,
          'estandar' as tipo,
          sgj.jornada_numero::text as categoria,
          u.id as usuario_id,
          NULL as nombre_manual,
          ROW_NUMBER() OVER (PARTITION BY sgj.jornada_numero ORDER BY sgj.puntaje DESC, u.nombre) as posicion,
          sgj.puntaje as puntos
        FROM sudamericana_ganadores_jornada sgj
        JOIN usuarios u ON sgj.usuario_id = u.id
        WHERE NOT EXISTS (
          SELECT 1 FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Copa Sudamericana'
            AND rh.tipo = 'estandar'
            AND rh.categoria = sgj.jornada_numero::text
            AND rh.usuario_id = u.id
        )
      `, [temporada]);
      
      nuevosRegistros.push(...ganadoresJornadasSudamericana.rows);
    }

    // ============================================
    // 6. SUDAMERICANA - Ganador Acumulado (Mayor)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'sudamericana') {
      // Verificar si existe la tabla sudamericana_ganadores_acumulado
      const tablaExiste = await pool.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = 'sudamericana_ganadores_acumulado'
        )
      `);
      
      if (tablaExiste.rows[0].exists) {
        const ganadorAcumuladoSudamericana = await pool.query(`
          SELECT * FROM (
            SELECT
              $1::integer as anio,
              'Copa Sudamericana' as competencia,
              'mayor' as tipo,
              NULL as categoria,
              sga.usuario_id,
              NULL as nombre_manual,
              ROW_NUMBER() OVER (ORDER BY sga.puntaje DESC, u.nombre) as posicion,
              sga.puntaje as puntos
            FROM sudamericana_ganadores_acumulado sga
            JOIN usuarios u ON sga.usuario_id = u.id
            ORDER BY sga.puntaje DESC, u.nombre
            LIMIT 3
          ) ranking
          WHERE NOT EXISTS (
            SELECT 1 FROM rankings_historicos rh
            WHERE rh.anio = $1::integer
              AND rh.competencia = 'Copa Sudamericana'
              AND rh.tipo = 'mayor'
              AND rh.usuario_id = ranking.usuario_id
          )
        `, [temporada]);
        
        nuevosRegistros.push(...ganadorAcumuladoSudamericana.rows);
      }
    }

    // ============================================
    // 7. MUNDIAL - Ganadores de Jornadas (Estándar)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'mundial') {
      const tablaGanadoresExiste = await pool.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = 'mundial_ganadores_jornada'
        )
      `);

      if (tablaGanadoresExiste.rows[0].exists) {
        // Limpieza única de datos ya guardados incorrectamente por el bug
        // anterior (se insertaba el leaderboard completo de cada jornada --
        // 10+ "ganadores" -- en vez de solo a quien realmente ganó). Borra
        // cualquier fila de rankings_historicos (Mundial, estándar) que no
        // corresponda a un usuario con posicion = 1 en esa jornada.
        await pool.query(`
          DELETE FROM rankings_historicos rh
          WHERE rh.anio = $1::integer
            AND rh.competencia = 'Mundial'
            AND rh.tipo = 'estandar'
            AND NOT EXISTS (
              SELECT 1 FROM mundial_ganadores_jornada mgj
              WHERE mgj.jornada_numero::text = rh.categoria
                AND mgj.usuario_id = rh.usuario_id
                AND mgj.posicion = 1
            )
        `, [temporada]);

        // mundial_ganadores_jornada guarda el leaderboard COMPLETO de cada
        // jornada (todos los participantes, con su propia columna
        // `posicion` de 1..N) -- no solo a quienes ganaron. El resto del
        // sistema ya filtra `posicion = 1` para obtener los ganadores
        // reales (ver GET /api/mundial-ganadores-jornada/titulos); acá
        // faltaba ese mismo filtro, por eso el histórico terminaba
        // guardando a los 10+ participantes de cada jornada como si todos
        // hubieran ganado.
        const ganadoresJornadasMundial = await pool.query(`
          SELECT
            $1::integer as anio,
            'Mundial' as competencia,
            'estandar' as tipo,
            mgj.jornada_numero::text as categoria,
            u.id as usuario_id,
            NULL as nombre_manual,
            ROW_NUMBER() OVER (PARTITION BY mgj.jornada_numero ORDER BY mgj.puntos DESC, u.nombre) as posicion,
            mgj.puntos as puntos
          FROM mundial_ganadores_jornada mgj
          JOIN usuarios u ON mgj.usuario_id = u.id
          WHERE mgj.posicion = 1
            AND NOT EXISTS (
            SELECT 1 FROM rankings_historicos rh
            WHERE rh.anio = $1::integer
              AND rh.competencia = 'Mundial'
              AND rh.tipo = 'estandar'
              AND rh.categoria = mgj.jornada_numero::text
              AND rh.usuario_id = u.id
          )
        `, [temporada]);

        nuevosRegistros.push(...ganadoresJornadasMundial.rows);
      }
    }

    // ============================================
    // 8. MUNDIAL - Ganador Acumulado (Mayor)
    // ============================================
    if (competenciaParam === 'todas' || competenciaParam === 'mundial') {
      const tablaAcumExiste = await pool.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = 'mundial_ganadores_acumulado'
        )
      `);

      if (tablaAcumExiste.rows[0].exists) {
        const ganadorAcumuladoMundial = await pool.query(`
          SELECT * FROM (
            SELECT
              $1::integer as anio,
              'Mundial' as competencia,
              'mayor' as tipo,
              NULL as categoria,
              mga.usuario_id,
              NULL as nombre_manual,
              ROW_NUMBER() OVER (ORDER BY mga.puntos_totales DESC, u.nombre) as posicion,
              mga.puntos_totales as puntos
            FROM mundial_ganadores_acumulado mga
            JOIN usuarios u ON mga.usuario_id = u.id
            ORDER BY mga.puntos_totales DESC, u.nombre
            LIMIT 3
          ) ranking
          WHERE NOT EXISTS (
            SELECT 1 FROM rankings_historicos rh
            WHERE rh.anio = $1::integer
              AND rh.competencia = 'Mundial'
              AND rh.tipo = 'mayor'
              AND rh.usuario_id = ranking.usuario_id
          )
        `, [temporada]);

        nuevosRegistros.push(...ganadorAcumuladoMundial.rows);
      }
    }

    // Insertar los nuevos registros
    const registrosInsertados = [];
    for (const registro of nuevosRegistros) {
      try {
        await pool.query(`
          INSERT INTO rankings_historicos 
            (anio, competencia, tipo, categoria, usuario_id, nombre_manual, posicion, puntos)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (anio, competencia, tipo, categoria, usuario_id, nombre_manual, posicion)
          DO NOTHING
        `, [
          registro.anio,
          registro.competencia,
          registro.tipo,
          registro.categoria,
          registro.usuario_id,
          registro.nombre_manual,
          registro.posicion,
          registro.puntos
        ]);
        registrosInsertados.push(registro);
      } catch (insertErr) {
        console.error('Error insertando registro:', insertErr);
      }
    }

    res.json({
      mensaje: `Se detectaron y agregaron ${registrosInsertados.length} nuevos registros para ${
        competenciaParam === 'libertadores' ? 'Copa Libertadores' : 
        competenciaParam === 'sudamericana' ? 'Copa Sudamericana' :
        competenciaParam === 'nacional' ? 'Torneo Nacional' :
        competenciaParam === 'mundial' ? 'Mundial' :
        'todas las competencias'
      }`,
      total: registrosInsertados.length,
      temporada: temporada,
      registros: registrosInsertados.map(r => ({
        competencia: r.competencia,
        tipo: r.tipo === 'mayor' ? 'Cuadro de Honor Mayor' : 'Cuadro de Honor Estándar',
        categoria: r.categoria ? `Jornada ${r.categoria}` : 'Ranking Acumulado'
      }))
    });
    
  } catch (err) {
    console.error("Error al actualizar rankings históricos:", err);
    res.status(500).json({ error: "Error al actualizar rankings históricos", details: err.message });
  }
});

// ============================================
// RANKING UNIFICADO HISTÓRICO
// ============================================
// A diferencia de rankings_historicos (que solo guarda podios y ganadores de
// jornada, usado por el "Cuadro de Honor"), esta tabla guarda el PUNTAJE
// TOTAL de cada jugador en una competencia de una temporada ya cerrada (el
// dato granular -- pronósticos partido por partido -- ya no existe: se borra
// al respaldar/resetear cada temporada). Se carga a mano desde el admin con
// el detalle final que ya quedó documentado antes del reseteo.
async function asegurarTablaTotales(pool) {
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
}

// GET - Listar los puntajes totales históricos cargados (para el admin)
router.get("/totales", verifyToken, authorizeRoles("admin"), async (req, res) => {
  try {
    await asegurarTablaTotales(pool);
    const result = await pool.query(`
      SELECT rht.id, rht.anio, rht.competencia, rht.usuario_id, rht.puntos,
             u.nombre as usuario_nombre, u.foto_perfil
      FROM rankings_historicos_totales rht
      JOIN usuarios u ON rht.usuario_id = u.id
      ORDER BY rht.anio DESC, rht.competencia, rht.puntos DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener totales históricos:", err);
    res.status(500).json({ error: "Error al obtener totales históricos" });
  }
});

// POST - Cargar/reemplazar el puntaje total de una competencia de una
// temporada ya cerrada. Reemplaza TODA la competencia+año de una vez (borra
// lo que hubiera antes) para que una carga pueda corregirse reenviándola
// completa, sin dejar residuos de una carga anterior.
router.post("/totales", verifyToken, authorizeRoles("admin"), async (req, res) => {
  const { anio, competencia, entradas } = req.body;

  if (!anio || !competencia || !Array.isArray(entradas) || entradas.length === 0) {
    return res.status(400).json({ error: "Se requiere anio, competencia y un array de entradas [{usuario_id, puntos}]" });
  }

  const client = await pool.connect();
  try {
    await asegurarTablaTotales(pool);
    await client.query("BEGIN");

    await client.query(
      `DELETE FROM rankings_historicos_totales WHERE anio = $1 AND competencia = $2`,
      [anio, competencia]
    );

    for (const entrada of entradas) {
      if (!entrada.usuario_id || entrada.puntos === undefined || entrada.puntos === null) continue;
      await client.query(
        `INSERT INTO rankings_historicos_totales (anio, competencia, usuario_id, puntos)
         VALUES ($1, $2, $3, $4)`,
        [anio, competencia, entrada.usuario_id, entrada.puntos]
      );
    }

    await client.query("COMMIT");
    res.json({ mensaje: `Puntajes de ${competencia} ${anio} guardados (${entradas.length} jugadores)` });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Error al guardar totales históricos:", err);
    res.status(500).json({ error: "Error al guardar totales históricos", details: err.message });
  } finally {
    client.release();
  }
});

// DELETE - Borrar toda una competencia+año de los totales históricos
router.delete("/totales/:anio/:competencia", verifyToken, authorizeRoles("admin"), async (req, res) => {
  try {
    await asegurarTablaTotales(pool);
    const { anio, competencia } = req.params;
    const result = await pool.query(
      `DELETE FROM rankings_historicos_totales WHERE anio = $1 AND competencia = $2`,
      [anio, decodeURIComponent(competencia)]
    );
    res.json({ message: `Se eliminaron ${result.rowCount} registros de ${decodeURIComponent(competencia)} ${anio}` });
  } catch (err) {
    console.error("Error al eliminar totales históricos:", err);
    res.status(500).json({ error: "Error al eliminar totales históricos" });
  }
});

// GET - Ranking Unificado Histórico: combina los puntajes totales ya
// cargados de temporadas cerradas (rankings_historicos_totales) con el
// detalle EN VIVO de la temporada actual (misma fórmula, por competencia,
// que /api/ranking-unificado/actual), excluyendo Copa Gino Pérez.
router.get("/unificado-historico", async (req, res) => {
  try {
    await asegurarTablaTotales(pool);
    const anioActual = new Date().getFullYear();

    // 1) Puntajes de temporadas cerradas ya cargados a mano
    const historicoResult = await pool.query(`
      SELECT rht.anio, rht.competencia, rht.usuario_id, rht.puntos,
             u.nombre as usuario_nombre, u.foto_perfil
      FROM rankings_historicos_totales rht
      JOIN usuarios u ON rht.usuario_id = u.id
    `);

    // 2) Detalle en vivo del año actual, por competencia (misma fórmula que
    // GET /api/ranking-unificado/actual, desglosada en vez de sumada).
    const actualResult = await pool.query(`
      SELECT
        u.id as usuario_id,
        u.nombre as usuario_nombre,
        u.foto_perfil,
        u.activo_torneo_nacional,
        u.activo_libertadores,
        u.activo_sudamericana,
        u.activo_mundial,
        COALESCE(nacional.total, 0) as puntos_nacional,
        COALESCE(libertadores.total, 0) as puntos_libertadores,
        COALESCE(sudamericana.total, 0) as puntos_sudamericana,
        COALESCE(mundial.total, 0) as puntos_mundial
      FROM usuarios u
      LEFT JOIN (
        SELECT p.usuario_id, SUM(p.puntos) as total
        FROM pronosticos p
        GROUP BY p.usuario_id
      ) nacional ON nacional.usuario_id = u.id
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
    `);

    // ---- Armar la estructura [columna por competencia+año] x [jugador] ----
    const jugadoresPorId = {};
    const columnasSet = new Map(); // key "anio|competencia" -> {anio, competencia}

    const obtenerJugador = (id, nombre, foto) => {
      if (!jugadoresPorId[id]) {
        jugadoresPorId[id] = { usuario_id: id, nombre, foto_perfil: foto, puntos: {}, competencias_jugadas: 0 };
      }
      return jugadoresPorId[id];
    };

    historicoResult.rows.forEach(row => {
      const key = `${row.anio}|${row.competencia}`;
      columnasSet.set(key, { anio: row.anio, competencia: row.competencia });
      const jugador = obtenerJugador(row.usuario_id, row.usuario_nombre, row.foto_perfil);
      jugador.puntos[key] = (jugador.puntos[key] || 0) + Number(row.puntos || 0);
      jugador.competencias_jugadas += 1;
    });

    const competenciasActuales = [
      { nombre: 'Torneo Nacional', activo: 'activo_torneo_nacional', campo: 'puntos_nacional' },
      { nombre: 'Copa Libertadores', activo: 'activo_libertadores', campo: 'puntos_libertadores' },
      { nombre: 'Copa Sudamericana', activo: 'activo_sudamericana', campo: 'puntos_sudamericana' },
      { nombre: 'Mundial', activo: 'activo_mundial', campo: 'puntos_mundial' }
    ];

    actualResult.rows.forEach(row => {
      competenciasActuales.forEach(({ nombre, activo, campo }) => {
        if (!row[activo]) return; // no participó esta temporada en esta competencia
        const key = `${anioActual}|${nombre}`;
        columnasSet.set(key, { anio: anioActual, competencia: nombre });
        const jugador = obtenerJugador(row.usuario_id, row.usuario_nombre, row.foto_perfil);
        jugador.puntos[key] = (jugador.puntos[key] || 0) + Number(row[campo] || 0);
        jugador.competencias_jugadas += 1;
      });
    });

    const columnas = Array.from(columnasSet.values())
      .sort((a, b) => a.anio - b.anio || a.competencia.localeCompare(b.competencia, 'es'));

    const jugadores = Object.values(jugadoresPorId).map(j => {
      const puntos_totales = Object.values(j.puntos).reduce((sum, p) => sum + p, 0);
      return {
        ...j,
        puntos_totales,
        promedio: j.competencias_jugadas > 0
          ? Math.round((puntos_totales / j.competencias_jugadas) * 100) / 100
          : 0
      };
    });

    res.json({ columnas, jugadores });
  } catch (err) {
    console.error("Error al obtener ranking unificado histórico:", err);
    res.status(500).json({ error: "Error al obtener ranking unificado histórico", details: err.message });
  }
});

export default router;
