import { pool } from '../db/pool.js';
import { actualizarFinalistasCopa } from '../utils/actualizarFinalistasCopa.js';
import { crearPartidosFinalesMundial } from '../utils/crearPartidosFinalesMundial.js';
import { claveEquipo, diaEspn, obtenerPartidosEspn } from './espn.js';

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

const COLUMNAS_CLUBES = { local: 'nombre_local', visita: 'nombre_visita', golesLocal: 'goles_local', golesVisita: 'goles_visita' };

// fases: jornadas donde puede caer cada fase de ESPN (en llaves de ida y vuelta, en ese orden)
export const COMPETENCIAS = {
  torneo_nacional: {
    nombre: 'Torneo Nacional', liga: 'chi.1', partidos: 'partidos', jornadas: 'jornadas',
    pronosticos: 'pronosticos',
    url: '/jornada', ...COLUMNAS_CLUBES,
    totalJornadas: 30,
    // Así se llaman en la app (logos y estadísticas)
    nombres: {
      'Universidad de Chile': 'U. de Chile',
      'Universidad Católica': 'U. Católica',
      'Universidad de Concepción': 'U. de Concepción',
    },
  },
  libertadores: {
    nombre: 'Libertadores', liga: 'conmebol.libertadores', partidos: 'libertadores_partidos',
    jornadas: 'libertadores_jornadas', pronosticos: 'libertadores_pronosticos',
    equipos: 'libertadores_equipos', url: '/libertadores/jornada', ...COLUMNAS_CLUBES,
    fases: { 'group-stage': [1, 2, 3, 4, 5, 6], 'round-of-16': [7, 8], quarterfinals: [9], semifinals: [10], final: [10] },
  },
  sudamericana: {
    nombre: 'Sudamericana', liga: 'conmebol.sudamericana', partidos: 'sudamericana_partidos',
    jornadas: 'sudamericana_jornadas', pronosticos: 'sudamericana_pronosticos',
    equipos: 'sudamericana_equipos', url: '/sudamericana/jornada', ...COLUMNAS_CLUBES,
    fases: { 'group-stage': [1, 2, 3, 4, 5, 6], 'knockout-round-playoffs': [7], 'round-of-16': [8], quarterfinals: [9], semifinals: [10], final: [10] },
  },
  mundial: {
    nombre: 'Mundial', liga: 'fifa.world', partidos: 'mundial_partidos', jornadas: 'mundial_jornadas',
    pronosticos: 'mundial_pronosticos',
    equipos: 'mundial_equipos', url: '/mundial/jornada', sedeNeutral: true,
    local: 'equipo_local', visita: 'equipo_visitante', golesLocal: 'resultado_local', golesVisita: 'resultado_visitante',
    fases: { 'group-stage': [1, 2, 3], 'round-of-32': [4], 'round-of-16': [5], quarterfinals: [6], semifinals: [7], '3rd-place-match': [7], final: [7] },
  },
};

export async function prepararColumnasEspn() {
  for (const c of Object.values(COMPETENCIAS)) {
    await pool.query(`
      ALTER TABLE ${c.partidos}
        ADD COLUMN IF NOT EXISTS espn_id TEXT,
        ADD COLUMN IF NOT EXISTS espn_estado TEXT,
        ADD COLUMN IF NOT EXISTS espn_local INTEGER,
        ADD COLUMN IF NOT EXISTS espn_visita INTEGER,
        ADD COLUMN IF NOT EXISTS entretiempo_local INTEGER,
        ADD COLUMN IF NOT EXISTS entretiempo_visita INTEGER
    `);
  }
}

// También cuenta como pendiente un resultado que se haya guardado en blanco desde el admin
const pendiente = (c) => `(espn_estado IS DISTINCT FROM 'FINAL' OR ${c.golesLocal} IS NULL)`;

async function leerPartidos(c, db = pool) {
  const { rows } = await db.query(`
    SELECT p.id, p.jornada_id, j.numero AS jornada, p.fecha, p.espn_id, p.espn_estado,
           p.${c.local} AS local, p.${c.visita} AS visita,
           p.${c.golesLocal} AS goles_local, p.${c.golesVisita} AS goles_visita
           ${c.sedeNeutral ? ', p.subtipo' : ''}
    FROM ${c.partidos} p
    INNER JOIN ${c.jornadas} j ON j.id = p.jornada_id
    ORDER BY p.id
  `);
  return rows;
}

