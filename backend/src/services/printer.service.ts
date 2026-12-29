import fs from 'fs';

const LINE_WIDTH = 32;

const ESC = 0x1b;
const GS = 0x1d;

const CMD_INIT = Buffer.from([ESC, 0x40]);
const CMD_ALIGN_LEFT = Buffer.from([ESC, 0x61, 0x00]);
const CMD_ALIGN_CENTER = Buffer.from([ESC, 0x61, 0x01]);
const CMD_BOLD_ON = Buffer.from([ESC, 0x45, 0x01]);
const CMD_BOLD_OFF = Buffer.from([ESC, 0x45, 0x00]);
const CMD_SIZE_NORMAL = Buffer.from([GS, 0x21, 0x00]);
const CMD_SIZE_DOUBLE_H = Buffer.from([GS, 0x21, 0x01]);
const CMD_SIZE_DOUBLE_WH = Buffer.from([GS, 0x21, 0x11]);

export interface TicketPayload {
    formato?: 'venta' | 'cocina';
    idOrden?: number;
    tipo_servicio?: string;
    idMesa?: number | null;
    numero_mesa?: number | null;
    numero_ticket?: number | null;
    nombre_cliente?: string | null;
    fecha_creacion?: string;
    metodo_pago?: string | null;
    complementos_llevar?: string | null;
    total?: number | string;
    monto_recibido?: number;
    cambio?: number;
    personas?: {
        nombre?: string;
        pedidos?: {
            cantidad?: number;
            producto?: string;
            variante_carne?: string | null;
            notas_extras?: string | null;
            precio?: number | string;
        }[];
    }[];
}

export type ResumenCocinaFiltro = 'todos' | 'pastor' | 'plancha';

export interface ResumenCocinaPayload {
    filtro: ResumenCocinaFiltro;
    ordenes: TicketPayload[];
}

const DEFAULT_CAJA_MAC = (process.env.PRINTER_CAJA_MAC || 'DC:0D:51:6D:2A:61').toUpperCase();
const DEFAULT_COCINA_MAC = (process.env.PRINTER_COCINA_MAC || 'DC:0D:51:0D:2E:05').toUpperCase();

function cleanAscii(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[×]/g, 'x')
        .replace(/[·•]/g, '-')
        .replace(/[¡¿]/g, '')
        .replace(/[^\x20-\x7E\n]/g, '');
}

function line(text = ''): Buffer {
    return Buffer.from(cleanAscii(text) + '\n', 'ascii');
}

function separator(char = '-'): Buffer {
    return line(char.repeat(LINE_WIDTH));
}

function formatLeftRightLines(left: string, right: string): string[] {
    const l = cleanAscii(left).trim();
    const r = cleanAscii(right).trim();
    if (l.length + 1 + r.length <= LINE_WIDTH) {
        const spaces = LINE_WIDTH - l.length - r.length;
        return [l + ' '.repeat(spaces) + r];
    }

    const wrapped = wrapText(l, '');
    if (wrapped.length === 0) return [r.padStart(LINE_WIDTH, ' ')];

    const lastIdx = wrapped.length - 1;
    const lastLine = wrapped[lastIdx];
    if (lastLine.length + 1 + r.length <= LINE_WIDTH) {
        wrapped[lastIdx] = lastLine + ' '.repeat(LINE_WIDTH - lastLine.length - r.length) + r;
    } else {
        wrapped.push(' '.repeat(Math.max(0, LINE_WIDTH - r.length)) + r);
    }
    return wrapped;
}

function wrapText(text: string, indent = '  '): string[] {
    const cleaned = cleanAscii(text).trim();
    if (!cleaned) return [];
    const maxLen = Math.max(8, LINE_WIDTH - indent.length);
    const words = cleaned.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const w of words) {
        if (!current) {
            current = w;
        } else if ((current + ' ' + w).length <= maxLen) {
            current += ' ' + w;
        } else {
            lines.push(indent + current);
            current = w;
        }
    }
    if (current) lines.push(indent + current);
    return lines;
}

