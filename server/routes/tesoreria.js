// routes/tesoreria.js
import express from "express";
import { pool } from "../db/pool.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { generarPdfTesoreriaBuffer } from "../utils/pdfTesoreria.js";

const router = express.Router();

// Middleware combinado: solo admin o tesorero
const soloAdminOTesorero = [verifyToken, authorizeRoles("admin", "tesorero")];

// ─────────────────────────────────────────────
// CONFIGURACIÓN (cuotas y premios por torneo)
// ─────────────────────────────────────────────

// GET /api/tesoreria/configuracion
router.get("/configuracion", ...soloAdminOTesorero, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM tesoreria_configuracion ORDER BY torneo`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener configuración tesorería:", err);
    res.status(500).json({ error: "Error al obtener configuración" });
  }
});

// PUT /api/tesoreria/configuracion/:torneo
router.put("/configuracion/:torneo", ...soloAdminOTesorero, async (req, res) => {
  const { torneo } = req.params;
  const {
    cuota,
    premio_jornada,
    premio_acumulado_1,
    premio_acumulado_2,
    premio_acumulado_3,
    premio_fase_grupos,
  } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO tesoreria_configuracion
         (torneo, cuota, premio_jornada, premio_acumulado_1, premio_acumulado_2, premio_acumulado_3, premio_fase_grupos, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (torneo) DO UPDATE
         SET cuota              = EXCLUDED.cuota,
             premio_jornada     = EXCLUDED.premio_jornada,
             premio_acumulado_1 = EXCLUDED.premio_acumulado_1,
             premio_acumulado_2 = EXCLUDED.premio_acumulado_2,
             premio_acumulado_3 = EXCLUDED.premio_acumulado_3,
             premio_fase_grupos = EXCLUDED.premio_fase_grupos,
             actualizado_en     = NOW()
       RETURNING *`,
      [torneo, cuota ?? 0, premio_jornada ?? 0, premio_acumulado_1 ?? 0, premio_acumulado_2 ?? 0, premio_acumulado_3 ?? 0, premio_fase_grupos ?? 0]
    );
    res.json({ mensaje: "✅ Configuración guardada", configuracion: result.rows[0] });
  } catch (err) {
    console.error("Error al guardar configuración:", err);
    res.status(500).json({ error: "Error al guardar configuración" });
  }
});

// ─────────────────────────────────────────────
// USUARIOS con participación y estado de pago
// ─────────────────────────────────────────────

