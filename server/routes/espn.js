import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { COMPETENCIAS, importarFixture, jornadaActual, marcadoresJornada, sincronizarCompetencia } from '../services/espnSync.js';

const router = express.Router();

router.param('competencia', (req, res, next, clave) => {
  if (!Object.hasOwn(COMPETENCIAS, clave)) return res.status(404).json({ error: 'Competencia no reconocida' });
  next();
});

// GET /api/espn/:competencia/jornada/:numero → marcadores en juego, entretiempo y finales
router.get('/:competencia/jornada/:numero', async (req, res) => {
  const numero = Number(req.params.numero);
  if (!Number.isInteger(numero)) return res.status(400).json({ error: 'Jornada inválida' });
  try {
    res.json(await marcadoresJornada(req.params.competencia, numero));
  } catch (error) {
    console.error('Error obteniendo marcadores:', error);
    res.status(500).json({ error: 'No se pudieron obtener los marcadores' });
  }
});

// GET /api/espn/:competencia/jornada-actual → jornada por defecto de los selectores
router.get('/:competencia/jornada-actual', async (req, res) => {
  try {
    res.json(await jornadaActual(req.params.competencia));
  } catch (error) {
    console.error('Error obteniendo la jornada actual:', error);
    res.status(500).json({ error: 'No se pudo obtener la jornada actual' });
  }
});

// POST /api/espn/:competencia/sincronizar → actualizar horarios y resultados ahora
router.post('/:competencia/sincronizar', verifyToken, authorizeRoles('admin'), async (req, res) => {
  try {
    res.json(await sincronizarCompetencia(req.params.competencia));
  } catch (error) {
    console.error('Error sincronizando con ESPN:', error);
    res.status(502).json({ error: `No se pudieron actualizar los resultados: ${error.message}` });
  }
});

// POST /api/espn/:competencia/importar { temporada } → crear los partidos que falten y actualizar fecha y hora
router.post('/:competencia/importar', verifyToken, authorizeRoles('admin'), async (req, res) => {
  const { competencia } = req.params;
  const temporada = Number(req.body?.temporada);
  if (!Number.isInteger(temporada) || temporada < 2020 || temporada > 2100) {
    return res.status(400).json({ error: 'Temporada inválida' });
  }
  try {
    res.json(await importarFixture(competencia, temporada));
  } catch (error) {
    console.error('Error importando fixture desde ESPN:', error);
    res.status(502).json({ error: `No se pudo importar el fixture: ${error.message}` });
  }
});

export default router;
