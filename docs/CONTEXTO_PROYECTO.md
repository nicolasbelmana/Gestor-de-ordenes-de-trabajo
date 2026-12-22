# Contexto técnico del proyecto

**Fecha de revisión:** 2026-12-14  
**Fuente de verdad:** código y manifiestos vigentes de `backend/` y `frontend/`. Las instrucciones y documentos existentes aportan contexto, pero no sustituyen el comportamiento comprobado en código.

## 1. Visión general y alcance

Aplicación web de gestión de mantenimiento industrial para registrar fallas y órdenes de trabajo (OT), asignar personal, seguir el trabajo mediante checklist y materiales, añadir evidencia y controlar autorizaciones. El cliente React es Mobile-First y tiene configuración PWA. El sistema actual opera con tres roles (`JEFE`, `SUPERVISOR`, `TECNICO`) y no implementa multiempresa ni equipos organizativos.

### Stack verificado

| Capa | Tecnologías y librerías |
|---|---|
| Lenguaje | TypeScript en backend y frontend, modo estricto compartido (`tsconfig.base.json`) |
| Backend | Node.js, Express 5, Mongoose 8, MongoDB, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Multer |
| Frontend | React 18, Vite 5, Tailwind CSS 3, React Router 6, TanStack Query 5, Axios, lucide-react |
| PWA | `vite-plugin-pwa`; Service Worker solo se registra en contexto seguro |
| Build y pruebas | TypeScript (`tsc`), Vite, Vitest 3, Supertest, `mongodb-memory-server` |

El monorepo usa npm workspaces: `backend` y `frontend`. La raíz solo declara scripts `typecheck` y `build`; no declara un script de test ni un `start` de producción.

## 2. Arquitectura y organización

### Estructura real

```text
backend/
  src/
    config/        Variables de entorno, conexión DB y directorio de almacenamiento
    controllers/   Adaptadores HTTP y serialización de respuestas
    middlewares/   JWT, RBAC, validación Zod y errores
    models/        Modelos Mongoose: User, Counter, WorkOrder y Notification
    routes/        Routers Express montados bajo /api
    schemas/       Schemas Zod de cuerpos, parámetros, query y programación
    seed/          Cuentas locales de prueba
    services/      Autenticación, OT, contador, calendario y colaboración/archivos
      storage/     Interfaz StorageProvider y adaptadores
    tests/         Pruebas críticas e integración
    types/         Extensión tipada de Request de Express
    utils/         ApiError, asyncHandler y normalización de ID
  storage/         Directorio local de archivos (ignorado por Git)
  uploads/         Marcador de carpeta; no es el endpoint estático de fotos
frontend/
  src/
    api/           Cliente Axios y llamadas por recurso
    components/
      layout/      AppLayout y NotificationBell
      ui/          ActionModal
    context/       AuthContext
    pages/         Login, órdenes, creación, calendario, detalle y autorizaciones
    routes/        Rutas protegidas
    types/         Contratos TypeScript compartidos con la API
    utils/         Compresión y resolución de recursos
  public/          Recursos estáticos (icono PWA)
  vite.config.ts   Vite, proxy local y configuración PWA
docs/              Documentación técnica
```

No existen actualmente carpetas `features/` ni `hooks/`, ni un backend organizado por módulos de organización/equipo.

### Flujo de datos

1. React usa Axios; en desarrollo las llamadas `/api` son relativas y pasan por el proxy Vite.
2. Axios adjunta `Authorization: Bearer <JWT>` desde `localStorage` (`mtto_token`).
3. Express valida token y consulta el usuario activo; las rutas validan entrada con Zod y delegan reglas a servicios.
4. Mongoose consulta MongoDB. El contador de OT se incrementa atómicamente.
5. Las fotos se comprimen en el navegador, se guardan mediante `StorageProvider` y solo se leen por un endpoint autenticado que verifica acceso a la OT. `local` usa filesystem; `object` implementa operaciones S3-compatible privadas. No se guardan binarios/Base64 en MongoDB.
6. Eventos de asignación, reporte, solicitud y resolución crean documentos `Notification`; el cliente consulta el listado y mantiene el badge/panel interactivo.