// GET /api/tesoreria/usuarios
router.get("/usuarios", ...soloAdminOTesorero, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         u.id,
         u.nombre,
         u.email,
         u.rol,
         u.activo,
         u.activo_torneo_nacional,
         u.activo_libertadores,
         u.activo_sudamericana,
         u.activo_mundial,
         -- Pagos por torneo (uno por columna)
         MAX(CASE WHEN p.torneo = 'torneo_nacional'  THEN p.cuota_pagada::int END)::boolean AS pago_torneo_nacional,
         MAX(CASE WHEN p.torneo = 'libertadores'     THEN p.cuota_pagada::int END)::boolean AS pago_libertadores,
         MAX(CASE WHEN p.torneo = 'sudamericana'     THEN p.cuota_pagada::int END)::boolean AS pago_sudamericana,
         MAX(CASE WHEN p.torneo = 'mundial'          THEN p.cuota_pagada::int END)::boolean AS pago_mundial
       FROM usuarios u
       LEFT JOIN tesoreria_pagos p ON p.usuario_id = u.id
       WHERE u.rol != 'admin'
       GROUP BY u.id
       ORDER BY u.nombre`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener usuarios tesorería:", err);
    res.status(500).json({ error: "Error al obtener usuarios" });
  }
});

// ─────────────────────────────────────────────
// PAGOS de cuotas
// ─────────────────────────────────────────────

// POST /api/tesoreria/pagos/bulk — marcar múltiples como pagado=true
router.post("/pagos/bulk", ...soloAdminOTesorero, async (req, res) => {
  const { pares } = req.body; // [{ usuario_id, torneo }, ...]
  if (!Array.isArray(pares) || pares.length === 0) {
    return res.status(400).json({ error: "Se requiere un array 'pares' con al menos un elemento" });
  }

  try {
    for (const { usuario_id, torneo } of pares) {
      await pool.query(
        `INSERT INTO tesoreria_pagos (usuario_id, torneo, cuota_pagada, fecha_pago, confirmado_por)
         VALUES ($1, $2, true, NOW(), $3)
         ON CONFLICT (usuario_id, torneo) DO UPDATE
           SET cuota_pagada = true,
               fecha_pago = NOW(),
               confirmado_por = $3`,
        [usuario_id, torneo, req.usuario.id]
      );
    }
    res.json({ mensaje: `✅ ${pares.length} pagos marcados como pagados` });
  } catch (err) {
    console.error("Error en pago bulk:", err);
    res.status(500).json({ error: "Error al procesar pagos en lote" });
  }
});

// PATCH /api/tesoreria/pagos  — toggle pago
router.patch("/pagos", ...soloAdminOTesorero, async (req, res) => {
  const { usuario_id, torneo } = req.body;
  if (!usuario_id || !torneo) {
    return res.status(400).json({ error: "usuario_id y torneo son requeridos" });
  }

  try {
    // Obtener estado actual
    const existing = await pool.query(
      `SELECT id, cuota_pagada FROM tesoreria_pagos WHERE usuario_id = $1 AND torneo = $2`,
      [usuario_id, torneo]
    );

    let result;
    if (existing.rowCount === 0) {
      // Insertar como pagado
      result = await pool.query(
        `INSERT INTO tesoreria_pagos (usuario_id, torneo, cuota_pagada, fecha_pago, confirmado_por)
         VALUES ($1, $2, true, NOW(), $3)
         RETURNING *`,
        [usuario_id, torneo, req.usuario.id]
      );
    } else {
      const nuevoEstado = !existing.rows[0].cuota_pagada;
      result = await pool.query(
        `UPDATE tesoreria_pagos
         SET cuota_pagada = $1,
             fecha_pago = CASE WHEN $1 THEN NOW() ELSE NULL END,
             confirmado_por = $2
         WHERE usuario_id = $3 AND torneo = $4
         RETURNING *`,
        [nuevoEstado, req.usuario.id, usuario_id, torneo]
      );
    }

    res.json({ pago: result.rows[0] });
  } catch (err) {
    console.error("Error al actualizar pago:", err);
    res.status(500).json({ error: "Error al actualizar pago" });
  }
});

// ─────────────────────────────────────────────
// PREMIOS ENTREGADOS
// ─────────────────────────────────────────────

// GET /api/tesoreria/premios
// Une ganadores de los 8 orígenes con el estado de entrega en tesoreria_premios_entregados.
// Si la tabla de un torneo no existe aún, se ignora gracefully.
router.get("/premios", ...soloAdminOTesorero, async (req, res) => {
  try {
    // Verificar qué tablas existen para no romper si alguna falta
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

    // ── TORNEO NACIONAL ──────────────────────────────────
    if (existentes.has('ganadores_jornada')) {
      partes.push(`
        SELECT
          'torneo_nacional'          AS torneo,
          'jornada'                  AS tipo,
          'Jornada ' || j.numero     AS referencia,
          gj.jugador_id              AS usuario_id,
          gj.puntaje                 AS puntos,
          gj.puntaje                 AS posicion_raw,
          NULL::int                  AS posicion
        FROM ganadores_jornada gj
        JOIN jornadas j ON j.id = gj.jornada_id
      `);
    }
    if (existentes.has('ganadores_acumulado')) {
      // Solo el Mundial reparte premio al 2° y 3° lugar del acumulado;
      // Torneo Nacional (como Libertadores y Sudamericana, más abajo) solo
      // premia al 1° -- no generar esas filas evita que la tabla muestre
      // "sin configurar" para un premio que nunca va a existir.
      partes.push(`
        SELECT * FROM (
          SELECT
            'torneo_nacional'  AS torneo,
            'acumulado_1'      AS tipo,
            'Acumulado Final'  AS referencia,
            ga.usuario_id      AS usuario_id,
            ga.puntaje         AS puntos,
            ga.puntaje         AS posicion_raw,
            NULL::int          AS posicion
          FROM ganadores_acumulado ga
          ORDER BY ga.puntaje DESC
          LIMIT 1
        ) _tn1
      `);
    }

    // ── LIBERTADORES ─────────────────────────────────────
    if (existentes.has('libertadores_ganadores_jornada')) {
      partes.push(`
        SELECT
          'libertadores'                   AS torneo,
          'jornada'                        AS tipo,
          'Jornada ' || lgj.jornada_numero AS referencia,
          lgj.usuario_id                   AS usuario_id,
          lgj.puntaje                      AS puntos,
          lgj.puntaje                      AS posicion_raw,
          NULL::int                        AS posicion
        FROM libertadores_ganadores_jornada lgj
      `);
    }
    if (existentes.has('libertadores_ganadores_acumulado')) {
      partes.push(`
        SELECT * FROM (
          SELECT
            'libertadores'    AS torneo,
            'acumulado_1'     AS tipo,
            'Acumulado Final' AS referencia,
            lga.usuario_id    AS usuario_id,
            lga.puntaje       AS puntos,
            lga.puntaje       AS posicion_raw,
            NULL::int         AS posicion
          FROM libertadores_ganadores_acumulado lga
          ORDER BY lga.puntaje DESC LIMIT 1
        ) _lib1
      `);
    }

    // ── SUDAMERICANA ──────────────────────────────────────
    if (existentes.has('sudamericana_ganadores_jornada')) {
      partes.push(`
        SELECT
          'sudamericana'                   AS torneo,
          'jornada'                        AS tipo,
          'Jornada ' || sgj.jornada_numero AS referencia,
          sgj.usuario_id                   AS usuario_id,
          sgj.puntaje                      AS puntos,
          sgj.puntaje                      AS posicion_raw,
          NULL::int                        AS posicion
        FROM sudamericana_ganadores_jornada sgj
      `);
    }
    if (existentes.has('sudamericana_ganadores_acumulado')) {
      partes.push(`
        SELECT * FROM (
          SELECT 'sudamericana' AS torneo, 'acumulado_1' AS tipo, 'Acumulado Final' AS referencia,
            sga.usuario_id, sga.puntaje AS puntos, sga.puntaje AS posicion_raw, NULL::int AS posicion
          FROM sudamericana_ganadores_acumulado sga ORDER BY sga.puntaje DESC LIMIT 1
        ) _sud1
      `);
    }

    // ── MUNDIAL ────────────────────────────────────────────
    if (existentes.has('mundial_ganadores_jornada')) {
      partes.push(`
        SELECT
          'mundial'                        AS torneo,
          'jornada'                        AS tipo,
          'Jornada ' || mgj.jornada_numero AS referencia,
          mgj.usuario_id                   AS usuario_id,
          COALESCE(mgj.puntos, 0)          AS puntos,
          COALESCE(mgj.puntos, 0)          AS posicion_raw,
          mgj.posicion                     AS posicion
        FROM mundial_ganadores_jornada mgj
        WHERE mgj.posicion = 1
      `);
    }
    if (existentes.has('mundial_ganadores_acumulado')) {
      partes.push(`
        SELECT
          'mundial'                 AS torneo,
          CASE mga.posicion
            WHEN 1 THEN 'acumulado_1'
            WHEN 2 THEN 'acumulado_2'
            WHEN 3 THEN 'acumulado_3'
            ELSE 'acumulado_1'
          END                       AS tipo,
          'Acumulado Final'         AS referencia,
          mga.usuario_id            AS usuario_id,
          COALESCE(mga.puntos_totales, 0) AS puntos,
          COALESCE(mga.puntos_totales, 0) AS posicion_raw,
          mga.posicion              AS posicion
        FROM mundial_ganadores_acumulado mga
        WHERE mga.posicion IN (1,2,3) AND mga.definitivo = TRUE
      `);
    }
    if (existentes.has('mundial_ganadores_fase_grupos')) {
      partes.push(`
        SELECT
          'mundial'              AS torneo,
          'fase_grupos'          AS tipo,
          'Fase de Grupos'       AS referencia,
          mfg.usuario_id         AS usuario_id,
          COALESCE(mfg.puntos, 0) AS puntos,
          COALESCE(mfg.puntos, 0) AS posicion_raw,
          1                      AS posicion
        FROM mundial_ganadores_fase_grupos mfg
        WHERE mfg.posicion = 1
      `);
    }

    if (partes.length === 0) {
      return res.json([]);
    }

    // Unir todo y cruzar con estado de entrega
    const unionQuery = partes.join('\nUNION ALL\n');
    const result = await pool.query(`
      WITH ganadores AS (
        ${unionQuery}
      )
      SELECT
        g.torneo,
        g.tipo,
        g.referencia,
        g.usuario_id,
        g.puntos,
        g.posicion,
        u.nombre    AS ganador_nombre,
        pe.id       AS premio_id,
        pe.monto,
        COALESCE(pe.entregado, false) AS entregado,
        pe.fecha_entrega,
        c.nombre    AS confirmado_nombre
      FROM ganadores g
      JOIN usuarios u ON u.id = g.usuario_id
      LEFT JOIN tesoreria_premios_entregados pe
             ON pe.usuario_id = g.usuario_id
            AND pe.torneo     = g.torneo
            AND pe.tipo       = g.tipo
            AND pe.referencia = g.referencia
      LEFT JOIN usuarios c ON c.id = pe.confirmado_por
      ORDER BY g.torneo, g.tipo, g.referencia, u.nombre
    `);

    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener premios:", err);
    res.status(500).json({ error: "Error al obtener premios" });
  }
});

// PATCH /api/tesoreria/premios/toggle — toggle entregado por clave compuesta (ganador real)
// Body: { usuario_id, torneo, tipo, referencia, monto }
router.patch("/premios/toggle", ...soloAdminOTesorero, async (req, res) => {
  const { usuario_id, torneo, tipo, referencia, monto } = req.body;
  if (!usuario_id || !torneo || !tipo || !referencia) {
    return res.status(400).json({ error: "Faltan campos requeridos" });
  }

  try {
    const existing = await pool.query(
      `SELECT id, entregado FROM tesoreria_premios_entregados
       WHERE usuario_id = $1 AND torneo = $2 AND tipo = $3 AND referencia = $4`,
      [usuario_id, torneo, tipo, referencia]
    );

    let result;
    if (existing.rowCount === 0) {
      // Primera vez: insertar como entregado=true
      result = await pool.query(
        `INSERT INTO tesoreria_premios_entregados
           (usuario_id, torneo, tipo, referencia, monto, entregado, fecha_entrega, confirmado_por)
         VALUES ($1, $2, $3, $4, $5, true, NOW(), $6)
         RETURNING *`,
        [usuario_id, torneo, tipo, referencia, monto ?? 0, req.usuario.id]
      );
    } else {
      const nuevoEstado = !existing.rows[0].entregado;
      result = await pool.query(
        `UPDATE tesoreria_premios_entregados
         SET entregado      = $1,
             fecha_entrega  = CASE WHEN $1 THEN NOW() ELSE NULL END,
             confirmado_por = $2
         WHERE id = $3
         RETURNING *`,
        [nuevoEstado, req.usuario.id, existing.rows[0].id]
      );
    }

    res.json({ premio: result.rows[0] });
  } catch (err) {
    console.error("Error al actualizar entrega de premio:", err);
    res.status(500).json({ error: "Error al actualizar entrega" });
  }
});

// POST /api/tesoreria/premios — agregar registro manual (se mantiene por compatibilidad)
router.post("/premios", ...soloAdminOTesorero, async (req, res) => {
  const { usuario_id, torneo, tipo, referencia, monto } = req.body;
  if (!usuario_id || !torneo || !tipo || !referencia) {
    return res.status(400).json({ error: "Faltan campos requeridos" });
  }

  try {
    const result = await pool.query(
      `INSERT INTO tesoreria_premios_entregados
         (usuario_id, torneo, tipo, referencia, monto, entregado, confirmado_por)
       VALUES ($1, $2, $3, $4, $5, false, $6)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [usuario_id, torneo, tipo, referencia, monto ?? 0, req.usuario.id]
    );
    res.json({ premio: result.rows[0] ?? null });
  } catch (err) {
    console.error("Error al crear premio:", err);
    res.status(500).json({ error: "Error al crear premio" });
  }
});

