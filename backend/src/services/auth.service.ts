import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '../database/connection';
import { config } from '../config/envs';
import { HttpError } from '../errors/http.error';
import { LoginResponse, Rol, Usuario } from '../models/usuario';

type UsuarioRow = Usuario & RowDataPacket;

export class AuthService {
    // Genera el hash de una contraseña (se usa para crear usuarios nuevos)
    static hashPassword(plain: string): Promise<string> {
        return bcrypt.hash(plain, 10);
    }

    // Crea un usuario nuevo con la contraseña ya hasheada
    static async register(usuario: string, password: string, rol: Rol): Promise<{ usuario: string; rol: Rol }> {
        const [existe] = await pool.execute<UsuarioRow[]>(
            'SELECT usuario FROM usuarios WHERE usuario = ?',
            [usuario]
        );
        if (existe.length > 0) {
            throw new HttpError(409, 'Ese usuario ya existe');
        }

        const hash = await AuthService.hashPassword(password);
        await pool.execute(
            'INSERT INTO usuarios (usuario, password, rol) VALUES (?, ?, ?)',
            [usuario, hash, rol]
        );
        return { usuario, rol };
    }

    // Valida usuario/contraseña y regresa { token, usuario, rol }
    static async login(usuario: string, password: string): Promise<LoginResponse> {
        const [rows] = await pool.execute<UsuarioRow[]>(
            'SELECT usuario, password, rol FROM usuarios WHERE usuario = ?',
            [usuario]
        );
        const user = rows[0];

        // Mismo error para usuario inexistente o contraseña mala (no dar pistas)
        const valid = user && await bcrypt.compare(password, user.password);
        if (!valid) {
            throw new HttpError(401, 'Usuario o contraseña incorrectos');
        }

        const token = jwt.sign(
            { usuario: user.usuario, rol: user.rol },
            config.jwtSecret,
            { expiresIn: '8h' }
        );
        return { token, usuario: user.usuario, rol: user.rol };
    }

    static async changePassword(
        usuario: string,
        currentPassword: string,
        newPassword: string
    ): Promise<void> {
        const [rows] = await pool.execute<UsuarioRow[]>(
            'SELECT idUsuario, password FROM usuarios WHERE usuario = ?',
            [usuario]
        );
        const user = rows[0];
        if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
            throw new HttpError(401, 'La contraseña actual es incorrecta');
        }
        const newHash = await AuthService.hashPassword(newPassword);
        await pool.execute('UPDATE usuarios SET password = ? WHERE usuario = ?', [newHash, usuario]);
    }

    static async listUsers(): Promise<{ idUsuario: number; usuario: string; rol: Rol; activo: number }[]> {
        const [rows] = await pool.execute<RowDataPacket[]>(
            'SELECT idUsuario, usuario, rol, activo FROM usuarios ORDER BY idUsuario ASC'
        );
        return rows.map((r) => ({
            idUsuario: Number(r.idUsuario),
            usuario: String(r.usuario),
            rol: r.rol as Rol,
            activo: Number(r.activo ?? 1),
        }));
    }

    static async updateUser(
        idUsuario: number,
        data: { usuario?: string; rol?: Rol }
    ): Promise<{ idUsuario: number; usuario: string; rol: Rol }> {
        const [existing] = await pool.execute<RowDataPacket[]>(
            'SELECT idUsuario, usuario, rol FROM usuarios WHERE idUsuario = ?',
            [idUsuario]
        );
        if (existing.length === 0) {
            throw new HttpError(404, 'Usuario no encontrado');
        }

        const newUsuario = data.usuario ? data.usuario.trim() : String(existing[0].usuario);
        const newRol: Rol = data.rol ?? (existing[0].rol as Rol);

        if (data.usuario) {
            const [dup] = await pool.execute<RowDataPacket[]>(
                'SELECT idUsuario FROM usuarios WHERE usuario = ? AND idUsuario <> ?',
                [newUsuario, idUsuario]
            );
            if (dup.length > 0) {
                throw new HttpError(409, 'Ya existe otro usuario con ese nombre');
            }
        }

        await pool.execute('UPDATE usuarios SET usuario = ?, rol = ? WHERE idUsuario = ?', [
            newUsuario,
            newRol,
            idUsuario,
        ]);

        return { idUsuario, usuario: newUsuario, rol: newRol };
    }

    static async deleteUser(idUsuario: number, currentUsername?: string): Promise<void> {
        const [existing] = await pool.execute<RowDataPacket[]>(
            'SELECT idUsuario, usuario FROM usuarios WHERE idUsuario = ?',
            [idUsuario]
        );
        if (existing.length === 0) {
            throw new HttpError(404, 'Usuario no encontrado');
        }
        if (currentUsername && String(existing[0].usuario) === currentUsername) {
            throw new HttpError(400, 'No puedes eliminar tu propio usuario en sesión');
        }
        const [res] = await pool.execute<ResultSetHeader>(
            'DELETE FROM usuarios WHERE idUsuario = ?',
            [idUsuario]
        );
        if (res.affectedRows === 0) {
            throw new HttpError(404, 'Usuario no encontrado');
        }
    }
}

