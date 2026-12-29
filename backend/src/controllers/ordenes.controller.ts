import { Request, Response } from 'express';
import { OrdenesValidator } from '../dtos/ordenes.dto';
import { HttpError } from '../errors/http.error';
import { OrdenesService } from '../services/ordenes.service';
import { PrinterService } from '../services/printer.service';

export class OrdenesController {
    static async getActivas(_req: Request, res: Response): Promise<void> {
        try {
            const ordenes = await OrdenesService.getActivas();
            res.status(200).json(ordenes);
        } catch (err) {
            console.error('[Ordenes] Error al obtener órdenes activas:', err);
            res.status(500).json({ error: 'Error interno al obtener órdenes activas' });
        }
    }

    static async create(req: Request, res: Response): Promise<void> {
        try {
            const dto = OrdenesValidator.validateCrear(req.body);
            const orden = await OrdenesService.crear(dto, req.user?.usuario);
            res.status(201).json(orden);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al crear orden:', err);
            res.status(500).json({ error: 'Error interno al crear la orden' });
        }
    }

    static async cobrar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const modo = req.body?.modo === 'solo_terminados' ? 'solo_terminados' : 'todo';
            const metodoPago =
                req.body?.metodo_pago === 'Mixto'
                    ? 'Mixto'
                    : req.body?.metodo_pago === 'Tarjeta'
                      ? 'Tarjeta'
                      : 'Efectivo';
            const montoTarjeta =
                req.body?.monto_tarjeta !== undefined ? Number(req.body.monto_tarjeta) : undefined;
            const ticket = await OrdenesService.cobrar(
                idOrden,
                req.user?.usuario,
                modo,
                metodoPago,
                montoTarjeta
            );
            res.status(200).json(ticket);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cobrar orden:', err);
            res.status(500).json({ error: 'Error interno al cobrar la orden' });
        }
    }

    static async abonarParcial(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const monto = Number(req.body?.monto);
            const metodoPago = req.body?.metodo_pago === 'Tarjeta' ? 'Tarjeta' : 'Efectivo';
            const concepto = typeof req.body?.concepto === 'string' ? req.body.concepto : undefined;
            const result = await OrdenesService.abonarParcial(
                idOrden,
                monto,
                metodoPago,
                req.user?.usuario,
                concepto
            );
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al registrar cobro parcial:', err);
            res.status(500).json({ error: 'Error interno al registrar el cobro parcial' });
        }
    }

    static async cancelar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const result = await OrdenesService.cancelar(idOrden);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cancelar orden:', err);
            res.status(500).json({ error: 'Error interno al cancelar la orden' });
        }
    }

    static async cambiarDestino(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const dto = OrdenesValidator.validateCambiarDestino(req.body);
            const result = await OrdenesService.cambiarDestino(idOrden, dto);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cambiar destino de orden:', err);
            res.status(500).json({ error: 'Error interno al cambiar destino de la orden' });
        }
    }

    static async editar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const dto = OrdenesValidator.validateEditar(req.body);
            const result = await OrdenesService.editar(idOrden, dto);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al editar orden:', err);
            res.status(500).json({ error: 'Error interno al editar la orden' });
        }
    }

    static async entregar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const result = await OrdenesService.entregar(idOrden);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al entregar orden:', err);
            res.status(500).json({ error: 'Error interno al entregar la orden' });
        }
    }

    static async imprimirTicket(req: Request, res: Response): Promise<void> {
        try {
            const ticket = req.body;
            if (!ticket || typeof ticket !== 'object') {
                res.status(400).json({ error: 'Datos del ticket no válidos' });
                return;
            }
            const result = await PrinterService.imprimirTicket(ticket);
            res.status(200).json({ ok: true, device: result.device, printer: result.printer });
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error al imprimir ticket';
            console.error('[Printer] Error al imprimir ticket:', msg);
            res.status(503).json({ ok: false, error: msg });
        }
    }

    static async imprimirResumenCocina(req: Request, res: Response): Promise<void> {
        try {
            const { filtro, ordenes } = req.body || {};
            if (!Array.isArray(ordenes) || ordenes.length === 0) {
                res.status(400).json({ ok: false, error: 'Selecciona al menos una ficha para imprimir.' });
                return;
            }
            const filtroValido =
                filtro === 'pastor' || filtro === 'plancha' ? filtro : 'todos';
            const result = await PrinterService.imprimirResumenCocina({
                filtro: filtroValido,
                ordenes,
            });
            res.status(200).json({ ok: true, device: result.device, printer: result.printer });
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error al imprimir resumen de cocina';
            console.error('[Printer] Error al imprimir resumen cocina:', msg);
            res.status(503).json({ ok: false, error: msg });
        }
    }

    static async imprimirPrueba(req: Request, res: Response): Promise<void> {
        try {
            const target = req.body?.destino === 'cocina' ? 'cocina' : 'caja';
            const result = await PrinterService.imprimirPrueba(target);
            res.status(200).json({ ok: true, device: result.device, printer: result.printer });
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error al imprimir prueba';
            console.error('[Printer] Error al imprimir prueba:', msg);
            res.status(503).json({ ok: false, error: msg });
        }
    }

    static async estadoImpresoras(_req: Request, res: Response): Promise<void> {
        try {
            const status = PrinterService.getStatus();
            res.status(200).json({ ok: true, ...status });
        } catch (err) {
            console.error('[Printer] Error al consultar estado:', err);
            res.status(500).json({ ok: false, error: 'Error al consultar estado de impresoras' });
        }
    }

    static async conectarImpresoras(req: Request, res: Response): Promise<void> {
        try {
            const raw = req.body?.destino;
            const target: 'caja' | 'cocina' | 'all' =
                raw === 'caja' || raw === 'cocina' ? raw : 'all';
            const status = await PrinterService.requestReconnect(target);
            res.status(200).json({ ok: true, ...status });
        } catch (err) {
            console.error('[Printer] Error al reconectar impresoras:', err);
            res.status(500).json({ ok: false, error: 'Error al intentar enlazar impresoras' });
        }
    }
}
