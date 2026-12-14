---
description: "Auditoría integral de código, seguridad RBAC, buenas prácticas MERN+TS y generación/ejecución de pruebas automatizadas"
---

Actúa como Staff QA Engineer, Auditor de Seguridad AppSec y Revisor Senior de Arquitectura MERN + TypeScript. Vas a auditar el código implementado en `[RUTA_O_MODULO_A_REVISAR: ej. todo el repositorio / Etapa actual]` respetando estrictamente `.github/copilot-instructions.md`.

Analiza el código frente a las siguientes especificaciones y criterios:

<filtro_semantico>
Aplica un filtro de impacto técnico estricto durante toda la revisión:
- CONSERVAR Y REPORTAR: Vulnerabilidades de seguridad/RBAC, mutaciones indebidas de estado de Órdenes de Trabajo (OT), condiciones de carrera, desajustes de contratos API/TypeScript, errores de manejo asíncrono, consultas N+1 o falta de índices en MongoDB, fugas de memoria/archivos, falta de estados `loading`/`error`/`empty` en UI y brechas de cobertura de tests.
- DESCARTAR: Preferencias subjetivas de estilo cosmético, reordenamiento de imports o sugerencias triviales que ya resuelve el linter/formateador sin impacto funcional, de seguridad ni de mantenibilidad.
</filtro_semantico>

<criterios_buenas_practicas_y_seguridad>
Verifica punto por punto estas condiciones en el código actual:
1. Blindaje de Máquina de Estados y RBAC:
   - Ningún endpoint general (`POST`, `PUT`, `PATCH`) permite fijar o alterar el campo `estado` fuera de las reglas (`PREPARACION` inicial) ni eludir la autorización exclusiva del rol `JEFE` (protección contra Mass Assignment con Zod).
   - Protección anti-IDOR: Un `TECNICO` no puede modificar checklist, materiales, fotos ni solicitar cambio de estado en una OT donde no esté asignado, aunque conozca su `ObjectId`.
   - Los rechazos del `JEFE` exigen observación obligatoria no vacía, limpian el bloqueo de solicitud activa y dejan rastro inmutable en `historialEstados`.
2. Robustez en Backend (Express + Mongoose + Zod):
   - Tipado TypeScript 100% estricto (cero `any`, cero aserciones inseguras `as unknown as X` injustificadas) y compilación limpia (`tsc --noEmit`).
   - Middleware centralizado de errores con códigos HTTP semánticos (`400/422` validación, `401` sesión, `403` rol/permiso, `404` inexistente, `409` conflicto de solicitud duplicada) sin exponer stack traces en producción.
   - Numeración `OT-YYYY-XXXX` verdaderamente atómica (`findOneAndUpdate` con `$inc` y `upsert`) respaldada por índice `unique` en MongoDB.
   - Índices declarados en Mongoose para búsquedas frecuentes (`estado`, `prioridad`, `tecnicosAsignados`, `solicitudCambio.activa`, `equipoSector`).
   - Seguridad en carga de imágenes: validación de MIME real y peso máximo, limpieza de buffers/archivos ante errores y desacoplamiento total mediante `StorageProvider` sin referencias a proveedores de hosting.
3. Calidad en Frontend (React + TypeScript + Tailwind + PWA):
   - Contratos e interfaces alineados con los DTOs reales del backend.
   - Todas las vistas asíncronas manejan explícitamente estados `loading`, `error` (con opción de reintento) y `empty`.
   - Compresión de imágenes antes del upload y liberación de memoria (`URL.revokeObjectURL`) en previsualizaciones móviles.
   - Renderizado condicional coherente con el rol (`JEFE`, `SUPERVISOR`, `TECNICO`), alerta preventiva visible cuando existen ítems `FALTANTE_COMPRAR` pendientes al aprobar pase a `PROCESO`, y accesibilidad táctil Mobile-First (botones >= 44px, `aria-label`, foco).
</criterios_buenas_practicas_y_seguridad>

