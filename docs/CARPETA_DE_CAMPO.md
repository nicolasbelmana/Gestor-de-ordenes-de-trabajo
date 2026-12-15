# Carpeta de Campo

**Corte:** 2026-12-14
**Alcance de esta actualización:** controles de acceso a fotos, notificaciones, diálogos accesibles y flujo móvil/LAN.

## Mapa de archivos afectados

| Archivo | Responsabilidad vigente |
|---|---|
| `backend/src/app.ts` | CORS por entorno y montaje de routers. No publica el directorio de fotos con `express.static`. |
| `backend/src/routes/collaboration.routes.ts` | Rutas autenticadas de comentarios y fotos; valida IDs y payloads con Zod. |
| `backend/src/services/collaboration.service.ts` | Autoriza colaboración en la OT, guarda fotos y restringe su lectura por permisos de la orden. |
| `backend/src/services/storage/StorageProvider.ts` | Contrato de almacenamiento: guardar, recuperar y eliminar archivos. |
| `backend/src/services/storage/LocalStorageProvider.ts` | Adaptador local; limita recuperación a nombres de archivo seguros y tipos de imagen permitidos. |
| `backend/src/models/WorkOrder.ts` | Subdocumentos de fotos; `storageKey` es opcional para admitir registros anteriores. |
| `frontend/src/api/detail.ts` | Llamadas autenticadas de colaboración y descarga de fotos como `Blob`. |
| `frontend/src/pages/WorkOrderDetailPage.tsx` | Galería; crea URLs temporales de `Blob` y las revoca al limpiar o cambiar de orden. |
| `frontend/src/components/ui/ActionModal.tsx` | Modal reutilizable de confirmación, tema claro, cierre seguro y estado de carga. |
| `frontend/src/components/layout/NotificationBell.tsx` | Campana, panel móvil/escritorio, navegación a OT y marcado optimista de lectura. |
| `backend/src/controllers/notification.controller.ts` | Lista limitada al usuario, DTO público estable y acciones de lectura. |
| `backend/src/tests/workOrders.integration.test.ts` | Cobertura de autorización y rechazo del acceso estático público a imágenes. |

## Matriz RBAC: lectura de fotos de una OT

Todas las solicitudes requieren JWT Bearer válido. La autorización del recurso coincide con la regla de acceso al detalle de la OT.

| Rol | Listado y detalle | `GET /api/work-orders/:id/photos/:photoId` |
|---|---|---|
| `JEFE` | Todas las OT de planta | Puede leer fotos de cualquier OT |
| `SUPERVISOR` | Todas las OT de planta | Puede leer fotos de cualquier OT |
| `TECNICO` | OT creada por él o donde está asignado | Solo puede leer fotos si creó la OT o está asignado |

La ruta antigua `/uploads/...` no se monta como contenido estático y debe responder `404`. Subir fotos sigue disponible en `POST /api/work-orders/:id/photos`; el servicio también verifica el acceso a la OT.

## Notificaciones y modales

- `GET /api/notifications` requiere JWT, devuelve hasta 30 registros más recientes del `req.user` y `unreadCount`. Cada item expone `_id`, `usuarioDestino`, `tipo`, `titulo`, `mensaje`, `leida`, `createdAt` y `workOrderId` opcional.
- `PATCH /api/notifications/:id/read` valida el ObjectId y actualiza con filtro combinado `_id + destinatario`; un ID de otro usuario retorna `404`. `PATCH /api/notifications/read-all` actualiza solo las no leídas del usuario autenticado.
- Los eventos incluyen asignaciones nuevas, reporte de técnico, solicitud de estado, aprobación y rechazo. La campana refresca periódicamente y al abrir; las lecturas se reflejan optimistamente y se revierten ante error.
- `/frontend` no usa `window.alert`, `window.confirm` ni `window.prompt`; confirmaciones y motivos usan `ActionModal` accesible en tema blanco. `window.print()` queda permitido para impresión.
- Las autorizaciones muestran advertencia de compras pendientes y, para el pase a `TERMINADA`, información no bloqueante si hay checklist incompleto o falta evidencia `DESPUES`.

## Modelo y contrato de fotos

- `WorkOrder.fotos[]` conserva `url`, `categoria` (`ANTES`/`DESPUES`), descripción, autor y fecha; `storageKey` referencia el objeto dentro del adaptador y es opcional para compatibilidad con fotos previas.
- `GET /api/work-orders/:id/photos/:photoId` valida ambos IDs como ObjectId, comprueba autenticación y permiso sobre la OT, y devuelve el archivo con su MIME de imagen, `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`.
- Si un registro anterior no tiene `storageKey`, el servicio obtiene el último segmento de su URL guardada y rechaza rutas con separadores. El adaptador local limita recuperación a `.jpg`, `.jpeg`, `.png` y `.webp`.
- La galería usa Axios, que adjunta el token Bearer, en lugar de una carga directa con `<img src>`; la vista ampliada e impresión usan la URL temporal del Blob.
- El adaptador de almacenamiento de objetos configurado en `storageFactory.ts` continúa siendo un stub: antes de habilitarlo debe implementar también `retrieve`.