function formatMesaLabel(numeroMesa?: number | null, idMesa?: number | null): string {
    const num = numeroMesa ?? idMesa;
    if (num === 14) return 'Mesa A';
    if (num === 15) return 'Mesa B';
    if (!num) return 'Mesa';
    return `Mesa ${String(num).padStart(2, '0')}`;
}

function buildTicketBuffer(ticket: TicketPayload): Buffer {
    const chunks: Buffer[] = [CMD_INIT];

    const destino =
        ticket.tipo_servicio === 'Comedor'
            ? formatMesaLabel(ticket.numero_mesa, ticket.idMesa).toUpperCase()
            : ticket.tipo_servicio === 'Telefono'
              ? `TEL: ${ticket.nombre_cliente || `#${ticket.idOrden ?? ''}`}`.toUpperCase()
              : ticket.idMesa
                ? `LLEVAR ${formatMesaLabel(ticket.numero_mesa, ticket.idMesa)}`.toUpperCase()
                : `FICHA #${ticket.numero_ticket ?? ticket.idOrden ?? ''}`;

    const fecha = ticket.fecha_creacion
        ? new Date(ticket.fecha_creacion).toLocaleString('es-MX', {
              timeZone: 'America/Mexico_City',
              dateStyle: 'short',
              timeStyle: 'short',
          })
        : new Date().toLocaleString('es-MX', {
              timeZone: 'America/Mexico_City',
              dateStyle: 'short',
              timeStyle: 'short',
          });

    // Encabezado
    chunks.push(CMD_ALIGN_CENTER, CMD_BOLD_ON, CMD_SIZE_DOUBLE_H);
    chunks.push(line('TAQUERIA GON'));
    chunks.push(CMD_SIZE_DOUBLE_WH);
    chunks.push(line(destino));
    chunks.push(CMD_SIZE_NORMAL, CMD_BOLD_OFF);
    chunks.push(line(`Orden #${ticket.idOrden ?? '-'}  -  ${fecha}`));
    if (ticket.metodo_pago) {
        chunks.push(line(`Pago: ${ticket.metodo_pago}`));
    }
    chunks.push(CMD_ALIGN_LEFT, separator('-'));

    // Platillos por persona con subtotal al lado de Persona #
    const personas = (ticket.personas || []).filter((p) => (p.pedidos || []).length > 0);
    const showPersonaTitle = personas.length > 1;

    personas.forEach((p, idx) => {
        if (idx > 0) {
            chunks.push(separator('-'));
        }
        if (showPersonaTitle && p.nombre) {
            const subPersona = (p.pedidos || []).reduce((s, it) => s + Number(it.precio ?? 0), 0);
            chunks.push(CMD_BOLD_ON);
            for (const l of formatLeftRightLines(p.nombre, `$${subPersona.toFixed(2)}`)) {
                chunks.push(line(l));
            }
            chunks.push(CMD_BOLD_OFF);
        }
        for (const it of p.pedidos || []) {
            const qty = it.cantidad ?? 1;
            const prodRaw = (it.producto || 'Producto').trim();
            const carneRaw = (it.variante_carne || '').trim();
            let itemName = prodRaw;
            if (carneRaw) {
                if (prodRaw.toLowerCase().includes(carneRaw.toLowerCase())) {
                    itemName = prodRaw;
                } else if (/^agua\s+/i.test(prodRaw)) {
                    const baseAgua = prodRaw.replace(/\s*\d+\s*oz/gi, '').trim() || prodRaw;
                    itemName = `${baseAgua} de ${carneRaw}`;
                } else {
                    itemName = `${prodRaw} ${carneRaw}`;
                }
            }
            const price = `$${Number(it.precio ?? 0).toFixed(2)}`;
            const leftLabel = `${qty}x ${itemName}`;
            chunks.push(CMD_BOLD_ON);
            for (const l of formatLeftRightLines(leftLabel, price)) {
                chunks.push(line(l));
            }
            chunks.push(CMD_BOLD_OFF);

            if (it.notas_extras) {
                for (const detLine of wrapText(it.notas_extras, '   ')) {
                    chunks.push(line(detLine));
                }
            }
        }
    });

    if (ticket.complementos_llevar) {
        chunks.push(separator('.'));
        chunks.push(CMD_BOLD_ON, line('Notas:'), CMD_BOLD_OFF);
        for (const compLine of wrapText(ticket.complementos_llevar, ' ')) {
            chunks.push(line(compLine));
        }
    }

    // Total
    chunks.push(separator('='));
    chunks.push(CMD_BOLD_ON, CMD_SIZE_DOUBLE_H);
    for (const l of formatLeftRightLines('TOTAL', `$${Number(ticket.total ?? 0).toFixed(2)}`)) {
        chunks.push(line(l));
    }
    chunks.push(CMD_SIZE_NORMAL, CMD_BOLD_OFF);

    if (ticket.metodo_pago === 'Efectivo' && ticket.monto_recibido !== undefined) {
        for (const l of formatLeftRightLines('Recibido', `$${Number(ticket.monto_recibido).toFixed(2)}`)) {
            chunks.push(line(l));
        }
        for (const l of formatLeftRightLines('Cambio', `$${Number(ticket.cambio ?? 0).toFixed(2)}`)) {
            chunks.push(line(l));
        }
    }

    chunks.push(separator('-'));
    chunks.push(CMD_ALIGN_CENTER);
    chunks.push(line('Gracias por su preferencia!'));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(CMD_ALIGN_LEFT);

    return Buffer.concat(chunks);
}

