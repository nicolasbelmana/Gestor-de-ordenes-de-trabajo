# Despliegue en nube de bajo costo

**Fecha de auditoría:** 2026-12-20
**Base documental:** `docs/CONTEXTO_PROYECTO.md` y `docs/CARPETA_DE_CAMPO.md`
**Fuente de verdad operativa:** código y manifiestos vigentes de `backend/` y `frontend/`.

Este documento describe una opción de bajo costo compuesta por:

- Frontend recomendado: **Vercel**
- Backend: **Render Web Service, plan Free**
- Base de datos: **MongoDB Atlas, cluster M0 Free**
- Fotos: **Cloudflare R2, bucket privado**

> **Nota:** las capacidades, cuotas y límites vigentes de Atlas, Render, Vercel, Netlify, Cloudflare Pages y R2 cambian sin aviso. Antes de contratar o abrir a usuarios, marca como **Por confirmar en consola del proveedor** cada dato que no haya sido verificado directamente en la cuenta y en el plan activos.

## 1. Arquitectura y compatibilidad real

```text
Navegador HTTPS
  -> React/Vite (Vercel)
     -> Authorization: Bearer <JWT>
     -> https://<backend>.onrender.com/api

Render Web Service
  -> Express 5 / Node
  -> MongoDB Atlas M0
  -> Cloudflare R2 privado vía AWS S3-compatible SDK

POST /api/work-orders/:id/photos
  -> Multer memory -> ObjectStorageProvider -> R2

GET /api/work-orders/:id/photos/:photoId
  -> JWT + RBAC por OT -> GetObject -> bytes al navegador
```

Las fotos no se leen por URL pública ni por `express.static`. `ObjectStorageProvider` realiza `PutObject`, `GetObject` y `DeleteObject` con el endpoint/bucket/credenciales S3 compatibles. La lectura final siempre pasa por `GET /api/work-orders/:id/photos/:photoId`, exige JWT Bearer y responde `Cache-Control: private, no-store` junto con `X-Content-Type-Options: nosniff`.

El almacenamiento `local` existe para desarrollo y prueba, pero no es adecuado como persistencia principal en Render Free: el disco del contenedor puede ser efímero y no se debe considerar durable. Producción debe usar `STORAGE_PROVIDER=object`.

### Comandos reales confirmados

El monorepo usa npm workspaces `backend` y `frontend`. En la auditoría del 2026-12-20 se ejecutaron y aprobaron:

| Objetivo | Comando | Resultado verificable |
|---|---|---|
| Typecheck raíz | `npm run typecheck` | Ejecuta typecheck de backend y frontend |
| Tests backend | `npm test -w backend` | Vitest backend; 35 pruebas aprobadas |
| Tests frontend | `npm test -w frontend` | Vitest/RTL frontend; 9 pruebas aprobadas |
| Build completo raíz | `npm run build` | Compila backend y frontend |
| Build backend | `npm run build -w backend` | Emite `backend/dist` |
| Build frontend | `npm run build -w frontend` | Emite PWA estática en `frontend/dist` |
| Arranque backend | `npm run start -w backend` | Ejecuta `node dist/server.js` |

El entrypoint real es `backend/dist/server.js`. El script se obtiene de `backend/package.json` y no de `backend/src/server.ts` directamente. El proceso escucha `0.0.0.0` en el `PORT` provisto por la plataforma.

> No existe un script raíz `npm start`; Render debe usar el workspace backend explícitamente.

### Brechas y riesgos confirmados