// Busca en la app el partido que corresponde a un evento de ESPN
function buscarPartido(c, partidos, ev) {
  const vinculado = partidos.find(p => p.espn_id === ev.id);
  if (vinculado) return vinculado;

  const [l, v] = [claveEquipo(ev.local), claveEquipo(ev.visita)];
  const neutral = c.sedeNeutral || ev.fase === 'final';
  return partidos.find(p => {
    if (p.espn_id || (c.fases && !c.fases[ev.fase]?.includes(p.jornada))) return false;
    const [pl, pv] = [claveEquipo(p.local), claveEquipo(p.visita)];
    return (pl === l && pv === v) || (neutral && pl === v && pv === l);
  });
}

// Escribe en el partido lo que dice ESPN. El resultado oficial solo se guarda al
// terminar y nunca pisa uno ya ingresado. Devuelve true si guardó un resultado final.
async function aplicarEvento(c, partido, ev) {
  // En sede neutral la app puede tener los equipos en el orden contrario
  const invertido = claveEquipo(partido.local) === claveEquipo(ev.visita);
  const ordenar = (par) => !par ? [null, null] : invertido ? [par[1], par[0]] : par;
  const [gl, gv] = ordenar(ev.goles);
  const [etl, etv] = ordenar(ev.entretiempo);

  await pool.query(
    `UPDATE ${c.partidos}
     SET espn_id = $1, fecha = $2, espn_estado = $3, espn_local = $4, espn_visita = $5,
         entretiempo_local = COALESCE($6, entretiempo_local), entretiempo_visita = COALESCE($7, entretiempo_visita)
     WHERE id = $8`,
    [ev.id, ev.fecha, ev.estado, gl, gv, etl, etv, partido.id]
  );
  if (ev.estado !== 'FINAL') return false;

  const [pl, pv] = ordenar(ev.penales);
  const cambios = [`${c.golesLocal} = $1`, `${c.golesVisita} = $2`];
  const valores = [gl, gv, partido.id];
  if (c === COMPETENCIAS.torneo_nacional) {
    cambios.push(`status = 'FT'`);
  } else if (c === COMPETENCIAS.mundial) {
    valores.push(pl === null ? null : pl > pv ? partido.local : partido.visita);
    cambios.push('quien_avanzo = $4');
  } else {
    valores.push(pl, pv);
    cambios.push('penales_local = $4', 'penales_visita = $5');
  }

  const { rowCount } = await pool.query(
    `UPDATE ${c.partidos} SET ${cambios.join(', ')}
     WHERE id = $3 AND ${c.golesLocal} IS NULL AND ${c.golesVisita} IS NULL`,
    valores
  );
  if (!rowCount) return false;

  Object.assign(partido, { goles_local: gl, goles_visita: gv, penales: pl === null ? '' : ` (${pl}-${pv} pen.)` });
  return true;
}

async function despuesDeResultados(clave, finalizados, notificar) {
  const c = COMPETENCIAS[clave];
  if (clave === 'mundial') {
    const semi = finalizados.find(p => p.jornada === 7 && p.subtipo === 'semifinal');
    if (semi) await crearPartidosFinalesMundial(semi.jornada_id);
  } else if (c.fases && finalizados.some(p => p.jornada === 10)) {
    await actualizarFinalistasCopa(clave);
  }

  if (!notificar) return;
  for (const jornada of new Set(finalizados.map(p => p.jornada))) {
    const marcadores = finalizados
      .filter(p => p.jornada === jornada)
      .map(p => `${p.local} ${p.goles_local}-${p.goles_visita} ${p.visita}${p.penales}`);
    const detalle = marcadores.length <= 3 ? marcadores.join(' · ') : `Se han agregado ${marcadores.length} resultados`;
    await pool.query(
      `INSERT INTO notificaciones (competencia, tipo, tipo_notificacion, mensaje, icono, url, jornada_numero)
       VALUES ($1, 'resultados', 'resultados_agregados', $2, '📊', $3, $4)`,
      [clave, `📊 ${detalle} (${c.nombre}, Jornada ${jornada})`, `${c.url}/${jornada}`, jornada]
    );
  }
}

