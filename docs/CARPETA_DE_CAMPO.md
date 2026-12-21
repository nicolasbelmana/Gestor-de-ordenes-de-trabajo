# Carpeta de Campo

**Corte:** 2026-12-21
**Alcance de esta actualización:** gestión de usuarios por JEFE y aislamiento por scope, además de los controles de acceso a fotos, notificaciones, diálogos accesibles, flujo móvil/LAN y programación/calendario de OT.

## Mapa de archivos afectados

| Archivo | Responsabilidad vigente |
|---|---|
| `backend/src/app.ts` | CORS configurado por entorno y montaje de routers. No publica el directorio de fotos con `express.static`. |
| `backend/src/config/env.ts` | Valida `CORS_ORIGINS` y exige las variables S3-compatible solo con `STORAGE_PROVIDER=object`. |
| `backend/src/config/cors.ts` | Allowlist exacta en producción; conserva localhost/loopback/LAN en desarrollo y test. |
| `backend/src/models/WorkOrder.ts` | Fechas programadas inclusivas, duración, estado/ID de sincronización Google e índice de rango. |
| `backend/src/models/User.ts` | `ownerJefeId` indexado; JEFE usa su propio `_id` como scope y su equipo hereda ese ID. |
| `backend/src/models/Counter.ts` | Correlativo particionado por scope/año con índice único compuesto. |
| `backend/src/models/Notification.ts` | Las notificaciones llevan scope además del destinatario y se consultan por ambos. |
| `backend/src/middlewares/auth.middleware.ts` | Resuelve el scope desde MongoDB y lo incorpora a `req.user`; el JWT con scope se contrasta contra el valor persistido. |
| `backend/src/services/counter.service.ts` | Incremento atómico del correlativo por scope/año, con reintento acotado ante carrera de upsert. |
| `backend/src/controllers/user.controller.ts` | `GET` lista usuarios de su scope y `POST` crea TECNICO/SUPERVISOR bajo el JEFE autenticado. |
| `backend/src/schemas/user.schema.ts` | Valida solo TECNICO/SUPERVISOR en altas de API; esquema separado permite alta inicial de JEFE. |
| `frontend/src/api/users.ts` | API tipada de GET/POST usuarios sobre el cliente común configurado con `VITE_API_URL`. |
| `frontend/src/pages/UsersPage.tsx` | Alta y listado móvil de usuarios, únicamente disponible para JEFE. |
| `frontend/src/routes/AppRouter.tsx` | Protege `/users` con la ruta exclusiva de JEFE. |
| `backend/src/schemas/workOrderSchedule.schema.ts` | Normaliza días UTC, deriva duración/fecha fin y limita programación a 365 días. |
| `backend/src/services/calendarService.ts` | OAuth de cuenta de servicio y sincronización opcional create/update/delete con Google Calendar. |
| `backend/src/services/workOrder.service.ts` | Persiste primero la OT y procesa la sincronización externa como best-effort. |
| `backend/src/routes/collaboration.routes.ts` | Rutas autenticadas de comentarios y fotos; valida IDs y payloads con Zod. |
| `backend/src/services/collaboration.service.ts` | Autoriza colaboración en la OT, guarda fotos y restringe su lectura por permisos de la orden. |
| `backend/src/services/storage/StorageProvider.ts` | Contrato de almacenamiento: guardar, recuperar y eliminar archivos. |
| `backend/src/services/storage/LocalStorageProvider.ts` | Adaptador local; limita recuperación a nombres de archivo seguros y tipos de imagen permitidos. |
| `backend/src/services/storage/ObjectStorageProvider.ts` | Adaptador S3-compatible privado para subir, recuperar y eliminar imágenes. |
| `backend/src/services/storage/storageFactory.ts` | Selecciona local u object y reutiliza el cliente S3 durante la vida del proceso. |
| `backend/src/models/WorkOrder.ts` | Subdocumentos de fotos; `storageKey` es opcional para admitir registros anteriores. |
| `frontend/src/api/detail.ts` | Llamadas autenticadas de colaboración y descarga de fotos como `Blob`. |
| `frontend/src/pages/WorkOrderDetailPage.tsx` | Galería; crea URLs temporales de `Blob` y las revoca al limpiar o cambiar de orden. |
| `frontend/src/pages/CalendarPage.tsx` | Calendario mensual con rango, filtros de estado/sector, estados loading/error/empty y links al detalle. |
| `frontend/src/components/ui/WorkOrderScheduleFields.tsx` | Campos de programación siempre visibles en creación/edición para roles gestores; programación opcional por inicio, duración rápida/personalizada y fecha fin ajustable. |
| `frontend/src/tests/*` | Pruebas RTL de creación por rol, payload opcional, cálculo de programación y navegación/render del calendario. |
| `frontend/src/components/ui/ActionModal.tsx` | Modal reutilizable de confirmación, tema claro, cierre seguro y estado de carga. |
| `frontend/src/components/layout/NotificationBell.tsx` | Campana, panel móvil/escritorio, navegación a OT y marcado optimista de lectura. |
| `backend/src/controllers/notification.controller.ts` | Lista limitada al usuario, DTO público estable y acciones de lectura. |
| `backend/src/tests/workOrders.integration.test.ts` | Cobertura de autorización, scope entre dos JEFE, alta de usuarios y rechazo del acceso estático público a imágenes. |

