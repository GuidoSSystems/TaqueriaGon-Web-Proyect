import { useState, type FormEvent } from 'react';
import { loginRequest } from '../services/auth.service';
import type { AuthUser } from '../types/Auth';
import './LoginView.css';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export const LoginView = ({ onLoginSuccess }: LoginViewProps) => {
  const [usuario, setUsuario] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const [usuarioError, setUsuarioError] = useState<string>('');
  const [passwordError, setPasswordError] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  const validate = (): boolean => {
    const cleanUser = usuario.trim();
    let ok = true;

    if (!cleanUser) {
      setUsuarioError('Escribe tu usuario');
      ok = false;
    } else {
      setUsuarioError('');
    }

    if (!password) {
      setPasswordError('Escribe tu contraseña');
      ok = false;
    } else if (password.length < 4) {
      setPasswordError('Mínimo 4 caracteres');
      ok = false;
    } else {
      setPasswordError('');
    }

    return ok;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError('');

    if (!validate()) return;

    setLoading(true);
    const { data, error } = await loginRequest({
      usuario: usuario.trim(),
      password,
    });
    setLoading(false);

    if (error || !data) {
      setFormError(error || 'No pudimos iniciar sesión.');
      return;
    }

    localStorage.setItem('token', data.token);
    localStorage.setItem('usuario', data.usuario);
    localStorage.setItem('rol', data.rol);
    onLoginSuccess({ usuario: data.usuario, rol: data.rol });
  };

  return (
    <main className="login-wrapper">
      <section className="login-card">
        <div className="login-logo">
          <img src="/images/logoTG.jpeg" alt="Logo Taquería Gon" />
        </div>
        <h1>Taquería Gon</h1>
        <p className="login-subtitle">Inicia sesión para continuar</p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="usuario">Usuario</label>
            <input
              type="text"
              id="usuario"
              name="usuario"
              autoComplete="username"
              placeholder="Tu usuario"
              className={usuarioError ? 'invalid' : ''}
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
            />
            <small className="field-error">{usuarioError}</small>
          </div>

          <div className="field">
            <label htmlFor="password">Contraseña</label>
            <div className="password-box">
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                name="password"
                autoComplete="current-password"
                placeholder="Tu contraseña"
                className={passwordError ? 'invalid' : ''}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label="Mostrar contraseña"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            <small className="field-error">{passwordError}</small>
          </div>

          {formError && (
            <div className="form-error" role="alert">
              {formError}
            </div>
          )}

          <button type="submit" className="login-submit-btn" disabled={loading}>
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </section>
    </main>
  );
};