async function sincronizarEventos(clave, eventos, notificar = true) {
  const c = COMPETENCIAS[clave];
  const partidos = await leerPartidos(c);
  const finalizados = [];
  const sinPartido = [];

  for (const ev of eventos) {
    const partido = buscarPartido(c, partidos, ev);
    // Un fixture recién pegado no debe tomar resultados de una temporada anterior
    const esAntiguo = Date.now() - ev.fecha > 10 * DIA;
    if (!partido || (!partido.espn_id && esAntiguo)) {
      if (!esAntiguo && (!c.fases || c.fases[ev.fase])) sinPartido.push(`${ev.local} vs ${ev.visita}`);
      continue;
    }
    partido.espn_id = ev.id;
    if (await aplicarEvento(c, partido, ev)) finalizados.push(partido);
  }

  if (finalizados.length) await despuesDeResultados(clave, finalizados, notificar);
  return { resultados: finalizados.length, sinPartido };
}

// Revisión amplia: vincula partidos nuevos, actualiza horarios y completa resultados pendientes
export async function sincronizarCompetencia(clave) {
  const c = COMPETENCIAS[clave];
  const { rowCount } = await pool.query(`SELECT 1 FROM ${c.partidos} WHERE ${pendiente(c)} LIMIT 1`);
  if (!rowCount) return { resultados: 0, sinPartido: [] };

  const meses = new Set([-10, 0, 30].map(d => diaEspn(new Date(Date.now() + d * DIA)).slice(0, 6)));
  const eventos = [];
  for (const mes of meses) eventos.push(...await obtenerPartidosEspn(c.liga, mes));
  return sincronizarEventos(clave, eventos);
}

// Revisión corta: solo consulta ESPN si hay partidos que ya empezaron y no han terminado
let revisiones = 0;
let revisando = false;
export async function revisarPartidosEnJuego() {
  if (revisando) return;
  revisando = true;
  // Los que llevan más de 4 horas (suspendidos o atrasados) se consultan cada 30 minutos
  const desde = Date.now() - (revisiones++ % 15 === 0 ? 3 * DIA : 4 * HORA);
  try {
    for (const [clave, c] of Object.entries(COMPETENCIAS)) {
      const { rows } = await pool.query(
        `SELECT fecha FROM ${c.partidos}
         WHERE espn_id IS NOT NULL AND ${pendiente(c)} AND fecha BETWEEN $1 AND $2`,
        [new Date(desde), new Date()]
      );
      for (const dia of new Set(rows.map(r => diaEspn(r.fecha)))) {
        try {
          await sincronizarEventos(clave, await obtenerPartidosEspn(c.liga, dia));
        } catch (error) {
          console.error(`❌ ESPN ${clave} ${dia}:`, error.message);
        }
      }
    }
  } finally {
    revisando = false;
  }
}

export async function sincronizarTodo() {
  for (const clave of Object.keys(COMPETENCIAS)) {
    try {
      await sincronizarCompetencia(clave);
    } catch (error) {
      console.error(`❌ ESPN ${clave}:`, error.message);
    }
  }
}

// En la liga y en fase de grupos ESPN no entrega la fecha: es el enésimo partido de cada equipo.
// En llaves a dos jornadas (octavos de Libertadores) la primera es la ida.
function asignarJornadas(c, eventos) {
  const jugados = {};
  const liga = Array.from({ length: c.totalJornadas || 0 }, (_, i) => i + 1);
  return eventos.map(ev => {
    const posibles = c.fases ? c.fases[ev.fase] : liga;
    if (posibles.length === 1) return { ...ev, jornada: posibles[0] };
    const [l, v] = [ev.local, ev.visita].map(e => `${ev.fase}|${e}`);
    const n = Math.max(jugados[l] || 0, jugados[v] || 0);
    jugados[l] = jugados[v] = n + 1;
    return { ...ev, jornada: posibles[n] };
  });
}