function buildKitchenBuffer(ticket: TicketPayload): Buffer {
    const chunks: Buffer[] = [CMD_INIT];

    const destino =
        ticket.tipo_servicio === 'Comedor'
            ? formatMesaLabel(ticket.numero_mesa, ticket.idMesa).toUpperCase()
            : ticket.tipo_servicio === 'Telefono'
              ? `TEL: ${ticket.nombre_cliente || `#${ticket.idOrden ?? ''}`}`.toUpperCase()
              : ticket.idMesa
                ? `LLEVAR ${formatMesaLabel(ticket.numero_mesa, ticket.idMesa)}`.toUpperCase()
                : `FICHA #${ticket.numero_ticket ?? ticket.idOrden ?? ''}`;

    const hora = (ticket.fecha_creacion ? new Date(ticket.fecha_creacion) : new Date()).toLocaleTimeString(
        'es-MX',
        { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' }
    );

    // Encabezado grande (doble ancho y alto) para Mesa / Ficha
    chunks.push(CMD_ALIGN_CENTER, CMD_BOLD_ON, CMD_SIZE_DOUBLE_WH);
    chunks.push(line(destino));
    chunks.push(CMD_SIZE_NORMAL, CMD_BOLD_OFF);
    if (ticket.tipo_servicio === 'ParaLlevar' && !ticket.idMesa) {
        chunks.push(CMD_BOLD_ON, line('PARA LLEVAR'), CMD_BOLD_OFF);
    }
    chunks.push(line(`Orden #${ticket.idOrden ?? '-'}  -  ${hora}`));
    chunks.push(CMD_ALIGN_LEFT, separator('='));

    const personas = (ticket.personas || []).filter((p) => (p.pedidos || []).length > 0);

    personas.forEach((p, idx) => {
        if (idx > 0) {
            chunks.push(separator('-'));
        }
        for (const it of p.pedidos || []) {
            const qty = it.cantidad ?? 1;
            const prod = it.producto || 'Producto';
            const carne = it.variante_carne ? ` ${it.variante_carne}` : '';

            // Si es Plato, mostrar el monto a pesar (sin precio de venta total)
            let platoTag = '';
            if (prod.toLowerCase().includes('plato') && it.precio && qty > 0) {
                const unit = Number(it.precio) / qty;
                const tieneQueso = (it.notas_extras || '').toLowerCase().includes('+queso');
                const montoBase = tieneQueso ? Math.max(0, unit - 15) : unit;
                const montoStr = Number.isInteger(montoBase) ? String(montoBase) : montoBase.toFixed(2);
                platoTag = ` $${montoStr}`;
            }

            const mainText = `${qty}x ${prod}${platoTag}${carne}`;
            chunks.push(CMD_BOLD_ON, CMD_SIZE_DOUBLE_H);
            for (const itemLine of wrapText(mainText, '')) {
                chunks.push(line(itemLine));
            }
            chunks.push(CMD_SIZE_NORMAL, CMD_BOLD_OFF);

            if (it.notas_extras) {
                chunks.push(CMD_BOLD_ON);
                for (const noteLine of wrapText(`* ${it.notas_extras}`, '  ')) {
                    chunks.push(line(noteLine));
                }
                chunks.push(CMD_BOLD_OFF);
            }
        }
    });

    if (ticket.complementos_llevar) {
        chunks.push(separator('-'));
        chunks.push(CMD_BOLD_ON, line('NOTAS:'), CMD_BOLD_OFF);
        for (const compLine of wrapText(ticket.complementos_llevar, ' ')) {
            chunks.push(line(compLine));
        }
    }

    chunks.push(separator('='));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(CMD_ALIGN_LEFT);

    return Buffer.concat(chunks);
}

function isDrinkItem(producto?: string): boolean {
    const p = cleanAscii(producto || '').toLowerCase();
    return (
        p.includes('coca') ||
        p.includes('refresco') ||
        p.includes('agua') ||
        p.includes('jugo') ||
        p.includes('boing') ||
        p.includes('fanta') ||
        p.includes('sprite') ||
        p.includes('manzanita') ||
        p.includes('sangria') ||
        p.includes('squirt') ||
        p.includes('sidral') ||
        p.includes('pepsi') ||
        p.includes('horchata') ||
        p.includes('jamaica') ||
        p.includes('vidrio') ||
        p.includes('familiar') ||
        p.includes('600ml') ||
        p.includes('350ml') ||
        p.includes('355ml') ||
        p.includes('500ml') ||
        p.includes('1l')
    );
}

function classifyItemForKitchen(item: {
    producto?: string;
    variante_carne?: string | null;
}): { isPastor: boolean; isPlancha: boolean; isOnlyPastor: boolean } {
    if (isDrinkItem(item.producto)) {
        return { isPastor: false, isPlancha: false, isOnlyPastor: false };
    }
    const prod = cleanAscii(item.producto || '').trim().toLowerCase();
    const carne = cleanAscii(item.variante_carne || '').trim().toLowerCase();

    const hasPastor = carne.includes('pastor');
    const hasMichoacan = carne.includes('michoacan');
    const hasOtherMeat =
        carne.includes('bistec') ||
        carne.includes('bisteck') ||
        carne.includes('birria') ||
        carne.includes('lechon') ||
        carne.includes('chorizo') ||
        carne.includes('res') ||
        carne.includes('asada');

    const isTacoSimple = prod === 'tacos' || prod === 'taco';
    const isOnlyPastor = hasPastor && !hasMichoacan && !hasOtherMeat;

    // Pastor/Michoacano: todo lo que lleve pastor o michoacano (incluye combinados)
    const isPastor = hasPastor || hasMichoacan;

    // Plancha: TODO lo de cocina EXCEPTO tacos simples de solo pastor (si estan combinados SI salen en plancha)
    const isPlancha = !(isTacoSimple && isOnlyPastor);

    return { isPastor, isPlancha, isOnlyPastor };
}

function formatCompactItem(
    it: {
        cantidad?: number;
        producto?: string;
        variante_carne?: string | null;
        notas_extras?: string | null;
        precio?: number | string;
    },
    filtro: ResumenCocinaFiltro,
    isOnlyPastor: boolean
): string {
    const qty = it.cantidad ?? 1;
    const prodRaw = cleanAscii(it.producto || 'Producto').trim();
    const prodLower = prodRaw.toLowerCase();
    const carne = cleanAscii(it.variante_carne || '').trim();
    const notas = cleanAscii(it.notas_extras || '').trim();

    // En resumen Pastor, omitir la palabra "Pastor" si es solo pastor para no ser redundante
    const omitCarne = filtro === 'pastor' && isOnlyPastor;

    let base: string;
    if (prodLower === 'tacos' || prodLower === 'taco') {
        base = omitCarne ? `${qty} Tacos` : carne ? `${qty} ${carne}` : `${qty} Tacos`;
    } else if (prodLower.includes('plato')) {
        let platoTag = '';
        if (it.precio && qty > 0) {
            const unit = Number(it.precio) / qty;
            const tieneQueso = notas.toLowerCase().includes('+queso');
            const montoBase = tieneQueso ? Math.max(0, unit - 15) : unit;
            const montoStr = Number.isInteger(montoBase) ? String(montoBase) : montoBase.toFixed(2);
            platoTag = ` $${montoStr}`;
        }
        base = `${qty} Plato${platoTag}${!omitCarne && carne ? ` ${carne}` : ''}`;
    } else {
        base = `${qty} ${prodRaw}${!omitCarne && carne ? ` ${carne}` : ''}`;
    }

    return notas ? `${base} (${notas})` : base;
}

function buildResumenCocinaBuffer(payload: ResumenCocinaPayload): Buffer {
    const filtro = payload.filtro || 'todos';
    const chunks: Buffer[] = [CMD_INIT];

    const tituloFiltro =
        filtro === 'pastor'
            ? 'PASTOR / MICHOACANO'
            : filtro === 'plancha'
              ? 'PLANCHA'
              : 'TODO COCINA';

    const hora = new Date().toLocaleTimeString('es-MX', {
        timeZone: 'America/Mexico_City',
        hour: '2-digit',
        minute: '2-digit',
    });

    chunks.push(CMD_ALIGN_CENTER, CMD_BOLD_ON);
    chunks.push(line(`RESUMEN ${tituloFiltro} (${hora})`));
    chunks.push(CMD_BOLD_OFF, CMD_ALIGN_LEFT, separator('-'));

    let fichasImpresas = 0;

    for (const orden of payload.ordenes || []) {
        const personasFiltradas: string[] = [];

        for (const p of orden.personas || []) {
            const itemsTexto: string[] = [];
            for (const it of p.pedidos || []) {
                const { isPastor, isPlancha, isOnlyPastor } = classifyItemForKitchen(it);
                if (!isPastor && !isPlancha) continue; // omitir bebidas
                if (filtro === 'pastor' && !isPastor) continue;
                if (filtro === 'plancha' && !isPlancha) continue;
                itemsTexto.push(formatCompactItem(it, filtro, isOnlyPastor));
            }
            if (itemsTexto.length > 0) {
                personasFiltradas.push(itemsTexto.join(', '));
            }
        }

        if (personasFiltradas.length === 0) continue;

        if (fichasImpresas > 0) {
            chunks.push(separator('-'));
        }
        fichasImpresas++;

        const fichaHeader =
            orden.tipo_servicio === 'Telefono'
                ? `TEL: ${cleanAscii(orden.nombre_cliente || `#${orden.idOrden ?? ''}`).toUpperCase()}`
                : orden.idMesa
                  ? `${formatMesaLabel(orden.numero_mesa, orden.idMesa).toUpperCase()}`
                  : `FICHA #${orden.numero_ticket ?? orden.idOrden ?? ''}`;

        // Salto de ficha/mesa muy compacto (tamaño normal), solo los productos en grande
        chunks.push(CMD_BOLD_ON, line(fichaHeader), CMD_BOLD_OFF);

        personasFiltradas.forEach((personaLinea, idx) => {
            if (idx > 0) {
                chunks.push(line('---'));
            }
            chunks.push(CMD_BOLD_ON, CMD_SIZE_DOUBLE_H);
            for (const l of wrapText(personaLinea, '')) {
                chunks.push(line(l));
            }
            chunks.push(CMD_SIZE_NORMAL, CMD_BOLD_OFF);
        });
    }

    if (fichasImpresas === 0) {
        chunks.push(CMD_ALIGN_CENTER, line('Sin pedidos para este filtro'), CMD_ALIGN_LEFT);
    }

    chunks.push(separator('-'));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(line(''));
    chunks.push(CMD_ALIGN_LEFT);

    return Buffer.concat(chunks);
}

function buildTestBuffer(target: 'caja' | 'cocina' = 'caja'): Buffer {
    return Buffer.concat([
        CMD_INIT,
        CMD_ALIGN_CENTER,
        CMD_BOLD_ON,
        CMD_SIZE_DOUBLE_WH,
        line('TAQUERIA GON'),
        CMD_SIZE_NORMAL,
        CMD_BOLD_OFF,
        separator('-'),
        line(`Impresora ${target.toUpperCase()} 58mm OK`),
        line(
            new Date().toLocaleString('es-MX', {
                timeZone: 'America/Mexico_City',
                dateStyle: 'short',
                timeStyle: 'short',
            })
        ),
        separator('-'),
        line('Lista para imprimir tickets!'),
        line(''),
        line(''),
        line(''),
        line(''),
        CMD_ALIGN_LEFT,
    ]);
}

function readRfcommInfo(rfcommIndex: number): { mac: string | null; connected: boolean } {
    let mac: string | null = null;
    let connected = false;
    try {
        const sysPath = `/sys/class/tty/rfcomm${rfcommIndex}/address`;
        if (fs.existsSync(sysPath)) {
            mac = fs.readFileSync(sysPath, 'utf8').trim().toUpperCase();
        }
        connected = fs.existsSync(`/sys/class/tty/rfcomm${rfcommIndex}/device`);
    } catch {
        // ignore
    }
    return { mac, connected };
}

function getCandidateDevices(target: 'caja' | 'cocina'): { path: string; label: string }[] {
    const rfcommFound: { path: string; mac: string | null; connected: boolean }[] = [];
    for (let i = 0; i <= 15; i++) {
        const dev = `/dev/rfcomm${i}`;
        if (fs.existsSync(dev)) {
            const info = readRfcommInfo(i);
            rfcommFound.push({ path: dev, mac: info.mac, connected: info.connected });
        }
    }

    // Ordenar: primero los que están activamente conectados (tienen /sys/class/tty/rfcommX/device)
    rfcommFound.sort((a, b) => Number(b.connected) - Number(a.connected));

    const usbFound: string[] = [];
    for (let i = 0; i <= 2; i++) {
        const dev = `/dev/usb/lp${i}`;
        if (fs.existsSync(dev)) usbFound.push(dev);
    }

    const cajaRfcomm = rfcommFound.filter((r) => r.mac === DEFAULT_CAJA_MAC);
    const cocinaRfcomm = rfcommFound.filter((r) => r.mac === DEFAULT_COCINA_MAC);
    const otherRfcomm = rfcommFound.filter(
        (r) => r.mac !== DEFAULT_CAJA_MAC && r.mac !== DEFAULT_COCINA_MAC
    );

    const buildList = (
        primary: { path: string; connected: boolean }[],
        primaryLabel: string,
        secondary: { path: string; connected: boolean }[],
        secondaryLabel: string,
        includeUsbPrimary: boolean
    ): { path: string; label: string }[] => {
        const list: { path: string; label: string }[] = [];

        // 1. Impresora destino ACTIVA (conectada)
        for (const r of primary.filter((x) => x.connected)) {
            list.push({ path: r.path, label: primaryLabel });
        }
        if (includeUsbPrimary) {
            for (const u of usbFound) list.push({ path: u, label: `${primaryLabel} (USB)` });
        }

        // 2. Impresora respaldo ACTIVA (conectada)
        for (const r of secondary.filter((x) => x.connected)) {
            list.push({ path: r.path, label: `${secondaryLabel} (respaldo)` });
        }
        if (!includeUsbPrimary) {
            for (const u of usbFound) list.push({ path: u, label: `${secondaryLabel} (USB respaldo)` });
        }

        // 3. Otros rfcomm activos
        for (const r of otherRfcomm.filter((x) => x.connected)) {
            list.push({ path: r.path, label: r.path });
        }

        // 4. Solo si ningún puerto estaba conectado, probar los bindings inactivos
        for (const r of primary.filter((x) => !x.connected)) {
            list.push({ path: r.path, label: primaryLabel });
        }
        for (const r of secondary.filter((x) => !x.connected)) {
            list.push({ path: r.path, label: `${secondaryLabel} (respaldo)` });
        }
        for (const r of otherRfcomm.filter((x) => !x.connected)) {
            list.push({ path: r.path, label: r.path });
        }

        const seen = new Set<string>();
        return list.filter((item) => {
            if (seen.has(item.path)) return false;
            seen.add(item.path);
            return true;
        });
    };

    if (target === 'cocina') {
        return buildList(cocinaRfcomm, 'Cocina', cajaRfcomm, 'Caja', false);
    }
    return buildList(cajaRfcomm, 'Caja', cocinaRfcomm, 'Cocina', true);
}

let printQueue: Promise<unknown> = Promise.resolve();

function enqueuePrint<T>(task: () => Promise<T>): Promise<T> {
    const run = printQueue.then(task, task);
    printQueue = run.catch(() => {});
    return run;
}

const recentDeadPorts = new Map<string, number>();
const DEAD_PORT_TTL_MS = 20000;

function isRecentlyDead(devicePath: string): boolean {
    const ts = recentDeadPorts.get(devicePath);
    if (!ts) return false;
    if (Date.now() - ts > DEAD_PORT_TTL_MS) {
        recentDeadPorts.delete(devicePath);
        return false;
    }
    return true;
}

function writeToDeviceWithTimeout(devicePath: string, data: Buffer, timeoutMs = 2500): Promise<void> {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (!settled) {
                settled = true;
                reject(new Error(`Tiempo de espera agotado al escribir en ${devicePath}`));
            }
        }, timeoutMs);

        fs.open(devicePath, 'w', (openErr, fd) => {
            if (openErr) {
                clearTimeout(timer);
                if (!settled) {
                    settled = true;
                    reject(openErr);
                }
                return;
            }
            fs.write(fd, data, 0, data.length, null, (writeErr) => {
                fs.close(fd, () => {
                    clearTimeout(timer);
                    if (!settled) {
                        settled = true;
                        if (writeErr) reject(writeErr);
                        else resolve();
                    }
                });
            });
        });
    });
}

