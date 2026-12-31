import { pool } from '../db/pool.js';

// Cuando las dos semifinales (ida y vuelta) de la J10 tienen resultado,
// escribe a los ganadores en el partido FINAL. copa: 'libertadores' | 'sudamericana'.
export async function actualizarFinalistasCopa(copa) {
  const tabla = `${copa}_partidos`;
  const { rows: partidos } = await pool.query(`
    SELECT p.*
    FROM ${tabla} p
    INNER JOIN ${copa}_jornadas j ON j.id = p.jornada_id
    WHERE j.numero = 10
    ORDER BY p.id
  `);

  const contraparte = (p) => partidos.find(q =>
    q.nombre_local === p.nombre_visita && q.nombre_visita === p.nombre_local
  );

  const ganadores = [];
  for (const vuelta of partidos) {
    const ida = contraparte(vuelta);
    if (!ida || ida.id > vuelta.id) continue;
    if ([ida.goles_local, ida.goles_visita, vuelta.goles_local, vuelta.goles_visita].some(g => g === null)) continue;

    const globalLocal = Number(ida.goles_visita) + Number(vuelta.goles_local);
    const globalVisita = Number(ida.goles_local) + Number(vuelta.goles_visita);

    if (globalLocal !== globalVisita) {
      ganadores.push(globalLocal > globalVisita ? vuelta.nombre_local : vuelta.nombre_visita);
    } else if (vuelta.penales_local !== null && vuelta.penales_visita !== null) {
      ganadores.push(Number(vuelta.penales_local) > Number(vuelta.penales_visita) ? vuelta.nombre_local : vuelta.nombre_visita);
    }
  }

  const final = partidos.find(p => !contraparte(p));
  if (ganadores.length !== 2 || !final) return;

  await pool.query(
    `UPDATE ${tabla} SET nombre_local = $1, nombre_visita = $2 WHERE id = $3`,
    [ganadores[0], ganadores[1], final.id]
  );
}
