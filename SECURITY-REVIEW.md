# Security Review

## Audit scope

Read-only QA and security audit of the MERN + TypeScript maintenance management application.

## Diagnostics

- `npm run typecheck`: backend and frontend pass.
- Backend tests with required environment variables: 5/5 pass.
- The test suite does not use a real MongoDB instance or React DOM testing.

## Findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | backend/src/services/workOrder.service.ts | 151-167 | The state-change request uses a read-then-save sequence. Concurrent requests can both pass the inactive-request check and set the request active, duplicating notifications or violating the single-active-request rule. | 8/10 |
| 2 | 🟠 HIGH | backend/src/routes/collaboration.routes.ts | 12-18 | Upload validation trusts the client-provided MIME header and does not verify file magic bytes or real content. This can accept content disguised with an allowed image MIME type. | 7/10 |
| 3 | 🟡 MEDIUM | backend/src/routes/workOrder.routes.ts | 32 | The checklist route does not validate `:id` or `:stepId` with Zod. Invalid ObjectIds can bypass the API edge validation contract and may produce server errors. | 8/10 |
| 4 | 🟡 MEDIUM | backend/src/tests/critical.test.ts | 9-50 | Coverage is shallow: there is no real MongoDB integration, concurrent request testing, end-to-end Anti-IDOR testing, complete approval/rejection flow, or React DOM testing. | 10/10 |
| 5 | 🟡 MEDIUM | frontend/src/components/layout/AppLayout.tsx | 23-30 | The notification bell only displays an unread counter. It does not provide a notification list, open action, or mark-as-read interaction. | 8/10 |

## Test coverage matrix

| Scenario | Status |
|---|---|
| Health without authentication | Covered |
| Pending approvals without token returns 401 | Covered |
| Editing rejects `estado` injection | Covered only with Zod schema test |
| Empty/valid rejection observation | Covered only with Zod schema test |
| JEFE RBAC middleware | Covered with direct middleware test |
| Technician/supervisor Anti-IDOR | Missing |
| Technician report in `PREPARACION` | Missing |
| Complete request/rejection/approval flow | Missing |
| Concurrent double approval | Missing |
| Concurrent creation of 5+ work orders | Missing |
| Real MIME and upload-size validation | Missing |
| Pending-purchase alert | Missing |
| React loading/error/empty states | Partially implemented; RTL missing |
| React role visibility | Missing |

## Recommended follow-up

1. Fix the duplicate-state-request race with an atomic MongoDB update/compare operation.
2. Validate image magic bytes and normalize content type before storage.
3. Add Zod validation for checklist route parameters.
4. Add real integration and frontend test coverage.
5. Add notification list/read interactions.

No source code was modified during this audit.