async function sendToThermalPrinter(
    buffer: Buffer,
    target: 'caja' | 'cocina'
): Promise<{ device: string; printer: string }> {
    return enqueuePrint(async () => {
        const devices = getCandidateDevices(target);
        if (devices.length === 0) {
            throw new Error(
                'No se encontró ninguna impresora térmica conectada (Caja ni Cocina).'
            );
        }

        let lastError: Error | null = null;
        // Priorizar puertos que no hayan fallado recientemente
        const orderedDevices = [
            ...devices.filter((d) => !isRecentlyDead(d.path)),
            ...devices.filter((d) => isRecentlyDead(d.path)),
        ];

        for (const dev of orderedDevices) {
            try {
                await writeToDeviceWithTimeout(dev.path, buffer, 2500);
                recentDeadPorts.delete(dev.path);
                console.log(`[Printer:${target}] Impreso OK en ${dev.path} (${dev.label})`);
                return { device: dev.path, printer: dev.label };
            } catch (err) {
                lastError = err instanceof Error ? err : new Error(String(err));
                recentDeadPorts.set(dev.path, Date.now());
                console.warn(
                    `[Printer:${target}] Falló impresión en ${dev.path} (${dev.label}):`,
                    lastError.message
                );
            }
        }

        throw lastError || new Error('No se pudo imprimir en ninguna impresora térmica.');
    });
}

