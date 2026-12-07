import PDFDocument from 'pdfkit';

// Generador del PDF "Resumen del Año": repasa, para cada competencia jugada
// en la temporada, el detalle de ganadores por jornada + ranking acumulado
// final, agrega el Ranking de la Vergüenza, el Ranking Unificado del año en
// curso y el Ranking Unificado Histórico, y una tabla de tesorería. Mismo
// enfoque que pdfFinal.js: pdfkit puro (sin Chromium/Puppeteer) porque el
// plan Starter de Render (512MB) no soporta levantar un Chromium por PDF.
// Este módulo es puramente de presentación: el caller (server/routes/
// resumenAnio.js) arma toda la data ya formateada y acá solo se dibuja.

const COLOR_PRIMARY = '#1e3c72';
const COLOR_GOLD = '#b8860b';
const COLOR_TEXT = '#222222';
const COLOR_MUTED = '#777777';
const COLOR_POSITIVO = '#1a7a3c';
const COLOR_ROW_BORDER = '#dddddd';
const COLOR_HEADER_BG = '#f0f0f0';
const COLOR_VERGUENZA_BG = '#999999';
const COLOR_VERGUENZA_TEXT = '#ffffff';

const MARGIN = 36;
const PAD_X = 4;
const PAD_Y = 3;

/**
 * @param {Object} datos
 * @param {number} datos.anio
 * @param {string} datos.introTexto
 * @param {string} datos.outroTexto
 * @param {Array<CompetenciaResumen>} datos.competencias
 * @param {{sinTitulo: Array<{nombre:string}>, ultimosLugares: Array<{competencia:string, nombre:string, puntos:number}>}} datos.vergonzosa
 * @param {{porPuntos: Array, porPromedio: Array}} datos.unificadoActual
 * @param {{porPuntos: Array, porPromedio: Array}} datos.unificadoHistorico
 * @param {Array<FilaTesoreria>} datos.tesoreria
 *
 * CompetenciaResumen = {
 *   nombre: string,
 *   topPorJornada: Array<{jornada:number, filas: Array<{posicion:number, nombre:string, puntos:number}>}>,
 *   ganadoresPorJornada: Array<{jornada:number, nombres: string[]}>,
 *   totalJornadasGanadas: Array<{nombre:string, total:number}>,
 *   rankingAcumulado: Array<{posicion:number, nombre:string, puntos:number}>
 * }
 * FilaTesoreria = { usuario, competencia, jornadaTexto, acumuladoTexto, montoTotal, montoTotalGeneral, finDeGrupo }
 * @returns {Promise<Buffer>}
 */