| Área | Estado real | Acción de despliegue |
|---|---|---|
| Receta de infraestructura | Ausentes `render.yaml` y `Dockerfile` en el árbol; no se encontraron ni se crean por esta auditoría | Configurar manualmente en Render o agregar una receta por separado, previa revisión |
| Variables y arranque | El backend valida Zod al iniciar; requiere Mongo, JWT y CORS válido en producción | Mantener todos los secretos en el Environment de Render |
| Cabeceras HTTP | No se encontró `helmet`, CSP ni HSTS en el código | Confiar inicialmente en TLS del proveedor; evaluar cabeceras adicionales en una revisión posterior |
| Límites de carga | Express JSON permite 1 MB; Multer permite 1 archivo y 5 MiB con MIME JPEG/PNG/WebP | Configurar límites equivalentes/menores en WAF/proxy si el proveedor los permite |
| Límite de archivos | No hay validación de magic bytes/re-encode documentada | Tratar la subida como riesgo pendiente y validar el MIME como mínimo actual |
| Rate limiting/WAF | No hay implementación de rate limit en el backend | Activar controles del proveedor o agregar middleware probado antes de exposición pública |
| Backups | No existe automatización de backup/export en el repositorio | **Por confirmar en consola de proveedor**; M0 puede no incluir restauración automática. Definir exportación y retención operativa |
| Observabilidad | No hay integración declarada de logs, métricas ni alertas | Configurar logs y alertas de Render/Atlas/R2 fuera del código |
| Render Free | Disco efímero, posible spin-down y cold start | Usar R2, aceptar reinstancias en frío y configurar monitoreo externo ligero |
| PWA | El Service Worker se registra sólo en contexto seguro | Frontend público debe usar HTTPS |

## 2. Matriz de variables de entorno

### 2.1 Backend en Render

| Variable | Obligatoria | Valor recomendado | Secreto |
|---|---:|---|---:|
| `PORT` | Sí | Asignado por Render; no fijar un puerto propio | No |
| `NODE_ENV` | Sí | `production` | No |
| `MONGODB_URI` | Sí | URI SRV de Atlas para el usuario creado | Sí |
| `JWT_SECRET` | Sí | Resultado aleatorio de al menos 32 caracteres | Sí |
| `JWT_EXPIRES_IN` | No | `8h` | No |
| `CORS_ORIGINS` | Sí | `https://<proyecto>.vercel.app` o dominio final personalizado; sin barra final | No |
| `STORAGE_PROVIDER` | Sí | `object` | No |
| `OBJECT_STORAGE_ENDPOINT` | Sí | Endpoint S3 API de Cloudflare R2 | No (privada) |
| `OBJECT_STORAGE_BUCKET` | Sí | Nombre del bucket privado | No |
| `OBJECT_STORAGE_ACCESS_KEY` | Sí | Access key ID del token R2 S3 API | Sí |
| `OBJECT_STORAGE_SECRET_KEY` | Sí | Secret access key del token R2 | Sí |
| `OBJECT_STORAGE_REGION` | Sí | `auto` | No |
| `GOOGLE_CALENDAR_ID` | No | ID o email del calendario autorizado | No |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | No | Email de cuenta de servicio | Sí/privada |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | No | PEM; escapar los saltos de línea como `\n` en una sola línea | Sí |

Ejemplo sin secretos reales:

```ini
PORT=<asignado-por-render>
NODE_ENV=production
MONGODB_URI=mongodb+srv://<usuario>:<password>@<cluster>.mongodb.net/<base>?retryWrites=true&w=majority
JWT_SECRET=<generar-con-32-caracteres-o-mas>
JWT_EXPIRES_IN=8h
CORS_ORIGINS=https://<proyecto>.vercel.app
STORAGE_PROVIDER=object
OBJECT_STORAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
OBJECT_STORAGE_BUCKET=<nombre-bucket-privado>
OBJECT_STORAGE_ACCESS_KEY=<access-key-id>
OBJECT_STORAGE_SECRET_KEY=<secret-access-key>
OBJECT_STORAGE_REGION=auto
GOOGLE_CALENDAR_ID=
GOOGLE_SERVICE_ACCOUNT_EMAIL=
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY=
```

Las tres variables de Google deben existir juntas para activar el espejo. Si no existen o están incompletas, el código guarda la OT y deja la sincronización como `no_configurado`; un error externo queda en `error` sin revertir MongoDB.

Generar un JWT secreto localmente sin compartirlo:

```sh
openssl rand -base64 48
```

No agregues `LOCAL_STORAGE_ROOT`, `PUBLIC_FILE_BASE_URL` ni otras variables no usadas en producción salvo que se requiera explícitamente. Las variables `VITE_*` jamás contienen secretos.

### 2.2 Frontend

Para Vercel, Cloudflare Pages o Netlify, configurar en el build:

| Variable | Valor |
|---|---|
| `VITE_API_URL` | `https://<tu-backend>.onrender.com/api` |

Nunca pongas MongoDB, JWT, cuentas R2 o claves Google en `VITE_*`.

