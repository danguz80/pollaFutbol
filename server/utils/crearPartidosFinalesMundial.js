import { pool } from '../db/pool.js';

// Con ambas semifinales de la J7 definidas, crea la Final y el 3er Lugar (si no
// existen) y copia los pronósticos virtuales de quienes acertaron el cruce.
export async function crearPartidosFinalesMundial(jornadaId) {
  const semis = await pool.query(`
    SELECT p.id, p.equipo_local, p.equipo_visitante, p.resultado_local, p.resultado_visitante, p.quien_avanzo
    FROM mundial_partidos p
    INNER JOIN mundial_jornadas mj ON p.jornada_id = mj.id
    WHERE mj.numero = 7 AND p.subtipo = 'semifinal' AND p.resultado_local IS NOT NULL AND p.resultado_visitante IS NOT NULL
    ORDER BY p.id
  `);

  if (semis.rows.length >= 2) {
    const getGanadorPerdedor = (rl, rv, quienAvanzo, local, visita) => {
      const l = Number(rl), v = Number(rv);
      let winner, loser;
      if (l > v) { winner = local; loser = visita; }
      else if (v > l) { winner = visita; loser = local; }
      else { winner = quienAvanzo || local; loser = winner === local ? visita : local; }
      return { winner, loser };
    };

    const s1 = getGanadorPerdedor(semis.rows[0].resultado_local, semis.rows[0].resultado_visitante, semis.rows[0].quien_avanzo, semis.rows[0].equipo_local, semis.rows[0].equipo_visitante);
    const s2 = getGanadorPerdedor(semis.rows[1].resultado_local, semis.rows[1].resultado_visitante, semis.rows[1].quien_avanzo, semis.rows[1].equipo_local, semis.rows[1].equipo_visitante);

    const existing = await pool.query(
      `SELECT subtipo FROM mundial_partidos WHERE jornada_id = $1 AND subtipo IN ('final','tercero_lugar')`,
      [jornadaId]
    );
    const existSubtipos = new Set(existing.rows.map(r => r.subtipo));

    if (!existSubtipos.has('tercero_lugar')) {
      await pool.query(
        `INSERT INTO mundial_partidos (jornada_id, equipo_local, equipo_visitante, bonus, subtipo) VALUES ($1,$2,$3,1,'tercero_lugar')`,
        [jornadaId, s1.loser, s2.loser]
      );
      console.log(`✅ Partido 3er Lugar creado: ${s1.loser} vs ${s2.loser}`);
    }
    if (!existSubtipos.has('final')) {
      await pool.query(
        `INSERT INTO mundial_partidos (jornada_id, equipo_local, equipo_visitante, bonus, subtipo) VALUES ($1,$2,$3,2,'final')`,
        [jornadaId, s1.winner, s2.winner]
      );
      console.log(`✅ Partido Final creado: ${s1.winner} vs ${s2.winner}`);
    }

    // Copiar pronósticos virtuales a mundial_pronosticos para los partidos recién creados
    const partidosFinales = await pool.query(
      `SELECT id, equipo_local, equipo_visitante, subtipo FROM mundial_partidos WHERE jornada_id=$1 AND subtipo IN ('final','tercero_lugar')`,
      [jornadaId]
    );
    for (const pf of partidosFinales.rows) {
      const virtualPreds = await pool.query(`
        SELECT pvf.usuario_id, pvf.resultado_local, pvf.resultado_visitante, pvf.quien_avanza,
               pfv1.equipo as eq1, pfv2.equipo as eq2
        FROM mundial_pronosticos_virtual_final pvf
        INNER JOIN mundial_pronosticos_final_virtual pfv1 ON pfv1.usuario_id=pvf.usuario_id AND pfv1.posicion=(CASE WHEN pvf.tipo='final' THEN 1 ELSE 3 END)
        INNER JOIN mundial_pronosticos_final_virtual pfv2 ON pfv2.usuario_id=pvf.usuario_id AND pfv2.posicion=(CASE WHEN pvf.tipo='final' THEN 2 ELSE 4 END)
        WHERE pvf.tipo=$1 AND pvf.resultado_local IS NOT NULL`, [pf.subtipo]);

      for (const vp of virtualPreds.rows) {
        const realTeams = new Set([pf.equipo_local, pf.equipo_visitante]);
        if (realTeams.has(vp.eq1) && realTeams.has(vp.eq2)) {
          await pool.query(
            `INSERT INTO mundial_pronosticos (usuario_id, jornada_id, partido_id, resultado_local, resultado_visitante, quien_avanza)
             VALUES ($1,$2,$3,$4,$5,$6)
             ON CONFLICT (usuario_id, partido_id) DO UPDATE SET resultado_local=$4, resultado_visitante=$5, quien_avanza=$6, actualizado_en=NOW()`,
            [vp.usuario_id, jornadaId, pf.id, vp.resultado_local, vp.resultado_visitante, vp.quien_avanza || null]
          );
        }
      }
      console.log(`✅ Pronósticos virtuales copiados para ${pf.subtipo} (partido ${pf.id})`);
    }
  }
}