const PRINTER_CMD_FILE = '/app/.printer-cmd.json';
const PRINTER_WATCHER_FILE = '/app/.printer-watcher.json';

export interface PrintersStatus {
    caja: { connected: boolean; device: string | null; mac: string };
    cocina: { connected: boolean; device: string | null; mac: string };
    watcherActive: boolean;
}

export class PrinterService {
    static getStatus(): PrintersStatus {
        const rfcommFound: { path: string; mac: string | null; connected: boolean }[] = [];
        for (let i = 0; i <= 15; i++) {
            const dev = `/dev/rfcomm${i}`;
            if (fs.existsSync(dev)) {
                const info = readRfcommInfo(i);
                rfcommFound.push({ path: dev, mac: info.mac, connected: info.connected });
            }
        }

        const usbCaja = fs.existsSync('/dev/usb/lp0') ? '/dev/usb/lp0' : null;
        const cajaActive = rfcommFound.find(
            (r) => r.mac === DEFAULT_CAJA_MAC && r.connected && !isRecentlyDead(r.path)
        );
        const cocinaActive = rfcommFound.find(
            (r) => r.mac === DEFAULT_COCINA_MAC && r.connected && !isRecentlyDead(r.path)
        );

        let watcherActive = false;
        try {
            if (fs.existsSync(PRINTER_WATCHER_FILE)) {
                const raw = JSON.parse(fs.readFileSync(PRINTER_WATCHER_FILE, 'utf8'));
                if (raw?.ts && Date.now() - Number(raw.ts) < 45000) {
                    watcherActive = true;
                }
            }
        } catch {
            // ignore
        }

        return {
            caja: {
                connected: Boolean(cajaActive || usbCaja),
                device: cajaActive?.path ?? usbCaja,
                mac: DEFAULT_CAJA_MAC,
            },
            cocina: {
                connected: Boolean(cocinaActive),
                device: cocinaActive?.path ?? null,
                mac: DEFAULT_COCINA_MAC,
            },
            watcherActive,
        };
    }