El cliente Axios usa:

- En desarrollo: `/api` relativo y proxy Vite.
- En producción: `VITE_API_URL`.

No incluyas `/` al final de `VITE_API_URL`.

## 3. Recomendación de frontend

### Opción recomendada: Vercel

Es la opción más simple para este repositorio: build Vite/PWA independiente, salida `frontend/dist`, dominio HTTPS y rewrite SPA sencillo.

Configuración:

- Framework preset: `Vite`
- Root Directory: `frontend`
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install`
- Node.js: versión LTS compatible; el repositorio no declara `engines`, por lo que se debe fijar manualmente si el proveedor lo permite
- Variable: `VITE_API_URL=https://<tu-backend>.onrender.com/api`

Para rutas React Router, el proyecto debe tener una regla de rewrite a `/index.html` en el proveedor. Configuración auxiliar no existente actualmente:

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Ese JSON es una propuesta operativa; no se creó `vercel.json` en esta auditoría.

### Alternativa: Cloudflare Pages

- Framework preset: `Vite`
- Root Directory: `frontend`
- Build Command: `npm run build`
- Build output directory: `dist`
- Variable: `VITE_API_URL=https://<tu-backend>.onrender.com/api`

Agregar un rewrite SPA en el output mediante `_redirects`, por ejemplo `/* /index.html 200`. `_redirects` no existe hoy en el repositorio.

### Alternativa: Netlify

- Base directory: `frontend`
- Build Command: `npm run build`
- Publish directory: `dist` (relativo a Base directory; verificar el valor efectivo en la consola de Netlify)
- Variable: `VITE_API_URL=https://<tu-backend>.onrender.com/api`

SPA fallback auxiliar:

```text
/*    /index.html   200
```

Este archivo tampoco existe actualmente y debe mantenerse separado de este documento hasta decidir una implementación.

## 4. Aprovisionamiento paso a paso

### 4.1 MongoDB Atlas

1. Crear una organización/proyecto y un cluster M0 Free en la región más cercana a los usuarios o al backend.
2. Crear un usuario de base de datos únicamente con permisos mínimos de acceso a esa base.
3. Configurar Network Access. La disponibilidad de un rango o IP de salida estática para Render está **Por confirmar en consola**; no asumir que Render Free entrega IPs listas para allowlist en Atlas. Si no hay rango/IP estática disponible, considerar `0.0.0.0/0` solo como recurso temporal de prueba, nunca como configuración permanente de producción.
4. Obtener la URI SRV y reemplazar usuario, contraseña y nombre de base sin publicar credenciales.
5. Crear inicialmente índices a partir de los modelos. El código define índices de estado/prioridad/sector, usuario/creador, solicitudes activas y rango de fechas. Atlas los crea según arranque, según el comportamiento normal de Mongoose.
6. Tener presente el límite nominal M0 de 512 MB. Evitar fotos binarias en MongoDB: los documentos sólo deben guardar metadatos y claves R2.
7. Confirmar backups, exportaciones y retención reales del plan M0 en la consola. No asumir que hay snapshots restaurables; por confirmar.
8. Establecer alertas de almacenamiento y conexiones. Revisar periódicamente colecciones `WorkOrder`, `User`, `Notification`, `Counter` y los índices.

### 4.2 Cloudflare R2

1. Crear una cuenta Cloudflare y habilitar R2 en el plan activo.
2. Crear un bucket privado con nombre único, por ejemplo `<proyecto>-photos-prod`.
3. No habilitar un dominio público para el bucket. Las fotos deben seguir siendo privadas.
4. Crear un token R2 con permisos S3 API únicamente para el bucket necesario: lectura/escritura y eliminación si la aplicación llega a usarlas.
5. Registrar:
   - endpoint S3 API mostrado por Cloudflare
   - nombre exacto del bucket
   - Access Key ID
   - Secret Access Key
6. Configurar `OBJECT_STORAGE_REGION=auto`.
7. Crear alertas de facturación, almacenamiento y operación según las opciones disponibles en el panel. Confirmar límites vigentes y precios, especialmente transferencias/egresos y operaciones.
8. Al finalizar pruebas, borrar objetos de prueba y documentos Mongo relacionados si correspondiera. No dejar fotos ni cuentas de demostración en producción.