// PATCH /api/tesoreria/premios/:id — toggle por id (compatibilidad)
router.patch("/premios/:id", ...soloAdminOTesorero, async (req, res) => {
  const { id } = req.params;

  try {
    const existing = await pool.query(
      `SELECT entregado FROM tesoreria_premios_entregados WHERE id = $1`,
      [id]
    );
    if (existing.rowCount === 0) {
      return res.status(404).json({ error: "Premio no encontrado" });
    }

    const nuevoEstado = !existing.rows[0].entregado;
    const result = await pool.query(
      `UPDATE tesoreria_premios_entregados
       SET entregado = $1,
           fecha_entrega = CASE WHEN $1 THEN NOW() ELSE NULL END,
           confirmado_por = $2
       WHERE id = $3
       RETURNING *`,
      [nuevoEstado, req.usuario.id, id]
    );
    res.json({ premio: result.rows[0] });
  } catch (err) {
    console.error("Error al actualizar premio:", err);
    res.status(500).json({ error: "Error al actualizar premio" });
  }
});

// DELETE /api/tesoreria/premios/:id
router.delete("/premios/:id", ...soloAdminOTesorero, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query(`DELETE FROM tesoreria_premios_entregados WHERE id = $1`, [id]);
    res.json({ mensaje: "✅ Premio eliminado" });
  } catch (err) {
    console.error("Error al eliminar premio:", err);
    res.status(500).json({ error: "Error al eliminar premio" });
  }
});