async function importarEquipos(db, c, eventos) {
  const { rows } = await db.query(`SELECT nombre, grupo FROM ${c.equipos}`);
  const existentes = new Map(rows.map(e => [claveEquipo(e.nombre), e]));
  const equipos = new Map();
  for (const ev of eventos.filter(e => e.fase === 'group-stage')) {
    for (const nombre of [ev.local, ev.visita]) {
      if (!equipos.has(nombre)) equipos.set(nombre, { nombre, grupo: ev.grupo, paises: {} });
    }
    const { paises } = equipos.get(ev.local);
    if (ev.pais) paises[ev.pais] = (paises[ev.pais] || 0) + 1;
  }

  let creados = 0;
  const porGrupo = {};
  for (const { nombre, grupo, paises } of equipos.values()) {
    const posicion = porGrupo[grupo] = (porGrupo[grupo] || 0) + 1;
    if (existentes.has(claveEquipo(nombre))) continue;
    // El país del club es donde más juega de local
    const pais = c.sedeNeutral ? '' : Object.entries(paises).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    await db.query(
      `INSERT INTO ${c.equipos} (nombre, grupo, posicion_grupo, pais) VALUES ($1, $2, $3, $4)`,
      [nombre, grupo, posicion, pais]
    );
    creados++;
  }
  return creados;
}