El cliente S3 usa `forcePathStyle: true`. Debes usar el endpoint S3 API compatible que la consola entregue, sin `?`, sin credenciales y sin barra final innecesaria.

### 4.3 Render

1. Crear un nuevo **Web Service** desde el repositorio Git.
2. Runtime: Node.js.
3. Root Directory: raíz del monorepo (dejar vacío en Render para usar la raíz del repositorio), donde están declarados los npm workspaces `backend` y `frontend`.
4. Build Command: `npm install && npm run build -w backend`
5. Start Command: `npm run start -w backend` (ejecuta `node dist/server.js`)
6. Plan: Free, sujeto a límites vigentes.
7. Region: cercana a MongoDB Atlas y a los usuarios para menor latencia.
8. Crear las variables del backend descritas en la sección 2.1.
9. Health Check Path: `/api/health`.
10. Deploy. Esperar que el build genere `backend/dist/server.js` y que la aplicación pueda conectar a Atlas.
11. Verificar el health check directamente:

```sh
curl -i https://<tu-backend>.onrender.com/api/health
```

Respuesta esperada:

```json
{"status":"ok"}
```

`GET /api/health` es público y no requiere JWT.

En Render Free, el servicio puede entrar en spin-down. El primer request posterior puede demorar por cold start. Mitigaciones posibles:

- monitoreo externo que haga ping al health endpoint a intervalos compatibles con el plan Free
- aceptar reinicios entre periodos sin uso
- mantener R2 para fotos y no confiar en almacenamiento local
- no asumir que una instancia libera el estado o el disco al reiniciar

Frecuencia y límites del ping deben **confirmarse en consola** y no deben afectar facturación ni términos del plan.

### 4.4 Frontend recomendado: Vercel

1. Importar el mismo repositorio en Vercel.
2. Configurar Root Directory `frontend`.
3. Framework preset `Vite`.
4. Build `npm run build`.
5. Output `dist`.
6. Configurar `VITE_API_URL`.
7. Agregar el rewrite SPA según el bloque de la sección 3.
8. Deploy y conservar la URL exacta final, por ejemplo `https://<proyecto>.vercel.app`.
9. Si se usa dominio personalizado, usar exactamente su origen HTTPS; también el dominio personalizado debe cargarse en CORS.

Alternativas Cloudflare Pages y Netlify están detalladas arriba.

### 4.5 Cierre del ciclo CORS

1. Desplegar el frontend y obtener el origen final sin ruta: `https://frontend.example.com`.
2. En Render, reemplazar `CORS_ORIGINS` por esa URL exacta.
3. Para varios orígenes válidos, separarlos por comas sin espacios necesarios:

```ini
CORS_ORIGINS=https://<proyecto>.vercel.app,https://app.example.com
```

4. No usar barra final, rutas, wildcards, credenciales o `*`. El validador exige un URL HTTP(S) sin usuario/contraseña.
5. Redeployar el backend.
6. Verificar desde el navegador y con `curl -H 'Origin: https://origen-no-permitido'`.

El backend permite requests sin `Origin` y rechaza con `403` el origin HTTP ajeno. El frontend usa JWT, no cookies; no es necesario un secreto en CORS.

## 5. Seguridad y datos antes de abrir

