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
const COLOR_ACUMULADO_BG = '#f8d3d3';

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
 * @param {{filas: Array<{competencia:string, participantes:number, cuota:number, totalCuotas:number, totalPremios:number}>, totalCuotas:number, totalPremios:number, diferencia:number}} datos.balance
 *
 * CompetenciaResumen = {
 *   nombre: string,
 *   topPorJornada: Array<{jornada:number, filas: Array<{posicion:number, nombre:string, puntos:number}>}>,
 *   ganadoresPorJornada: Array<{jornada:number, nombres: string[]}>,
 *   totalJornadasGanadas: Array<{nombre:string, total:number}>,
 *   rankingAcumulado: Array<{posicion:number, nombre:string, puntos:number}>,
 *   faseGrupos?: Array<{posicion:number, nombre:string, puntos:number}>
 * }
 * faseGrupos solo viene presente en la competencia "Mundial de Fútbol"
 * (premio de Fase de Grupos: jornadas 1-3 + clasificación 16vos, aparte del
 * acumulado final de todo el torneo).
 * FilaTesoreria se distingue por `tipo`:
 *   { tipo: 'usuario', usuario }
 *   { tipo: 'detalle', usuario, competencia, montosTexto, montoTotal }
 *   { tipo: 'totalGeneral', usuario, montoTotalGeneral }
 * Cada grupo de usuario abre con una fila 'usuario' (se dibuja como banda
 * negra de ancho completo con su nombre, sin columna "Usuario" repetida por
 * fila). Una fila 'detalle' es un usuario+competencia con su listado de
 * montos (jornadas/acumulado) y el total de esa competencia en su propia
 * columna. Al cierre de cada grupo de usuario viene una fila 'totalGeneral'
 * con la suma de todas sus competencias, para no repetir ese total en cada
 * fila. Al final de toda la tabla viene una fila { tipo: 'sumaTotalPremios',
 * montoTotal } con la suma de todos los premios entregados, de todos los
 * usuarios y competencias.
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
    tesoreria = [],
    balance = { filas: [], totalCuotas: 0, totalPremios: 0, diferencia: 0 }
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
              // Empates comparten posición (RANK): puede haber más de un
              // nombre en una misma celda de posición.
              const celda = (pos) => {
                const empatados = j.filas.filter(x => x.posicion === pos);
                return empatados.length > 0
                  ? empatados.map(f => `${f.nombre} (${f.puntos})`).join(', ')
                  : '-';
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

        if (comp.faseGrupos && comp.faseGrupos.length > 0) {
          dibujarSubtitulo(doc, pageWidth, 'GANADOR FASE DE GRUPOS');
          dibujarTabla(doc, pageWidth,
            [{ h: 'Pos.', f: 0.15, align: 'center' }, { h: 'Jugador', f: 0.55 }, { h: 'Puntos', f: 0.30, align: 'center' }],
            comp.faseGrupos.map(r => ({
              cells: [String(r.posicion), r.nombre, String(r.puntos)],
              destacada: r.posicion <= 3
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
            { h: 'Competencia', f: 0.26 },
            { h: 'Montos', f: 0.54, resaltarLinea: (linea) => linea.includes('Ranking Acumulado') },
            { h: 'Total', f: 0.20, align: 'center' }
          ],
          tesoreria.map(t => {
            if (t.tipo === 'usuario') {
              return { bandaUsuario: true, nombre: t.usuario };
            }
            if (t.tipo === 'totalGeneral') {
              return {
                cells: ['TOTAL GENERAL', '', `$${t.montoTotalGeneral.toLocaleString('es-CL')}`],
                negrita: true,
                bordeGrueso: true
              };
            }
            if (t.tipo === 'sumaTotalPremios') {
              return {
                cells: ['', 'Suma Total de Premios', `$${t.montoTotal.toLocaleString('es-CL')}`],
                negrita: true,
                bordeGrueso: true
              };
            }
            return { cells: [t.competencia, t.montosTexto, `$${t.montoTotal.toLocaleString('es-CL')}`] };
          })
        );
      }

      // ---- Balance (cuotas recibidas vs. premios entregados) ----
      if (balance.filas && balance.filas.length > 0) {
        asegurarEspacio(doc, 60);
        doc.moveDown(0.5);
        dibujarBandaTitulo(doc, pageWidth, 'BALANCE');
        dibujarTabla(doc, pageWidth,
          [
            { h: 'Competencia', f: 0.26 },
            { h: 'Participantes', f: 0.16, align: 'center' },
            { h: 'Cuota', f: 0.16, align: 'center' },
            { h: 'Total Cuotas Recibidas', f: 0.21, align: 'center' },
            { h: 'Total Premios Entregados', f: 0.21, align: 'center' }
          ],
          [
            ...balance.filas.map(f => ({
              cells: [
                f.competencia,
                String(f.participantes),
                `$${f.cuota.toLocaleString('es-CL')}`,
                `$${f.totalCuotas.toLocaleString('es-CL')}`,
                `$${f.totalPremios.toLocaleString('es-CL')}`
              ]
            })),
            {
              cells: ['TOTAL', '', '', `$${balance.totalCuotas.toLocaleString('es-CL')}`, `$${balance.totalPremios.toLocaleString('es-CL')}`],
              negrita: true,
              bordeGrueso: true
            }
          ]
        );

        doc.moveDown(0.3);
        // Diferencias de un puñado de pesos son redondeo de repartir un
        // premio entre ganadores empatados (p.ej. $100.000 / 3), no un
        // desfase real -- se muestran como $0 para no generar falsas alarmas.
        const UMBRAL_DIFERENCIA_INSIGNIFICANTE = 5;
        const diferenciaMostrada = Math.abs(balance.diferencia) <= UMBRAL_DIFERENCIA_INSIGNIFICANTE ? 0 : balance.diferencia;
        const signo = diferenciaMostrada > 0 ? '+' : (diferenciaMostrada < 0 ? '-' : '');
        doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR_TEXT)
          .text(`Diferencia (Cuotas recibidas - Premios entregados): ${signo}$${Math.abs(diferenciaMostrada).toLocaleString('es-CL')}`, MARGIN, doc.y, { width: pageWidth });
        doc.moveDown(0.6);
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
 * lugar" del Resumen del Año, y `bandaUsuario` para una fila de ancho
 * completo (fondo negro, texto blanco) que abre cada grupo de usuario en la
 * tabla de tesorería, en vez de repetir su nombre en una columna.
 */
function dibujarTabla(doc, pageWidth, columnas, filas) {
  const anchos = columnas.map(c => c.f * pageWidth);
  const xs = [];
  let acc = MARGIN;
  anchos.forEach(w => { xs.push(acc); acc += w; });

  asegurarEspacio(doc, 20);
  let y = doc.y;
  doc.font('Helvetica-Bold').fontSize(8.5);
  // Alto dinámico: un encabezado largo (p.ej. "Total Premios Entregados" en
  // una columna angosta) puede necesitar 2 líneas -- con un alto fijo de 17
  // la segunda línea quedaba cortada por el borde de la banda.
  const headerAlturas = columnas.map((c, i) =>
    doc.heightOfString(c.h, { width: anchos[i] - PAD_X * 2 }) + PAD_Y * 2
  );
  const headerH = Math.max(...headerAlturas, 17);
  doc.rect(MARGIN, y, pageWidth, headerH).fill(COLOR_PRIMARY);
  doc.fillColor('#ffffff');
  columnas.forEach((c, i) => {
    doc.text(c.h, xs[i] + PAD_X, y + PAD_Y, { width: anchos[i] - PAD_X * 2, align: c.align || 'left' });
  });
  doc.y = y + headerH;
  doc.x = MARGIN;

  doc.font('Helvetica').fontSize(8.5);
  filas.forEach((fila, idx) => {
    if (fila.bandaUsuario) {
      const rowH = 18;
      // No dejar el encabezado de usuario huérfano al pie de la página:
      // como dibujarTabla no parte una fila a mitad de página (cada fila es
      // una unidad atómica), hay que exigir espacio para el banner MÁS el
      // alto real completo de la fila que lo sigue -- si no, esa fila igual
      // se iría entera a la página siguiente y el banner quedaría solo.
      const siguiente = filas[idx + 1];
      let alturaSiguiente = 0;
      if (siguiente && !siguiente.bandaUsuario && siguiente.cells) {
        doc.font('Helvetica').fontSize(8.5);
        alturaSiguiente = Math.max(...siguiente.cells.map((texto, i) =>
          doc.heightOfString(String(texto ?? ''), { width: anchos[i] - PAD_X * 2 }) + PAD_Y * 2
        ), 14);
      }
      asegurarEspacio(doc, rowH + alturaSiguiente);
      const yRow = doc.y;
      doc.rect(MARGIN, yRow, pageWidth, rowH).fill('#000000');
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff')
        .text(fila.nombre, MARGIN + PAD_X, yRow + 4, { width: pageWidth - PAD_X * 2 });
      doc.y = yRow + rowH;
      doc.x = MARGIN;
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + pageWidth, doc.y).lineWidth(0.5).strokeColor(COLOR_ROW_BORDER).stroke();
      return;
    }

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

    const fuente = fila.negrita ? 'Helvetica-Bold' : 'Helvetica';
    cells.forEach((texto, i) => {
      const color = fila.destacadaGris
        ? COLOR_VERGUENZA_TEXT
        : (fila.colorColumna && fila.colorColumna[i]) || COLOR_TEXT;
      const str = String(texto ?? '');
      const anchoCelda = anchos[i] - PAD_X * 2;

      if (columnas[i].resaltarLinea) {
        // Texto con posible fondo de color en líneas puntuales (p.ej.
        // "Ganador Ranking Acumulado"): se dibuja línea por línea en vez de
        // en un solo doc.text(), para poder pintar el rectángulo de fondo
        // de cada línea resaltada antes de escribir su texto encima. Se usa
        // este camino también para una celda de una sola línea (sin '\n'),
        // para que esa línea también pueda resaltarse.
        let yLinea = yRow + PAD_Y;
        str.split('\n').forEach((linea) => {
          const alturaLinea = doc.heightOfString(linea, { width: anchoCelda });
          if (columnas[i].resaltarLinea(linea)) {
            doc.rect(xs[i], yLinea, anchos[i], alturaLinea).fill(COLOR_ACUMULADO_BG);
          }
          doc.font(fuente).fontSize(8.5).fillColor(color)
            .text(linea, xs[i] + PAD_X, yLinea, { width: anchoCelda, align: columnas[i].align || 'left' });
          yLinea += alturaLinea;
        });
      } else {
        doc.font(fuente).fontSize(8.5).fillColor(color)
          .text(str, xs[i] + PAD_X, yRow + PAD_Y, { width: anchoCelda, align: columnas[i].align || 'left' });
      }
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