## Matriz RBAC: lectura de fotos de una OT

Todas las solicitudes requieren JWT Bearer válido. La autorización del recurso coincide con la regla de acceso al detalle de la OT.

| Rol | Listado y detalle | `GET /api/work-orders/:id/photos/:photoId` |
|---|---|---|
| `JEFE` | Todas las OT de su scope | Puede leer fotos de OT de su scope |
| `SUPERVISOR` | Todas las OT de su scope | Puede leer fotos de OT de su scope |
| `TECNICO` | OT de su scope creada por él o donde está asignado | Solo puede leer fotos si creó la OT o está asignado |

La ruta antigua `/uploads/...` no se monta como contenido estático y debe responder `404`. Subir fotos sigue disponible en `POST /api/work-orders/:id/photos`; el servicio también verifica el acceso a la OT.

## Notificaciones y modales

- `GET /api/notifications` requiere JWT, devuelve hasta 30 registros más recientes del `req.user` y `unreadCount`. Cada item expone `_id`, `usuarioDestino`, `tipo`, `titulo`, `mensaje`, `leida`, `createdAt` y `workOrderId` opcional.
- `PATCH /api/notifications/:id/read` valida el ObjectId y actualiza con filtro combinado `_id + destinatario`; un ID de otro usuario retorna `404`. `PATCH /api/notifications/read-all` actualiza solo las no leídas del usuario autenticado.
- Los eventos incluyen asignaciones nuevas, reporte de técnico, solicitud de estado, aprobación y rechazo. La campana refresca periódicamente y al abrir; las lecturas se reflejan optimistamente y se revierten ante error.
- `/frontend` no usa `window.alert`, `window.confirm` ni `window.prompt`; confirmaciones y motivos usan `ActionModal` accesible en tema blanco. `window.print()` queda permitido para impresión.
- Las autorizaciones muestran advertencia de compras pendientes y, para el pase a `TERMINADA`, información no bloqueante si hay checklist incompleto o falta evidencia `DESPUES`.

## Aislamiento multi-tenant por JEFE

- `ownerJefeId` identifica el scope en usuarios, órdenes, notificaciones y contadores. El JEFE tiene `ownerJefeId = _id`; los usuarios creados por él heredan el scope en backend. El cliente no elige ni puede sobrescribir ese valor.
- `POST /api/users` requiere JEFE y solo permite `TECNICO` o `SUPERVISOR`; normaliza email y hashea contraseña. Intentar crear un JEFE responde 400. `GET /api/users` (también usado por selectores de asignación) solo devuelve usuarios activos del scope autenticado.
- Lecturas, actualizaciones, aprobaciones, solicitudes, fotos/comentarios y notificaciones se acotan al scope. Asignar un usuario de otro scope falla y un ID ajeno de recurso se responde como 404.
- El JWT nuevo incluye `ownerJefeId`; el middleware toma la autoridad desde MongoDB y rechaza claims incompatibles. Usuarios antiguos sin scope no pueden autenticarse hasta completar el backfill.
- **Migración de `mtto`:** con respaldo y ventana de mantenimiento, asignar JEFE a sí mismo y cada usuario a su JEFE real; copiar el scope del creador a cada OT y el del destinatario/OT a notificaciones. Asignar contadores antiguos a sus scopes conciliando el mayor correlativo utilizado por año. Si más de un JEFE comparte datos previos, determinar propietarios manualmente; no repartirlos por rol. Inspeccionar índices antes de retirar los únicos simples `codigo_1` y `key_1`; los nuevos índices únicos son `{ ownerJefeId, codigo }` y `{ ownerJefeId, key }`. No reiniciar correlativos ni borrar registros.