- [ ] No ejecutar `npm run seed -w backend` en producción.
- [ ] Las cuentas del seed de desarrollo (`jefe@mtto.local`, `supervisor@mtto.local`, `tecnico@mtto.local`) no deben existir ni activarse en producción.
- [ ] Dar de alta el primer usuario con rol `JEFE` mediante `npm run seed:admin -w backend`, con `MONGODB_URI` de Atlas y `ADMIN_EMAIL`, `ADMIN_NAME` y `ADMIN_PASSWORD` configuradas temporalmente para el proceso. El script carga `backend/.env` y luego `.env` de raíz sin sobreescribir variables del entorno, y rechaza destinos localhost. Crea o actualiza la cuenta en `mtto.users`; retirar las variables temporales al finalizar. No reutilizar el seed de desarrollo ni registrar cuentas de prueba.
- [ ] Verificar que se configuró `NODE_ENV=production` y al menos un origen en `CORS_ORIGINS`.
- [ ] Verificar que `STORAGE_PROVIDER=object` y que las cinco variables R2 estén presentes.
- [ ] Confirmar que el bucket R2 es privado y no tiene URL pública habilitada.
- [ ] Confirmar que `/uploads/...` responde `404`. Express no monta `express.static` sobre fotos.
- [ ] Confirmar que no hay rutas públicas o proxies destinados a publicar fotos privadas.
- [ ] Confirmar que el JWT usa un secreto aleatorio de al menos 32 caracteres y se rota mediante procedimiento operativo.
- [ ] Confirmar que Atlas usa una base separada de desarrollo y un usuario con acceso limitado.
- [ ] Confirmar conectividad mínima de Atlas, sin IP allowlist excesiva.
- [ ] Evaluar Helmet/CSP/HSTS y añadirlos antes de exposición pública si el análisis de seguridad lo exige; actualmente no están implementados.
- [ ] Confirmar límites de upload/rate limiting en el proveedor y en el backend.
- [ ] Definir procedimiento de backup/exportación y restauración, aunque el plan M0 no haya sido confirmado.
- [ ] Definir retención de logs y alertas de MongoDB/R2/Render.
- [ ] No cambiar `estado` mediante `PATCH` general. Toda transición efectiva debe pasar por solicitudes/aprobaciones o autorización directa de `JEFE`.
- [ ] No reintroducir `window.alert`, `window.confirm` o `window.prompt`; usar los modales existentes.
- [ ] Confirmar que el frontend usa HTTPS y que el manifest/Service Worker quedó generado.

Verificación rápida de fotos públicas:

```sh
curl -i https://<tu-backend>.onrender.com/uploads/archivo-de-prueba.jpg
```

Debe responder `404`.

## 6. Plan de pruebas post-deploy

Fija `API`, `FE`, `TOKEN_JEFE`, `TOKEN_OTRO`, `OT_ID`, `PHOTO_ID` en tu entorno local de shell sólo para ejecución.

### 6.1 Smoke tests con curl

Health:

```sh
curl -i "$API/health"
```

Cors permitida y rechazada:

```sh
curl -i -H 'Origin: https://<origen-permitido>' "$API/health"
curl -i -H 'Origin: https://<origen-ajeno>' "$API/health"
```

El segundo debe responder `403` con el mensaje genérico de origen no permitido.

Login:

```sh
curl -i \
  -H 'Content-Type: application/json' \
  -d '{"email":"<usuario-autorizado>","password":"<password>"}' \
  "$API/auth/login"
```

Conservar sólo el token de respuesta y no registrarlo en URLs ni documentación.

Usuario autenticado:

```sh
curl -i \
  -H "Authorization: Bearer $TOKEN_JEFE" \
  "$API/auth/me"
```

Listado de órdenes:

```sh
curl -i \
  -H "Authorization: Bearer $TOKEN_JEFE" \
  "$API/work-orders?page=1&limit=20"
```

Subida de foto:

```sh
curl -i \
  -H "Authorization: Bearer $TOKEN_JEFE" \
  -F 'photo=@<archivo-webp-o-jpg>;type=image/jpeg' \
  -F 'categoria=ANTES' \
  -F 'descripcion=Prueba post-deploy' \
  "$API/work-orders/$OT_ID/photos"
```

La respuesta incluye `_id` de la foto y metadatos, no una URL pública R2. Extraer `PHOTO_ID` de esa respuesta.

Lectura autenticada:

```sh
curl -i \
  -H "Authorization: Bearer $TOKEN_JEFE" \
  "$API/work-orders/$OT_ID/photos/$PHOTO_ID" \
  --output foto-descargada.jpg
```

Verificar los headers `Cache-Control: private, no-store` y `X-Content-Type-Options: nosniff`. Sin Bearer debe rechazar; con Bearer de un técnico sin relación con la OT debe responder `403`.

Verificar ruta antigua:

```sh
curl -i https://<backend>/uploads/archivo-de-prueba.jpg
```

Debe responder `404`.

Notificaciones aisladas:

```sh
curl -i \
  -H "Authorization: Bearer $TOKEN_JEFE" \
  "$API/notifications"

curl -i \
  -H "Authorization: Bearer $TOKEN_OTRO" \
  "$API/notifications"
```

