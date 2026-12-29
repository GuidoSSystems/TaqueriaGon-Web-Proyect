import { apiClient } from '../../api/axios';
import type { OrdenActiva } from '../types/Mesas';
import { formatMesaLabel } from './mesaLabel';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PrintersStatus {
  caja: { connected: boolean; device: string | null; mac: string };
  cocina: { connected: boolean; device: string | null; mac: string };
  watcherActive: boolean;
}

export async function getPrintersStatus(): Promise<PrintersStatus | null> {
  try {
    const res = await apiClient.get<{ ok?: boolean } & PrintersStatus>(
      '/ordenes/impresoras/estado',
      { timeout: 6000 }
    );
    if (res.data && res.data.caja && res.data.cocina) {
      return {
        caja: res.data.caja,
        cocina: res.data.cocina,
        watcherActive: Boolean(res.data.watcherActive),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function reconnectPrinters(
  destino: 'caja' | 'cocina' | 'all' = 'all'
): Promise<{ ok: boolean; status?: PrintersStatus; error?: string }> {
  try {
    const res = await apiClient.post<{ ok?: boolean; error?: string } & PrintersStatus>(
      '/ordenes/impresoras/conectar',
      { destino },
      { timeout: 15000 }
    );
    const hasStatus = Boolean(res.data?.caja && res.data?.cocina);
    return {
      ok: Boolean(res.data?.ok ?? hasStatus),
      status: hasStatus
        ? {
            caja: res.data.caja,
            cocina: res.data.cocina,
            watcherActive: Boolean(res.data.watcherActive),
          }
        : undefined,
      error: res.data?.error,
    };
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'No se pudo solicitar el enlace Bluetooth.';
    return { ok: false, error: msg };
  }
}

export async function printThermalTest(
  destino: 'caja' | 'cocina' = 'caja'
): Promise<{ ok: boolean; device?: string; printer?: string; error?: string }> {
  try {
    const res = await apiClient.post<{
      ok: boolean;
      device?: string;
      printer?: string;
      error?: string;
    }>('/ordenes/imprimir-prueba', { destino }, { timeout: 15000 });
    return res.data;
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'No se pudo conectar con la impresora térmica.';
    return { ok: false, error: msg };
  }
}

export type ResumenCocinaFiltro = 'todos' | 'pastor' | 'plancha';

function emitPrinterAlert(message: string): void {
  try {
    window.dispatchEvent(new CustomEvent('tg:printer-alert', { detail: { message } }));
  } catch {
    // ignore
  }
}

export async function printResumenCocina(
  ordenes: OrdenActiva[],
  filtro: ResumenCocinaFiltro
): Promise<{ ok: boolean; device?: string; printer?: string; error?: string }> {
  try {
    const res = await apiClient.post<{
      ok: boolean;
      device?: string;
      printer?: string;
      error?: string;
    }>('/ordenes/imprimir-resumen', { filtro, ordenes }, { timeout: 15000 });
    if (res.data?.printer?.toLowerCase().includes('respaldo')) {
      emitPrinterAlert('Impresora Cocina desconectada (se imprimió en respaldo).');
    }
    return res.data;
  } catch (err: unknown) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'No se pudo imprimir el resumen de cocina.';
    emitPrinterAlert('Impresora Cocina desconectada.');
    return { ok: false, error: msg };
  }
}

export async function openTicketPdf(ticket: OrdenActiva): Promise<void> {
  // 1. Intentar imprimir directo en la impresora termica Bluetooth/USB conectada al servidor
  try {
    const res = await apiClient.post<{ ok: boolean; device?: string; printer?: string }>(
      '/ordenes/imprimir',
      {
        ...ticket,
        formato: 'venta',
      },
      { timeout: 15000 }
    );
    if (res.data?.ok) {
      if (res.data?.printer?.toLowerCase().includes('respaldo')) {
        emitPrinterAlert('Impresora Caja desconectada (se imprimió en respaldo).');
      }
      return;
    }
  } catch (err) {
    console.warn('[Ticket] Impresora térmica no disponible, usando vista de impresión:', err);
    emitPrinterAlert('Impresora Caja desconectada.');
  }

  // 2. Respaldo: abrir vista imprimible en el navegador si la impresora esta apagada o desconectada
  openTicketBrowserFallback(ticket);
}

export async function printKitchenTicket(
  ticket: Pick<
    OrdenActiva,
    | 'idOrden'
    | 'tipo_servicio'
    | 'idMesa'
    | 'numero_mesa'
    | 'numero_ticket'
    | 'nombre_cliente'
    | 'complementos_llevar'
    | 'fecha_creacion'
    | 'personas'
  >
): Promise<boolean> {
  try {
    const res = await apiClient.post<{ ok: boolean; device?: string; printer?: string }>(
      '/ordenes/imprimir',
      {
        ...ticket,
        formato: 'cocina',
      },
      { timeout: 15000 }
    );
    if (res.data?.ok) {
      if (res.data?.printer?.toLowerCase().includes('respaldo')) {
        emitPrinterAlert('Impresora Cocina desconectada (se imprimió en respaldo).');
      }
      return true;
    }
  } catch (err) {
    console.warn('[Ticket Cocina] Impresora térmica no disponible:', err);
    emitPrinterAlert('Impresora Cocina desconectada.');
  }
  return false;
}

function openTicketBrowserFallback(ticket: OrdenActiva): void {
  const win = window.open('', '_blank', 'width=420,height=700');
  if (!win) {
    window.alert('Por favor permite ventanas emergentes para imprimir el ticket.');
    return;
  }

  const tituloDestino =
    ticket.tipo_servicio === 'Comedor'
      ? formatMesaLabel(ticket.numero_mesa, ticket.idMesa)
      : ticket.tipo_servicio === 'Telefono'
        ? `Teléfono · ${ticket.nombre_cliente || `Orden #${ticket.idOrden}`}`
        : `Para Llevar · Ficha #${ticket.numero_ticket ?? ticket.idOrden}`;

  const fecha = ticket.fecha_creacion
    ? new Date(ticket.fecha_creacion).toLocaleString('es-MX')
    : new Date().toLocaleString('es-MX');

  const personasHtml = (ticket.personas || [])
    .map((p) => {
      const itemsHtml = (p.pedidos || [])
        .map((it) => {
          const prodRaw = (it.producto || '').trim();
          const carneRaw = (it.variante_carne || '').trim();
          let titulo = prodRaw;
          if (carneRaw) {
            if (prodRaw.toLowerCase().includes(carneRaw.toLowerCase())) {
              titulo = prodRaw;
            } else if (/^agua\s+/i.test(prodRaw)) {
              const baseAgua = prodRaw.replace(/\s*\d+\s*oz/gi, '').trim() || prodRaw;
              titulo = `${baseAgua} de ${carneRaw}`;
            } else {
              titulo = `${prodRaw} ${carneRaw}`;
            }
          }
          return `
            <tr>
              <td class="qty">${it.cantidad}×</td>
              <td>
                <div class="prod">${escapeHtml(titulo)}</div>
                ${it.notas_extras ? `<div class="sub">${escapeHtml(it.notas_extras)}</div>` : ''}
              </td>
              <td class="price">$${Number(it.precio).toFixed(2)}</td>
            </tr>
          `;
        })
        .join('');

      const subPersona = (p.pedidos || []).reduce((s, it) => s + Number(it.precio ?? 0), 0);

      return `
        <div class="persona">
          <div class="persona-title" style="display:flex;justify-content:space-between;">
            <span>${escapeHtml(p.nombre)}</span>
            <span>$${subPersona.toFixed(2)}</span>
          </div>
          <table><tbody>${itemsHtml}</tbody></table>
        </div>
      `;
    })
    .join('');

  const complementosHtml = ticket.complementos_llevar
    ? `<div class="complementos"><strong>Notas:</strong> ${escapeHtml(ticket.complementos_llevar)}</div>`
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
