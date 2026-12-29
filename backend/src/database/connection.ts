import { AsyncLocalStorage } from 'async_hooks';
import mysql from 'mysql2/promise';
import { config } from '../config/envs';

export const dbContext = new AsyncLocalStorage<'prod' | 'test'>();

const prodPool = mysql.createPool({
    host: config.db.host,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    port: config.db.port,
    timezone: '-06:00',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
});

const testPool = mysql.createPool({
    host: config.db.host,
    user: config.db.user,
    password: config.db.password,
    database: `${config.db.name}_test`,
    port: config.db.port,
    timezone: '-06:00',
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
});

export const pool = new Proxy(prodPool, {
    get(_target, prop, receiver) {
        const activePool = dbContext.getStore() === 'test' ? testPool : prodPool;
        const value = Reflect.get(activePool, prop, receiver);
        return typeof value === 'function' ? value.bind(activePool) : value;
    },
});