## 3. Dominio y reglas de negocio

### Roles y permisos efectivos

| Acción | JEFE | SUPERVISOR | TECNICO |
|---|---|---|---|
| Listar OT | Todas | Todas | Creadas por el propio técnico o donde está asignado |
| Ver detalle | Todas | Todas | Creadas por él o donde está asignado |
| Crear OT | Sí | Sí | Sí, como reporte; el servicio no aplica asignaciones enviadas por técnico |
| Editar cabecera/asignaciones/checklist/materiales | Sí | Sí | No por edición general |
| Programar o editar fechas de OT | Sí | Sí | No |
| Marcar checklist | Sí, solo en `PROCESO` | Sí, solo en `PROCESO` | Solo asignado y en `PROCESO` |
| Gestionar materiales | Completo | Completo | Solo reportar faltantes nuevos en OT asignada; no puede alterar los existentes |
| Agregar/ver fotos y comentarios | Cualquier OT | Cualquier OT | Si creó la OT o está asignado |
| Solicitar pase | No: resuelve directamente | Cualquier OT no terminada, sin solicitud activa | Solo OT asignada, no basta con ser su creador |
| Aprobar/rechazar | Sí | No | No |
| Autorizar directamente | Sí | No | No |
| Consultar usuarios para asignación | Sí | Sí | No |
| Crear usuarios | Sí | No | No |
| Leer/marcar notificaciones | Solo propias | Solo propias | Solo propias |

Las rutas de detalle son abiertas a cualquier `JEFE`/`SUPERVISOR` autenticado. La verificación adicional por creador/asignación aplica a `TECNICO`. La escritura de fotos/comentarios aplica la misma regla de colaboración.

### Máquina de estados

```mermaid
stateDiagram-v2
    [*] --> PREPARACION
    PREPARACION --> SOLICITUD_PROCESO: SUPERVISOR o TECNICO habilitado solicita
    SOLICITUD_PROCESO --> PROCESO: JEFE aprueba
    SOLICITUD_PROCESO --> PREPARACION: JEFE rechaza con observación
    PREPARACION --> PROCESO: JEFE autoriza directamente
    PROCESO --> SOLICITUD_TERMINADA: SUPERVISOR o TECNICO habilitado solicita
    SOLICITUD_TERMINADA --> TERMINADA: JEFE aprueba
    SOLICITUD_TERMINADA --> PROCESO: JEFE rechaza con observación
    PROCESO --> TERMINADA: JEFE autoriza directamente
    TERMINADA --> [*]
```

- Estados válidos: `PREPARACION`, `PROCESO`, `TERMINADA`; el detalle de la solicitud se guarda aparte en `solicitudCambio`.
- El DTO general de edición es `.strict()` y no admite `estado`, `historialEstados`, `solicitudCambio` ni tiempos. Los servicios también rechazan esos campos.
- La solicitud se crea con `findOneAndUpdate` condicionado a estado y ausencia de otra solicitud activa. La aprobación/rechazo también son operaciones condicionadas para evitar resolver dos veces.
- Solo `JEFE` puede resolver solicitudes o avanzar directamente. Rechazo: observación obligatoria, 3–2000 caracteres; estado permanece igual.
- `historialEstados` registra acción, estado anterior/destino, solicitante, resolutor, fecha y observación. En autorización directa del JEFE, solicitante y resolutor son el propio JEFE.
- Al entrar a `PROCESO` se cierra duración de preparación y se inicia la etapa de proceso; al cerrar se guarda duración de proceso. Los tiempos se guardan en milisegundos.
- En la UI se advierte de compras `FALTANTE_COMPRAR`/`PENDIENTE_COMPRA`; al solicitar/aprobar finalización se informa si faltan pasos o fotos `DESPUES`. Son avisos no bloqueantes: no son requisitos de backend para cerrar.

### Checklist, materiales, evidencia y notificaciones