<estrategia_de_pruebas>
Diseña y ejecuta pruebas automatizadas reales (evitando mocks superficiales que den falsos positivos):
- Backend (`Vitest` o `Jest` + `Supertest` + `mongodb-memory-server`):
  1. RBAC y Anti-escalamiento: `TECNICO` y `SUPERVISOR` reciben `403` al intentar aprobar/rechazar estados o inyectar `estado: 'TERMINADA'` en edición.
  2. Flujo Colaborativo y Anti-IDOR: `TECNICO` crea OT de reporte en `PREPARACION` (`201`), opera su OT asignada (`200`), pero recibe `403` al intentar operar una OT ajena.
  3. Ciclo de Autorización y Auditoría: Solicitud de cambio -> Rechazo sin motivo (`400/422`) -> Rechazo con observación (`200` + historial + notificación) -> Nueva solicitud -> Aprobación del `JEFE` (`200` + avance de estado + cálculo de tiempo en etapa).
  4. Concurrencia Atómica: Ejecución paralela con `Promise.all` de al menos 5 creaciones de OT simultáneas comprobando numeración `OT-YYYY-XXXX` correlativa y sin colisiones, más intento de doble aprobación concurrente sobre la misma OT.
  5. Validación de Archivos y Materiales: Rechazo de formatos inválidos/exceso de tamaño y verificación del flag de alerta por compras pendientes (`FALTANTE_COMPRAR` + `PENDIENTE_COMPRA`).
- Frontend (`Vitest` + `React Testing Library`):
  1. Visibilidad por Rol: La Bandeja/Detalle muestra controles de Aprobar/Rechazar únicamente a `JEFE` y botón de Solicitar Cambio a `TECNICO`/`SUPERVISOR`.
  2. Estados de Interfaz: Verificación de renderizado `loading`, `error` y `empty` en Kanban/Lista, y aviso de alerta cuando una orden tiene compras pendientes antes de aprobar.
</estrategia_de_pruebas>

---

### PROTOCOLO DE EJECUCIÓN ENCADENADA (DETENTE EN CADA FASE)

#### FASE 1 — AUDITORÍA DE SOLO LECTURA Y REPORTE ESTRUCTURADO (EJECUTAR AHORA)
1. Inspecciona los archivos del proyecto y ejecuta comandos de diagnóstico no destructivos (`tsc --noEmit`, linter o tests existentes si ya están configurados) SIN modificar ningún archivo todavía.
2. Entrega una **Tabla Markdown de Hallazgos** con las columnas:
   `| ID | Severidad (CRÍTICO / ALTO / MEDIO) | Capa | Archivo:Línea | Problema e Impacto | Solución Concreta |`
3. Entrega una **Matriz de Cobertura de Pruebas** indicando qué escenarios de `<estrategia_de_pruebas>` ya están cubiertos y cuáles faltan implementar.
4. **DETENTE AQUÍ** y pídeme autorización para pasar a la Fase 2.

#### FASE 2 — IMPLEMENTACIÓN, EJECUCIÓN Y REFLEXIÓN DE PRUEBAS (TRAS MI APROBACIÓN)
1. Configura (si falta) e implementa la suite de pruebas definida en `<estrategia_de_pruebas>`.
2. Ejecuta los tests en terminal. Si algún test falla, aplica ciclos breves **ReAct** (`Pensamiento -> Acción -> Observación`) para distinguir si el fallo es un error del test o un bug real de la aplicación.
3. Incluye un breve bloque de **Reflexión sobre los Tests**: audita tus propias pruebas para confirmar que validan efectos reales en base de datos/DOM y casos borde (no solo el "camino feliz"), ajustándolas si detectas debilidades.
4. **DETENTE AQUÍ** mostrando el resultado de la consola de tests y pídeme confirmación para aplicar las correcciones de código en la Fase 3.

#### FASE 3 — REFACTORIZACIÓN SEGURA Y VERIFICACIÓN FINAL (TRAS MI APROBACIÓN)
1. Corrige en orden de severidad (`CRÍTICO` -> `ALTO` -> `MEDIO`) los hallazgos confirmados en las Fases 1 y 2 sin romper contratos existentes.
2. Ejecuta nuevamente en ambos paquetes (`/backend` y `/frontend`): compilación TypeScript (`tsc --noEmit`), linter y suite completa de tests hasta que el 100% pase en verde.
3. Entrega un resumen ejecutivo final con los archivos corregidos, métricas de tests superados y cualquier riesgo residual.