// Crea los partidos que falten de la temporada y actualiza fecha y hora de los que ya
// están. Nunca borra ni duplica, así que se puede repetir cuando haya novedades.
export async function importarFixture(clave, temporada) {
  const c = COMPETENCIAS[clave];
  // La Final y el 3er lugar los crea la app al terminar las semifinales
  const eventos = asignarJornadas(c, (await obtenerPartidosEspn(c.liga, temporada))
    .filter(ev => !c.fases || (c.fases[ev.fase] && !['final', '3rd-place-match'].includes(ev.fase))));

  const db = await pool.connect();
  const creados = {};
  let equipos = 0;
  let horarios = 0;
  try {
    await db.query('BEGIN');
    const { rows: jornadas } = await db.query(`SELECT id, numero FROM ${c.jornadas}`);
    const jornadaId = new Map(jornadas.map(j => [j.numero, j.id]));
    const partidos = await leerPartidos(c, db);
    if (!c.fases && partidos.some(p => p.fecha && p.fecha.getFullYear() !== temporada)) {
      throw new Error('todavía hay partidos de otra temporada. Elimina primero los datos del torneo anterior');
    }
    // Con partidos ya reprogramados el orden deja de indicar la jornada
    const enJornada = (n) => eventos.filter(ev => ev.jornada === n).length;
    if (!c.fases && !partidos.length && eventos.some(ev => enJornada(ev.jornada) !== enJornada(1))) {
      throw new Error('hay partidos reprogramados y no se puede saber su jornada. Pega el fixture a mano y vuelve a importar para traer las fechas');
    }
    if (c.equipos) equipos = await importarEquipos(db, c, eventos);

    // Si un equipo ya está en la app con otra escritura, se respeta esa
    const nombres = new Map(partidos.flatMap(p => [p.local, p.visita]).map(n => [claveEquipo(n), n]));
    const nombre = (n) => nombres.get(claveEquipo(n)) || c.nombres?.[n] || n;

    for (const ev of eventos) {
      const existente = buscarPartido(c, partidos, ev);
      if (existente) {
        await db.query(`UPDATE ${c.partidos} SET espn_id = $1, fecha = $2 WHERE id = $3`, [ev.id, ev.fecha, existente.id]);
        if (existente.fecha?.getTime() !== ev.fecha.getTime()) horarios++;
        existente.espn_id = ev.id;
        continue;
      }
      if (!c.fases && !ev.jornada) continue;
      if (c.totalJornadas && !jornadaId.has(ev.jornada)) {
        const { rows } = await db.query(`INSERT INTO ${c.jornadas} (numero, cerrada) VALUES ($1, false) RETURNING id`, [ev.jornada]);
        jornadaId.set(ev.jornada, rows[0].id);
      }
      if (!jornadaId.has(ev.jornada)) throw new Error(`No existe la jornada ${ev.jornada} para ${ev.local} vs ${ev.visita}`);

      const columnas = ['jornada_id', c.local, c.visita, 'fecha', 'bonus', 'espn_id'];
      const valores = [jornadaId.get(ev.jornada), nombre(ev.local), nombre(ev.visita), ev.fecha, 1, ev.id];
      if (c.sedeNeutral) {
        columnas.push('grupo', 'subtipo');
        valores.push(ev.grupo, ev.fase === 'semifinals' ? 'semifinal' : null);
      } else if (!c.fases) {
        columnas.push('status');
        valores.push('NS');
      }
      await db.query(
        `INSERT INTO ${c.partidos} (${columnas.join(', ')}) VALUES (${valores.map((_, i) => `$${i + 1}`).join(', ')})`,
        valores
      );
      creados[ev.jornada] = (creados[ev.jornada] || 0) + 1;
    }

    // En las copas la J10 lleva la FINAL con equipos por definir desde el comienzo
    const semis = eventos.filter(ev => ev.fase === 'semifinals');
    if (!c.sedeNeutral && semis.length && !partidos.some(p => p.jornada === 10)) {
      await db.query(
        `INSERT INTO ${c.partidos} (jornada_id, ${c.local}, ${c.visita}, fecha, bonus) VALUES ($1, 'Ganador SF1', 'Ganador SF2', $2, 1)`,
        [jornadaId.get(10), semis.at(-1).fecha]
      );
      creados[10]++;
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }

  // Si se importa con la temporada en curso, completa lo ya jugado sin avisar partido por partido
  const { resultados } = await sincronizarEventos(clave, eventos, false);
  const porConfirmar = eventos.filter(ev => ev.horaPorConfirmar).length;
  return { encontrados: eventos.length, equipos, creados, horarios, porConfirmar, resultados };
}

// Jornada que muestran por defecto los selectores. Una jornada ya cerrada se sigue
// mostrando mientras se juega y hasta un día después de su último partido.
export async function jornadaActual(clave) {
  const c = COMPETENCIAS[clave];
  const { rows } = await pool.query(
    `SELECT j.numero, j.cerrada,
            COUNT(p.id) > 0 AND COUNT(p.id) = COUNT(p.${c.golesLocal}) AS jugada,
            COALESCE(BOOL_OR(p.fecha BETWEEN $1 AND $2), false) AS en_curso
     FROM ${c.jornadas} j
     LEFT JOIN ${c.partidos} p ON p.jornada_id = j.id
     WHERE j.numero <> 999
     GROUP BY j.id, j.numero, j.cerrada
     ORDER BY j.numero`,
    [new Date(Date.now() - DIA), new Date(Date.now() + 7 * DIA)]
  );
  if (!rows.length) return { ingresar: null, ver: null };

  const proxima = rows.findIndex(j => !j.cerrada && !j.jugada);
  if (proxima === -1) return { ingresar: rows.at(-1).numero, ver: rows.at(-1).numero };
  const anterior = rows[proxima - 1];
  return {
    ingresar: rows[proxima].numero,
    ver: anterior?.en_curso ? anterior.numero : rows[proxima].numero,
  };
}

// Todos los partidos de la jornada, también los que aún no empiezan. La final de las
// copas se omite mientras no se conozcan los finalistas.
export async function marcadoresJornada(clave, numero) {
  const c = COMPETENCIAS[clave];
  const { rows } = await pool.query(
    `SELECT p.id, p.${c.local} AS local, p.${c.visita} AS visita, p.fecha,
            CASE WHEN p.${c.golesLocal} IS NOT NULL THEN 'FINAL' ELSE p.espn_estado END AS estado,
            COALESCE(p.${c.golesLocal}, p.espn_local) AS goles_local,
            COALESCE(p.${c.golesVisita}, p.espn_visita) AS goles_visita,
            p.entretiempo_local, p.entretiempo_visita
            ${c.sedeNeutral ? ', p.quien_avanzo' : c.fases ? ', p.penales_local, p.penales_visita' : ''}
     FROM ${c.partidos} p
     INNER JOIN ${c.jornadas} j ON j.id = p.jornada_id
     WHERE j.numero = $1 AND p.${c.local} NOT LIKE 'Ganador SF%'
     ORDER BY p.fecha, p.id`,
    [numero]
  );
  return rows;
}