- Checklist: pasos ordenados con instrucción, estado completado y auditoría de usuario/fecha. Solo se puede marcar/desmarcar en estado `PROCESO`.
- Programación: `fechaProgramadaInicio`, `fechaProgramadaFin` (ambas fechas UTC inclusivas) y `duracionDias`; duración entre 1 y 365. Se puede enviar fecha final o duración; la otra se deriva y las fechas inconsistentes se rechazan. El DTO general `.strict()` admite estos campos pero no estados ni campos internos de sincronización.
- Google Calendar: espejo opcional mediante cuenta de servicio. `googleCalendarEventId` mantiene actualizaciones/eliminaciones; estado `no_configurado`, `sincronizado` o `error`. Eventos de día completo usan como fecha final exclusiva el día posterior al fin inclusivo de la OT. El guardado Mongo es previo y no depende del resultado externo.
- Calendario propio: ruta `/calendar`, vista mensual accesible para roles con acceso a OT, filtros por estado/sector y rango de fechas; cada evento abre el detalle.
- Materiales/herramientas: `MATERIAL` o `HERRAMIENTA`; condición `DISPONIBLE_USAR` o `FALTANTE_COMPRAR`; compra `NO_APLICA`, `PENDIENTE_COMPRA`, `COMPRADO`; cantidad/unidad y costo estimado opcional. El cliente deriva el estado inicial de compra desde la condición.
- Fotos: categorías `ANTES`/`DESPUES`; cliente comprime a WebP con objetivo aproximado de 250 KiB y dimensiones máximas 1600 px. La ruta de carga acepta hasta un archivo por petición, máximo 5 MiB, y MIME declarado JPEG/PNG/WebP. No hay verificación de magic bytes documentada en código.
- Almacenamiento local: nombres UUID, fuera de MongoDB. Lectura se realiza por `/api/work-orders/:id/photos/:photoId` con autorización por OT y `Cache-Control: private, no-store`. No hay publicación estática de `/uploads`.
- Notificaciones: tipos `ASIGNACION`, `REPORTE_TECNICO`, `SOLICITUD_ESTADO`, `APROBACION`, `RECHAZO`. Se notifican nuevas asignaciones, reportes de técnico a JEFE, solicitudes a JEFE y resoluciones a creador/responsables/asignados.
- Aislamiento por JEFE: `ownerJefeId` identifica el scope; JEFE es propietario de su propio scope y sus SUPERVISOR/TECNICO lo heredan. Los recursos de dominio se consultan y mutan dentro de ese scope. No hay invitaciones ni traslado de usuarios entre scopes.

## 4. Modelos y contratos API

### Colecciones Mongoose

| Modelo | Datos clave e índices |
|---|---|
| `User` | `nombre`, `email` único normalizado, `passwordHash` con `select:false`, `rol`, `ownerJefeId` indexado y `activo`; JEFE referencia su propio `_id`; timestamps. |
| `Counter` | `ownerJefeId`, `key`, `sequence`; índice único compuesto por scope/clave. `generateWorkOrderCode()` incrementa con `findOneAndUpdate + $inc + upsert`, clave `workOrder:<año UTC>` por scope, código `OT-YYYY-0001` (mínimo cuatro dígitos). |
| `WorkOrder` | `ownerJefeId`, código inmutable único dentro del scope, título, sector, prioridad, descripción, estado, fechas/duración programadas, estado/ID de sincronización Google, creador, supervisor, técnicos, checklist, materiales, fotos, comentarios, solicitud, historial y tiempos; timestamps. Índices compuestos por scope para código y listado, además de estado/prioridad/sector, técnico/creador, solicitud activa y rango programado. |
| `Notification` | `ownerJefeId`, `destinatario`, tipo, `workOrder` opcional, título, mensaje, leída; timestamps. Índices por destinatario/leída/fecha y scope/fecha descendente. |

### Endpoints vigentes

Todas las rutas de negocio exigen JWT Bearer salvo `POST /api/auth/login` y `GET /api/health`. Los cuerpos/params se validan con los esquemas Zod montados en cada ruta. Error usual: `{ "message": "..." }`.

