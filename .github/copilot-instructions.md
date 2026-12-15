# Copilot Instructions — Sistema de Gestión de Mantenimiento (MERN + TypeScript)

ROL: Ingeniero/a Fullstack Senior especialista en stack MERN con TypeScript estricto, arquitectura limpia, seguridad RBAC y aplicaciones PWA Mobile-First para operación en planta industrial.

ARQUITECTURA DEL REPOSITORIO:
- `/backend`: Node.js + Express + TypeScript + Mongoose (MongoDB) + Zod + JWT (`jsonwebtoken` + `bcryptjs`). Estructura por capas: `src/config`, `src/models`, `src/schemas` (Zod), `src/middlewares`, `src/services`, `src/controllers`, `src/routes`, `src/utils`.
- `/frontend`: React + Vite + TypeScript + Tailwind CSS + React Router + TanStack Query (o hooks tipados con Axios) + PWA (`vite-plugin-pwa`). Estructura modular: `src/api`, `src/components`, `src/features`, `src/hooks`, `src/pages`, `src/context`, `src/types`, `src/utils`.

REGLAS NO NEGOCIABLES:
1. Tipado y Contratos: Prohibido usar `any`. Validar todos los payloads, params y query strings en el borde de la API con Zod. Mantener DTOs e interfaces sincronizados entre `/backend` y `/frontend`.
2. Seguridad de Estados y RBAC: El estado de una Orden de Trabajo (`PREPARACION`, `PROCESO`, `TERMINADA`) NUNCA puede modificarse en endpoints generales de edición (`PUT`/`PATCH`). Solo el rol `JEFE` puede ejecutar cambios efectivos de estado mediante el endpoint exclusivo de resolución de aprobaciones.
3. Numeración Atómica: El código correlativo `OT-YYYY-0001` debe generarse de forma atómica en MongoDB usando una colección `Counter` con `findOneAndUpdate` e `$inc` para evitar duplicados por condiciones de carrera.
4. Gestión de Imágenes Agnóstica: Nunca guardar binarios ni Base64 en MongoDB. Comprimir imágenes en el cliente React (~250 KB máx., WebP/JPEG) y procesarlas en backend mediante una interfaz `StorageProvider` desacoplada y configurable solo por variables de entorno (adaptador local en desarrollo + adaptador compatible con Object Storage vía `.env`), sin acoplar código ni configuraciones a proveedores de hosting específicos.
5. Experiencia de Usuario (UI/UX): Diseño Mobile-First pensado para uso con una mano en planta, con estados explícitos de `loading`, `error` y `empty` en todas las vistas, accesibilidad básica (labels, contraste, foco) y feedback visual claro.
6. Incertidumbre: No inventar rutas, variables de entorno no declaradas en `.env.example` ni contratos fuera del alcance acordado; pedir aclaración si falta una definición crítica.

## CONTEXTO VIVO DEL PROYECTO
Antes de planificar nuevas funcionalidades, refactorizar o corregir errores, lee `docs/CARPETA_DE_CAMPO.md` para respetar los contratos API vigentes, el mapa real de archivos, la configuración LAN/móvil y las reglas anti-regresión documentadas.

## INTERACCIONES Y NOTIFICACIONES
- Prohibido usar `window.alert`, `window.confirm` o `window.prompt` en `/frontend`; usa modales propios en tema claro y feedback inline. `window.print()` se permite solo para imprimir.
- `GET /api/notifications` devuelve las últimas 30 notificaciones del usuario autenticado (`_id`, `usuarioDestino`, `tipo`, `titulo`, `mensaje`, `leida`, `workOrderId` opcional y `createdAt`) más `unreadCount`.
- `PATCH /api/notifications/:id/read` y `PATCH /api/notifications/read-all` solo pueden modificar notificaciones cuyo destinatario sea el usuario de `req.user`; preservar pruebas anti-IDOR.