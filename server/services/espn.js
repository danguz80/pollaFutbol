// Lectura del marcador público de ESPN (gratis, sin clave). No es una API oficial:
// si algún día cambia, el ingreso manual de resultados sigue funcionando igual.
const BASE_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

// Nombres de ESPN que difieren de los que usa la app para sus logos
const ALIAS = {
  'Colo Colo': 'Colo-Colo',
  'Everton CD': 'Everton',
  'La Serena': 'Deportes La Serena',
  'Deportes Concepcion': 'Deportes Concepción',
  'Atlético Junior': 'Junior',
  'UCV FC': 'Universidad Central de Venezuela',
  'Independiente Santa Fe': 'Santa Fe',
  'Universidad Católica (Quito)': 'Universidad Católica Ecuador',
  'Racing Club': 'Racing',
  'Racing (Montevideo)': 'Racing Montevideo',
  'Libertad (Ecuador)': 'Libertad Ecuador',
  'Deportivo Recoleta': 'Recoleta',
  'Club Olimpia': 'Olimpia',
  'Atlético-MG': 'Atlético Mineiro',
  'Cienciano del Cusco': 'Cienciano',
  'Red Bull Bragantino': 'Bragantino',
  'Corea del Sur': 'República de Corea',
  'Chequia': 'República Checa',
  'Qatar': 'Catar',
  'Curacao': 'Curazao',
  'Arabia Saudita': 'Arabia Saudí',
  'República Democrática del Congo': 'RD Congo',
};

const PAISES = {
  Argentina: 'ARG', Bolivia: 'BOL', Brasil: 'BRA', Chile: 'CHI', Colombia: 'COL',
  Ecuador: 'ECU', Paraguay: 'PAR', 'Perú': 'PER', Uruguay: 'URU', Venezuela: 'VEN',
};

// Clave para comparar nombres escritos de distinta forma:
// "U. Católica" = "Universidad Católica", "Colo Colo" = "Colo-Colo", "Flamengo (BRA)" = "Flamengo"
export function claveEquipo(nombre) {
  return (nombre || '')
    .replace(/\s*\([A-Z]{3}\)\s*$/, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^u\.?\s*(?=la calera|espanola)/, 'union ')
    .replace(/^(u\.|u\s|univ\.?\s)\s*/, 'universidad ')
    .replace(/^(deportes|dep\.|cd)\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

function leerEstado(status) {
  const { name, state, completed } = status.type;
  if (completed && /FULL_TIME|FINAL/.test(name)) return 'FINAL';
  if (state !== 'in') return null;
  if (name === 'STATUS_HALFTIME') return 'ENTRETIEMPO';
  if (status.period === 1) return '1T';
  if (status.period === 2) return '2T';
  return status.period === 5 ? 'PENALES' : 'ALARGUE';
}

// Marcador al final del primer tiempo. Se arma con el minuto de cada gol, así se
// obtiene aunque el servidor no haya consultado justo durante el entretiempo.
function leerEntretiempo(comp, estado, local, visita) {
  const marcador = [Number(local.score), Number(visita.score)];
  if (estado === 'ENTRETIEMPO') return marcador;
  if (!estado || estado === '1T') return null;

  const primerTiempo = [0, 0];
  const total = [0, 0];
  for (const d of comp.details || []) {
    if (!d.scoringPlay || d.shootout) continue;
    const i = d.team?.id === local.team.id ? 0 : 1;
    total[i] += d.scoreValue;
    if (parseInt(d.clock?.displayValue) <= 45) primerTiempo[i] += d.scoreValue;
  }
  // Si el detalle no suma el marcador (p. ej. partido resuelto por secretaría), no es confiable
  return total[0] === marcador[0] && total[1] === marcador[1] ? primerTiempo : null;
}

function normalizarEvento(e) {
  const comp = e.competitions[0];
  const local = comp.competitors.find(c => c.homeAway === 'home');
  const visita = comp.competitors.find(c => c.homeAway === 'away');
  // ESPN publica cruces con equipos por definir ("TBD"): todavía no sirven
  if (!local || !visita || [local, visita].some(c => /^TBD\b/.test(c.team.displayName))) return null;

  const status = comp.status || e.status;
  const estado = leerEstado(status);
  const nombre = (c) => ALIAS[c.team.displayName] || c.team.displayName;
  const penales = [local.shootoutScore, visita.shootoutScore];

  return {
    id: String(e.id),
    fecha: new Date(e.date),
    horaPorConfirmar: comp.timeValid === false,
    fase: e.season?.slug,
    grupo: comp.group?.name?.match(/^Grupo ([A-Z])$/)?.[1] || null,
    pais: PAISES[comp.venue?.address?.country] || '',
    local: nombre(local),
    visita: nombre(visita),
    estado,
    goles: estado ? [Number(local.score), Number(visita.score)] : null,
    entretiempo: leerEntretiempo(comp, estado, local, visita),
    penales: status.type.name === 'STATUS_FINAL_PEN' && penales.every(p => p != null) ? penales.map(Number) : null,
  };
}

// fechas: 'AAAA' (temporada), 'AAAAMM' (mes) o 'AAAAMMDD' (día, en hora de Nueva York)
export async function obtenerPartidosEspn(liga, fechas) {
  const url = `${BASE_URL}/${liga}/scoreboard?dates=${fechas}&limit=1000&lang=es&region=cl`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`ESPN respondió ${res.status} para ${liga} (${fechas})`);
  const { events = [] } = await res.json();
  return events
    .map(normalizarEvento)
    .filter(Boolean)
    .sort((a, b) => a.fecha - b.fecha || a.id - b.id);
}

// ESPN agrupa los partidos por día según la hora de Nueva York
export function diaEspn(fecha) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(fecha).replace(/-/g, '');
}