## Modelo y contrato de fotos

- `WorkOrder.fotos[]` conserva `url`, `categoria` (`ANTES`/`DESPUES`), descripción, autor y fecha; `storageKey` referencia el objeto dentro del adaptador y es opcional para compatibilidad con fotos previas.
- `GET /api/work-orders/:id/photos/:photoId` valida ambos IDs como ObjectId, comprueba autenticación y permiso sobre la OT, y devuelve el archivo con su MIME de imagen, `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`.
- Si un registro anterior no tiene `storageKey`, el servicio obtiene el último segmento de su URL guardada y rechaza rutas con separadores. El adaptador local limita recuperación a `.jpg`, `.jpeg`, `.png` y `.webp`.
- La galería usa Axios, que adjunta el token Bearer, en lugar de una carga directa con `<img src>`; la vista ampliada e impresión usan la URL temporal del Blob.
- El adaptador object opera con endpoint/bucket/credenciales/región S3-compatible y claves UUID. La lectura no entrega URL pública: pasa por el endpoint autenticado anterior y mantiene caché `private, no-store`.
- `CORS_ORIGINS` es una lista separada por comas de orígenes HTTP(S) exactos, sin ruta ni credenciales. En producción se requiere al menos uno; peticiones sin `Origin` continúan permitidas y otros orígenes reciben `403` genérico.
- `backend/package.json` declara `start: node dist/server.js`; `tsc` emite ese entrypoint en `backend/dist/server.js`.
- Programación usa fechas UTC con inicio y fin inclusivos; `duracionDias` está limitada a 365 y la API valida rangos/calendario. Solo JEFE/SUPERVISOR pueden modificarla por `PATCH` general; estado y metadatos de Google siguen protegidos por el DTO `.strict()`.
- La sincronización opcional usa `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`. Sin configuración se marca `no_configurado`; errores externos quedan como estado/error seguros sin revertir el guardado Mongo. Google recibe `end.date` exclusivo (día posterior al fin inclusivo).
- `GET /api/work-orders?fechaDesde=YYYY-MM-DD&fechaHasta=YYYY-MM-DD` devuelve órdenes programadas que se solapan con el rango; la vista `/calendar` consume el rango visible del mes.

## Decisiones LAN y móvil vigentes

- Vite escucha en `0.0.0.0:5173`, permite `localhost` y `127.0.0.1`, usa `/api` relativo en desarrollo y proxifica `/api` y `/uploads` hacia `VITE_BACKEND_ORIGIN` (por defecto `http://127.0.0.1:3001`). Para un túnel, `VITE_ALLOWED_HOSTS` acepta hostnames exactos separados por coma; no habilitar todos los hosts. La regla proxy `/uploads` no habilita publicación: Express ya no sirve archivos estáticos allí.
- Express escucha en `0.0.0.0`; CORS de desarrollo acepta loopback y direcciones IPv4 privadas. En el teléfono se usa la IP LAN anunciada por Vite, no una IP fija documentada.
- El registro de Service Worker se limita a contextos seguros con `window.isSecureContext` y disponibilidad de `navigator.serviceWorker`.
- Los controles globales fuerzan `color-scheme: light`, fondo blanco y texto oscuro en `frontend/src/index.css`.

## Tests y verificación

Comandos verificados el 2026-12-14:

```sh
npm run typecheck
npm test -w backend
npm test -w frontend
npm run build
npm run build -w backend
npm run start -w backend
```

Las pruebas backend cubren CORS, storage S3, fechas inclusivas/rangos, seguridad RBAC y sincronización Google con fetch mock (sin internet). Las pruebas frontend usan Vitest + React Testing Library para el cálculo de duración/fecha fin y navegación/render del calendario. El arranque requiere MongoDB accesible y variables de entorno válidas; el proceso escucha en `0.0.0.0` en el puerto `PORT`.

## Bitácora de Incidentes / Cambios

