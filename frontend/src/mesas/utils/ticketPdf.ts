import type { OrdenActiva } from '../types/Mesas';
import { formatMesaLabel } from './mesaLabel';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openTicketPdf(ticket: OrdenActiva): void {
  const win = window.open('', '_blank', 'width=420,height=700');
  if (!win) {
    window.alert('Por favor permite ventanas emergentes para imprimir el ticket.');
    return;
  }

  const tituloDestino =
    ticket.tipo_servicio === 'Comedor'
      ? formatMesaLabel(ticket.numero_mesa, ticket.idMesa)
      : `Para Llevar · Ficha #F-${ticket.numero_ticket ?? ticket.idOrden}`;

  const fecha = ticket.fecha_creacion
    ? new Date(ticket.fecha_creacion).toLocaleString('es-MX')
    : new Date().toLocaleString('es-MX');

  const personasHtml = (ticket.personas || [])
    .map((p) => {
      const itemsHtml = (p.pedidos || [])
        .map((it) => {
          const detalles = [it.variante_carne, it.notas_extras].filter(Boolean).join(' · ');
          return `
            <tr>
              <td class="qty">${it.cantidad}×</td>
              <td>
                <div class="prod">${escapeHtml(it.producto || '')}</div>
                ${detalles ? `<div class="sub">${escapeHtml(detalles)}</div>` : ''}
              </td>
              <td class="price">$${Number(it.precio).toFixed(2)}</td>
            </tr>
          `;
        })
        .join('');

      return `
        <div class="persona">
          <div class="persona-title">${escapeHtml(p.nombre)}</div>
          <table><tbody>${itemsHtml}</tbody></table>
        </div>
      `;
    })
    .join('');

  const complementosHtml = ticket.complementos_llevar
    ? `<div class="complementos"><strong>Complementos:</strong> ${escapeHtml(ticket.complementos_llevar)}</div>`
    : '';

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Ticket Orden #${ticket.idOrden} - Taquería Gon</title>
    <style>
      body {
        font-family: "Courier New", Courier, monospace;
        margin: 0;
        padding: 20px;
        color: #1F1B18;
        background: #FFFFFF;
      }
      .ticket {
        max-width: 320px;
        margin: 0 auto;
      }
      .center {
        text-align: center;
      }
      h1 {
        margin: 0;
        font-size: 20px;
        color: #7D1017;
      }
      .meta {
        font-size: 12px;
        margin: 6px 0 12px 0;
        border-bottom: 1px dashed #8B716F;
        padding-bottom: 10px;
      }
      .persona {
        margin-bottom: 10px;
      }
      .persona-title {
        font-size: 12px;
        font-weight: bold;
        border-bottom: 1px solid #DFBFBC;
        padding-bottom: 2px;
        margin-bottom: 4px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      td {
        padding: 3px 0;
        vertical-align: top;
      }
      .qty {
        width: 28px;
        font-weight: bold;
      }
      .prod {
        font-weight: bold;
      }
      .sub {
        font-size: 11px;
        color: #58413F;
      }
      .price {
        text-align: right;
        white-space: nowrap;
      }
      .complementos {
        font-size: 11px;
        margin: 8px 0;
        padding: 6px;
        border: 1px dashed #8B716F;
      }
      .total-box {
        border-top: 2px dashed #1F1B18;
        margin-top: 12px;
        padding-top: 8px;
        display: flex;
        justify-content: space-between;
        font-size: 16px;
        font-weight: bold;
      }
      .footer {
        margin-top: 16px;
        font-size: 11px;
        text-align: center;
        color: #58413F;
      }
      .print-btn {
        margin-top: 16px;
        width: 100%;
        padding: 10px;
        background: #7D1017;
        color: #FFFFFF;
        border: none;
        border-radius: 6px;
        cursor: pointer;
        font-weight: bold;
      }
      @media print {
        .print-btn { display: none; }
      }
    </style>
  </head>
  <body>
    <div class="ticket">
      <div class="center">
        <h1>Taquería Gon</h1>
        <div class="meta">
          <div>Orden #${ticket.idOrden} · ${escapeHtml(tituloDestino)}</div>
          <div>${escapeHtml(fecha)}</div>
          ${ticket.metodo_pago ? `<div>Pago: <strong>${escapeHtml(ticket.metodo_pago)}</strong></div>` : ''}
        </div>
      </div>

      ${personasHtml}
      ${complementosHtml}

      <div class="total-box">
        <span>TOTAL</span>
        <span>$${Number(ticket.total).toFixed(2)}</span>
      </div>

      ${
        ticket.metodo_pago === 'Efectivo' && ticket.monto_recibido !== undefined
          ? `<div class="meta" style="margin-top:8px;border-bottom:none;">
              <div>Recibido: <strong>$${Number(ticket.monto_recibido).toFixed(2)}</strong></div>
              <div>Cambio: <strong>$${Number(ticket.cambio ?? 0).toFixed(2)}</strong></div>
            </div>`
          : ''
      }

      <div class="footer">¡Gracias por su preferencia!</div>
      <button class="print-btn" onclick="window.print()">Imprimir Ticket</button>
    </div>
    <script>
      window.onload = function () {
        setTimeout(function () { window.print(); }, 250);
      };
    </script>
  </body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
