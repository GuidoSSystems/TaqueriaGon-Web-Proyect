import express, { Application, Request, Response, Router } from 'express';
import cors from 'cors';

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
        const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000')
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean);

        const localNetworkOrigin = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[a-zA-Z0-9-]+\.local)(:\d+)?$/;

        this.app.use(cors({ origin: [...allowedOrigins, localNetworkOrigin] }));

        this.app.use(express.json({ limit: '100kb' }));
        this.app.use(express.urlencoded({ extended: true, limit: '100kb' }));
    }

    private configureRoutes(): void {
        if (this.routes) {
            this.app.use('/api', this.routes);
        }

        this.app.get('/api/health', (_req: Request, res: Response) => {
            res.status(200).json({ status: 'ok', message: 'Servidor Taquería Gon activo' });
        });

        this.app.use((_req: Request, res: Response) => {
            res.status(404).json({ error: 'Ruta no encontrada' });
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