| Fecha | Incidente / causa raíz | Archivos clave | Solución y regla anti-regresión |
|---|---|---|---|
| 2026-12-14 | Las imágenes se servían mediante `express.static` sin autenticación; conocer la URL permitía saltarse RBAC. Además, `<img>` no adjuntaba el Bearer guardado por el cliente. | `backend/src/app.ts`, `backend/src/routes/collaboration.routes.ts`, `backend/src/services/collaboration.service.ts`, `backend/src/services/storage/*`, `frontend/src/api/detail.ts`, `frontend/src/pages/WorkOrderDetailPage.tsx` | Se retiró el montaje estático; lectura autenticada y autorizada por OT; la interfaz descarga Blob por Axios y revoca URLs temporales. No volver a exponer fotos privadas con `express.static` ni usar URLs directas como control de acceso. |
| 2026-12-14 | El acceso desde celular fallaba al enlazar Vite/backend a loopback y usar una URL API fija local. | `frontend/vite.config.ts`, `frontend/src/api/client.ts`, `backend/src/server.ts`, `backend/src/app.ts`, `frontend/src/main.tsx` | Host `0.0.0.0`, proxy de desarrollo, CORS LAN y guarda de contexto seguro para PWA. Mantener API relativa en desarrollo y no asumir que `localhost` del teléfono es la máquina de desarrollo. |
| 2026-12-14 | La lista podía fallar al asignar `req.query` de Express 5, que es de solo lectura; también se normalizaron filtros vacíos. | `backend/src/middlewares/validate.middleware.ts`, esquemas Zod y página de órdenes | La validación instala el resultado parseado de forma compatible con Express 5 y los filtros vacíos no se tratan como valores. No reasignar `req.query` directamente. |
| 2026-12-14 | Diferencias entre `ObjectId` y referencias pobladas podían denegar detalle al Supervisor; los filtros también ocultaban OT creadas por JEFE. | `backend/src/services/workOrder.service.ts`, `backend/src/utils/extractUserId.ts` | JEFE/SUPERVISOR ven todas las OT; TECNICO ve las creadas por él o asignadas. Comparar IDs mediante normalización y conservar pruebas de visibilidad por rol. |
| 2026-12-14 | La campana solo mostraba contador y las autorizaciones usaban confirmación nativa; faltaba navegación y el marcado leído debía mantener aislamiento por usuario. | `frontend/src/components/layout/NotificationBell.tsx`, `frontend/src/components/ui/ActionModal.tsx`, `frontend/src/pages/WorkOrderDetailPage.tsx`, `frontend/src/pages/ApprovalsPage.tsx`, `backend/src/controllers/notification.controller.ts`, `backend/src/services/workOrder.service.ts` | Panel accesible con estados loading/error/empty, marcado optimista y navegación a OT; DTO normalizado, nuevas asignaciones notificadas y acciones siempre filtradas por destinatario. No reintroducir diálogos nativos ni mutaciones sin filtro de usuario. |
| 2026-12-14 | El despliegue no tenía allowlist CORS, arranque compilado ni almacenamiento object operativo. | `backend/src/config/env.ts`, `backend/src/config/cors.ts`, `backend/src/app.ts`, `backend/src/services/storage/ObjectStorageProvider.ts`, `backend/package.json` | CORS productivo exacto con 403 limpio; adaptador S3-compatible para store/retrieve/delete; `npm run start -w backend` ejecuta `dist/server.js`. Mantener fotos privadas bajo Bearer y autorización por OT, sin `express.static`. |
| 2026-12-14 | Las OT no tenían programación consultable y el calendario externo no podía mantener eventos sin bloquear operaciones locales. | `backend/src/models/WorkOrder.ts`, `backend/src/schemas/workOrderSchedule.schema.ts`, `backend/src/services/calendarService.ts`, `backend/src/services/workOrder.service.ts`, `frontend/src/pages/CalendarPage.tsx` | Fechas UTC inclusivas, rango API y vista mensual; OAuth externo opcional con estado explícito y catch best-effort. Guardar Mongo antes de sincronizar; no permitir fechas en edición general para TECNICO ni cambio de estado por DTO. |
| 2026-12-14 | El formulario ocultaba fechas/duración tras una casilla y no tenía cobertura del flujo real de creación por rol. | `frontend/src/components/ui/WorkOrderScheduleFields.tsx`, `frontend/src/pages/CreateWorkOrderPage.tsx`, `frontend/src/tests/CreateWorkOrderPage.test.tsx` | Los campos quedan visibles para JEFE/SUPERVISOR; la fecha de inicio activa la programación y su ausencia omite los campos del payload. TECNICO no ve los controles. |
