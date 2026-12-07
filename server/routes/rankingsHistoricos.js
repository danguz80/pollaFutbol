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

export default router;