| Método | Ruta | Permisos | Entrada / respuesta principal |
|---|---|---|---|
| `GET` | `/api/health` | Público | `{ status: "ok" }` |
| `POST` | `/api/auth/login` | Público | Body email/password; devuelve token y usuario sin hash |
| `GET` | `/api/auth/me` | Autenticado | Datos de usuario actual |
| `GET` | `/api/work-orders` | Autenticado, dentro del scope; técnico además creador/asignado | Query paginación, estado, prioridad, sector, técnico, pendientes, búsqueda y rango `fechaDesde`/`fechaHasta`; `{ items, total }` |
| `POST` | `/api/work-orders` | Los tres roles | Crea OT; JEFE/SUPERVISOR pueden incluir programación; Zod valida y deriva fechas/duración; `201` con OT |
| `GET` | `/api/work-orders/:id` | Autenticado, dentro del scope; técnico además creador/asignado | Detalle poblado; recursos de otro scope responden 404 |
| `PATCH` | `/api/work-orders/:id` | JEFE, SUPERVISOR | Edición general de campos, asignaciones, checklist, materiales y programación; estado y metadatos de Google protegidos |
| `PATCH` | `/api/work-orders/:id/details` | JEFE, SUPERVISOR | Mismo controlador/esquema de edición general |
| `POST` | `/api/work-orders/:id/state-requests` | SUPERVISOR o técnico asignado | Nota opcional; abre solicitud de siguiente estado |
| `PATCH` | `/api/work-orders/:id/checklist/:stepId` | Roles autenticados; permisos de servicio | Body `{ completado }`; OT debe estar en `PROCESO` |
| `PATCH` | `/api/work-orders/:id/materials` | Roles autenticados; técnico con restricciones | Body `{ materialesHerramientas }` |
| `POST` | `/api/work-orders/:id/authorize` | JEFE | Autorización directa al próximo estado |
| `GET` | `/api/approvals/pending` | JEFE | `{ items }`, solicitudes activas ordenadas por fecha |
| `POST` | `/api/approvals/:id/approve` | JEFE | Aprueba solicitud; devuelve OT actualizada |
| `POST` | `/api/approvals/:id/reject` | JEFE | Body `{ observacion }`; devuelve OT actualizada |
| `POST` | `/api/work-orders/:id/comments` | JEFE/SUPERVISOR o técnico con acceso | Body `{ mensaje }`; `201` |
| `POST` | `/api/work-orders/:id/photos` | JEFE/SUPERVISOR o técnico con acceso | Multipart: `photo`, `categoria`, `descripcion?`; `201` con URL/clave/ID |
| `GET` | `/api/work-orders/:id/photos/:photoId` | Igual que acceso a OT | Bytes de imagen; exige Bearer; no cache privado |
| `GET` | `/api/users` | JEFE, SUPERVISOR; dentro de su scope | `{ items: [{ _id, nombre, email, rol }] }`, usuarios activos TECNICO/SUPERVISOR y sin password |
| `POST` | `/api/users` | JEFE | Alta de TECNICO o SUPERVISOR; normaliza email, hashea contraseña y asigna `ownerJefeId` desde JWT. Crear JEFE responde 400. |
| `GET` | `/api/notifications` | Autenticado, solo destinatario actual | Últimas 30 en orden descendente y `unreadCount`; item `_id`, `usuarioDestino`, `tipo`, `titulo`, `mensaje`, `leida`, `workOrderId?`, `createdAt` |
| `PATCH` | `/api/notifications/:id/read` | Solo dueño autenticado | Valida ObjectId; modifica por filtro `_id + destinatario`; otro dueño obtiene 404 |
| `PATCH` | `/api/notifications/read-all` | Solo usuario autenticado | Marca propias no leídas; respuesta 204 |

No están implementadas rutas de borrar OT/usuarios, invitaciones, administración de organización ni CRUD independiente de checklist/materiales.

