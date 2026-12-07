import path from 'path';
import express, { Application, Request, Response, Router } from 'express';
import cors from 'cors';
import { pageGuard } from './middlewares/page.middleware';

interface ServerOptions {
    port: number;
    routes?: Router;
}

export class Server {
    private readonly app: Application;
    private readonly port: number;
    private readonly routes?: Router;

    constructor({ port, routes }: ServerOptions) {
        this.app = express();
        this.port = port;
        this.routes = routes;

        this.configureMiddlewares();
        this.configureRoutes();
    }

    private configureMiddlewares(): void {
        // Habilitar CORS restringido a orígenes permitidos
        const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://127.0.0.1:3000').split(',');
        this.app.use(cors({ origin: allowedOrigins }));

        // Parseo de cuerpo JSON con límite de tamaño
        this.app.use(express.json({ limit: '100kb' }));

        // Parseo de formularios URL-encoded
        this.app.use(express.urlencoded({ extended: true, limit: '100kb' }));

        // Servir archivos estáticos del frontend (HTML, CSS, JS)
        this.app.use(pageGuard);
        this.app.use(express.static(path.resolve(__dirname, '../src/public'), { extensions: ['html'] }));
    }

    private configureRoutes(): void {
        if (this.routes) {
            this.app.use('/api', this.routes);
        }

        this.app.get('/api/health', (_req: Request, res: Response) => {
            res.status(200).json({ status: 'ok', message: 'Servidor Taquería Gon activo' });
        });

        this.app.use((req: Request, res: Response) => {
            if (req.path.startsWith('/api')) {
                res.status(404).json({ error: 'Ruta no encontrada' });
                return;
            }
            res.redirect('/');
        });
    }

    getApp(): Application {
        return this.app;
    }

    start() {
        return this.app.listen(this.port, () => {
            console.log(`[Server] Servidor corriendo en el puerto ${this.port}`);
        });
    }
}
