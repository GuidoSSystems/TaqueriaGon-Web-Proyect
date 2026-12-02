export type Rol = 'Administrador' | 'trabajador';

export type AuthUser = {
  usuario: string;
  rol: Rol;
};

export type LoginPayload = {
  usuario: string;
  password: string;
};

export type LoginResponse = {
  token: string;
  usuario: string;
  rol: Rol;
};