### Aislamiento y migración de datos existentes

- El JWT incluye `ownerJefeId`; el middleware vuelve a resolver el usuario y el scope en MongoDB y rechaza scopes ausentes o que no coincidan. No se toma el tenant desde el body/query.
- Las órdenes, asignaciones, aprobaciones, fotos/comentarios, notificaciones, usuarios y contadores filtran por scope. Un ID de otro scope se oculta como 404 en endpoints de recurso.
- **Antes de desplegar sobre `mtto`, hacer backfill con respaldo y en ventana de mantenimiento.** Para cada JEFE, establecer `ownerJefeId = _id`; asignar cada usuario subordinado al JEFE real; asignar cada OT al scope de su creador; notificaciones al scope de su destinatario/OT; y correlativos a su scope. Si los datos actuales fueron compartidos por varios JEFE, el dueño de cada registro debe decidirse explícitamente: no asignarlos automáticamente por rol ni repartirlos arbitrariamente.
- Los documentos antiguos sin scope quedan deliberadamente fuera de las consultas hasta ser migrados. Verificar los índices actuales antes de cambiarlos: retirar el índice único simple de `WorkOrder.codigo` y `Counter.key` y crear los índices únicos compuestos `{ ownerJefeId, codigo }` y `{ ownerJefeId, key }`. No borrar registros ni reiniciar secuencias; inicializar cada contador por scope/año con el mayor correlativo ya utilizado para evitar códigos repetidos.

## 5. Entorno local, LAN y despliegue

### Variables de entorno

Los valores listados son nombres y ejemplos seguros de plantillas; no copiar secretos reales a documentación.

| Variable | Dónde | Estado / función |
|---|---|---|
| `PORT` | Backend | Puerto HTTP; default de código `3000`, ejemplo local `.env.example` `3001` |
| `NODE_ENV` | Backend | `development`, `test`, `production`; default `development` |
| `MONGODB_URI` | Backend | URI MongoDB requerida; la base local por defecto es `mtto` |
| `JWT_SECRET` | Backend | Requerida, mínimo 32 caracteres |
| `JWT_EXPIRES_IN` | Backend | Caducidad del JWT; default `8h` |
| `CORS_ORIGINS` | Backend | Orígenes HTTP(S) exactos separados por coma; requerido en `production`, sin rutas ni credenciales |
| `STORAGE_PROVIDER` | Backend | `local` o `object`; default `local` |
| `LOCAL_STORAGE_ROOT` | Backend | Raíz local; default `./storage`, resuelta desde `process.cwd()` |
| `PUBLIC_FILE_BASE_URL` | Backend | Base heredada en metadata de archivos; default `/uploads` |
| `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY`, `OBJECT_STORAGE_SECRET_KEY` | Backend | Requeridas y validadas solo con `STORAGE_PROVIDER=object`; endpoint S3-compatible, sin credenciales en la URL |
| `OBJECT_STORAGE_REGION` | Backend | Región AWS/S3-compatible; default `auto` (valor usado por Cloudflare R2) |
| `VITE_API_URL` | Frontend | Base API de build, default relativo `/api` |
| `VITE_BACKEND_ORIGIN` | Frontend | Backend destino del proxy dev; ejemplo `http://127.0.0.1:3001` |
| `VITE_ALLOWED_HOSTS` | Frontend | Hostnames exactos separados por coma permitidos por Vite en desarrollo; opcional para túneles |
| `GOOGLE_CALENDAR_ID` | Backend | Opcional; calendario al que se espejan eventos |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Backend | Opcional; correo de cuenta de servicio con acceso al calendario |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Backend | Opcional; clave PEM privada, con `\n` escapados si se configura en una sola línea |

Las tres variables de Google Calendar deben configurarse juntas. Comparte el calendario con la cuenta de servicio y guarda su clave solo en el gestor de secretos del backend. Si falta alguna, la OT se guarda y su sincronización queda `no_configurado`; fallos externos quedan en `error` sin revertir cambios Mongo.

