import PDFDocument from 'pdfkit';
import {
  MARGIN,
  COLOR_PRIMARY,
  COLOR_TEXT,
  COLOR_MUTED,
  asegurarEspacio,
  dibujarBandaTitulo,
  dibujarSubtitulo,
  dibujarTabla,
} from './pdfResumenAnio.js';

// Generador del PDF de respaldo de Tesorería: mismo motor de tablas que
// pdfResumenAnio.js (pdfkit puro, sin Chromium), pero acá el contenido es el
// respaldo de un año ya guardado en tesoreria_historico -- primero todas las
// cuotas (separadas por torneo), luego todos los premios (agrupados por
// torneo, en orden ascendente J1, J2, ... + fase de grupos + acumulado). El
// caller (routes/tesoreria.js) ya entrega pagos/premios en ese orden.

const TIPO_PREMIO_LABEL = {
  jornada: 'Jornada',
  fase_grupos: 'Fase de Grupos',
  acumulado_1: 'Acumulado 1°',
  acumulado_2: 'Acumulado 2°',
  acumulado_3: 'Acumulado 3°',
};

function formatoMonto(monto) {
  return `$${Number(monto || 0).toLocaleString('es-CL')}`;
}

/**
 * @param {Object} datos
 * @param {number} datos.anio
 * @param {Array} datos.pagos - filas de tesoreria_historico con tipo='pago', ya ordenadas
 * @param {Array} datos.premios - filas de tesoreria_historico con tipo='premio', ya ordenadas
 * @param {(torneo:string) => string} datos.labelTorneo
 * @returns {Promise<Buffer>}
 */
export function generarPdfTesoreriaBuffer({ anio, pagos = [], premios = [], labelTorneo }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width - MARGIN * 2;

      doc.font('Helvetica-Bold').fontSize(20).fillColor(COLOR_PRIMARY)
        .text(`RESPALDO DE TESORERÍA ${anio}`, MARGIN, MARGIN, { width: pageWidth, align: 'center' });
      doc.moveDown(0.2);
      const fechaTexto = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
      doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_MUTED)
        .text(`Fecha de generación: ${fechaTexto}`, { width: pageWidth, align: 'center' });
      doc.moveDown(0.5);
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + pageWidth, doc.y).lineWidth(2).strokeColor(COLOR_PRIMARY).stroke();
      doc.moveDown(0.8);

      // ---- Cuotas, separadas por torneo ----
      asegurarEspacio(doc, 60);
      dibujarBandaTitulo(doc, pageWidth, 'CUOTAS');
      if (pagos.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(COLOR_MUTED)
          .text('No hay cuotas respaldadas para este año.', MARGIN, doc.y, { width: pageWidth });
        doc.moveDown(0.4);
      } else {
        const torneos = [...new Set(pagos.map((p) => p.torneo))];
        torneos.forEach((torneo) => {
          const filas = pagos.filter((p) => p.torneo === torneo);
          dibujarSubtitulo(doc, pageWidth, labelTorneo(torneo).toUpperCase());
          dibujarTabla(doc, pageWidth,
            [
              { h: 'Jugador', f: 0.5 },
              { h: 'Monto', f: 0.25, align: 'center' },
              { h: 'Estado', f: 0.25, align: 'center' },
            ],
            filas.map((f) => ({
              cells: [f.usuario_nombre, formatoMonto(f.monto), f.estado ? 'Pagado' : 'Pendiente'],
            }))
          );
        });
      }

      // ---- Premios, agrupados por torneo y en orden ascendente ----
      asegurarEspacio(doc, 60);
      doc.moveDown(0.5);
      dibujarBandaTitulo(doc, pageWidth, 'PREMIOS');
      if (premios.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(COLOR_MUTED)
          .text('No hay premios respaldados para este año.', MARGIN, doc.y, { width: pageWidth });
        doc.moveDown(0.4);
      } else {
        const torneos = [...new Set(premios.map((p) => p.torneo))];
        torneos.forEach((torneo) => {
          const filas = premios.filter((p) => p.torneo === torneo);
          dibujarSubtitulo(doc, pageWidth, labelTorneo(torneo).toUpperCase());
          dibujarTabla(doc, pageWidth,
            [
              { h: 'Concepto', f: 0.3 },
              { h: 'Jugador', f: 0.3 },
              { h: 'Monto', f: 0.2, align: 'center' },
              { h: 'Estado', f: 0.2, align: 'center' },
            ],
            filas.map((f) => ({
              cells: [
                `${TIPO_PREMIO_LABEL[f.subtipo] || f.subtipo} - ${f.referencia}`,
                f.usuario_nombre,
                formatoMonto(f.monto),
                f.estado ? 'Entregado' : 'Pendiente',
              ],
            }))
          );
        });
      }

      asegurarEspacio(doc, 40);
      doc.moveDown(0.4);
      doc.font('Helvetica').fontSize(9).fillColor(COLOR_MUTED)
        .text(`Campeonato Polla Fútbol - Respaldo de Tesorería ${anio}`, { width: pageWidth, align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
