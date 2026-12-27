// routes/homeConfig.js
// Controla qué accesos directos del Home se muestran a todos los usuarios
// (ej: ocultar Mundial o Copa Gino Pérez cuando ya terminaron esa temporada).
import express from "express";
import { pool } from "../db/pool.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";

const router = express.Router();

const CLAVES_VALIDAS = [
  "campeonato",
  "libertadores",
  "sudamericana",
  "mundial",
  "ranking_unificado",
  "ranking_vergonzoso",
  "copa_gino_perez",
];

async function asegurarTabla() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS home_config (
      clave TEXT PRIMARY KEY,
      visible BOOLEAN NOT NULL DEFAULT true
    )
  `);
}

// GET /api/home-config - público, cada clave ausente se asume visible
router.get("/", async (req, res) => {
  try {
    await asegurarTabla();
    const result = await pool.query("SELECT clave, visible FROM home_config");
    const config = {};
    for (const clave of CLAVES_VALIDAS) config[clave] = true;
    for (const row of result.rows) config[row.clave] = row.visible;
    res.json(config);
  } catch (error) {
    console.error("Error al obtener home_config:", error);
    res.status(500).json({ error: "No se pudo obtener la configuración del Home" });
  }
});

// PUT /api/home-config/:clave - solo admin
router.put("/:clave", verifyToken, authorizeRoles("admin"), async (req, res) => {
  const { clave } = req.params;
  const { visible } = req.body;

  if (!CLAVES_VALIDAS.includes(clave)) {
    return res.status(400).json({ error: "Clave de torneo no reconocida" });
  }
  if (typeof visible !== "boolean") {
    return res.status(400).json({ error: "El campo 'visible' debe ser true o false" });
  }

  try {
    await asegurarTabla();
    await pool.query(
      `INSERT INTO home_config (clave, visible) VALUES ($1, $2)
       ON CONFLICT (clave) DO UPDATE SET visible = EXCLUDED.visible`,
      [clave, visible]
    );
    res.json({ success: true, clave, visible });
  } catch (error) {
    console.error("Error al actualizar home_config:", error);
    res.status(500).json({ error: "No se pudo actualizar la configuración del Home" });
  }
});

export default router;