## Decisiones LAN y móvil vigentes

- Vite escucha en `0.0.0.0:5173`, usa `/api` relativo en desarrollo y proxifica `/api` y `/uploads` hacia `VITE_BACKEND_ORIGIN` (por defecto `http://127.0.0.1:3001`). La regla proxy `/uploads` no habilita publicación: Express ya no sirve archivos estáticos allí.
- Express escucha en `0.0.0.0`; CORS de desarrollo acepta loopback y direcciones IPv4 privadas. En el teléfono se usa la IP LAN anunciada por Vite, no una IP fija documentada.
- El registro de Service Worker se limita a contextos seguros con `window.isSecureContext` y disponibilidad de `navigator.serviceWorker`.
- Los controles globales fuerzan `color-scheme: light`, fondo blanco y texto oscuro en `frontend/src/index.css`.

## Tests y verificación

Comandos verificados el 2026-12-14:

```sh
npm run typecheck
npm test -w backend
npm run build
```

Resultado: typecheck backend/frontend correcto, build correcto y **15 tests backend aprobados** (5 críticos y 10 de integración). Las pruebas de notificaciones cubren destinatario filtrado, prohibición de modificar el registro de otro usuario, lectura individual/masiva y avisos a nuevas asignaciones.

## Bitácora de Incidentes / Cambios

| Fecha | Incidente / causa raíz | Archivos clave | Solución y regla anti-regresión |
|---|---|---|---|
| 2026-12-14 | Las imágenes se servían mediante `express.static` sin autenticación; conocer la URL permitía saltarse RBAC. Además, `<img>` no adjuntaba el Bearer guardado por el cliente. | `backend/src/app.ts`, `backend/src/routes/collaboration.routes.ts`, `backend/src/services/collaboration.service.ts`, `backend/src/services/storage/*`, `frontend/src/api/detail.ts`, `frontend/src/pages/WorkOrderDetailPage.tsx` | Se retiró el montaje estático; lectura autenticada y autorizada por OT; la interfaz descarga Blob por Axios y revoca URLs temporales. No volver a exponer fotos privadas con `express.static` ni usar URLs directas como control de acceso. |
| 2026-12-14 | El acceso desde celular fallaba al enlazar Vite/backend a loopback y usar una URL API fija local. | `frontend/vite.config.ts`, `frontend/src/api/client.ts`, `backend/src/server.ts`, `backend/src/app.ts`, `frontend/src/main.tsx` | Host `0.0.0.0`, proxy de desarrollo, CORS LAN y guarda de contexto seguro para PWA. Mantener API relativa en desarrollo y no asumir que `localhost` del teléfono es la máquina de desarrollo. |
| 2026-12-14 | La lista podía fallar al asignar `req.query` de Express 5, que es de solo lectura; también se normalizaron filtros vacíos. | `backend/src/middlewares/validate.middleware.ts`, esquemas Zod y página de órdenes | La validación instala el resultado parseado de forma compatible con Express 5 y los filtros vacíos no se tratan como valores. No reasignar `req.query` directamente. |
| 2026-12-14 | Diferencias entre `ObjectId` y referencias pobladas podían denegar detalle al Supervisor; los filtros también ocultaban OT creadas por JEFE. | `backend/src/services/workOrder.service.ts`, `backend/src/utils/extractUserId.ts` | JEFE/SUPERVISOR ven todas las OT; TECNICO ve las creadas por él o asignadas. Comparar IDs mediante normalización y conservar pruebas de visibilidad por rol. |
| 2026-12-14 | La campana solo mostraba contador y las autorizaciones usaban confirmación nativa; faltaba navegación y el marcado leído debía mantener aislamiento por usuario. | `frontend/src/components/layout/NotificationBell.tsx`, `frontend/src/components/ui/ActionModal.tsx`, `frontend/src/pages/WorkOrderDetailPage.tsx`, `frontend/src/pages/ApprovalsPage.tsx`, `backend/src/controllers/notification.controller.ts`, `backend/src/services/workOrder.service.ts` | Panel accesible con estados loading/error/empty, marcado optimista y navegación a OT; DTO normalizado, nuevas asignaciones notificadas y acciones siempre filtradas por destinatario. No reintroducir diálogos nativos ni mutaciones sin filtro de usuario. |
