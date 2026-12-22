# Gestor de Órdenes de Trabajo — Mantenimiento Industrial

Sistema web Mobile-First para registrar, asignar y dar seguimiento a órdenes de trabajo de mantenimiento industrial, desde el reporte inicial hasta la autorización de cierre.

[![MongoDB](https://img.shields.io/badge/MongoDB-database-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-TypeScript-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PWA](https://img.shields.io/badge/PWA-mobile--first-5A0FC8)](https://web.dev/explore/progressive-web-apps)

## Características principales

- Numeración correlativa `OT-YYYY-0001`, generada mediante contador atómico en MongoDB.
- Tablero Kanban y vista de lista filtrable.
- Control de acceso por roles `JEFE`, `SUPERVISOR` y `TECNICO`.
- Solicitudes de cambio de estado y bandeja del JEFE para aprobar o rechazar.
- Checklist operativo, materiales y herramientas con seguimiento de compra pendiente.
- Evidencia fotográfica `ANTES` / `DESPUES`, comprimida en el navegador y servida mediante lectura autenticada por OT.
- Comentarios, notificaciones internas e historial de autorizaciones.
- Ficha imprimible desde el navegador (incluida la opción de guardar como PDF).
- Interfaz adaptable a móvil y acceso de desarrollo desde la red local.

## Flujo de estados y permisos

Solo `JEFE` puede aprobar/rechazar solicitudes o autorizar directamente un avance. Los rechazos requieren una observación y las resoluciones se registran en `historialEstados`. La interfaz advierte si existen materiales `FALTANTE_COMPRAR` con `PENDIENTE_COMPRA`.

```mermaid
stateDiagram-v2
    [*] --> PREPARACION
    PREPARACION --> SOLICITUD_PROCESO: Supervisor o técnico asignado solicita
    SOLICITUD_PROCESO --> PROCESO: JEFE aprueba
    SOLICITUD_PROCESO --> PREPARACION: JEFE rechaza con observación
    PREPARACION --> PROCESO: JEFE autoriza directamente
    PROCESO --> SOLICITUD_TERMINADA: Supervisor o técnico asignado solicita
    SOLICITUD_TERMINADA --> TERMINADA: JEFE aprueba
    SOLICITUD_TERMINADA --> PROCESO: JEFE rechaza con observación
    PROCESO --> TERMINADA: JEFE autoriza directamente
    TERMINADA --> [*]
```

| Permiso | JEFE | SUPERVISOR | TECNICO |
|---|---|---|---|
| Listar/ver OT | Todas | Todas | Creadas por él o asignadas |
| Crear OT | Sí | Sí | Sí, como reporte de falla |
| Editar cabecera/asignaciones | Sí | Sí | No |
| Editar definición del checklist | Sí | Sí | No; puede marcar pasos si está asignado |
| Materiales/herramientas | Gestión completa | Gestión completa | Solo reportar faltantes nuevos si está asignado |
| Fotos y comentarios | Cualquier OT | Cualquier OT | OT creada por él o asignada |
| Solicitar avance | Resuelve directamente | Cualquier OT no terminada | Solo OT asignada |
| Aprobar/rechazar solicitud | Sí | No | No |
| Autorizar avance directo | Sí | No | No |

El estado no se modifica desde los endpoints generales de edición (`PATCH`).

## Arquitectura

| Capa | Tecnologías principales |
|---|---|
| Backend | Node.js, Express 5, TypeScript, Mongoose/MongoDB, Zod, JWT, bcryptjs, Multer |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, Axios, vite-plugin-pwa |
| Tests | Vitest, Supertest y MongoDB Memory Server para integración backend |

```text
backend/src/
  config/          Entorno, conexión MongoDB y ruta de almacenamiento
  controllers/     Adaptadores HTTP
  middlewares/     Autenticación, RBAC, validación y errores
  models/          Esquemas Mongoose
  routes/           Rutas API
  schemas/          Contratos Zod
  services/         Reglas de negocio, contadores y almacenamiento
  tests/            Pruebas críticas e integración
frontend/src/
  api/              Cliente Axios y llamadas por recurso
  components/       Componentes compartidos
  context/          Sesión y autenticación
  pages/            Login, órdenes, detalle, creación y autorizaciones
  routes/           Enrutamiento React
  types/            Contratos TypeScript
  utils/            Compresión y utilidades de interfaz
docs/               Memoria técnica y decisiones vigentes
```

Las fotos se guardan fuera de MongoDB. El adaptador local está implementado; la selección `STORAGE_PROVIDER=object` todavía usa un adaptador stub y no está lista para producción.

### Endpoints principales

Todas las rutas de negocio salvo login requieren `Authorization: Bearer <token>`; `GET /api/health` también es público. Los permisos de acceso a recursos se verifican además en los servicios.

| Método | Ruta | Acceso |
|---|---|---|
| `POST` | `/api/auth/login` | Público |
| `GET` | `/api/auth/me` | Usuario autenticado |
| `GET`, `POST` | `/api/work-orders` | Autenticado; creación para los tres roles |
| `GET` | `/api/work-orders/:id` | Autenticado; visibilidad por rol |
| `PATCH` | `/api/work-orders/:id` | JEFE, SUPERVISOR; no permite cambiar estado |
| `POST` | `/api/work-orders/:id/state-requests` | SUPERVISOR o TECNICO asignado |
| `PATCH` | `/api/work-orders/:id/checklist/:stepId` | Roles autenticados; técnico asignado |
| `PATCH` | `/api/work-orders/:id/materials` | Roles autenticados; técnico solo agrega faltantes |
| `POST` | `/api/work-orders/:id/authorize` | JEFE |
| `GET` | `/api/approvals/pending` | JEFE |
| `POST` | `/api/approvals/:id/approve`, `/api/approvals/:id/reject` | JEFE |
| `POST` | `/api/work-orders/:id/photos` | Usuario con acceso a la OT |
| `GET` | `/api/work-orders/:id/photos/:photoId` | Usuario autenticado con acceso a la OT |
| `POST` | `/api/work-orders/:id/comments` | Usuario con acceso a la OT |
| `GET` | `/api/users` | JEFE, SUPERVISOR; solo su scope |
| `POST` | `/api/users` | JEFE; crea TECNICO o SUPERVISOR en su scope |
| `GET`, `PATCH` | `/api/notifications`, `/api/notifications/:id/read` | Usuario autenticado |

Las imágenes no se sirven desde una ruta estática pública `/uploads`; la galería las descarga con Axios para enviar el Bearer y recibe un Blob.

Los datos se aíslan por `ownerJefeId`: cada JEFE es propietario de su scope y sus usuarios subordinados heredan esa pertenencia. Antes de aplicar esta versión sobre una base existente, seguir las instrucciones de backfill e índices en [docs/CONTEXTO_PROYECTO.md](./docs/CONTEXTO_PROYECTO.md#aislamiento-y-migración-de-datos-existentes).

## Requisitos y variables de entorno

Versiones recomendadas para desarrollo: Node.js 20 LTS, npm 10 y MongoDB Server 7 o posterior. MongoDB debe estar activo antes de iniciar el backend.

| Variable | Archivo | Descripción |
|---|---|---|
| `PORT` | `backend/.env` | Puerto API; ejemplo `3001` |
| `NODE_ENV` | `backend/.env` | `development`, `test` o `production` |
| `MONGODB_URI` | `backend/.env` | URI de conexión a MongoDB local (base `mtto`) |
| `JWT_SECRET` | `backend/.env` | Secreto JWT de al menos 32 caracteres; reemplazar el placeholder |
| `JWT_EXPIRES_IN` | `backend/.env` | Vigencia del token, ejemplo `8h` |
| `STORAGE_PROVIDER` | `backend/.env` | Usar `local` mientras no exista el adaptador object real |
| `LOCAL_STORAGE_ROOT` | `backend/.env` | Directorio de archivos locales, ejemplo `./storage` |
| `PUBLIC_FILE_BASE_URL` | `backend/.env` | Base heredada de URL guardada; ejemplo `/uploads` |
| `OBJECT_STORAGE_*` | `backend/.env` | Variables opcionales de configuración; el adaptador no está implementado |
| `VITE_API_URL` | `frontend/.env` | Base API de build, normalmente `/api` |
| `VITE_BACKEND_ORIGIN` | `frontend/.env` | Backend destino del proxy Vite en desarrollo |
| `VITE_ALLOWED_HOSTS` | `frontend/.env` | Hostnames exactos separados por coma permitidos por Vite en desarrollo |

Los valores de `.env.example` son plantillas, no secretos. No publicar archivos `.env` ni reutilizar el JWT de desarrollo en producción.

## Instalación y puesta en marcha

1. Instala Node.js/npm y levanta una instancia MongoDB local.
2. Clona e instala el monorepo:

   ```sh
   git clone https://github.com/nicolasbelmana/Gestor-de-ordenes-de-trabajo.git
   cd Gestor-de-ordenes-de-trabajo
   npm install
   ```

3. Crea los archivos de entorno:

   ```sh
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```

   Cambia `JWT_SECRET` en `backend/.env` por un valor aleatorio de al menos 32 caracteres. Si cambias `PORT`, actualiza `VITE_BACKEND_ORIGIN` para que apunte al mismo puerto.

4. Crea/actualiza usuarios de desarrollo:

   ```sh
   read -r -s -p 'Contraseña local del seed: ' DEV_SEED_PASSWORD; printf '\n'
   export DEV_SEED_PASSWORD
   npm run seed -w backend
   unset DEV_SEED_PASSWORD
   ```

5. Inicia backend y frontend en terminales separadas:

   ```sh
   npm run dev -w backend
   ```

   ```sh
   npm run dev -w frontend
   ```

6. Abre `http://localhost:5173`.

### Acceso desde un celular en la misma Wi-Fi

Vite escucha en `0.0.0.0:5173`. Abre desde el teléfono la URL `http://<IP_LOCAL_DE_LA_PC>:5173` que muestra Vite en `Network`; permite el puerto 5173 en el firewall local si hace falta. Las llamadas `/api` pasan por el proxy Vite. Sobre HTTP en IP LAN el Service Worker no se registra; la interfaz y la API siguen disponibles, pero las funciones PWA que requieren contexto seguro necesitan HTTPS.

Para probar temporalmente con Cloudflare Tunnel, inicia Vite permitiendo el hostname exacto generado por el túnel:

```sh
VITE_ALLOWED_HOSTS=<subdominio>.trycloudflare.com npm run dev -w frontend
```

Reemplaza el ejemplo por el hostname real, sin `https://` ni ruta. Al terminar la demo, detén Vite y vuelve a iniciar `npm run dev -w frontend` sin esa variable; no se guarda ningún dominio temporal en el repositorio.

## Usuarios de prueba (solo desarrollo local)

El script `backend/src/seed/seed.ts` crea/actualiza estas cuentas y asigna `DEV_SEED_PASSWORD` como contraseña local compartida:

| Rol | Usuario |
|---|---|
| JEFE | `jefe@mtto.local` |
| SUPERVISOR | `supervisor@mtto.local` |
| TECNICO | `tecnico@mtto.local` |

La contraseña se solicita a través de la variable local al ejecutar el seed; no se almacena en el repositorio. Estas cuentas son solo para desarrollo y no deben activarse en producción.

Para crear usuarios demo en `mtto.users`, define temporalmente `DEV_SEED_PASSWORD` y ejecuta `npm run seed:demo-users -w backend`. Crea `jefe.demo@empresa.com`, `supervisor.demo@empresa.com` y `tecnico.demo@empresa.com`, hashea la contraseña y omite sin cambios cualquier cuenta existente. El comando no se puede ejecutar en producción.

## Scripts, pruebas y documentación técnica

| Comando | Resultado |
|---|---|
| `npm run typecheck` | `tsc --noEmit` en backend y frontend |
| `npm run typecheck -w backend` | Verificación TypeScript del backend |
| `npm run typecheck -w frontend` | Verificación TypeScript de la aplicación frontend |
| `npm test -w backend` | Suite Vitest backend |
| `npm run build` | Compila backend y genera build/PWA frontend |
| `npm run build -w backend` | Compilación TypeScript del backend |
| `npm run build -w frontend` | Typecheck y build Vite/PWA |

Las pruebas backend actuales cubren RBAC de estados, lectura/visibilidad de órdenes, edición y creación, usuarios, CORS LAN y autorización de descarga de fotos. No hay un script de tests frontend definido en `frontend/package.json`.

- Arquitectura, RBAC y anti-regresiones: [docs/CARPETA_DE_CAMPO.md](docs/CARPETA_DE_CAMPO.md)
- Reglas de ingeniería del proyecto: [.github/copilot-instructions.md](.github/copilot-instructions.md)
