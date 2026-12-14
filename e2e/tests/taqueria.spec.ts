import { test, expect } from '@playwright/test';

test.describe('Pruebas E2E - Taquería Gon POS', () => {
  test.beforeEach(async ({ page }) => {
    // Mock de API v1 para pruebas E2E determinísticas de UI y navegación
    await page.route('**/api/v1/auth/login', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.usuario === 'Admin' && body?.password === '12345') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            token: 'fake-e2e-jwt-token',
            usuario: 'Admin',
            rol: 'Administrador',
          }),
        });
      } else {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Usuario o contraseña incorrectos' }),
        });
      }
    });

    await page.route('**/api/v1/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ usuario: 'Admin', rol: 'Administrador' }),
      });
    });

    await page.route('**/api/v1/auth/logout', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ mensaje: 'Sesión cerrada' }),
      });
    });

    await page.route('**/api/v1/inventario*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            idProd: 1,
            nombre: 'Tacos',
            categoria: 'Antojito',
            precio: 20,
            stock: 0,
            controla_stock: 0,
            disponible: 1,
            tiempo_estimado_min: 5,
          },
          {
            idProd: 13,
            nombre: 'Coca 600ml',
            categoria: 'Bebida',
            precio: 35,
            stock: 40,
            controla_stock: 1,
            disponible: 1,
            tiempo_estimado_min: 1,
          },
        ]),
      });
    });

    await page.route('**/api/v1/mesas*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { idMesa: 1, numero_mesa: 1, estado: 'Libre' },
          { idMesa: 2, numero_mesa: 2, estado: 'Esperando' },
        ]),
      });
    });

    await page.route('**/api/v1/ordenes/activas', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.route('**/api/v1/cocina/cola', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ dineIn: [], takeout: [] }),
      });
    });

    await page.route('**/api/v1/finanzas/corte-diario*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fecha: '2026-12-08',
          totalIngresos: 500,
          totalGastos: 100,
          gananciaNeta: 400,
          numeroTransacciones: 4,
          transacciones: [],
        }),
      });
    });

    await page.route('**/api/v1/finanzas/mensual*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ventasMes: 5000,
          gastosMes: 1200,
          utilidadNeta: 3800,
          totalOrdenes: 45,
          ticketPromedio: 111.11,
          comedorPct: 75,
          paraLlevarPct: 25,
          porDia: [],
        }),
      });
    });
  });

  test('Flujo 1: Login fallido muestra error y Login exitoso muestra navegación POS', async ({ page }) => {
    await page.goto('/');

    // Intento con credenciales inválidas
    await page.getByPlaceholder(/usuario/i).fill('Admin');
    await page.getByPlaceholder(/contraseña/i).fill('malapass');
    await page.getByRole('button', { name: /entrar|iniciar/i }).click();
    await expect(page.getByText(/incorrectos/i)).toBeVisible();

    // Intento con credenciales válidas
    await page.getByPlaceholder(/contraseña/i).fill('12345');
    await page.getByRole('button', { name: /entrar|iniciar/i }).click();

    await expect(page.getByText(/Admin · Administrador/i)).toBeVisible();
  });

  test('Flujo 2: Navegación entre módulos POS, Mesas, Cocina, Inventario, Corte y Finanzas', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder(/usuario/i).fill('Admin');
    await page.getByPlaceholder(/contraseña/i).fill('12345');
    await page.getByRole('button', { name: /entrar|iniciar/i }).click();

    await expect(page.getByText(/Admin · Administrador/i)).toBeVisible();

    // Navegar por las pestañas principales
    for (const tabName of ['Mesas', 'Cocina', 'Inventario', 'Corte', 'Finanzas']) {
      await page.getByRole('button', { name: new RegExp(tabName, 'i') }).click();
      await page.waitForTimeout(200);
    }
  });
});