Cada respuesta sólo debe contener notificaciones del usuario autenticado. Intentar marcar una notificación ajena con el ID observado debe responder `404`; no debe cambiarse la fuente ajena.

Calendario:

- Abrir `$FE/calendar` con HTTPS.
- Ejecutar `GET $API/work-orders?fechaDesde=YYYY-MM-DD&fechaHasta=YYYY-MM-DD`.
- Verificar que sólo se muestran OT incluidas en el rango y visibles para el rol.
- Si Google está configurado, verificar calendario externo como best-effort y que el error no impida guardar Mongo.

### 6.2 Flujo de aprobación de JEFE

1. Crear una OT como JEFE o SUPERVISOR y observar estado inicial `PREPARACION`.
2. Intentar cambiar `estado` desde `PATCH /api/work-orders/:id` y confirmar que el DTO/servicio lo rechaza.
3. Como SUPERVISOR o técnico habilitado, solicitar `POST /api/work-orders/:id/state-requests`.
4. Verificar que sólo JEFE puede aprobar/rechazar:
   - aprobar `POST /api/approvals/:id/approve`
   - o rechazar `POST /api/approvals/:id/reject` con observación válida
5. Verificar que una aprobación o rechazo repetido no aplica dos veces.
6. Verificar que `JEFE` puede autorizar directamente con `POST /api/work-orders/:id/authorize`.
7. Confirmar que el `historialEstados` registra solicitante, resolutor y observación.
8. Crear una solicitud de terminación desde `PROCESO` y comprobar el mismo ciclo.

### 6.3 Regresión funcional

- Login, cierre de sesión y caducidad JWT.
- Visibilidad por rol: JEFE/SUPERVISOR ven todas; TÉCNICO sólo sus propias/asignadas.
- Creación y edición sin mutación de estado por PUT/PATCH general.
- Checklist, materiales, comentarios y fotos.
- Notificaciones nuevas y lectura aislada.
- Programación con fechas UTC inclusivas y duración máxima 365.
- Calendario propio `/calendar`.
- Comportamiento mobile, PWA HTTPS y loading/error/empty.
- `npm run typecheck`, `npm test -w backend`, `npm test -w frontend` y `npm run build`.

## 7. Fallos comunes y resolución

| Síntoma | Causa probable | Resolución |
|---|---|---|
| 401 incluso con login correcto | Token no enviado o secreto/caducidad mal configurados | Confirmar `Bearer` en Axios, `JWT_SECRET` y `JWT_EXPIRES_IN`; relogin tras cambiar secreto |
| 403 `Origen no permitido` | `CORS_ORIGINS` no coincide con el origen exacto del frontend | Usar HTTPS exacto, sin barra final ni ruta; redeployar backend |
| Frontend muestra `/api` y falla | `VITE_API_URL` no configurada en build | Agregar variable de producción y reconstruir/redeployar |
| Build Render no encuentra workspace | Root Directory o comandos incorrectos | Root vacío, `npm install && npm run build -w backend`, luego workspace start |
| Render no arranca | Falta Mongo/JWT/CORS o `dist/server.js` no fue generado | Revisar build logs, construir localmente y confirmar variables |
| Render responde tras mucho tiempo | Cold start/spin-down Free | Verificar health y esperar el primer arranque; considerar monitoreo permitido por plan |
| R2 403/AccessDenied | Token, bucket o endpoint incorrectos | Confirmar token, bucket y endpoint S3 API; no usar dominio público |
| R2 404 al leer | `storageKey` o bucket no coinciden | Verificar clave UUID/extensión y bucket; revisar el objeto en R2 |
| `ObjectId` inválido en rutas | ID de orden/foto incorrecto o truncado | Usar los `_id` reales de Mongo de 24 hex; validar parámetros |
| Técnico ve 403 en detalle/foto | No creó ni está asignado a la OT | Verificar creador/asignados y rol; no abrir rutas generales |
| JEFE no puede aprobar | Usuario no tiene rol efectivo `JEFE` | Verificar `rol` y `activo` en Mongo; relogin |
| Estado cambia por edición general | Payload/bucle no alineado con anti-regresión | El código debe rechazar `estado` en DTO `.strict()`; auditar y revertir esa regresión |
| Fechas Google incorrectas | Confusión entre inclusivo/exclusivo | Mongo usa inicio/fin inclusivos; Google `end.date` usa el día siguiente |
| Sin calendario externo | Variables Google incompletas o cuenta sin acceso | Configurar las tres variables y compartir el calendario; guardar Mongo no debe bloquearse |
| PWA no instala | HTTP o navegador sin Service Worker | Usar HTTPS público y contexto seguro |
| `/uploads` devuelve foto | Regresión de Express static | Eliminar montaje estático y servir sólo por endpoint autenticado |
| Base de datos cercana al límite | Datos o imágenes inadecuadas en Mongo | Verificar objetos mayores, reducir/limitar metadatos y confirmar uso Atlas 512 MB |
| Backups no disponibles | Supuesto M0 incorrecto | Consultar consola; crear exportación/restauración operativa si el plan no lo ofrece |