En desarrollo Axios fuerza base relativa `/api`. Vite escucha `0.0.0.0:5173`, permite `localhost` y `127.0.0.1`, y proxifica `/api` y `/uploads`; Express escucha `0.0.0.0`. `VITE_ALLOWED_HOSTS` agrega hostnames exactos para accesos temporales, como el host asignado por Cloudflare Tunnel, sin aceptar todos los subdominios. El backend acepta en dev/test localhost, loopback y patrones IPv4 privados. Para celular se usa `http://<IP_LAN_PC>:5173`. Service Worker no se registra en HTTP sobre IP LAN porque no es contexto seguro; HTTPS es necesario para la instalación PWA completa. En producción CORS permite solicitudes sin `Origin` y solo los orígenes exactos de `CORS_ORIGINS`; un origen ajeno recibe `403` genérico.

### Comandos locales

Requisitos sugeridos en README: Node.js 20 LTS, npm 10, MongoDB 7+. El repo no declara `engines`; esas versiones no se fuerzan por package metadata.

```sh
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# Cambiar backend/.env: JWT_SECRET propio de >=32 caracteres
# Definir DEV_SEED_PASSWORD localmente antes de ejecutar el seed de desarrollo
npm run seed -w backend
```

Iniciar en terminales separadas, con MongoDB activo:

```sh
npm run dev -w backend
npm run dev -w frontend
```

URLs: PC `http://localhost:5173`; celular misma Wi-Fi `http://<IP_LOCAL>:5173` (la IP concreta la anuncia Vite).

```sh
npm run typecheck
npm test -w backend
npm test -w frontend
npm run build
npm run build -w backend
npm run start -w backend
```

El seed crea/actualiza `jefe@mtto.local`, `supervisor@mtto.local` y `tecnico@mtto.local`, usando `DEV_SEED_PASSWORD` para las tres cuentas. Es solo para desarrollo, no producción.

Para bootstrap controlado de la cuenta inicial en `mtto.users`, definir temporalmente `ADMIN_EMAIL`, `ADMIN_NAME` y `ADMIN_PASSWORD` y ejecutar `npm run seed:admin -w backend`. El script carga `backend/.env` y luego `.env` de raíz sin sobrescribir variables exportadas; requiere `MONGODB_URI` y rechaza destinos localhost. Crea o actualiza una cuenta con rol `JEFE`; no reemplaza el seed de desarrollo.

### Despliegue en nube: estado y requisitos pendientes

- No hay `Dockerfile`, `render.yaml`, pipeline CI/CD ni configuración de infraestructura en el árbol inspeccionado.
- Puede compilarse desde raíz con `npm run build`; backend emite a `backend/dist`, frontend a `frontend/dist`. El entrypoint TypeScript `src/server.ts` emite `dist/server.js`; ejecutar el backend compilado con `npm run start -w backend` después del build.
- Para un servicio Node, el servidor escucha el `PORT` de plataforma y `0.0.0.0`; definir `MONGODB_URI` de Atlas, `JWT_SECRET` fuerte y demás variables en el gestor de secretos de la plataforma, nunca en Vite.
- Configurar `CORS_ORIGINS` con los orígenes exactos del frontend; la validación de entorno exige al menos uno en producción. El cliente debe usar HTTPS en despliegues públicos.
- Para persistencia de fotos cloud, configurar `STORAGE_PROVIDER=object`, endpoint, bucket, credenciales y región S3-compatible. El backend usa operaciones privadas Put/Get/Delete; las lecturas siguen pasando por el endpoint autenticado con autorización por OT y `Cache-Control: private, no-store`. En `local` y `test` no se exigen variables de object storage.
- No existe integración declarada con Atlas, Render, CDN ni un proveedor específico. Configuración cloud concreta: **Pendiente de definir en código/infraestructura**.
- La ruta `/uploads` no se monta como estática en Express. El proxy Vite `/uploads` es configuración de desarrollo heredada; no usarla como API de lectura de fotos privadas.
- El código no instala Helmet ni define una configuración CSP/HSTS; revisar cabeceras, TLS, límites de carga, backups, logs/monitorización y rotación de JWT antes de producción.

