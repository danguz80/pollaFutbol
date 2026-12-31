import { pool } from '../db/pool.js';
import { calcularPuntosNacional } from '../routes/pronosticos.js';
import { calcularPuntosLibertadores } from '../routes/calcularPuntosLibertadores.js';
import { calcularPuntosSudamericana } from '../routes/calcularPuntosSudamericana.js';
import { calcularPuntosMundial } from '../routes/calcularPuntosMundial.js';
import { COMPETENCIAS } from './espnSync.js';

const CALCULAR = {
  torneo_nacional: calcularPuntosNacional,
  libertadores: calcularPuntosLibertadores,
  sudamericana: calcularPuntosSudamericana,
  mundial: calcularPuntosMundial,
};

// Lo último calculado por jornada, para no repetir el cálculo si no cambió nada
const calculadas = new Map();

// Jornadas que ya empezaron. La firma cambia cuando cambia un marcador (también el
// parcial), un bonus o un pronóstico; `reciente` = jugó algún partido en los últimos 3 días.
async function jornadasEmpezadas(c) {
  const ahora = new Date();
  const { rows } = await pool.query(`
    SELECT j.numero,
           MAX(p.fecha) FILTER (WHERE p.fecha <= $1) >= $2 AS reciente,
           md5(string_agg((to_jsonb(p) - $3::text[])::text, '' ORDER BY p.id) || COALESCE((
             SELECT string_agg((to_jsonb(x) - 'puntos')::text, '' ORDER BY x.id)
             FROM ${c.pronosticos} x
             INNER JOIN ${c.partidos} y ON y.id = x.partido_id
             WHERE y.jornada_id = j.id
           ), '')) AS firma
    FROM ${c.jornadas} j
    INNER JOIN ${c.partidos} p ON p.jornada_id = j.id
    GROUP BY j.id, j.numero
    HAVING MIN(p.fecha) <= $1
    ORDER BY j.numero
  `, [
    ahora,
    new Date(ahora - 3 * 24 * 60 * 60 * 1000),
    ['fecha', 'status', 'espn_id', 'espn_estado', 'entretiempo_local', 'entretiempo_visita'],
  ]);
  return rows;
}

// Si un partido se suspende en pleno juego, su marcador parcial deja de contar
async function quitarPuntosSinMarcador(c) {
  await pool.query(`
    UPDATE ${c.pronosticos} x SET puntos = 0
    FROM ${c.partidos} p
    WHERE p.id = x.partido_id AND x.puntos > 0
      AND p.${c.golesLocal} IS NULL AND p.espn_local IS NULL
  `);
}

export async function calcularPuntosAutomaticos() {
  for (const [clave, c] of Object.entries(COMPETENCIAS)) {
    try {
      await quitarPuntosSinMarcador(c);
      const jornadas = await jornadasEmpezadas(c);
      const id = (j) => `${clave}-${j.numero}`;
      const primera = jornadas.find(j => j.reciente && calculadas.get(id(j)) !== j.firma);
      if (!primera) continue;

      // Un partido atrasado puede cambiar los clasificados de las jornadas siguientes
      for (const j of jornadas.filter(j => j.numero >= primera.numero)) {
        await CALCULAR[clave](j.numero);
        calculadas.set(id(j), j.firma);
      }
    } catch (error) {
      console.error(`❌ Puntos automáticos ${clave}:`, error.message);
    }
  }
}