// ─────────────────────────────────────────────
// RESPALDO Y LIMPIEZA POR TEMPORADA
// Antes de empezar a trabajar un año nuevo, se respalda el estado actual de
// pagos y premios entregados (tesoreria_historico, tabla propia -- no
// depende de que el usuario siga activo ni exista en otra tabla) y recién
// después se limpian tesoreria_pagos y tesoreria_premios_entregados para
// partir de cero. tesoreria_configuracion (cuotas/premios configurados) no
// se toca: normalmente se reutiliza o se ajusta manualmente temporada a
// temporada.
// ─────────────────────────────────────────────

async function asegurarTablaHistorico() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tesoreria_historico (
      id SERIAL PRIMARY KEY,
      anio INTEGER NOT NULL,
      torneo TEXT NOT NULL,
      tipo TEXT NOT NULL, -- 'pago' | 'premio'
      subtipo TEXT, -- para premios: 'jornada' | 'fase_grupos' | 'acumulado_1' | 'acumulado_2' | 'acumulado_3'; null en pagos
      usuario_id INTEGER,
      usuario_nombre TEXT NOT NULL,
      referencia TEXT,
      monto NUMERIC DEFAULT 0,
      estado BOOLEAN DEFAULT false, -- pagado (pago) / entregado (premio)
      fecha TIMESTAMP,
      creado_en TIMESTAMP DEFAULT NOW()
    )
  `);
  // La tabla pudo haberse creado con una versión anterior del esquema (sin
  // 'subtipo') si /respaldo-anios ya se había llamado antes de este cambio.
  await pool.query(`ALTER TABLE tesoreria_historico ADD COLUMN IF NOT EXISTS subtipo TEXT`);
}

// Orden fijo de torneos para listar cuotas y premios siempre en el mismo orden.
const TORNEOS_ORDEN = ["torneo_nacional", "libertadores", "sudamericana", "mundial"];
const TORNEOS_LABEL = {
  torneo_nacional: "Torneo Nacional",
  libertadores: "Copa Libertadores",
  sudamericana: "Copa Sudamericana",
  mundial: "Mundial de Clubes",
};

function posicionTorneo(torneo) {
  const idx = TORNEOS_ORDEN.indexOf(torneo);
  return idx === -1 ? TORNEOS_ORDEN.length : idx;
}

// Orden de premios dentro de cada torneo: jornadas ascendente (J1, J2, ...),
// luego fase de grupos, luego acumulado 1°/2°/3°.
function claveOrdenPremio(subtipo, referencia) {
  if (subtipo === "jornada") {
    const n = parseInt(String(referencia).replace(/\D/g, ""), 10);
    return Number.isFinite(n) ? n : 0;
  }
  if (subtipo === "fase_grupos") return 1000;
  if (subtipo === "acumulado_1") return 2000;
  if (subtipo === "acumulado_2") return 2001;
  if (subtipo === "acumulado_3") return 2002;
  return 9999;
}

// Ordena un listado crudo de tesoreria_historico: primero todas las cuotas
// (separadas por torneo), luego todos los premios (agrupados por torneo y en
// orden ascendente J1, J2, ... + fase de grupos + acumulado). Se usa tanto
// para la vista web como para el PDF, así ambos quedan siempre coordinados.
function ordenarHistorico(filas) {
  const pagos = filas
    .filter((f) => f.tipo === "pago")
    .sort((a, b) => posicionTorneo(a.torneo) - posicionTorneo(b.torneo) || a.usuario_nombre.localeCompare(b.usuario_nombre));
  const premios = filas
    .filter((f) => f.tipo === "premio")
    .sort((a, b) =>
      posicionTorneo(a.torneo) - posicionTorneo(b.torneo) ||
      claveOrdenPremio(a.subtipo, a.referencia) - claveOrdenPremio(b.subtipo, b.referencia) ||
      a.usuario_nombre.localeCompare(b.usuario_nombre)
    );
  return { pagos, premios };
}

// GET /api/tesoreria/respaldo-anios — años ya respaldados (para el selector del admin)
router.get("/respaldo-anios", ...soloAdminOTesorero, async (req, res) => {
  try {
    await asegurarTablaHistorico();
    const result = await pool.query(
      `SELECT anio, COUNT(*) AS registros FROM tesoreria_historico GROUP BY anio ORDER BY anio DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener años respaldados de tesorería:", err);
    res.status(500).json({ error: "Error al obtener años respaldados" });
  }
});