## 8. Checklist de go-live

- [ ] Build y pruebas verdes.
- [ ] Atlas creado, usuario mínimo, URI configurada y alertas activas.
- [ ] R2 privado, token limitado y objeto de prueba eliminado.
- [ ] Render activo, health check verde y variables validadas.
- [ ] Vercel/Pages/Netlify activo con HTTPS y `VITE_API_URL`.
- [ ] CORS cerrado al frontend exacto y redeploy realizado.
- [ ] Primer JEFE creado sin usar el seed de desarrollo.
- [ ] `/uploads` devuelve 404.
- [ ] Ruta de foto devuelve bytes sólo con JWT y cache privada.
- [ ] Aprobaciones probadas como JEFE y edición general rechaza estado.
- [ ] Notificaciones probadas entre dos usuarios.
- [ ] Procedimiento de backups, alertas y rotación documentado.
- [ ] Límites actuales de planes confirmados en consola.

## 9. Valores a completar de tu entorno

```text
VALORES A COMPLETAR DE TU ENTORNO

Fecha de despliegue:
Responsable:

Repositorio/commit:

MongoDB Atlas:
  Proyecto:
  Cluster:
  Región:
  Base:
  Usuario DB:          (no incluir password)
  Network Access:
  Uso de almacenamiento observado:
  Backup/restauración: [ ] Por confirmar en consola

Cloudflare R2:
  Cuenta:
  Bucket privado:
  Endpoint S3:
  Región: auto
  Token limitado:       [ ] Sí [ ] No
  Alertas de facturación: [ ] Activas [ ] Pendientes
  Prueba realizada:
  Objetos de prueba eliminados: [ ] Sí [ ] No

Render:
  Nombre del servicio:
  URL:
  Región:
  Plan:                [ ] Free [ ] Otro: ______
  Root Directory:
  Build Command:
  Start Command:
  Health Check:        /api/health
  Último deploy:
  Cold start observado:
  Disco efímero revisado: [ ] Sí [ ] No

Frontend:
  Proveedor:           [ ] Vercel [ ] Cloudflare Pages [ ] Netlify
  Nombre/proyecto:
  URL HTTPS final:
  Root Directory:
  Build Command:
  Output Directory:
  VITE_API_URL:
  Rewrite SPA:         [ ] Verificado
  PWA/Service Worker:  [ ] Verificado

CORS:
  CORS_ORIGINS final:
  Redeploy backend:
  Origen permitido probado:
  Origen ajeno 403 probado:

Google Calendar (opcional):
  Habilitado:          [ ] Sí [ ] No
  GOOGLE_CALENDAR_ID:
  Cuenta de servicio:
  Prueba de sincronización:
  Estado:

Primer usuario JEFE:
  Email:               (usuario real, sin contraseña)
  Alta segura:         [ ] Completada
  Password cambiado:   [ ] Sí
  Seed de desarrollo NO ejecutado: [ ] Sí

Pruebas post-deploy:
  Fecha:
  /api/health:
  Login JWT:
  GET /api/work-orders:
  POST foto:
  GET foto privada:
  Cache-Control privada:
  /uploads 404:
  Notificaciones aisladas:
  /calendar:
  Flujo aprobación JEFE:
  Rechazo origen CORS:
  Rechazo estado por PATCH general:

Estado final:
  [ ] Listo para uso interno
  [ ] Pendiente de mitigaciones
  Bloqueos:
  Próxima revisión:
```
