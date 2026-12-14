# Taquería Gon — Sistema Integral de Gestión POS (Web)

Sistema web punto de venta (POS), gestión de mesas, pantalla de cocina (KDS FIFO), inventario y finanzas con corte de caja para **Taquería Gon**.

---

## Ejecución y CI/CD
- **Entorno local (Docker Compose):** `http://localhost:5173` (Frontend) · `http://localhost:3000/api/v1` (API)
- **CI/CD (GitHub Actions):** `.github/workflows/ci.yml`

---

## Stack Tecnológico
- **Backend:** Node.js 20, Express 5, TypeScript, MySQL (`mysql2/promise` Pool), JWT, Bcryptjs.
- **Frontend:** React 19, TypeScript, Vite 6, Axios.
- **Base de Datos:** MySQL 8.0 (`database/init.sql`).
- **Infraestructura:** Docker & Docker Compose (`backend`, `frontend`, `basededatos`, `phpmyadmin`).
- **Pruebas:** Jest + Supertest (Integración y Unitarias, **>91% cobertura**) y Playwright (E2E).

---

## Estructura del Repositorio

```text
TaqueriaGon-Web-Proyect/
├── .github/workflows/ci.yml   # Pipeline CI/CD (Build, Jest >=90%, Vite Build, Playwright E2E)
├── backend/                   # API REST (/api/v1/*)
│   ├── src/
│   │   ├── config/            # Variables de entorno y permisos
│   │   ├── controllers/       # Auth, Mesas, Inventario, Finanzas, Cocina, Órdenes
│   │   ├── database/          # Pool de conexiones MySQL
│   │   ├── dtos/              # Validadores estrictos de entrada
│   │   ├── errors/            # Manejo centralizado de errores HTTP
│   │   ├── middlewares/       # Verificación JWT y RBAC por rol
│   │   ├── models/            # Interfaces y tipos de dominio
│   │   ├── routes/v1/         # Rutas REST versionadas
│   │   └── services/          # Lógica de negocio y transacciones ACID
│   └── tests/                 # Pruebas unitarias y de integración (Jest + Supertest)
├── frontend/                  # SPA React + Vite
│   └── src/
│       ├── api/               # Cliente Axios (soporta VITE_API_URL)
│       ├── auth/              # Login y control de sesión
│       ├── pos/               # Toma de órdenes (Comedor y Para Llevar)
│       ├── mesas/             # Mapa de mesas y semáforo de estados
│       ├── cocina/            # Pantalla KDS con orden FIFO
│       ├── inventario/        # Catálogo, precios y control de stock
│       └── finanzas/          # Corte diario, gastos y dashboard mensual
├── e2e/                       # Pruebas automatizadas End-to-End (Playwright)
├── database/init.sql          # Esquema MySQL y datos semilla
├── docs/                      # Análisis, diseño OO y diagramas ER
└── docker-compose.yml         # Orquestación reproducible local
```

---

## Configuración e Instalación Reproducible

### 1. Variables de Entorno
Copia `.env.example` a `.env` en la raíz del proyecto (nunca subir `.env` al repositorio):
```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=tu_password
DB_NAME=taqueriadb
JWT_SECRET=tu_clave_secreta_segura
```

### 2. Levantar con Docker Compose (Recomendado)
```bash
docker compose up --build
```
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:3000/api/health`
- **phpMyAdmin:** `http://localhost:8080`

### 3. Levantar Manualmente (Desarrollo)
```bash
# Backend
cd backend
npm install
npm run dev

# Frontend (en otra terminal)
cd frontend
npm install
npm run dev
```

---

## Pruebas Automatizadas y Cobertura

### Pruebas Unitarias y de Integración (Backend)
```bash
cd backend
npx jest --coverage --detectOpenHandles --forceExit
```
- Cobertura actual: **>91%** en sentencias y líneas (`auth`, `mesas`, `inventario`, `finanzas`, `cocina`, `ordenes`).

### Pruebas End-to-End (Playwright)
```bash
cd e2e
npm install
npx playwright install chromium
npx playwright test
```

---

## Despliegue en Producción (Opcional / Referencia)
1. **Base de Datos MySQL:** Crear servicio MySQL en Railway / Aiven e importar `database/init.sql`.
2. **Backend (Render / Railway):**
   - Root Directory: `backend`
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Variables de entorno: `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`.
3. **Frontend (Vercel / Render Static):**
   - Root Directory: `frontend`
   - Build Command: `npm install && npm run build`
   - Output Directory: `dist`
   - Variable de entorno: `VITE_API_URL=https://<tu-backend>/api/v1`