// GET /api/tesoreria/historico?anio=2026
router.get("/historico", ...soloAdminOTesorero, async (req, res) => {
  const anio = parseInt(req.query.anio, 10);
  if (!anio) return res.status(400).json({ error: "Falta el parámetro 'anio'" });

  try {
    await asegurarTablaHistorico();
    const result = await pool.query(`SELECT * FROM tesoreria_historico WHERE anio = $1`, [anio]);
    const { pagos, premios } = ordenarHistorico(result.rows);
    res.json({ pagos, premios });
  } catch (err) {
    console.error("Error al obtener histórico de tesorería:", err);
    res.status(500).json({ error: "Error al obtener histórico de tesorería" });
  }
});

// GET /api/tesoreria/historico/:anio/pdf — informe en PDF del respaldo de un año
router.get("/historico/:anio/pdf", ...soloAdminOTesorero, async (req, res) => {
  const anio = parseInt(req.params.anio, 10);
  if (!anio) return res.status(400).json({ error: "Falta el parámetro 'anio'" });

  try {
    await asegurarTablaHistorico();
    const result = await pool.query(`SELECT * FROM tesoreria_historico WHERE anio = $1`, [anio]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: `No hay un respaldo guardado para el año ${anio}` });
    }
    const { pagos, premios } = ordenarHistorico(result.rows);
    const pdfBuffer = await generarPdfTesoreriaBuffer({
      anio,
      pagos,
      premios,
      labelTorneo: (torneo) => TORNEOS_LABEL[torneo] || torneo,
    });

    const nombreArchivo = `TesoreriaRespaldo_${anio}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo}"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error("Error al generar PDF de tesorería:", err);
    res.status(500).json({ error: "Error al generar PDF de tesorería" });
  }
});

// POST /api/tesoreria/respaldar — guarda una foto de pagos y premios actuales bajo el año indicado
// Body: { anio }
router.post("/respaldar", ...soloAdminOTesorero, async (req, res) => {
  const anio = parseInt(req.body?.anio, 10);
  if (!anio) return res.status(400).json({ error: "Falta el campo 'anio'" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await asegurarTablaHistorico();

    // Si ya se había respaldado este año antes (ej: se corrigió algo y se
    // volvió a respaldar), se reemplaza en vez de duplicar.
    await client.query(`DELETE FROM tesoreria_historico WHERE anio = $1`, [anio]);

    const pagosResult = await client.query(
      `INSERT INTO tesoreria_historico (anio, torneo, tipo, subtipo, usuario_id, usuario_nombre, referencia, monto, estado, fecha)
       SELECT $1, p.torneo, 'pago', NULL, p.usuario_id, u.nombre, 'Cuota', COALESCE(c.cuota, 0), p.cuota_pagada, p.fecha_pago
       FROM tesoreria_pagos p
       JOIN usuarios u ON u.id = p.usuario_id
       LEFT JOIN tesoreria_configuracion c ON c.torneo = p.torneo
       RETURNING id`,
      [anio]
    );

    // Solo se respaldan los premios que realmente se entregaron: un premio
    // nunca entregado no es dinero que haya salido, así que no tiene sentido
    // guardarlo como si fuera un premio histórico. Además, acumulado_2 y
    // acumulado_3 solo existen como premio real en el Mundial (el único que
    // reparte al 2° y 3° lugar del acumulado) -- si quedaron marcados como
    // "entregado" en otro torneo (por error o por costumbre al tildar toda
    // la lista), igual se excluyen acá para no respaldar un premio que esa
    // competencia nunca repartió.
    const premiosResult = await client.query(
      `INSERT INTO tesoreria_historico (anio, torneo, tipo, subtipo, usuario_id, usuario_nombre, referencia, monto, estado, fecha)
       SELECT $1, pe.torneo, 'premio', pe.tipo, pe.usuario_id, u.nombre, pe.referencia, COALESCE(pe.monto, 0), pe.entregado, pe.fecha_entrega
       FROM tesoreria_premios_entregados pe
       JOIN usuarios u ON u.id = pe.usuario_id
       WHERE pe.entregado = true
         AND (pe.tipo NOT IN ('acumulado_2', 'acumulado_3') OR pe.torneo = 'mundial')
       RETURNING id`,
      [anio]
    );

    await client.query("COMMIT");
    res.json({
      mensaje: `✅ Respaldados ${pagosResult.rowCount} pagos y ${premiosResult.rowCount} premios de ${anio}`,
      pagos: pagosResult.rowCount,
      premios: premiosResult.rowCount,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Error al respaldar tesorería:", err);
    res.status(500).json({ error: "Error al respaldar tesorería" });
  } finally {
    client.release();
  }
});

// DELETE /api/tesoreria/limpiar?anio=2026 — borra pagos y premios entregados actuales
// Exige que ese año ya haya sido respaldado (evita perder datos sin querer).
router.delete("/limpiar", ...soloAdminOTesorero, async (req, res) => {
  const anio = parseInt(req.query.anio, 10);
  if (!anio) return res.status(400).json({ error: "Falta el parámetro 'anio'" });

  try {
    await asegurarTablaHistorico();
    const respaldo = await pool.query(
      `SELECT COUNT(*) AS total FROM tesoreria_historico WHERE anio = $1`,
      [anio]
    );
    if (Number(respaldo.rows[0].total) === 0) {
      return res.status(400).json({
        error: `Primero debes respaldar el año ${anio} antes de limpiar los datos`,
      });
    }

    const pagosResult = await pool.query(`DELETE FROM tesoreria_pagos RETURNING id`);
    const premiosResult = await pool.query(`DELETE FROM tesoreria_premios_entregados RETURNING id`);

    res.json({
      mensaje: `✅ Limpiados ${pagosResult.rowCount} pagos y ${premiosResult.rowCount} premios. Ya puedes empezar a trabajar la nueva temporada.`,
      pagos: pagosResult.rowCount,
      premios: premiosResult.rowCount,
    });
  } catch (err) {
    console.error("Error al limpiar tesorería:", err);
    res.status(500).json({ error: "Error al limpiar tesorería" });
  }
});

export default router;