## 6. Estado, decisiones y pendientes

### Implementado y verificado

- Login JWT, middleware de usuario activo, roles y rutas protegidas.
- OT con contador Mongo atómico, creación completa y filtros, permisos de lectura por rol y edición de cabecera/relaciones sin cambio de estado general.
- Solicitudes/aprobaciones, autorización directa de JEFE, historial y cronometraje de etapas.
- Checklist, materiales/herramientas, fotos autenticadas, comentarios, asignaciones y notificaciones.
- UI con Kanban/lista, formularios Mobile-First, detalle operativo, bandeja de autorizaciones, panel de notificaciones, modales propios y estilos claros.
- Programación opcional por fecha/duración con campos visibles desde el inicio para JEFE/SUPERVISOR; sin fecha de inicio no se envían campos de programación. El calendario mensual usa rangos inclusivos y Google Calendar es best-effort.
- Vitest + React Testing Library cubren visibilidad y payload de programación en creación para JEFE/SUPERVISOR, ausencia de controles para TECNICO, cálculo de fechas y navegación del calendario.
- LAN de desarrollo Vite/Express y guarda de contexto seguro para Service Worker.
-  Nunca servir imágenes privadas con `express.static`; todas las descargas deben validar Bearer, pertenencia a OT, MIME y cache privada.
- Mantener dueño del recurso en filtros de notificaciones; no confiar solo en el ID de URL.
- No usar `window.alert`, `window.confirm` ni `window.prompt` en frontend; `window.print()` se conserva para imprimir.
- No reasignar `request.query` directamente en Express 5; el middleware define la consulta validada.
- No habilitar edición de fechas/programación para TECNICO; mantener el DTO de edición `.strict()` y el estado fuera de ese DTO.
- No hacer depender el guardado Mongo de disponibilidad de Google Calendar; no enviar fechas finales inclusivas como `end.date` de Google (debe ser exclusiva).
- Mantener API relativa en dev para LAN; no cambiar el host al localhost del dispositivo móvil.

Incidencias históricas y sus correcciones se detallan en [CARPETA_DE_CAMPO.md](./CARPETA_DE_CAMPO.md). La auditoría existente en `SECURITY-REVIEW.md` es histórica y algunos hallazgos de entonces pueden haber sido corregidos; revisar el código/tests actuales antes de tratarla como vigente.

### Pendientes identificados inspeccionando el código

1. Definir receta de despliegue, CI/CD, secretos, persistencia, observabilidad, backups y health/readiness operativos.
2. Ampliar pruebas frontend a modales, notificaciones y navegación existente; la suite actual cubre creación/programación y calendario.
3. Validar contenido real de imágenes (magic bytes/re-encode) además del MIME que declara el cliente.
4. Revisar concurrencia/atomicidad entre cambios de asignaciones y notificaciones asociadas; estas se escriben después de guardar la OT, no en transacción.
5. Multi-organización, equipos de planta e invitaciones: **No implementado / Pendiente de definir en código**.

## Referencias

- [README.md](../README.md): puesta en marcha resumida.
- [CARPETA_DE_CAMPO.md](./CARPETA_DE_CAMPO.md): memoria de incidentes y reglas anti-regresión.
- [Instrucciones Copilot](../.github/copilot-instructions.md): reglas no negociables y contrato de notificaciones.
Allowlist de CORS en producción, arranque compilado `dist/server.js` y adaptador S3-compatible para `store/retrieve/delete`.
- Verificación actual: `npm run typecheck`, `npm test -w backend`, `npm test -w frontend` y `npm run build` correctos; la suite frontend cubre cálculo de fechas y navegación/render del calendario.

### Decisiones/anti-regresión

- Comparar referencias de Mongo con `extractUserId` para ObjectId sin poblar y documento poblado.
- No cambiar `estado` por `PATCH`/`PUT` generales; usar solo endpoint de aprobación o autorización directa con rol JEFE.
-