    static async requestReconnect(
        target: 'caja' | 'cocina' | 'all' = 'all'
    ): Promise<PrintersStatus & { triggered: boolean }> {
        recentDeadPorts.clear();
        try {
            fs.writeFileSync(
                PRINTER_CMD_FILE,
                JSON.stringify({ target, ts: Date.now() }),
                'utf8'
            );
        } catch (err) {
            console.warn('[Printer] No se pudo escribir trigger de reconexión:', err);
        }

        // Esperar hasta 8s para que Blueman abra el puerto serie /dev/rfcommX
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 700));
            const st = this.getStatus();
            const okCaja = target === 'cocina' || st.caja.connected;
            const okCocina = target === 'caja' || st.cocina.connected;
            if (okCaja && okCocina && !fs.existsSync(PRINTER_CMD_FILE)) {
                return { ...st, triggered: true };
            }
        }

        return { ...this.getStatus(), triggered: true };
    }

    static async imprimirTicket(
        ticket: TicketPayload
    ): Promise<{ device: string; printer: string }> {
        const isCocina = ticket.formato === 'cocina';
        const buffer = isCocina ? buildKitchenBuffer(ticket) : buildTicketBuffer(ticket);
        return sendToThermalPrinter(buffer, isCocina ? 'cocina' : 'caja');
    }

    static async imprimirResumenCocina(
        payload: ResumenCocinaPayload
    ): Promise<{ device: string; printer: string }> {
        const buffer = buildResumenCocinaBuffer(payload);
        return sendToThermalPrinter(buffer, 'cocina');
    }

    static async imprimirPrueba(
        target: 'caja' | 'cocina' = 'caja'
    ): Promise<{ device: string; printer: string }> {
        const buffer = buildTestBuffer(target);
        return sendToThermalPrinter(buffer, target);
    }
}