export function generarPdfResumenAnioBuffer(datos) {
  const {
    anio,
    introTexto,
    outroTexto,
    competencias = [],
    vergonzosa = { sinTitulo: [], ultimosLugares: [] },
    unificadoActual = { porPuntos: [], porPromedio: [] },
    unificadoHistorico = { porPuntos: [], porPromedio: [] },
    tesoreria = []
  } = datos;

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width - MARGIN * 2;

      // ---- Portada / Intro ----
      doc.font('Helvetica-Bold').fontSize(20).fillColor(COLOR_PRIMARY)
        .text(`RESUMEN DEL AÑO ${anio}`, MARGIN, MARGIN, { width: pageWidth, align: 'center' });
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(11).fillColor(COLOR_TEXT)
        .text('Torneo de Competencias', { width: pageWidth, align: 'center' });
      const fechaTexto = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
      doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_MUTED)
        .text(`Fecha de generación: ${fechaTexto}`, { width: pageWidth, align: 'center' });
      doc.moveDown(0.5);
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + pageWidth, doc.y).lineWidth(2).strokeColor(COLOR_PRIMARY).stroke();
      doc.moveDown(0.8);

      if (introTexto) {
        doc.font('Helvetica-Oblique').fontSize(10.5).fillColor(COLOR_TEXT)
          .text(introTexto, MARGIN, doc.y, { width: pageWidth, align: 'justify' });
        doc.moveDown(1);
      }

      // ---- Una sección por competencia ----
      competencias.forEach((comp) => {
        asegurarEspacio(doc, 60);
        doc.moveDown(0.5);
        dibujarBandaTitulo(doc, pageWidth, comp.nombre.toUpperCase());

        if (comp.topPorJornada && comp.topPorJornada.length > 0) {
          dibujarSubtitulo(doc, pageWidth, 'TOP 3 POR JORNADA');
          dibujarTabla(doc, pageWidth,
            [
              { h: 'Jornada', f: 0.12, align: 'center' },
              { h: '1°', f: 0.29 },
              { h: '2°', f: 0.29 },
              { h: '3°', f: 0.30 }
            ],
            comp.topPorJornada.map(j => {
              const celda = (pos) => {
                const f = j.filas.find(x => x.posicion === pos);
                return f ? `${f.nombre} (${f.puntos})` : '-';
              };
              return { cells: [String(j.jornada), celda(1), celda(2), celda(3)] };
            })
          );
        }

        if (comp.ganadoresPorJornada && comp.ganadoresPorJornada.length > 0) {
          dibujarSubtitulo(doc, pageWidth, 'GANADORES POR JORNADA');
          dibujarTabla(doc, pageWidth,
            [{ h: 'Jornada', f: 0.2, align: 'center' }, { h: 'Ganador(es)', f: 0.8 }],
            comp.ganadoresPorJornada.map(g => ({ cells: [String(g.jornada), g.nombres.join(', ')] }))
          );
        }

        if (comp.totalJornadasGanadas && comp.totalJornadasGanadas.length > 0) {
          dibujarSubtitulo(doc, pageWidth, 'RANKING DE JORNADAS GANADAS');
          dibujarTabla(doc, pageWidth,
            [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Jornadas Ganadas', f: 0.30, align: 'center' }],
            comp.totalJornadasGanadas.map((g, idx) => ({ cells: [String(idx + 1), g.nombre, String(g.total)], destacada: idx < 3 }))
          );
        }

        if (comp.rankingAcumulado && comp.rankingAcumulado.length > 0) {
          dibujarSubtitulo(doc, pageWidth, 'RANKING ACUMULADO FINAL');
          const maxPos = Math.max(...comp.rankingAcumulado.map(r => r.posicion));
          dibujarTabla(doc, pageWidth,
            [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Puntos', f: 0.30, align: 'center' }],
            comp.rankingAcumulado.map(r => ({
              cells: [String(r.posicion), r.nombre, String(r.puntos)],
              destacada: r.posicion <= 3,
              destacadaGris: r.posicion === maxPos
            }))
          );
        }
      });

      // ---- Ranking de la Vergüenza ----
      asegurarEspacio(doc, 60);
      doc.moveDown(0.5);
      dibujarBandaTitulo(doc, pageWidth, 'RANKING DE LA VERGÜENZA');

      if (vergonzosa.sinTitulo && vergonzosa.sinTitulo.length > 0) {
        dibujarSubtitulo(doc, pageWidth, 'SIN NINGÚN TÍTULO (jornada ni acumulado, en ninguna competencia)');
        dibujarTabla(doc, pageWidth,
          [{ h: 'Jugador', f: 1 }],
          vergonzosa.sinTitulo.map(v => ({ cells: [v.nombre] }))
        );
      } else {
        dibujarSubtitulo(doc, pageWidth, 'SIN NINGÚN TÍTULO (jornada ni acumulado, en ninguna competencia)');
        doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(COLOR_MUTED)
          .text('Nadie: todos los participantes activos ganaron al menos un título.', MARGIN, doc.y, { width: pageWidth });
        doc.moveDown(0.4);
      }

      if (vergonzosa.ultimosLugares && vergonzosa.ultimosLugares.length > 0) {
        dibujarSubtitulo(doc, pageWidth, 'ÚLTIMO LUGAR DEL ACUMULADO, POR COMPETENCIA');
        dibujarTabla(doc, pageWidth,
          [{ h: 'Competencia', f: 0.4 }, { h: 'Jugador', f: 0.4 }, { h: 'Puntos', f: 0.2, align: 'center' }],
          vergonzosa.ultimosLugares.map(v => ({
            cells: [v.competencia, v.nombre, String(v.puntos)],
            destacadaGris: true
          }))
        );
      }

      // ---- Ranking Unificado (año en curso) ----
      asegurarEspacio(doc, 60);
      doc.moveDown(0.5);
      dibujarBandaTitulo(doc, pageWidth, `RANKING UNIFICADO ${anio}`);

      dibujarSubtitulo(doc, pageWidth, 'POR PUNTOS');
      dibujarTabla(doc, pageWidth,
        [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Puntos', f: 0.30, align: 'center' }],
        unificadoActual.porPuntos.map(r => ({ cells: [String(r.posicion), r.nombre, String(r.puntos)], destacada: r.posicion <= 3 }))
      );

      dibujarSubtitulo(doc, pageWidth, 'POR PROMEDIO');
      dibujarTabla(doc, pageWidth,
        [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Promedio', f: 0.30, align: 'center' }],
        unificadoActual.porPromedio.map(r => ({ cells: [String(r.posicion), r.nombre, String(r.promedio)], destacada: r.posicion <= 3 }))
      );

      // ---- Ranking Unificado Histórico ----
      asegurarEspacio(doc, 60);
      doc.moveDown(0.5);
      dibujarBandaTitulo(doc, pageWidth, 'RANKING UNIFICADO HISTÓRICO (todos los años)');

      dibujarSubtitulo(doc, pageWidth, 'POR PUNTOS');
      dibujarTabla(doc, pageWidth,
        [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Puntos', f: 0.30, align: 'center' }],
        unificadoHistorico.porPuntos.map(r => ({ cells: [String(r.posicion), r.nombre, String(r.puntos)], destacada: r.posicion <= 3 }))
      );

      dibujarSubtitulo(doc, pageWidth, 'POR PROMEDIO');
      dibujarTabla(doc, pageWidth,
        [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Promedio', f: 0.30, align: 'center' }],
        unificadoHistorico.porPromedio.map(r => ({ cells: [String(r.posicion), r.nombre, String(r.promedio)], destacada: r.posicion <= 3 }))
      );

      // ---- Tesorería ----
      if (tesoreria.length > 0) {
        asegurarEspacio(doc, 60);
        doc.moveDown(0.5);
        dibujarBandaTitulo(doc, pageWidth, 'MONTOS DE DINERO ENTREGADOS');
        dibujarTabla(doc, pageWidth,
          [
            { h: 'Usuario', f: 0.17 },
            { h: 'Competencia', f: 0.16 },
            { h: 'Jornada(s)', f: 0.23 },
            { h: 'Acumulado', f: 0.21 },
            { h: 'Total', f: 0.11, align: 'center' },
            { h: 'Total General', f: 0.12, align: 'center' }
          ],
          tesoreria.map(t => ({
            cells: [
              t.usuario,
              t.competencia,
              t.jornadaTexto || '-',
              t.acumuladoTexto || '-',
              `$${t.montoTotal.toLocaleString('es-CL')}`,
              `$${t.montoTotalGeneral.toLocaleString('es-CL')}`
            ],
            bordeGrueso: t.finDeGrupo
          }))
        );
      }

      // ---- Cierre ----
      if (outroTexto) {
        asegurarEspacio(doc, 60);
        doc.moveDown(0.8);
        doc.font('Helvetica-Oblique').fontSize(10.5).fillColor(COLOR_TEXT)
          .text(outroTexto, MARGIN, doc.y, { width: pageWidth, align: 'justify' });
        doc.moveDown(0.6);
      }

      asegurarEspacio(doc, 40);
      doc.moveDown(0.4);
      doc.font('Helvetica').fontSize(9).fillColor(COLOR_MUTED)
        .text(`Campeonato Polla Fútbol - Resumen del Año ${anio}`, { width: pageWidth, align: 'center' });
      doc.text('Sistema de Pronósticos Deportivos', { width: pageWidth, align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function asegurarEspacio(doc, alturaNecesaria) {
  const espacioRestante = doc.page.height - doc.page.margins.bottom - doc.y;
  if (espacioRestante < alturaNecesaria) {
    doc.addPage();
  }
}

function dibujarBandaTitulo(doc, pageWidth, texto) {
  asegurarEspacio(doc, 30);
  const bandY = doc.y;
  const bandH = 24;
  doc.rect(MARGIN, bandY, pageWidth, bandH).fill(COLOR_PRIMARY);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#ffffff')
    .text(texto, MARGIN, bandY + 6, { width: pageWidth, align: 'center' });
  doc.y = bandY + bandH;
  doc.x = MARGIN;
  doc.moveDown(0.4);
}

function dibujarSubtitulo(doc, pageWidth, texto, tamaño = 11) {
  asegurarEspacio(doc, tamaño + 16);
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(tamaño).fillColor(COLOR_GOLD)
    .text(texto, MARGIN, doc.y, { width: pageWidth });
  doc.moveDown(0.2);
}

/**
 * Tabla genérica de ancho de página completo (ver pdfFinal.js para la
 * versión original). Se agrega `destacadaGris` para las filas de "último
 * lugar" del Resumen del Año.
 */
function dibujarTabla(doc, pageWidth, columnas, filas) {
  const anchos = columnas.map(c => c.f * pageWidth);
  const xs = [];
  let acc = MARGIN;
  anchos.forEach(w => { xs.push(acc); acc += w; });

  asegurarEspacio(doc, 20);
  let y = doc.y;
  const headerH = 17;
  doc.rect(MARGIN, y, pageWidth, headerH).fill(COLOR_PRIMARY);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff');
  columnas.forEach((c, i) => {
    doc.text(c.h, xs[i] + PAD_X, y + 4.5, { width: anchos[i] - PAD_X * 2, align: c.align || 'left', lineBreak: false });
  });
  doc.y = y + headerH;
  doc.x = MARGIN;

  doc.font('Helvetica').fontSize(8.5);
  filas.forEach((fila) => {
    const cells = fila.cells;
    const alturas = cells.map((texto, i) =>
      doc.heightOfString(String(texto ?? ''), { width: anchos[i] - PAD_X * 2 }) + PAD_Y * 2
    );
    const rowH = Math.max(...alturas, 14);

    asegurarEspacio(doc, rowH);
    const yRow = doc.y;

    if (fila.destacadaGris) {
      doc.rect(MARGIN, yRow, pageWidth, rowH).fill(COLOR_VERGUENZA_BG);
    } else if (fila.destacada) {
      doc.rect(MARGIN, yRow, pageWidth, rowH).fill(COLOR_HEADER_BG);
    }

    cells.forEach((texto, i) => {
      const color = fila.destacadaGris
        ? COLOR_VERGUENZA_TEXT
        : (fila.colorColumna && fila.colorColumna[i]) || COLOR_TEXT;
      doc.font('Helvetica').fontSize(8.5).fillColor(color)
        .text(String(texto ?? ''), xs[i] + PAD_X, yRow + PAD_Y, {
          width: anchos[i] - PAD_X * 2,
          align: columnas[i].align || 'left'
        });
    });

    doc.y = yRow + rowH;
    doc.x = MARGIN;
    if (fila.bordeGrueso) {
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + pageWidth, doc.y).lineWidth(1.5).strokeColor(COLOR_TEXT).stroke();
    } else {
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + pageWidth, doc.y).lineWidth(0.5).strokeColor(COLOR_ROW_BORDER).stroke();
    }
  });

  doc.moveDown(0.4);
}
