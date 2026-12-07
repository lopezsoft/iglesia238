# Diseño de Arquitectura y Plan SCRUM: Cronograma Anual y Planes de Trabajo de Directivas (`planning`) — Iglesia 238

| | |
|---|---|
| **Fecha de creación** | 2026-12-07 17:25 (-05:00) |
| **Última actualización** | 2026-12-07 17:40 (-05:00) — Incorpora decisiones confirmadas: carga centralizada por Secretaría (sin acceso de directivas), advertencias no bloqueantes para eventos simultáneos y preservación congelada de `ministries.prisma`. |
| **Versión base analizada** | `0.28.1` (`feat/backend-frontend` · commit `94b1e22`) |
| **Alcance** | Jerarquía de dominio, flujo de presentación de planes de trabajo ante Junta Local, aprobación/desaprobación y consolidación por Secretaría en un **Cronograma Anual de 12 meses estilo Google Calendar / Gmail**, motor anti-duplicidad y anti-truncamiento, arquitectura Hexagonal (SOLID / Clean Code / Patrones de diseño / bajo acoplamiento), modelo Prisma/MariaDB, API REST, diseño UI Angular 22 y Plan SCRUM (Épica N — Sprints 16–19). |
| **Documentos relacionados** | [Auditoría arquitectura y Scrum tesorería](2026-11-29-2116-auditoria-arquitectura-y-plan-scrum-tesoreria.md) · [Plan Scrum base](2026-11-02-0215-plan-implementacion-scrum.md) · [Modelo de datos](2026-11-05-2342-modelo-de-datos.md) · [README](../README.md) |

---

## 1. Resumen Ejecutivo y Flujo Real de Gobierno Congregacional

### 1.1 Diagnóstico de la línea base (`v0.28.1`)

En la versión `0.28.1` el módulo [governance](../backend/src/modules/governance/governance.module.ts) administra directivas (`LOCAL_BOARD`, `COMMITTEE`, `MINISTRY`), vigencias (`DirectiveTerm`), integrantes (`DirectiveMember`), reemplazos y actas de empalme (`DirectiveHandover`), mientras [accounting-setup](../backend/src/modules/accounting-setup/accounting-setup.module.ts) y [budgets](../backend/src/modules/budgets/budgets.module.ts) gestionan fondos y presupuesto anual por comité. Sin embargo, **no existe aún la planeación anual de actividades**:

- Las tablas `Schedule`, `Topic` y `ScheduleTopic` de [ministries.prisma](../backend/prisma/schema/ministries.prisma) constituyen una hipótesis no utilizada (`0` referencias en backend, frontend, seeds, tests y constraints), acoplada a una jerarquía rígida de 4 niveles (`Ministry > WorkGroup > WorkBlock > WorkTeam`) y sin aislamiento `congregation_id` en sus tablas hijas. **Por seguridad y preservación del esquema vigente, `ministries.prisma` se mantiene congelado e intacto (no se elimina)**; en la sección 9.1 (ADR-01) se documentan sus razones y las opciones futuras.
- Hoy no existe un flujo para cargar los **planes de trabajo anuales** que cada directiva entrega a la Junta Local ni someterlos a aprobación, y la **Secretaría de la Junta Local** carece de un tablero visual consolidado de **12 meses** para programar actividades evitando duplicidades exactas, alertando eventos simultáneos y eliminando el truncamiento al visualizar o imprimir múltiples eventos en un mismo día.

### 1.2 Flujo operativo objetivo

El módulo **`planning`** modela exactamente la dinámica real de la congregación, donde **las directivas no tienen acceso directo al sistema**:

1. **Entrega Externa y Carga por Secretaría del Plan de Trabajo:** Cada directiva o comité (p. ej. *Damas Dorcas*, *Jóvenes*, *Caballeros*, *Escuela Dominical*, *Evangelismo*, *Obra Social*, *Misiones*, *Construcción*, *Junta Local*) elabora su plan de trabajo y lo entrega externamente a la Secretaría de la Junta Local (en papel/físico, Word/PDF, Excel, WhatsApp, correo o durante sesión de Junta). La **Secretaría carga el plan en el sistema** registrando fecha y canal de recepción mediante **formulario individual**, **grilla de captura rápida en lote** o **importación desde plantilla CSV/Excel** (o tomando base del año anterior). Cada ítem cargado define título, descripción, categoría, fecha/hora tentativa, espacio/lugar y vínculo opcional con un rubro presupuestal.
2. **Radicación y Revisión de Junta Local (Aprobación / Ajustes / Desaprobación):** Una vez Secretaría radica el plan cargado, la Junta Local (y el Pastor) revisa en bandeja consolidada los ítems recibidos. Para cada actividad propuesta puede:
   - **Aprobar (`APPROVED`):** autoriza la actividad y opcionalmente la agenda de inmediato en el calendario oficial (confirmando advertencias de simultaneidad si existen) o la deja lista para programación por Secretaría.
   - **Solicitar ajuste (`ADJUSTMENT_REQUESTED`):** marca la observación de fecha, horario o alcance para que Secretaría actualice el ítem tras coordinar con la directiva y vuelva a radicarlo.
   - **Desaprobar (`REJECTED`):** rechaza la iniciativa dejando trazabilidad en bitácora de decisión y referencia de acta de Junta.
3. **Programación Oficial por Secretaría (Calendario de 12 meses estilo Google Calendar):** La Secretaría de la Junta Local consolida las actividades aprobadas en el **Cronograma Anual Oficial (`AnnualSchedule`)**, moviendo/editando horarios en vistas **Año (12 meses) · Mes · Semana · Día · Agenda**, asistida por el **Motor Anti-Duplicidad y de Advertencias**: bloquea únicamente eventos duplicados idénticos (`DUPLICATE_EVENT`) y **permite eventos simultáneos de distintas directivas emitiendo advertencias claras (`WARNING`)**, antes de publicar oficialmente el calendario anual de la congregación y emitir PDF/CSV/ICS.

---

## 2. Jerarquía de Dominio, Contextos Acotados y RBAC

### 2.1 Jerarquía del dominio (`planning` acoplado débilmente a `governance`)

No se modifica [ministries.prisma](../backend/prisma/schema/ministries.prisma) ni se construye sobre él; el nuevo contexto acotado **`planning`** se ancla por **IDs e interfaces puerto** a las directivas reales de [governance.prisma](../backend/prisma/schema/governance.prisma) dentro de una arquitectura modular limpia:

```mermaid
flowchart TD
  DEN["Denominación (denomination_id)"] --> CONG["Congregación / Sede (congregation_id)"]
  CONG --> SPA["Espacios físicos (CongregationSpace: Templo, Salón, Ext.)"]
  CONG --> DIR["Directivas existentes en governance (Junta Local, Comités, Ministerios)"]
  DIR --> TERM["Vigencia de Directiva (DirectiveTerm 2026)"]
  CONG --> ASCH["Cronograma Anual Oficial (AnnualSchedule: año, estado)"]
  ASCH --> WP["Plan de Trabajo Cargado (DirectiveWorkPlan: recepción y acta)"]
  DIR --> WP
  TERM --> WP
  WP --> WPI["Ítem Propuesto de Plan (WorkPlanItem: carga y decisión Junta)"]
  WPI -. "1 aprobado origina 1..N eventos" .-> SEV["Evento Programado en Calendario (ScheduleEvent)"]
  ASCH --> SEV
  SPA -. "Alerta de cruce de espacio (WARNING)" .-> SEV
  SEV --> REV["Historial de Reprogramaciones (ScheduleEventRevision)"]
  SEV --> DEC["Bitácora de Decisiones de Junta (ScheduleDecisionLog)"]
  WPI --> DEC
  SEV -. "Vínculo opcional por ID" .-> BL["Línea de Presupuesto (budgets.BudgetLine)"]
  SEV -. "Acceso rápido opcional por ID" .-> ATT["Sesión de Asistencia (attendance.AttendanceSession)"]
```

> [!IMPORTANT]
> **Regla de oro de bajo acoplamiento entre contextos:** `planning` **no** importa repositorios Prisma ni servicios internos de `budgets` o `attendance`, y tampoco añade claves foráneas rígidas hacia módulos volátiles en el esquema de cálculo financiero. Si el tesorero consulta la proyección presupuestal vinculada o Secretaría abre una toma de asistencia, `planning` expone/consume **puertos ligeros de solo lectura o navegación por ID**, de modo que ningún cambio en `budgets` o `attendance` rompe `planning` y viceversa.

### 2.2 Actores y Matriz de Permisos (RBAC)

En [seed.ts](../backend/prisma/seed.ts) los roles `DENOMINATION_ADMIN`, `PASTOR`, `SECRETARY` y `TREASURER` ya cuentan con `directives.read` y `directives.manage`. Dado que **las directivas no ingresan al sistema** (entregan su plan externamente a la Secretaría), no se crean cuentas ni roles nuevos para líderes de comité (principio *YAGNI / KISS*). Bastan **3 permisos granulares** en `planning` para separar lectura, operación de Secretaría y decisión de Junta Local:

| Permiso | Propósito | Roles asignados en `seed.ts` |
| --- | --- | --- |
| `planning.read` | Consultar el cronograma anual oficial (12 meses, mes, semana, día, agenda), planes de trabajo cargados, detalles y exportar PDF/CSV/ICS. | `DENOMINATION_ADMIN`, `PASTOR`, `SECRETARY`, `TREASURER` |
| `planning.manage` | **Rol operativo de Secretaría de Junta Local:** crear/cargar/editar/importar (en lote o CSV/Excel) los planes recibidos de las directivas, radicarlos a revisión de Junta, consolidar/programar/arrastrar eventos, confirmar advertencias de simultaneidad, administrar espacios físicos y copiar cronograma de otro año. | `DENOMINATION_ADMIN`, `PASTOR`, `SECRETARY` *(y `TREASURER` si apoya la carga en sede pequeña cuando se configure)* |
| `planning.approve` | **Rol de Junta Local / Pastoral:** aprobar, pedir ajustes o desaprobar ítems de planes de trabajo con acta y aprobar/cerrar el `AnnualSchedule` anual. | `DENOMINATION_ADMIN`, `PASTOR` *(y `SECRETARY` únicamente si la denominación habilita delegación explícita tras acta de Junta)* |

*Extensibilidad y transición:* Si en el futuro la congregación decide otorgar acceso directo a presidentes de comité, podrá agregarse de manera aditiva un permiso granular de formulación externa y un rol específico sin modificar el modelo de datos ni los endpoints existentes. Durante el Sprint 16, `seed.ts` sincroniza estos 3 permisos mediante `seedAccessControl()` y un guardia compuesto opcional evita fallos en *fixtures* legados con `directives.manage` mientras migran los tests.

---

## 3. Máquinas de Estado y Secuencia End-to-End

### 3.1 Estados del Cronograma Anual, Plan de Trabajo e Ítems

El diseño distingue **cuatro niveles de estado** para evitar mezclar borradores propuestos por un comité con la agenda pública oficial de la iglesia:

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Crear cronograma del año
  DRAFT --> IN_REVIEW: Cargar planes recibidos / iniciar consolidación
  IN_REVIEW --> APPROVED: Junta Local aprueba cronograma oficial
  APPROVED --> PUBLISHED: Secretaría publica calendario vigente
  PUBLISHED --> CLOSED: Cierre de vigencia anual (solo lectura)
  IN_REVIEW --> DRAFT: Reabrir ajustes previos
```

Y para cada **Plan de Trabajo de Directiva (`WorkPlanStatus`)** e **Ítem Propuesto (`WorkPlanItemStatus`)**:

```mermaid
stateDiagram-v2
  state "Plan de Trabajo (DirectiveWorkPlan)" as WP {
    [*] --> WP_DRAFT: Carga por Secretaría
    WP_DRAFT --> PENDING_REVIEW: Radicar para Junta Local
    PENDING_REVIEW --> UNDER_REVIEW: Junta abre revisión
    UNDER_REVIEW --> CHANGES_REQUESTED: Junta solicita ajustes
    CHANGES_REQUESTED --> PENDING_REVIEW: Secretaría carga ajustes y radica
    UNDER_REVIEW --> REVIEWED: Todos los ítems decididos
    REVIEWED --> WP_CLOSED: Vigencia cerrada
  }

  state "Ítem de Plan (WorkPlanItem)" as WI {
    [*] --> PROPOSED: Cargado por Secretaría
    PROPOSED --> ADJUSTMENT_REQUESTED: Junta pide ajustar
    ADJUSTMENT_REQUESTED --> PROPOSED: Secretaría actualiza ítem
    PROPOSED --> APPROVED: Junta aprueba
    PROPOSED --> REJECTED: Junta desaprueba
    APPROVED --> SCHEDULED: Secretaría programa en calendario
    SCHEDULED --> CANCELLED: Cancelado con acta/motivo
  }
```

Los eventos ya materializados en el calendario (`ScheduleEventStatus`) manejan:
- `TENTATIVE` (bloque reservado durante consolidación de Secretaría antes de publicar),
- `CONFIRMED` (oficializado en el cronograma anual),
- `RESCHEDULED` (reprogramado conservando fecha anterior en `ScheduleEventRevision`),
- `COMPLETED` (ejecutado),
- `CANCELLED` (anulado lógicamente sin borrar historial ni número de orden).

### 3.2 Secuencia completa: Recepción → Carga por Secretaría → Revisión Junta → Programación

```mermaid
sequenceDiagram
  actor L as "Directiva / Comité (sin acceso)"
  actor S as "Secretaría Junta Local"
  actor P as "Pastor / Junta Local"
  participant API as "PlanningController & UseCases"
  participant ENG as "Anti-Conflict & Duplicity Engine"
  participant DB as "MariaDB (planning.*)"
  participant AUD as "AuditRecorder (sin PII)"

  L-->>S: Entrega plan externo (físico / PDF / Excel / WhatsApp)
  S->>API: POST /planning/work-plans (+ items/batch o items/import)
  API->>DB: Guarda DirectiveWorkPlan (receivedOn, receivedChannel) e ítems
  S->>API: POST /planning/work-plans/{id}/submit
  API->>DB: Valida ítems no vacíos y pasa a PENDING_REVIEW
  API->>AUD: Registra WORK_PLAN_SUBMITTED_FOR_REVIEW

  P->>API: GET /planning/work-plans/review-queue?year=2026
  API-->>P: Planes PENDING_REVIEW con advertencias previas de simultaneidad
  P->>API: POST /planning/work-plans/{id}/decisions (APPROVED / REJECTED / ADJUSTMENT_REQUESTED)
  API->>DB: Guarda ScheduleDecisionLog + actaReference + actualiza ítems
  API->>AUD: Registra WORK_PLAN_DECISION

  S->>API: POST /planning/events/check-conflicts (dry-run en calendario 12 meses)
  API->>ENG: Evalúa duplicidad y simultaneidad (espacio, sede, responsable, directivas)
  ENG-->>S: Resultado CLEAR / WARNING (simultáneos permitidos) / BLOCKING (solo DUPLICATE_EVENT)

  S->>API: POST /planning/events (acknowledgeWarnings: true y conflictNote opcional)
  API->>DB: SELECT ... FOR UPDATE sobre AnnualSchedule (anti-TOCTOU)
  API->>ENG: Revalida reglas dentro de la transacción
  ENG-->>API: Aprobado o lanza 409 (DUPLICATE_EVENT / WARNING_CONFIRMATION_REQUIRED)
  API->>DB: Inserta ScheduleEvent (hasWarnings) + ScheduleEventRevision
  API->>AUD: Registra SCHEDULE_EVENT_CREATED / RESCHEDULED
  API-->>S: Evento programado visible en las 5 vistas del calendario
```

---

## 4. Modelo de Datos Relacional (`backend/prisma/schema/planning.prisma`)

### 4.1 Decisiones clave de modelado

1. **Fechas civiles + minutos del día en lugar de `DATETIME UTC` puro para eventos:** En una iglesia local de Colombia (`America/Bogota`), un evento programado de `"19:00 a 21:00"` el `2026-07-18` no puede desplazarse de día ni de hora ante cambios de zona del navegador o del servidor. Siguiendo la disciplina ya usada en [bogota-time.ts](../backend/src/common/time/bogota-time.ts) y en `PastoralTerm` / `AttendanceSession`:
   - `startsOn` y `endsOn` se almacenan como `@db.Date` (`YYYY-MM-DD`).
   - `isAllDay` (`Boolean`) + `startMinute` / `endMinute` (`Int?` entre `0` y `1440`, p. ej. `19:00` = `1140`, `21:00` = `1260`).
   - Para consultas de calendario por mes/año y solapamientos multi-día se indexa `(congregationId, scheduleId, startsOn, endsOn)`.
2. **Normalización anti-duplicidad persistida (`normalizedTitle` + `fingerprint`):** Igual que el estándar ya probado con [comparableText](../backend/src/common/text/comparable-text.ts), todo `ScheduleEvent` guarda `normalizedTitle` (sin tildes, minúsculas, espacios colapsados) y opcionalmente una huella de unicidad para impedir registros idénticos por doble clic o carga repetida.
3. **Aislamiento multi-tenant estricto en MariaDB:** Todas las tablas repiten `denominationId` + `congregationId` y referencian a las tablas padre mediante claves foráneas compuestas `(denomination_id, congregation_id, id)` con `onDelete: Restrict, onUpdate: Restrict`.

### 4.2 Diagrama Entidad-Relación

```mermaid
erDiagram
  Congregation ||--o{ CongregationSpace : "dispone"
  Congregation ||--o{ AnnualSchedule : "planifica año"
  Congregation ||--o{ DirectiveWorkPlan : "consolida"
  Directive ||--o{ DirectiveWorkPlan : "presenta"
  DirectiveTerm ||--o{ DirectiveWorkPlan : "corresponde"
  AnnualSchedule ||--o{ DirectiveWorkPlan : "agrupa"
  DirectiveWorkPlan ||--o{ WorkPlanItem : "contiene"
  CongregationSpace ||--o{ WorkPlanItem : "sugiere lugar"
  AnnualSchedule ||--o{ ScheduleEvent : "publica en calendario"
  Directive ||--o{ ScheduleEvent : "responsable"
  WorkPlanItem |o--o{ ScheduleEvent : "materializa"
  CongregationSpace |o--o{ ScheduleEvent : "ocupa"
  Member |o--o{ ScheduleEvent : "encargado"
  BudgetLine |o--o{ ScheduleEvent : "financia opcional"
  ScheduleEvent ||--o{ ScheduleEventRevision : "versiona"
  DirectiveWorkPlan ||--o{ ScheduleDecisionLog : "audita"
  ScheduleEvent |o--o{ ScheduleDecisionLog : "traza"
```

### 4.3 Definición propuesta para `backend/prisma/schema/planning.prisma`

```prisma
// ==========================================
// Planeación anual de directivas y cronograma congregacional (estilo calendario)
// Ámbito: 100 % por sede (congregation_id) con FKs compuestas a denominations y congregations.
// ==========================================

enum AnnualScheduleStatus {
  DRAFT
  IN_REVIEW
  APPROVED
  PUBLISHED
  CLOSED
}

enum WorkPlanDeliveryChannel {
  PHYSICAL
  DOCUMENT
  SPREADSHEET
  WHATSAPP
  EMAIL
  IN_MEETING
}

enum WorkPlanStatus {
  DRAFT
  PENDING_REVIEW
  UNDER_REVIEW
  CHANGES_REQUESTED
  REVIEWED
  CLOSED
}

enum WorkPlanItemStatus {
  PROPOSED
  ADJUSTMENT_REQUESTED
  APPROVED
  REJECTED
  SCHEDULED
  CANCELLED
}

enum ScheduleEventStatus {
  TENTATIVE
  CONFIRMED
  RESCHEDULED
  COMPLETED
  CANCELLED
}

enum ScheduleEventScope {
  CONGREGATION_WIDE
  DIRECTIVE_ONLY
  EXTERNAL
}

enum ScheduleEventCategory {
  SPECIAL_SERVICE
  CAMPAIGN
  WORKSHOP
  RETREAT
  EVANGELISM
  SOCIAL_WORK
  FUNDRAISING
  VBS
  MEETING
  ANNIVERSARY
  OTHER
}

enum ConflictSeverity {
  NONE
  WARNING
  BLOCKING
}

/// Espacio físico o modalidad de la sede (Templo principal, Salón juvenil, Parque, Virtual) para detectar cruces de reserva.
model CongregationSpace {
  /// Identificador interno autoincremental.
  id             Int             @id @default(autoincrement())
  /// Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).
  denominationId Int             @map("denomination_id")
  /// Sede propietaria del espacio físico (FK compuesta a congregations.id).
  congregationId Int             @map("congregation_id")
  /// Nombre del espacio (Templo Principal, Salón Dorcas, Auditorio Infantil, Virtual).
  name           String          @db.VarChar(100)
  /// Capacidad estimada de asistentes; nula si no aplica.
  capacity       Int?
  /// Código de color visual para el calendario (token lógico de paleta, sin hex libre).
  colorToken     String          @default("slate") @map("color_token") @db.VarChar(24)
  /// Indica si el espacio está previsto para un solo evento principal; si otro evento coincide en fecha y horario, el motor emite advertencia WARNING no bloqueante.
  isExclusive    Boolean         @default(true) @map("is_exclusive")
  /// Indica si el espacio sigue disponible para nuevas reservas.
  isActive       Boolean         @default(true) @map("is_active")
  congregation   Congregation    @relation(fields: [denominationId, congregationId], references: [denominationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_cs_congregation")
  workPlanItems  WorkPlanItem[]
  scheduleEvents ScheduleEvent[]

  @@unique([congregationId, name], map: "uq_cs_cong_name")
  @@unique([denominationId, congregationId, id], map: "uq_cs_den_cong_id")
  @@map("congregation_spaces")
}

/// Cronograma maestro anual de una sede; consolida todos los planes aprobados y los eventos del año calendario.
model AnnualSchedule {
  /// Identificador interno autoincremental.
  id              Int                  @id @default(autoincrement())
  /// Denominación dueña del registro (FK a denominations.id).
  denominationId  Int                  @map("denomination_id")
  /// Sede dueña del cronograma anual (FK compuesta a congregations.id).
  congregationId  Int                  @map("congregation_id")
  /// Año calendario del cronograma (cuatro dígitos).
  year            Int
  /// Estado del cronograma anual: DRAFT, IN_REVIEW, APPROVED, PUBLISHED o CLOSED.
  status          AnnualScheduleStatus @default(DRAFT)
  /// Número o referencia del acta de Junta Local que aprobó el cronograma del año; opcional.
  approvalActaRef String?              @map("approval_acta_ref") @db.VarChar(120)
  /// Fecha y hora de aprobación por la Junta Local (UTC); nula si aún no se aprueba.
  approvedAt      DateTime?            @map("approved_at")
  /// Usuario que registró la aprobación de la Junta (FK a users.id).
  approvedById    Int?                 @map("approved_by_id")
  /// Fecha y hora de publicación oficial del cronograma vigente (UTC).
  publishedAt     DateTime?            @map("published_at")
  /// Fecha y hora de cierre anual definitivo (UTC).
  closedAt        DateTime?            @map("closed_at")
  /// Notas generales o lema anual del cronograma congregacional; opcional.
  notes           String?              @db.VarChar(500)
  createdAt       DateTime             @default(now()) @map("created_at")
  updatedAt       DateTime             @updatedAt @map("updated_at")
  congregation    Congregation         @relation(fields: [denominationId, congregationId], references: [denominationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_as_congregation")
  approvedBy      User?                @relation("AnnualScheduleApprover", fields: [approvedById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_as_approved_by")
  workPlans       DirectiveWorkPlan[]
  events          ScheduleEvent[]

  @@unique([congregationId, year], map: "uq_as_cong_year")
  @@unique([denominationId, congregationId, id], map: "uq_as_den_cong_id")
  @@map("annual_schedules")
}

/// Plan de trabajo anual entregado por una directiva o comité y cargado por Secretaría para revisión de la Junta Local.
model DirectiveWorkPlan {
  /// Identificador interno autoincremental.
  id                   Int                      @id @default(autoincrement())
  /// Denominación dueña del registro (FK a denominations.id).
  denominationId       Int                      @map("denomination_id")
  /// Sede a la que pertenece el plan (FK compuesta a congregations.id).
  congregationId       Int                      @map("congregation_id")
  /// Cronograma anual maestro al que se somete este plan (FK compuesta a annual_schedules.id).
  annualScheduleId     Int                      @map("annual_schedule_id")
  /// Directiva o comité autor del plan (FK compuesta a directives.id).
  directiveId          Int                      @map("directive_id")
  /// Vigencia de la directiva asociada, cuando existe vigencia formal (FK compuesta a directive_terms.id).
  directiveTermId      Int?                     @map("directive_term_id")
  /// Objetivo general o enfoque espiritual del plan de trabajo anual; opcional.
  objective            String?                  @db.VarChar(600)
  /// Estado del plan ante la Junta Local: DRAFT, PENDING_REVIEW, UNDER_REVIEW, CHANGES_REQUESTED, REVIEWED o CLOSED.
  status               WorkPlanStatus           @default(DRAFT)
  /// Fecha en que la directiva entregó físicamente o por medio digital su plan de trabajo a Secretaría.
  receivedOn           DateTime?                @map("received_on") @db.Date
  /// Canal de recepción externa del plan (PHYSICAL, DOCUMENT, SPREADSHEET, WHATSAPP, EMAIL o IN_MEETING).
  receivedChannel      WorkPlanDeliveryChannel? @map("received_channel")
  /// Nombre o cargo de referencia de quien entregó el plan por la directiva; informativo y excluido de auditoría PII.
  presenterLabel       String?                  @map("presenter_label") @db.VarChar(120)
  /// Usuario de Secretaría/Pastor que cargó el plan en el sistema (FK a users.id).
  loadedById           Int?                     @map("loaded_by_id")
  /// Fecha y hora en que Secretaría radicó el plan para revisión de Junta Local (UTC).
  submittedForReviewAt DateTime?                @map("submitted_for_review_at")
  /// Referencia del acta de revisión de Junta Local; opcional.
  reviewActaRef        String?                  @map("review_acta_ref") @db.VarChar(120)
  /// Observaciones globales de la Junta Local sobre el plan; opcional.
  reviewSummary        String?                  @map("review_summary") @db.VarChar(500)
  /// Fecha y hora de última revisión de Junta Local (UTC).
  reviewedAt           DateTime?                @map("reviewed_at")
  createdAt            DateTime                 @default(now()) @map("created_at")
  updatedAt            DateTime                 @updatedAt @map("updated_at")
  congregation         Congregation             @relation(fields: [denominationId, congregationId], references: [denominationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_dwp_congregation")
  annualSchedule       AnnualSchedule           @relation(fields: [denominationId, congregationId, annualScheduleId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_dwp_schedule")
  directive            Directive                @relation(fields: [denominationId, congregationId, directiveId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_dwp_directive")
  directiveTerm        DirectiveTerm?           @relation(fields: [denominationId, congregationId, directiveTermId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_dwp_term")
  loadedBy             User?                    @relation("WorkPlanLoader", fields: [loadedById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_dwp_loaded_by")
  items            WorkPlanItem[]
  decisions        ScheduleDecisionLog[]

  @@unique([annualScheduleId, directiveId], map: "uq_dwp_schedule_directive")
  @@unique([denominationId, congregationId, id], map: "uq_dwp_den_cong_id")
  @@index([congregationId, status], map: "ix_dwp_cong_status")
  @@map("directive_work_plans")
}

/// Actividad individual propuesta dentro del plan de trabajo de una directiva, sujeta a aprobación o rechazo de Junta Local.
model WorkPlanItem {
  /// Identificador interno autoincremental.
  id                 Int                   @id @default(autoincrement())
  /// Denominación dueña del registro (FK a denominations.id).
  denominationId     Int                   @map("denomination_id")
  /// Sede a la que pertenece el ítem (FK compuesta a congregations.id).
  congregationId     Int                   @map("congregation_id")
  /// Plan de trabajo al que pertenece esta propuesta (FK compuesta a directive_work_plans.id).
  workPlanId         Int                   @map("work_plan_id")
  /// Título de la actividad propuesta (máx. 150 caracteres).
  title              String                @db.VarChar(150)
  /// Descripción detallada, propósito y público objetivo; opcional.
  description        String?               @db.VarChar(1000)
  /// Categoría pastoral/operativa de la actividad.
  category           ScheduleEventCategory @default(OTHER)
  /// Alcance previsto: CONGREGATION_WIDE (toda la iglesia), DIRECTIVE_ONLY (interno) o EXTERNAL.
  scope              ScheduleEventScope    @default(CONGREGATION_WIDE)
  /// Fecha tentativa de inicio propuesta por la directiva (ISO, sin hora).
  proposedStartsOn   DateTime              @map("proposed_starts_on") @db.Date
  /// Fecha tentativa de fin propuesta por la directiva (ISO, sin hora).
  proposedEndsOn     DateTime              @map("proposed_ends_on") @db.Date
  /// Indica si ocupa todo el día en la propuesta.
  isAllDay           Boolean               @default(false) @map("is_all_day")
  /// Minuto inicial del día (0..1439) cuando no es todo el día.
  startMinute        Int?                  @map("start_minute")
  /// Minuto final del día (1..1440) cuando no es todo el día.
  endMinute          Int?                  @map("end_minute")
  /// Espacio físico sugerido (FK compuesta a congregation_spaces.id).
  preferredSpaceId   Int?                  @map("preferred_space_id")
  /// Costo estimado en la moneda de la denominación; informativo para evaluación de la Junta y Tesorería.
  estimatedBudget    Decimal?              @map("estimated_budget") @db.Decimal(14, 2)
  /// Línea presupuestal sugerida (ID lógico hacia budget_lines para bajo acoplamiento).
  budgetLineId       Int?                  @map("budget_line_id")
  /// Estado de revisión por la Junta Local: PROPOSED, ADJUSTMENT_REQUESTED, APPROVED, REJECTED, SCHEDULED o CANCELLED.
  status             WorkPlanItemStatus    @default(PROPOSED)
  /// Motivo o instrucción de la Junta Local al aprobar con notas, pedir ajuste o desaprobar.
  decisionComment    String?               @map("decision_comment") @db.VarChar(500)
  /// Usuario miembro de la Junta/Pastor que emitió la decisión (FK a users.id).
  decidedById        Int?                  @map("decided_by_id")
  /// Fecha y hora de la última decisión de Junta Local (UTC).
  decidedAt          DateTime?             @map("decided_at")
  /// Orden de presentación dentro del plan de trabajo.
  displayOrder       Int                   @default(10) @map("display_order")
  createdAt          DateTime              @default(now()) @map("created_at")
  updatedAt          DateTime              @updatedAt @map("updated_at")
  workPlan           DirectiveWorkPlan     @relation(fields: [denominationId, congregationId, workPlanId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_wpi_work_plan")
  preferredSpace     CongregationSpace?    @relation(fields: [denominationId, congregationId, preferredSpaceId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_wpi_space")
  decidedBy          User?                 @relation("WorkPlanItemDecider", fields: [decidedById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_wpi_decided_by")
  scheduledEvents    ScheduleEvent[]

  @@unique([denominationId, congregationId, id], map: "uq_wpi_den_cong_id")
  @@index([workPlanId, status], map: "ix_wpi_plan_status")
  @@map("work_plan_items")
}

/// Evento definitivo programado por Secretaría en el Cronograma Anual de 12 meses tras la aprobación de la Junta Local.
model ScheduleEvent {
  /// Identificador interno autoincremental.
  id                  Int                     @id @default(autoincrement())
  /// Denominación dueña del registro (FK a denominations.id).
  denominationId      Int                     @map("denomination_id")
  /// Sede propietaria del evento (FK compuesta a congregations.id).
  congregationId      Int                     @map("congregation_id")
  /// Cronograma anual al que pertenece el evento (FK compuesta a annual_schedules.id).
  annualScheduleId    Int                     @map("annual_schedule_id")
  /// Directiva o comité responsable del evento (FK compuesta a directives.id).
  directiveId         Int                     @map("directive_id")
  /// Ítem de plan de trabajo del que proviene; nulo si fue creado directamente por Secretaría de Junta Local.
  workPlanItemId      Int?                    @map("work_plan_item_id")
  /// Identificador de serie cuando el evento pertenece a una recurrencia (mensual, bimensual, etc.).
  seriesGroupId       String?                 @map("series_group_id") @db.VarChar(36)
  /// Título completo visible en calendario y reportes oficiales (sin truncar en BD).
  title               String                  @db.VarChar(150)
  /// Título normalizado (comparableText) para detección rápida anti-duplicidad sin depender de colación.
  normalizedTitle     String                  @map("normalized_title") @db.VarChar(150)
  /// Descripción o agenda operativa del evento; opcional.
  description         String?                 @db.VarChar(1000)
  /// Categoría del evento (culto especial, campaña, taller, retiro, etc.).
  category            ScheduleEventCategory   @default(OTHER)
  /// Alcance operativo del evento: CONGREGATION_WIDE emite advertencia WARNING no bloqueante si se cruza con otra actividad en el mismo horario.
  scope               ScheduleEventScope      @default(CONGREGATION_WIDE)
  /// Fecha calendario inicial (ISO YYYY-MM-DD, hora Colombia).
  startsOn            DateTime                @map("starts_on") @db.Date
  /// Fecha calendario final inclusiva (ISO YYYY-MM-DD); igual a startsOn en eventos de un solo día.
  endsOn              DateTime                @map("ends_on") @db.Date
  /// Indica si ocupa todo el día calendario.
  isAllDay            Boolean                 @default(false) @map("is_all_day")
  /// Minuto de inicio dentro del día (0..1439); nulo cuando isAllDay = true.
  startMinute         Int?                    @map("start_minute")
  /// Minuto de finalización dentro del día (1..1440); nulo cuando isAllDay = true.
  endMinute           Int?                    @map("end_minute")
  /// Espacio físico reservado (FK compuesta a congregation_spaces.id).
  spaceId             Int?                    @map("space_id")
  /// Lugar libre alternativo cuando el evento es externo o no usa catálogo de espacios; opcional.
  externalLocation    String?                 @map("external_location") @db.VarChar(150)
  /// Miembro responsable o coordinador asignado en la sede (FK compuesta a members.id).
  responsibleMemberId Int?                    @map("responsible_member_id")
  /// Referencia opcional a línea presupuestal aprobada (ID lógico hacia budget_lines).
  budgetLineId        Int?                    @map("budget_line_id")
  /// Referencia opcional a sesión de asistencia creada tras el evento (ID lógico hacia attendance_sessions).
  attendanceSessionId Int?                    @map("attendance_session_id")
  /// Estado del evento: TENTATIVE, CONFIRMED, RESCHEDULED, COMPLETED o CANCELLED.
  status              ScheduleEventStatus     @default(CONFIRMED)
  /// Indica si al guardar o reprogramar existían advertencias activas de eventos simultáneos.
  hasWarnings         Boolean                 @default(false) @map("has_warnings")
  /// Confirma que Secretaría revisó y aceptó expresamente las advertencias de simultaneidad.
  warningsAcknowledged Boolean                @default(false) @map("warnings_acknowledged")
  /// Nota operativa breve opcional cuando coexisten actividades a la misma hora (p. ej. salones distintos o coordinación entre comités).
  conflictNote        String?                 @map("conflict_note") @db.VarChar(255)
  /// Clave de unicidad para eventos activos (1 mientras status <> CANCELLED, NULL al cancelar para permitir re-creación).
  activeKey           Boolean?                @default(true) @map("active_key")
  /// Huella determinista anti-duplicidad (hash corto de directiva + normalizedTitle + fecha + inicio) para prevenir doble envío.
  dedupFingerprint    String                  @map("dedup_fingerprint") @db.VarChar(64)
  /// Usuario de Secretaría que creó o reprogramó el evento (FK a users.id).
  createdById         Int?                    @map("created_by_id")
  createdAt           DateTime                @default(now()) @map("created_at")
  updatedAt           DateTime                @updatedAt @map("updated_at")
  congregation        Congregation            @relation(fields: [denominationId, congregationId], references: [denominationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_congregation")
  annualSchedule      AnnualSchedule          @relation(fields: [denominationId, congregationId, annualScheduleId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_schedule")
  directive           Directive               @relation(fields: [denominationId, congregationId, directiveId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_directive")
  workPlanItem        WorkPlanItem?           @relation(fields: [denominationId, congregationId, workPlanItemId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_plan_item")
  space               CongregationSpace?      @relation(fields: [denominationId, congregationId, spaceId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_space")
  responsibleMember   Member?                 @relation(fields: [denominationId, responsibleMemberId], references: [denominationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_responsible")
  createdBy           User?                   @relation("ScheduleEventCreator", fields: [createdById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_se_created_by")
  revisions           ScheduleEventRevision[]

  @@unique([annualScheduleId, dedupFingerprint, activeKey], map: "uq_se_schedule_dedup_active")
  @@unique([denominationId, congregationId, id], map: "uq_se_den_cong_id")
  @@index([congregationId, annualScheduleId, startsOn, endsOn], map: "ix_se_cong_sched_dates")
  @@index([congregationId, directiveId, startsOn], map: "ix_se_cong_dir_date")
  @@index([congregationId, spaceId, startsOn, endsOn], map: "ix_se_cong_space_dates")
  @@index([congregationId, responsibleMemberId, startsOn, endsOn], map: "ix_se_cong_resp_dates")
  @@map("schedule_events")
}

/// Historial inmutable de movimientos y reprogramaciones de un evento en el calendario (drag-and-drop o ajuste de Junta).
model ScheduleEventRevision {
  id                  Int           @id @default(autoincrement())
  denominationId      Int           @map("denomination_id")
  congregationId      Int           @map("congregation_id")
  scheduleEventId     Int           @map("schedule_event_id")
  revisionNumber      Int           @map("revision_number")
  previousStartsOn    DateTime      @map("previous_starts_on") @db.Date
  previousEndsOn      DateTime      @map("previous_ends_on") @db.Date
  previousStartMinute Int?          @map("previous_start_minute")
  previousEndMinute   Int?          @map("previous_end_minute")
  previousSpaceId     Int?          @map("previous_space_id")
  newStartsOn         DateTime      @map("new_starts_on") @db.Date
  newEndsOn           DateTime      @map("new_ends_on") @db.Date
  newStartMinute      Int?          @map("new_start_minute")
  newEndMinute        Int?          @map("new_end_minute")
  newSpaceId          Int?          @map("new_space_id")
  reason              String        @db.VarChar(255)
  changedById         Int?          @map("changed_by_id")
  changedAt           DateTime      @default(now()) @map("changed_at")
  event               ScheduleEvent @relation(fields: [denominationId, congregationId, scheduleEventId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_ser_event")
  changedBy           User?         @relation("ScheduleRevisionAuthor", fields: [changedById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_ser_changed_by")

  @@unique([scheduleEventId, revisionNumber], map: "uq_ser_event_rev")
  @@map("schedule_event_revisions")
}

/// Bitácora formal de decisiones de la Junta Local sobre planes de trabajo e ítems propuestos.
model ScheduleDecisionLog {
  id               Int                @id @default(autoincrement())
  denominationId   Int                @map("denomination_id")
  congregationId   Int                @map("congregation_id")
  workPlanId       Int                @map("work_plan_id")
  workPlanItemId   Int?               @map("work_plan_item_id")
  decision         String             @db.VarChar(40)
  actaReference    String?            @map("acta_reference") @db.VarChar(120)
  comment          String?            @db.VarChar(500)
  decidedById      Int?               @map("decided_by_id")
  decidedAt        DateTime           @default(now()) @map("decided_at")
  workPlan         DirectiveWorkPlan  @relation(fields: [denominationId, congregationId, workPlanId], references: [denominationId, congregationId, id], onDelete: Restrict, onUpdate: Restrict, map: "fk_sdl_work_plan")
  decidedBy        User?              @relation("ScheduleDecisionAuthor", fields: [decidedById], references: [id], onDelete: Restrict, onUpdate: Restrict, map: "fk_sdl_decided_by")

  @@index([workPlanId, decidedAt], map: "ix_sdl_plan_date")
  @@map("schedule_decision_logs")
}
```

### 4.4 Reglas `CHECK` propuestas para [`backend/prisma/sql/constraints.sql`](../backend/prisma/sql/constraints.sql)

```sql
ALTER TABLE `annual_schedules`
  ADD CONSTRAINT `chk_as_year` CHECK (`year` BETWEEN 2000 AND 2200);

ALTER TABLE `work_plan_items`
  ADD CONSTRAINT `chk_wpi_dates` CHECK (`proposed_ends_on` >= `proposed_starts_on`),
  ADD CONSTRAINT `chk_wpi_time_window` CHECK (
    (`is_all_day` = 1 AND `start_minute` IS NULL AND `end_minute` IS NULL)
    OR (
      `is_all_day` = 0
      AND `start_minute` BETWEEN 0 AND 1439
      AND `end_minute` BETWEEN 1 AND 1440
      AND (`proposed_ends_on` > `proposed_starts_on` OR `end_minute` > `start_minute`)
    )
  );

ALTER TABLE `schedule_events`
  ADD CONSTRAINT `chk_se_dates` CHECK (`ends_on` >= `starts_on`),
  ADD CONSTRAINT `chk_se_active` CHECK (
    (`status` <> 'CANCELLED' AND `active_key` = 1) OR (`status` = 'CANCELLED' AND `active_key` IS NULL)
  ),
  ADD CONSTRAINT `chk_se_time_window` CHECK (
    (`is_all_day` = 1 AND `start_minute` IS NULL AND `end_minute` IS NULL)
    OR (
      `is_all_day` = 0
      AND `start_minute` BETWEEN 0 AND 1439
      AND `end_minute` BETWEEN 1 AND 1440
      AND (`ends_on` > `starts_on` OR `end_minute` > `start_minute`)
    )
  ),
  ADD CONSTRAINT `chk_se_warnings_ack` CHECK (
    `has_warnings` = 0 OR `warnings_acknowledged` = 1
  );
```

*(Observa cómo `chk_se_time_window` incluso valida que un evento multi-día con horario parcial —p. ej. Campamento del viernes 18:00 al domingo 14:00— nunca sea rechazado por tener `endMinute < startMinute` cuando `ends_on > starts_on`, mientras que en un mismo día sí exige `endMinute > startMinute`.)*

---

## 5. Motor Anti-Colisión, Anti-Duplicidad y Prevención de Truncamiento

Uno de los requisitos explícitos es **evitar duplicidad y evitar truncamiento de actividades** tanto al guardar en base de datos como al renderizar el calendario de 12 meses.

### 5.1 Lógica exacta de detección de solapamiento (Dominio puro)

Dado un evento candidato $A$ y un evento existente activo $B$ (`status <> 'CANCELLED'`) dentro de la misma sede (`congregationId`) y cronograma (`annualScheduleId`):

1. **Cruce de fechas:** $A.\text{startsOn} \le B.\text{endsOn} \land A.\text{endsOn} \ge B.\text{startsOn}$.
2. **Cruce de franja horaria dentro de la intersección de días:**
   - Si $A.\text{isAllDay}$ o $B.\text{isAllDay}$ o $A.\text{startsOn} \neq B.\text{startsOn}$ (eventos multi-día solapados): **existe intersección horaria**.
   - Si ambos son del mismo día con horario parcial: $(A.\text{startMinute} < B.\text{endMinute}) \land (A.\text{endMinute} > B.\text{startMinute})$.

### 5.2 Reglas jerárquicas de conflicto (`ConflictRule` — Duplicidad bloqueante y simultaneidad con advertencia)

| Código de Regla | Condición exacta | Severidad | Comportamiento |
| --- | --- | --- | --- |
| **`DUPLICATE_EVENT`** | Misma directiva + mismo `normalizedTitle` + solapamiento de fecha y horario (y a nivel BD llave única `(annualScheduleId, dedupFingerprint, activeKey)`). | **`BLOCKING`** | **Único bloqueo estricto** (`HTTP 409 DUPLICATE_EVENT`): ni siquiera confirmando advertencias se permite duplicar el mismo evento exacto. |
| **`SPACE_CONFLICT`** | Distinto evento + mismo `spaceId` marcado `isExclusive = true` + solapamiento fecha/horario. | **`WARNING`** *(no bloqueante)* | Advierte qué actividad ya ocupa ese espacio en esa franja; Secretaría puede reasignar espacio o confirmar (`acknowledgeWarnings: true`) si compartirán franja. |
| **`EXCLUSIVE_CONGREGATION_CONFLICT`** | Al menos uno de los dos eventos tiene `scope = CONGREGATION_WIDE` + solapamiento fecha/horario con otro evento distinto. | **`WARNING`** *(no bloqueante)* | Advierte en vivo al crear/arrastrar que existe una actividad general de toda la congregación en esa franja; permite programar en paralelo tras confirmar (`acknowledgeWarnings: true` y `conflictNote` opcional). |
| **`RESPONSIBLE_CONFLICT`** | Mismo `responsibleMemberId` + solapamiento fecha/horario entre dos eventos activos. | **`WARNING`** *(no bloqueante)* | Previene sobrecargar involuntariamente a un mismo líder/pastor en dos eventos simultáneos sin impedir el registro si cuenta con apoyo. |
| **`DIRECTIVE_OVERLAP`** | Misma directiva con 2 actividades distintas el mismo día/horario (`scope = DIRECTIVE_ONLY`). | **`WARNING`** *(no bloqueante)* | Advierte a Secretaría posible auto-competencia interna del mismo comité; permite continuar confirmando la advertencia. |
| **`CROSS_DIRECTIVE_CONCURRENCY`** | Distinta directiva + distinto evento + solapamiento fecha/horario (incluso en espacios distintos o externos). | **`WARNING`** *(no bloqueante)* | Visibiliza ante Secretaría qué otra directiva tiene actividad a la misma hora para decidir conscientemente y permitir coexistencia sin bloqueo con `acknowledgeWarnings: true`. |

### 5.3 Prevención de condiciones de carrera (TOCTOU)

Siguiendo el mismo patrón de bloqueo pesimista ya implementado en este repositorio para cierres de periodo y balances iniciales, toda mutación sobre eventos (`CreateScheduleEventUseCase`, `RescheduleScheduleEventUseCase`, `ScheduleFromWorkPlanItemUseCase`, `BulkApproveAndScheduleUseCase`) ejecuta dentro de `TransactionRunner`:

1. Bloquea la fila cabecera de `annual_schedules` con `SELECT id, status FROM annual_schedules WHERE id = ? AND congregation_id = ? FOR UPDATE`.
2. Si existe, verifica que el cronograma no esté `CLOSED`.
3. Ejecuta las consultas de detección de conflictos contra `schedule_events` dentro de esa misma transacción antes de hacer `INSERT` o `UPDATE`.
4. Si Secretaría usó doble clic o concurrieron dos peticiones idénticas, la llave `uq_se_schedule_dedup_active` en MariaDB garantiza atomicidad a nivel motor SQL.

### 5.4 Prevención de **truncamiento** de actividades (UI, Datos y Exportación PDF)

En calendarios tipo Excel o cuadrículas simples, cuando un día tiene 4 actividades o un evento dura 3 días (p. ej. *Campamento Juvenil Viernes–Domingo*) o un título es largo, las celdas recortan texto y ocultan actividades ("truncamiento silencioso"). Este diseño elimina el truncamiento en las tres capas:

1. **Capa de datos:** `title` (`150` chars) y `description` (`1000` chars) viajan íntegros; los eventos multi-día **nunca** se duplican como filas separadas en BD sino que se expanden lógicamente en intervalos semanales al proyectar vistas.
2. **Capa Frontend (Calendario Angular estilo Google Calendar):**
   - **Vista Año (12 meses):** Cada día muestra punto de estado/intensidad + conteo exacto y barra continua; al pasar el cursor (`[appCustomTooltip]` accesible) o hacer clic, abre el panel lateral/popover **sin límite ni recorte** con la lista completa del día. En los minimeses se muestran indicadores por directiva (`--cal-tone-*`) más contador `+N` cuando hay más eventos.
   - **Vista Mes:** Implementa un **algoritmo determinista de carriles (lane packing)** idéntico al de Google Calendar:
     - Cada fila semanal (`grid-template-columns: repeat(7, minmax(0, 1fr))`) calcula carriles horizontales por semana para eventos multi-día continuos (`grid-column: startCol / span length`), de modo que un retiro de 3 días dibuja una barra continua de viernes a domingo sin partir ni truncar su sentido visual.
     - Cada celda fija un máximo visual configurable de píldoras/carriles (p. ej. `3` o `4` líneas) seguido siempre de un botón explícito **`+N más`** (`+2 actividades más`) que abre un popover/drawer con el listado completo, horario y acciones — garantizando **cero eventos ocultos**.
     - El título visible se muestra en hasta `2` líneas completas en Mes/Semana/Día (`line-clamp` controlado solo en chip compacto + título íntegro en `[appCustomTooltip]` y en panel de detalle/Agenda).
   - **Vista Semana / Día:** Posicionamiento proporcional por minuto (`top = startMinute / 1440 * 100%`, `height = max(minSlotHeight, duration / 1440 * 100%)`) con **reparto en columnas paralelas para eventos simultáneos** (algoritmo *sweep-line* de grafos de intervalos) para que dos eventos a la misma hora queden lado a lado (`50% / 50%`) y nunca se tapen uno encima del otro.
   - **Vista Agenda / Lista Anual:** Tabla/listado cronológico con título completo sin recorte, directiva, lugar, estado de Junta, responsable y presupuesto vinculado.
3. **Capa de Reporte PDF ([ReportIssuer](../backend/src/common/reports/report-issuer.ts) + [PdfkitReportRenderer](../backend/src/infrastructure/pdf/pdfkit-report.renderer.ts)):**
   - `PdfkitReportRenderer` ya calcula alturas dinámicas por fila y pagina automáticamente tablas largas manteniendo las firmas juntas (`keeps the signatures together on one page`). Cada actividad impresa en el PDF oficial del cronograma anual (`landscape`) imprime fecha, franja horaria, directiva, título completo multilínea, espacio y responsable sin recortes de celda.

---

## 6. Arquitectura Backend (`backend/src/modules/planning/`)

### 6.1 Estructura modular (Hexagonal / Puertos y Adaptadores)

Siguiendo la convención exacta de `budgets`, `tithe-settlements`, `governance` y `cash-book`:

```text
backend/src/modules/planning/
├── domain/
│   ├── planning.models.ts              # Tipos puros de dominio (ScheduleEvent, WorkPlan, ConflictReport)
│   ├── time-window.ts                  # Value objects/helpers puros de fecha y minutos en America/Bogota
│   ├── schedule-state.policy.ts        # State Policy: transiciones permitidas en Schedule / WorkPlan / Item / Event
│   ├── calendar-layout.projector.ts    # Proyector de eventos multi-día y cálculo de conflictos puros
│   └── conflict-rules/
│       ├── conflict-rule.interface.ts  # Interfaz Strategy/Chain: ConflictRule
│       ├── duplicate-event.rule.ts
│       ├── space-conflict.rule.ts
│       ├── exclusive-congregation.rule.ts
│       ├── responsible-conflict.rule.ts
│       ├── directive-overlap.rule.ts
│       ├── cross-directive-concurrency.rule.ts
│       └── conflict-evaluator.ts       # Composite/Pipeline que evalúa todas las reglas
├── application/
│   ├── ports/
│   │   ├── planning.repository.port.ts # PLAN_READER & PLAN_WRITER (tokens Symbol)
│   │   ├── governance-lookup.port.ts   # Lectura desacoplada de directivas/vigencias válidas
│   │   └── budget-lookup.port.ts       # Lectura opcional desacoplada de líneas de presupuesto por comité
│   ├── use-cases/
│   │   ├── get-annual-calendar.use-case.ts
│   │   ├── check-event-conflicts.use-case.ts
│   │   ├── manage-spaces.use-cases.ts
│   │   ├── manage-work-plans.use-cases.ts     # Carga por Secretaría (individual, batch, import CSV/Excel), edición y radicación a Junta
│   │   ├── review-work-plan.use-cases.ts     # Decisión unitaria o batch de Junta Local + acta
│   │   ├── manage-schedule-events.use-cases.ts# Crear, editar, reprogramar (drag), serie, cancelar
│   │   ├── copy-annual-schedule.use-case.ts   # Copiar cronograma base de año anterior
│   │   └── manage-annual-schedule-status.use-case.ts # DRAFT -> IN_REVIEW -> APPROVED -> PUBLISHED -> CLOSED
│   └── export/
│       ├── planning-export.strategy.ts        # Interfaz Strategy para exportadores
│       ├── planning-pdf.exporter.ts           # PDF anual consolidado, por directiva y mensual vía ReportIssuer
│       ├── planning-csv.exporter.ts           # CSV UTF-8 vía toCsvDocument
│       └── planning-ics.exporter.ts           # RFC 5545 (.ics) para importar en Google Calendar/Outlook
├── infrastructure/
│   ├── prisma-planning.repository.ts          # TenantScopedRepository + consultas optimizadas sin N+1
│   ├── prisma-governance-lookup.adapter.ts    # Adaptador ACL hacia directives/directive_terms/members
│   └── prisma-budget-lookup.adapter.ts        # Adaptador ACL opcional de solo lectura hacia budget_lines
├── presentation/
│   ├── planning.controller.ts                 # Endpoints HTTP agrupados + rutas estáticas antes de :id
│   └── planning.dto.ts                        # class-validator + Swagger @ApiProperty
├── testing/
│   └── in-memory-planning.doubles.ts          # Dobles en memoria puros para tests rápidos sin BD
└── planning.module.ts
```

### 6.2 Aplicación explícita de SOLID, Clean Code y Patrones de Diseño

| Principio / Patrón | Aplicación concreta en `planning` | Beneficio directo (Mantenibilidad / Bajo Acoplamiento) |
| --- | --- | --- |
| **SRP (Single Responsibility)** | Separación estricta entre `ManageWorkPlansUseCases` (carga y radicación por Secretaría), `ReviewWorkPlanUseCases` (decisión Junta Local), `ManageScheduleEventsUseCases` (programación de Secretaría), `ConflictEvaluator` (reglas anti-duplicidad/simultaneidad) y `PlanningPdfExporter` (impresión). | Ninguna clase mezcla reglas de Junta Local con renderizado PDF o queries SQL; funciones cortas con retorno temprano. |
| **OCP (Open/Closed Principle)** | El motor anti-colisión recibe `readonly ConflictRule[]`; agregar una regla futura (p. ej. "no programar los domingos en la mañana" o "festivo nacional") solo añade una nueva clase implementando `ConflictRule` sin tocar los casos de uso. Lo mismo con `PlanningExportStrategy` (`PDF`, `CSV`, `ICS`). | Cero condicionales gigantes `if/else` al incorporar nuevas validaciones pastorales o formatos de salida. |
| **LSP (Liskov Substitution)** | Todas las `ConflictRule` devuelven el contrato homogéneo `ConflictFinding[]` y todos los `InMemoryPlanningDoubles` respetan exactamente los invariantes transaccionales y de multi-tenancy de `PrismaPlanningRepository`. | Las pruebas unitarias ejercitan la lógica real de dominio en milisegundos con fidelidad absoluta. |
| **ISP (Interface Segregation)** | Se segregan `PlanningReader` (lecturas de calendario/cola de revisión), `PlanningWriter` (escrituras con `Transaction`), `GovernanceLookupPort` y `BudgetLookupPort` en interfaces pequeñas y específicas. | Quien solo consulta o exporta (`GetAnnualCalendarUseCase`, `PlanningPdfExporter`) no depende de métodos de escritura ni bloqueo transaccional. |
| **DIP (Dependency Inversion)** | Los casos de uso en `application/` dependen exclusivamente de puertos abstractos (`PLANNING_READER`, `PLANNING_WRITER`, `GOVERNANCE_LOOKUP`, `TRANSACTION_RUNNER`, `AUDIT_RECORDER`, `CLOCK`); `infrastructure/` implementa esos símbolos sobre Prisma. | La lógica de negocio no importa `@prisma/client` directamente y puede evolucionar de forma aislada. |
| **Chain / Composite Specification** | `ConflictEvaluator` ejecuta una cadena ordenada de especificaciones `ConflictRule` (`DuplicateEventRule`, `SpaceConflictRule`, `ExclusiveCongregationRule`, `ResponsibleConflictRule`, `DirectiveOverlapRule`, `CrossDirectiveConcurrencyRule`). | Mismo motor usado tanto en *dry-run* en vivo desde el modal de calendario como dentro de la transacción en servidor. |
| **Anti-Corruption Layer (ACL)** | `PrismaGovernanceLookupAdapter` y `PrismaBudgetLookupAdapter` traducen entidades externas de `governance`, `membership` y `budgets` a tipos propios de `planning` (`DirectiveRef`, `MemberRef`, `BudgetLineRef`). | Evita dependencias circulares entre módulos NestJS y aísla a `planning` ante refactors en `budgets` o `governance`. |
| **Builder + Factory para series recurrentes** | `EventSeriesBuilder` genera ocurrencias mensuales, bimestrales o trimestrales (p. ej. "Primer sábado de cada mes" o "Cada 15 del mes") aplicando las mismas reglas `ConflictRule` a toda la serie antes de insertar en lote. | Facilita programar reuniones periódicas de comités en segundos sin duplicación ni errores manuales. |
| **State Policy** | `schedule-state.policy.ts` centraliza en tablas declarativas (`Map` / `Record`) qué transiciones de `AnnualScheduleStatus`, `WorkPlanStatus` y `WorkPlanItemStatus` son válidas y con qué motivo de error. | Elimina reglas dispersas en controladores y diálogos. |

```mermaid
classDiagram
  class ManageScheduleEventsUseCases {
    +create(tenant, command, ip)
    +reschedule(tenant, id, command, ip)
    -evaluator: ConflictEvaluator
    -writer: PlanningWriter
  }
  class ConflictEvaluator {
    +evaluate(candidate, existingEvents) ConflictReport
    -rules: ConflictRule[]
  }
  class ConflictRule {
    <<interface>>
    +code: ConflictCode
    +evaluate(candidate, existing) ConflictFinding[]
  }
  class DuplicateEventRule
  class SpaceConflictRule
  class ExclusiveCongregationRule
  class ResponsibleConflictRule
  class DirectiveOverlapRule
  class CrossDirectiveConcurrencyRule
  class PlanningReader {
    <<interface>>
  }
  class PlanningWriter {
    <<interface>>
  }
  class PrismaPlanningRepository

  ManageScheduleEventsUseCases --> ConflictEvaluator
  ManageScheduleEventsUseCases --> PlanningWriter
  ConflictEvaluator o-- ConflictRule
  ConflictRule <|.. DuplicateEventRule
  ConflictRule <|.. SpaceConflictRule
  ConflictRule <|.. ExclusiveCongregationRule
  ConflictRule <|.. ResponsibleConflictRule
  ConflictRule <|.. DirectiveOverlapRule
  ConflictRule <|.. CrossDirectiveConcurrencyRule
  PlanningReader <|.. PrismaPlanningRepository
  PlanningWriter <|.. PrismaPlanningRepository
```

### 6.3 Seguridad, Rendimiento, Auditoría y Observabilidad

- **Auditoría sin datos personales (PII):** Toda llamada a [buildAuditChanges](../backend/src/common/audit/audit-changes.ts) y [sensitive-data-redactor.ts](../backend/src/common/logging/sensitive-data-redactor.ts) debe evitar claves bloqueadas por `isSensitiveKey` (`notes`, `name`, `document`, `email`, `phone`, `address`). **Nunca** se deben enviar a auditoría las claves `notes`, `presenterLabel`, `conflictNote`, `reviewSummary` ni nombres de miembros o responsables. Se auditan únicamente claves seguras: `year`, `directiveId`, `workPlanId`, `workPlanItemId`, `eventId`, `status`, `startsOn`, `endsOn`, `startMinute`, `endMinute`, `spaceId`, `decision`, `hasComment`, `receivedChannel`, `hasWarnings`, `warningsAcknowledged`.
- **Logging:** Uso obligatorio de `SmartLogger` (`common/logging/smart-logger.service.ts`), cero `console.log`.
- **Anti N+1 en calendario de 12 meses:** `GET /api/planning/overview` ejecuta como máximo `3` consultas indexadas paralelas (`Promise.all`): (1) `annualSchedule` + `congregationSpaces`, (2) `directiveWorkPlans` con conteos agregados (`groupBy` / `select` específico sin cargar descripciones largas si no se piden) y (3) `scheduleEvents` del rango `[year-01-01 .. year-12-31]` con `select` plano proyectado con nombres de directiva, espacio y responsable mediante `JOIN` único en Prisma. No se lanzan queries por mes ni por evento.
- **Integración opcional con Asistente IA (`ai-assistant`):** Al igual que existen herramientas de solo lectura en [ai-tool-catalog.ts](../backend/src/modules/ai-assistant/application/tools/ai-tool-catalog.ts), en una iteración posterior se puede exponer una tool `GetAnnualScheduleSummaryTool` para responder preguntas pastorales/secretariales del estilo *"¿Qué actividades tienen los jóvenes aprobadas en agosto?"* o *"¿Qué sábados de octubre están libres en el Templo?"* respetando RBAC del usuario activo.

---

## 7. Contrato de API REST (`/api/planning/...`)

Todas las rutas llevan `@ApiTenantScope()` y exigen alcance de congregación (`requireCongregationScope`), registrando **todas las rutas estáticas antes que cualquier ruta con `:id`**.

| Método y Ruta | Permiso | Descripción |
| --- | --- | --- |
| **Cronograma anual y calendario consolidado** | | |
| `GET /api/planning/overview?year=2026` | `planning.read` | Retorna cabecera del cronograma anual, años disponibles, espacios físicos, resumen de estado de planes por directiva (borrador/enviado/revisado), KPIs del año y lista completa de eventos del año (proyección liviana para renderizar las 5 vistas instantáneamente sin re-consultas por mes). |
| `GET /api/planning/events?year=2026&from=...&to=...&directiveId=...&status=...` | `planning.read` | Consulta filtrada por rango, directiva, espacio, categoría o estado. |
| `POST /api/planning/events/check-conflicts` | `planning.read` / `planning.manage` | **Simulación (*dry-run*) sin persistir:** evalúa duplicidad (`BLOCKING`) y simultaneidades (`WARNING`) para un evento candidato o serie y devuelve hallazgos detallados + huecos alternativos cercanos. |
| `GET /api/planning/events/annual.pdf?year=2026&directiveId=...` | `planning.read` | Descarga PDF oficial del Cronograma Anual consolidado (o filtrado por directiva) con membrete congregacional y firmas reales (`ReportIssuer` + `ReportSignatoriesReader`). |
| `GET /api/planning/events/monthly.pdf?year=2026&month=7` | `planning.read` | Descarga PDF del calendario mensual detallado listo para cartelera o Junta Local. |
| `GET /api/planning/events/schedule.csv?year=2026` | `planning.read` | Exporta tabla cronológica CSV UTF-8 con separador compatible con Excel. |
| `GET /api/planning/events/calendar.ics?year=2026&directiveId=...` | `planning.read` | Exporta archivo iCalendar RFC 5545 (`.ics`) para importar en Google Calendar / Outlook / Apple Calendar. |
| `GET /api/planning/events/:id` | `planning.read` | Detalle completo de un evento con historial de reprogramaciones (`revisions`), ítem de plan origen y referencia presupuestal/asistencia. |
| `POST /api/planning/events` | `planning.manage` | Crea evento en calendario (individual o serie recurrente) con validación transaccional anti-colisión. |
| `PUT /api/planning/events/:id` | `planning.manage` | Actualiza datos del evento (título, descripción, espacio, responsable, vínculo presupuestal). |
| `PATCH /api/planning/events/:id/move` | `planning.manage` | Reprograma fecha/hora/espacio (usado por *drag & drop* o edición rápida) exigiendo motivo y generando fila en `ScheduleEventRevision`. |
| `POST /api/planning/events/:id/cancel` | `planning.manage` | Cancela el evento con motivo (libera `activeKey = NULL` y la franja horaria/espacio). |
| `PATCH /api/planning/schedules/:year/status` | `planning.approve` / `planning.manage` | Transiciona estado del cronograma anual (`DRAFT` → `IN_REVIEW` → `APPROVED` → `PUBLISHED` → `CLOSED`), guardando referencia de acta al aprobar. |
| `POST /api/planning/schedules/copy` | `planning.manage` | Copia estructura de eventos base de un año anterior al año objetivo como `TENTATIVE`, omitiendo duplicados y marcando los que requieran ajuste de fecha. |
| **Planes de trabajo (cargados por Secretaría) y Revisión de Junta Local** | | |
| `GET /api/planning/work-plans?year=2026` | `planning.read` | Lista todos los planes de trabajo por directiva del año (estado, recepción, cantidad de ítems propuestos/aprobados/rechazados/agendados). |
| `GET /api/planning/work-plans/review-queue?year=2026` | `planning.approve` / `planning.manage` | **Bandeja de Junta Local:** agrupa los planes `PENDING_REVIEW` / `UNDER_REVIEW` con advertencias precalculadas de simultaneidad entre directivas. |
| `GET /api/planning/work-plans/import-template.csv` | `planning.manage` | Descarga plantilla CSV oficial con columnas estándar para que Secretaría importe actividades entregadas por una directiva sin digitarlas una a una. |
| `POST /api/planning/work-plans` | `planning.manage` | Secretaría crea o abre el plan de trabajo recibido de una directiva (`receivedOn`, `receivedChannel`, `presenterLabel`, `objective`). |
| `GET /api/planning/work-plans/:id` | `planning.read` | Detalle del plan de una directiva con metadatos de recepción, todos sus ítems, decisiones previas de Junta y eventos generados. |
| `POST /api/planning/work-plans/:id/items` | `planning.manage` | Secretaría agrega un ítem al plan de trabajo (en borrador o `CHANGES_REQUESTED`). |
| `POST /api/planning/work-plans/:id/items/batch` | `planning.manage` | Captura rápida en lote de múltiples actividades dentro de una misma transacción (ideal para transcribir planes entregados en papel o PDF). |
| `POST /api/planning/work-plans/:id/items/import` | `planning.manage` | Importación desde plantilla CSV/Excel enviada por la directiva; valida columnas, omite duplicados exactos y retorna conteo exacto (`createdCount`, `skippedCount`). |
| `PUT /api/planning/work-plans/:id/items/:itemId` | `planning.manage` | Edita un ítem en estado `PROPOSED` o `ADJUSTMENT_REQUESTED`. |
| `DELETE /api/planning/work-plans/:id/items/:itemId` | `planning.manage` | Elimina un ítem aún no aprobado ni agendado. |
| `POST /api/planning/work-plans/:id/submit` | `planning.manage` | Secretaría radica el plan completo ya cargado (`PENDING_REVIEW`) para revisión de Junta Local. |
| `POST /api/planning/work-plans/:id/decisions` | `planning.approve` | Emite decisiones unitarias o en lote sobre ítems del plan (`APPROVED`, `ADJUSTMENT_REQUESTED`, `REJECTED`) con `actaReference`; con `scheduleImmediately: true` y `acknowledgeWarnings: true` agenda incluso eventos simultáneos y solo omite/reporta si existe `DUPLICATE_EVENT`. |
| `POST /api/planning/work-plans/items/:itemId/schedule` | `planning.manage` | Secretaría agenda formalmente un ítem `APPROVED` en el calendario de 12 meses (ajustando fecha/espacio o confirmando advertencias de simultaneidad). |
| **Espacios físicos de la sede** | | |
| `GET /api/planning/spaces` | `planning.read` | Lista los espacios configurados de la sede (con sembrado automático sugerido inicial de *Templo Principal* si la sede aún no tiene ninguno). |
| `POST /api/planning/spaces` / `PUT /api/planning/spaces/:id` | `planning.manage` | Crea o edita espacios físicos de la sede. |

### Códigos de error de dominio esperados
- `409 DUPLICATE_EVENT`: Ya existe un evento activo idéntico para esa directiva en la fecha/horario indicados (**único bloqueo estricto de solapamiento**).
- `409 WARNING_CONFIRMATION_REQUIRED`: Existen advertencias activas de simultaneidad (`SPACE_CONFLICT`, `EXCLUSIVE_CONGREGATION_CONFLICT`, `RESPONSIBLE_CONFLICT`, `DIRECTIVE_OVERLAP`, `CROSS_DIRECTIVE_CONCURRENCY`) y el cliente no envió `acknowledgeWarnings: true`. Devuelve `warnings: ConflictFinding[]` para mostrarlo en UI; al reenviar con `acknowledgeWarnings: true` (y `conflictNote` opcional), responde `200`/`201` guardando `hasWarnings = true` y devolviendo las advertencias confirmadas.
- `409 SCHEDULE_CLOSED`: El cronograma anual está `CLOSED` (solo lectura).
- `409 INVALID_PLAN_TRANSITION`: Intento de editar un ítem ya aprobado o decidir sobre un plan que no está en `PENDING_REVIEW` / `UNDER_REVIEW`.
- `422 INVALID_TIME_WINDOW`: `endsOn < startsOn` o `endMinute <= startMinute` en el mismo día.
- `422 INVALID_IMPORT_FILE`: Archivo CSV/Excel vacío, sin columnas requeridas o con fechas/horas inválidas.

---

## 8. Diseño de Frontend Angular 22 (Calendario de 12 Meses estilo Google Calendar / Gmail)

### 8.1 Principios visuales e integración nativa en `iglesia238`

El módulo vivirá en **`/planning`** (`frontend/src/app/features/planning/`) integrado en la navegación principal junto a *Directivas y comités*:

- **100 % Angular 22 puro (`ChangeDetectionStrategy.OnPush`, Zoneless, Signals, `rxResource`)** sin librerías externas pesadas ni colores hardcodeados en CSS.
- **Paleta semántica de directivas con design tokens:** En [frontend/src/assets/scss/_theme.scss](../frontend/src/assets/scss/_theme.scss) y [_tokens.scss](../frontend/src/assets/scss/_tokens.scss) se definen 8 tonos institucionales (`--cal-tone-0` a `--cal-tone-7`, ej. azul primario, índigo, esmeralda, ámbar, cian, coral, púrpura, pizarra) con pares `--bg / --fg / --border` accesibles para contraste WCAG AA, asignados determinísticamente por directiva/comité.
- **Controles propios obligatorios:** Uso estricto de `<app-searchable-select>` para filtros de año, directiva, espacio y formularios, y `[appCustomTooltip]` en todo botón de icono, miniceldas de los 12 meses y títulos completos (validado por `node scripts/check-native-title.js`). *(Nota: `<app-text-suggestion>` y `<app-character-counter>` referenciados en directrices globales no existen actualmente en `iglesia238/frontend/src/app/shared/ui/`; si se desean en descripciones del modal, se incorporan o se omite esa dependencia inexistente hasta crearlos).*

### 8.2 Layout principal tipo Google Calendar / Gmail

```text
+---------------------------------------------------------------------------------------------------+
| INICIO / GOBIERNO / CRONOGRAMA ANUAL 2026   [Estado: En consolidación]   [Espacios] [+ Nueva act.]|
+---------------------------------------------------------------------------------------------------+
| [Tab: Calendario (12 meses)]   [Tab: Planes de trabajo (3 pendientes)]   [Tab: Revisión Junta (2)] |
+---------------------------------------------------------------------------------------------------+
| BARRA DE CONTROL:  [<] [Hoy] [>]  2026 · Vista 12 meses      [ Año | Mes | Semana | Día | Agenda ]|
|                    [Filtro: Espacio] [Buscar actividad...]             [DESCARGAR: PDF | CSV | ICS]|
+---------------------------+-----------------------------------------------------------------------+
| SIDEBAR IZQUIERDO (260px) | ÁREA PRINCIPAL DE CALENDARIO                                          |
|                           |                                                                       |
| [+ Cargar / Programar]    |  (En vista AÑO: Grilla responsive 4x3 = 12 meses completos en pantalla) |
|                           |  +----------------+ +----------------+ +----------------+ +-----------+ |
| MINI-SELECTOR DE AÑO/MES  |  |     Enero      | |    Febrero     | |     Marzo      | |   Abril   | |
| < 2026 >                  |  | L M X J V S D  | | L M X J V S D  | | L M X J V S D  | | ...       | |
|                           |  |     1 [2] 3 4  | |           1 2  | |     1 2  3  4  | |           | |
| ------------------------- |  |  5  6  7  8 9  | | 3 4 [5][6] 7 8  | |  5 [6] 7  8 9  | |           | |
| DIRECTIVAS / CAPAS        |  | 12 13 14 15..  | | ...            | | ...            | |           | |
| [x] Junta Local      (4)  |  | • 12 oct · ... | | • 3 eventos    | | • 5 eventos    | |           | |
| [x] Damas Dorcas     (8)  |  +----------------+ +----------------+ +----------------+ +-----------+ |
| [x] Jóvenes         (11)  |  (Mayo..Agosto / Septiembre..Diciembre completando los 12 meses)       |
| [x] Caballeros       (5)  |                                                                       |
| [x] Esc. Dominical   (9)  |  --- PANEL LATERAL DERECHO DESLIZABLE AL HACER CLIC EN UN DÍA ---     |
| [x] Evangelismo      (6)  |  "Sábado 14 de Marzo 2026 (3 actividades)"                            |
| [x] Misiones         (4)  |  1. 09:00-12:00 [Jóvenes] Taller liderazgo · Salón Jóvenes [Aprobada]|
|                           |  2. 15:00-17:30 [Dorcas] Culto Misionero · Templo Principal [Aprobada]|
| [ ] Ver propuestas aún    |  3. 18:00-20:00 [Evangelismo] Campaña barrio · Externo [Confirmada]  |
|     pendientes de Junta   |  [+ Programar actividad en este día]                                  |
+---------------------------+-----------------------------------------------------------------------+
```

### 8.3 Comportamiento de las 5 vistas estilo Gmail / Google Calendar

1. **Vista Año (12 meses — vista insignia del cronograma congregacional):**
   - Muestra los **12 meses simultáneos** en grilla `4x3` (escritorio), `3x4` (tablet) y `1x12` (móvil).
   - Cada celda de día renderiza:
     - Resaltado de eventos confirmados con micro-indicadores de color por directiva (hasta 3 puntos visibles + marca de densidad cuando supera 3), insignia de advertencia cuando existan eventos simultáneos en el mismo horario, y sombreado suave continuo para eventos multi-día.
     - Al hacer *hover*, un `[appCustomTooltip]` resume cantidad y horarios sin recortar; al hacer **clic en un día**, abre el **Panel de Detalle Diario** con todas las actividades completas y botón directo **`+ Programar en este día`**.
     - Al hacer **clic en el nombre de un mes**, salta instantáneamente a la **Vista Mes** de ese mes.
     - Doble clic o selección de rango de días abre el diálogo rápido prellenando `startsOn` y `endsOn`.
2. **Vista Mes:**
   - Cuadrícula `7x5` / `7x6` con cálculo automático de carriles para barras continuas multi-día, chips con horario + directiva + título legible, indicador rojo/ámbar si hay conflicto, y botón **`+N más`** al final de cualquier día con alta carga para desplegar todas las actividades sin truncar ninguna.
   - **Drag & Drop intuitivo para Secretaría:** Arrastrar un evento a otro día dispara automáticamente `check-conflicts` en vivo; **únicamente `DUPLICATE_EVENT` bloquea y devuelve la tarjeta a su posición original**. Ante cualquier evento simultáneo (`WARNING`: cruce con otra directiva, espacio, responsable o actividad general), permite completar el movimiento mostrando un popover/diálogo no bloqueante con los eventos coincidentes para confirmar (`acknowledgeWarnings: true`), agregar `conflictNote` opcional y registrar el motivo breve de reprogramación en `ScheduleEventRevision`. Incluye alternativa por teclado (`Reprogramar` desde menú/detalle) para 100 % accesibilidad.
3. **Vista Semana:**
   - Grilla horaria de `05:00` a `22:00` + franja superior de eventos `Todo el día`.
   - Eventos simultáneos se reparten en subcolumnas paralelas mediante cálculo *sweep-line*, permitiendo arrastrar verticalmente por bloques de 30 minutos o ajustar duración.
4. **Vista Día:**
   - Detalle horario completo de un día, ideal para días de convención, aniversario o domingo con múltiples servicios y reuniones de comités.
5. **Vista Agenda (Tabla cronológica anual):**
   - Lista continua agrupada por mes con filtros por directiva, espacio, estado y búsqueda textual sin tildes (`comparableText`); ideal para leer, revisar antes de imprimir el PDF anual y cruzar con el presupuesto del comité.

### 8.4 Flujo de Carga de Planes (Secretaría) y Bandeja de Revisión de Junta Local

- **Pestaña `Planes de trabajo` (operada 100 % por Secretaría, sin cuentas de directivas):**
  - Selector de directiva (`<app-searchable-select>`), bloque de **Recepción externa** (`receivedOn`, `receivedChannel`: físico, Word/PDF, Excel, WhatsApp, correo o en reunión, y `presenterLabel` opcional) e indicador de estado (`En carga` → `Radicado para Junta` → `Ajustes solicitados` → `Revisado`).
  - **Tres modos ágiles de captura para Secretaría:**
    1. *Formulario individual* (para ítems puntuales o ajustes solicitados por Junta).
    2. *Grilla de captura rápida en lote* (`items/batch`, tipo tabla editable) para digitar de corrido un plan entregado en papel o PDF.
    3. *Importación CSV/Excel* (`import-template.csv` + `items/import`) con vista previa, advertencias de simultaneidad previas y resumen exacto de ítems creados y omitidos.
  - Tabla de ítems cargados con estado de Junta, observación, costo estimado y botón **`Radicar plan para Junta Local`**.
- **Pestaña `Revisión de Junta Local` (visible con `planning.approve` / `planning.manage`):**
  - Muestra tarjetas resumen por directiva pendiente (`PENDING_REVIEW` / `UNDER_REVIEW`) con alerta informativa no bloqueante: *"3 actividades de Jóvenes coinciden en horario con eventos de otras directivas"*.
  - Revisión ágil tipo bandeja: por cada ítem permite seleccionar **`Aprobar`**, **`Pedir ajuste`** o **`Desaprobar`** + comentario y número de acta de Junta, con opción **«Aprobar seleccionados y enviar al cronograma oficial»** (confirmando advertencias de simultaneidad en un clic) para que Secretaría no tenga que volver a digitar lo que ya cargó del plan recibido.

### 8.5 Árbol de componentes propuesto en `frontend/src/app/features/planning/`

```text
frontend/src/app/features/planning/
├── planning.routes.ts
├── planning.page.ts / .html / .scss
├── data/
│   ├── planning.models.ts              # Tipos DTO, WorkPlan, ScheduleEvent, ConflictFinding
│   ├── planning.repository.ts          # Puerto abstracto
│   ├── http-planning.repository.ts     # Adaptador HttpClient + exportaciones Blob
│   └── calendar-grid.helper.ts         # Lógica pura: 12 meses, carriles multi-día, sweep-line horario
└── components/
    ├── calendar-sidebar.component.ts        # Mini-mes, filtro por directivas con colores y toggle propuestas
    ├── year-grid-view.component.ts          # Vista 12 meses (4x3) estilo Google Calendar
    ├── month-grid-view.component.ts         # Vista mensual con barras continuas, +N más y drag & drop
    ├── week-day-grid-view.component.ts      # Vistas Semana y Día por franja horaria + columnas paralelas
    ├── agenda-list-view.component.ts        # Vista Agenda agrupada por mes sin truncamiento
    ├── day-events-drawer.component.ts       # Panel lateral con todas las actividades del día seleccionado
    ├── schedule-event-dialog.component.ts   # Modal crear/editar/reprogramar con check-conflicts y confirm. WARNING
    ├── event-detail-dialog.component.ts     # Detalle, historial de revisiones, presupuesto y link a asistencia
    ├── work-plans-panel.component.ts        # Carga por Secretaría (recepción, individual, lote) y radicación a Junta
    ├── work-plan-import-dialog.component.ts # Importación CSV/Excel con plantilla y vista previa de creados/omitidos
    ├── board-review-queue.component.ts      # Bandeja de aprobación / ajustes / rechazo de Junta Local
    ├── spaces-dialog.component.ts           # Administración de espacios físicos de la sede
    └── copy-schedule-dialog.component.ts    # Copiar cronograma base de año anterior
```

---

## 9. Decisiones de Arquitectura (ADRs)

| ID | Decisión | Alternativa descartada | Justificación técnica |
| --- | --- | --- | --- |
| **ADR-01** | Crear contexto propio `planning` vinculado a `governance.Directive` con FKs compuestas `(denomination_id, congregation_id, id)` y mantener `ministries.prisma` **congelado (sin eliminar)**. | Reutilizar `ministries.prisma` (`Schedule > WorkTeam > WorkBlock > WorkGroup > Ministry`) o eliminarlo prematuramente. | `ministries.prisma` obliga 4 niveles innecesarios, no tiene flujo de aprobación por Junta Local ni `congregation_id` en tablas hijas, y no conecta con las directivas reales desplegadas en `v0.25.0`. A su vez, conservarlo congelado evita `DROP TABLE` destructivos (ver 9.1). |
| **ADR-02** | Representar fecha calendario (`@db.Date`) + `isAllDay` + `startMinute`/`endMinute` (`0..1440`) en hora civil Colombia (`America/Bogota`). | Guardar `DateTime` UTC con conversión en navegador. | Evita desplazamientos de día/hora en eventos nocturnos (ej. culto 19:00 = 00:00 UTC del día siguiente) y simplifica consultas y restricciones `CHECK` en MariaDB. |
| **ADR-03** | Construir el motor visual del calendario (12 meses, mes, semana, día, agenda) nativamente con CSS Grid + Signals + SCSS tokens. | Integrar `FullCalendar` / librería externa de terceros. | Mantiene consistencia con el sistema de diseño institucional (`_tokens.scss`), cero dependencias de licencia comercial para vistas anuales/recursos, bundle liviano y cumplimiento nativo de `check-native-title.js` y `<app-searchable-select>`. |
| **ADR-04** | Motor `ConflictRule` compartido entre pre-chequeo (*dry-run*) y persistencia protegida con `SELECT ... FOR UPDATE` sobre `annual_schedules` + `uq_se_schedule_dedup_active`. | Validación solo en frontend, bloqueo rígido de todo solapamiento o error críptico `P2002`. | Garantiza que **únicamente `DUPLICATE_EVENT` bloquee (`409`)**, mientras toda simultaneidad entre directivas o espacios emite `WARNING` no bloqueante confirmado con `warningsAcknowledged` (y `conflictNote` opcional), manteniendo atomicidad ante concurrencia. |
| **ADR-05** | Bajo acoplamiento por ID + adaptadores ACL hacia `budgets` y `attendance`. | Foreign keys rígidas cruzando `planning` con `accounting` y `secretariat`, o unificación en un solo módulo. | Mantiene cada contexto evolucionable independientemente: cambios contables o de asistencia no rompen migraciones ni servicios de `planning`. |
| **ADR-06** | Carga centralizada de planes de trabajo por Secretaría (individual, captura rápida en lote y CSV/Excel) sin cuentas de acceso para directivas. | Crear cuentas de usuario y un rol separado para cada presidente de comité. | Refleja la operación real de la iglesia sin inflar la administración de credenciales ni permisos (YAGNI/KISS); las directivas entregan su plan externamente y Secretaría lo carga ágilmente. |

### 9.1 Análisis detallado: ¿Por qué existe `ministries.prisma`, por qué no se usa y por qué NO se elimina ahora?

Durante la auditoría del código vigente (`v0.28.1`) se verificó el estado exacto de [ministries.prisma](../backend/prisma/schema/ministries.prisma) y las razones de su preservación:

1. **Evidencia verificada en código y BD (`0` referencias funcionales):**
   - Una búsqueda exhaustiva sobre `backend/src/`, `backend/test/`, `backend/prisma/seed.ts`, `backend/prisma/sql/`, `frontend/src/` y `landing/` confirma **`0` usos** de sus 8 modelos (`Ministry`, `WorkGroup`, `WorkBlock`, `WorkTeam`, `WorkTeamMember`, `Schedule`, `Topic`, `ScheduleTopic`).
   - Su presencia actual se limita al archivo [ministries.prisma](../backend/prisma/schema/ministries.prisma), a la migración inicial [migration.sql](../backend/prisma/migrations/20261103000000_init/migration.sql#L738-L838) (FKs en [migration.sql](../backend/prisma/migrations/20261103000000_init/migration.sql#L1406-L1436)) y a relaciones inversas pasivas en [organization.prisma](../backend/prisma/schema/organization.prisma#L119) (`topics Topic[]`), [organization.prisma](../backend/prisma/schema/organization.prisma#L255) (`ministries Ministry[]`) y [membership.prisma](../backend/prisma/schema/membership.prisma#L466-L467) (`workTeamMembers`, `scheduleTopics`).
2. **Origen histórico:**
   - Según [la auditoría inicial del proyecto](2026-11-02-0058-auditoria-estado-proyecto.md#L808-L819), el archivo fuente `DICCIONARIO DE DATOS.docx` listó las tablas 11–16 (*Tabla ministerios*, *grupos de trabajo*, *bloques de trabajo*, *quipos de trabajo [sic]*, *cronograma*, *temas*) **sin columnas ni respaldo en Excel/PDF**. Por ello fueron modeladas en la migración inicial como una hipótesis preliminar comentada explícitamente en [ministries.prisma](../backend/prisma/schema/ministries.prisma#L1-L5) como *"pendiente de validar con el cliente; aún no la usa ningún módulo"*.
3. **Por qué fue superado operativamente y por qué no sirve como base para el Cronograma Anual:**
   - Cuando posteriormente se implementó el módulo real de gobierno en [governance.prisma](../backend/prisma/schema/governance.prisma) (`v0.25.0`), se descubrió con base en los libros Excel reales que la congregación opera con `Directive` (`LOCAL_BOARD`, `COMMITTEE`, `MINISTRY`), `DirectiveTerm`, `DirectiveMember` y `DirectiveHandover`, integrados además con los fondos contables (`Fund`) de tesorería.
   - `ministries.prisma` impone una cadena rígida de 4 niveles (`Ministry > WorkGroup > WorkBlock > WorkTeam`), omite `congregation_id` en tablas hijas (`WorkGroup`, `WorkBlock`, `WorkTeam`, `WorkTeamMember`, `Schedule`, `ScheduleTopic`), usa `teamRole` en texto libre, carece de horas (`startMinute`/`endMinute`), no tiene espacios físicos y no modela planes de trabajo ni revisión de Junta Local.
4. **Decisión de preservación segura (NO eliminar ahora):**
   - **No se elimina `ministries.prisma` ni sus 8 tablas** en este diseño. Eliminarlo requeriría `DROP TABLE` en producción (riesgo innecesario si en alguna instancia se insertara un dato futuro y contrario a la política de no destruir esquemas sin orden explícita).
   - Queda **congelado sin costo operativo** mientras convive junto a `planning.prisma`, dejando abiertas dos rutas futuras limpias:
     - **Ruta A (Reutilización temática):** conservarlo y, cuando se decida construir discipulado o enseñanza interna por temas (`Topic` / `ScheduleTopic`), añadirle `congregation_id` y validarlo con el caso real.
     - **Ruta B (Depuración futura autorizada):** si la congregación confirma más adelante que nunca usará esa jerarquía de 4 niveles, retirarlo en una migración dedicada únicamente tras verificar `0` filas en todas esas tablas en producción y con autorización explícita previa.

---

## 10. Plan de Implementación SCRUM (Épica N — Sprints 16 a 19)

Se estima la implementación en **4 Sprints de 1 semana** (total **69 puntos de historia**: S16 = 18, S17 = 21, S18 = 18, S19 = 12), entregando valor usable de forma incremental desde el Sprint 16:

| Historia | Sprint | Puntos | Prioridad | Descripción y Criterios de Aceptación (DoD funcional) | Dependencias |
| --- | --- | --- | --- | --- | --- |
| **P-01** | S16 | 5 | P0 | **Esquema `planning.prisma`, migración MariaDB y reglas `CHECK`:** creación de los 7 modelos (`congregation_spaces`, `annual_schedules`, `directive_work_plans` con `received_on`/`received_channel`/`presenter_label`, `work_plan_items`, `schedule_events` con `has_warnings`/`warnings_acknowledged`/`conflict_note`, `schedule_event_revisions`, `schedule_decision_logs`), FKs compuestas `(denomination_id, congregation_id)` y validación `prisma validate` + `db:comments:check -- --db`. | Ninguna |
| **P-02** | S16 | 3 | P0 | **Permisos RBAC (`planning.*`) y navegación `/planning`:** alta de `planning.read`, `planning.manage` y `planning.approve` en `seed.ts` (sin crear cuentas/rol para directivas), actualización de `navigation.ts` y pruebas unitarias de menú por rol. | P-01 |
| **P-03** | S16 | 5 | P0 | **Gestión de espacios físicos y cabecera de cronograma anual:** CRUD de `CongregationSpace` (con siembra inicial segura de *Templo Principal*), apertura de `AnnualSchedule` por año y máquina de estados `AnnualScheduleStatus`. | P-01, P-02 |
| **P-04** | S16 | 5 | P0 | **Motor puro `ConflictEvaluator` + `CalendarLayoutProjector`:** implementación de las 6 reglas `ConflictRule` (`DUPLICATE_EVENT` = `BLOCKING`; `SPACE_CONFLICT`, `EXCLUSIVE_CONGREGATION_CONFLICT`, `RESPONSIBLE_CONFLICT`, `DIRECTIVE_OVERLAP` y `CROSS_DIRECTIVE_CONCURRENCY` = `WARNING` no bloqueante), pruebas unitarias de intervalos multi-día y horario parcial, más `InMemoryPlanningDoubles`. | P-01 |
| **P-05** | S17 | 8 | P0 | **Carga centralizada de planes por Secretaría (Backend):** casos de uso para registrar `DirectiveWorkPlan` con recepción externa (`receivedOn`, `receivedChannel`, `presenterLabel`), alta individual, captura rápida en lote (`items/batch`), importación CSV/Excel (`items/import` + `import-template.csv` con conteo exacto de creados/omitidos) y radicación a `PENDING_REVIEW`. | P-03, P-04 |
| **P-06** | S17 | 5 | P0 | **Bandeja de revisión de Junta Local (Backend):** `GET /work-plans/review-queue` sobre planes `PENDING_REVIEW`/`UNDER_REVIEW`, decisión unitaria o en lote (`APPROVED`, `ADJUSTMENT_REQUESTED`, `REJECTED`) con `actaReference`, registro en `ScheduleDecisionLog` y conversión automática opcional a `ScheduleEvent` soportando `acknowledgeWarnings` bajo `FOR UPDATE`. | P-04, P-05 |
| **P-07** | S17 | 5 | P0 | **Programación y reprogramación de eventos (Backend):** endpoints `check-conflicts`, `POST /events` (individual y serie recurrente vía `EventSeriesBuilder`), `PUT /events/:id`, `PATCH /events/:id/move`, `POST /events/:id/cancel` con `ScheduleEventRevision` y `POST /schedules/copy`. | P-03, P-04 |
| **P-08** | S17 | 3 | P0 | **Suite de aislamiento multi-tenant y E2E de planeación:** pruebas con `describeCrossTenantIsolation` garantizando que otra congregación/denominación no pueda leer, revisar ni programar eventos ajenos, más flujo E2E completo de Carga Secretaría → Junta Local → Calendario (incluyendo eventos simultáneos con `WARNING`). | P-05, P-06, P-07 |
| **P-09** | S18 | 5 | P0 | **Shell `/planning`, Sidebar de directivas y Vista Anual de 12 meses estilo Google Calendar:** layout principal, carga en `rxResource`, mini-selector, filtro por directivas con `--cal-tone-*`, toggle de propuestas pendientes, grilla `4x3` de 12 meses y **Panel Lateral Diario** sin truncamiento. | P-02, P-07 |
| **P-10** | S18 | 5 | P0 | **Vista Mensual con carriles multi-día, `+N más` y Drag & Drop:** algoritmo determinista de barras continuas semanales, popover completo cuando hay más eventos del máximo visible, y arrastrar/soltar con validación `check-conflicts` previa (advertencia no bloqueante para simultáneos y bloqueo solo en `DUPLICATE_EVENT`) + motivo de reprogramación. | P-09 |
| **P-11** | S18 | 5 | P1 | **Vistas Semana, Día y Agenda:** grilla horaria `05:00–22:00` con columnas paralelas para eventos simultáneos (*sweep-line*) y vista Agenda agrupada por mes con búsqueda insensible a tildes y filtros completos. | P-09 |
| **P-12** | S18 | 3 | P0 | **Modal inteligente de programación y detalle de evento:** `ScheduleEventDialogComponent` con selector de directiva/espacio/responsable vía `<app-searchable-select>`, verificación de conflictos en vivo, soporte de recurrencia y confirmación de advertencias (`acknowledgeWarnings` + `conflictNote` opcional) ante eventos simultáneos; diálogo de detalle con historial de cambios. | P-07, P-09 |
| **P-13** | S19 | 5 | P0 | **UI de Carga de Planes (Secretaría) y Bandeja de Revisión de Junta Local:** pantallas `WorkPlansPanelComponent` (recepción externa, captura individual, grilla rápida en lote e importación CSV/Excel vía `WorkPlanImportDialogComponent`) y `BoardReviewQueueComponent` (Junta aprueba/ajusta/desaprueba en lote con acta y agenda con un clic). | P-05, P-06, P-09 |
| **P-14** | S19 | 3 | P1 | **Exportaciones oficiales PDF, CSV e ICS:** `PlanningPdfExporter` reutilizando `ReportIssuer` + `ReportSignatoriesReader` (membrete y firmas reales de Pastor, Tesorero y Secretario/Fiscal), CSV UTF-8 y calendario `.ics` (RFC 5545), conectados en `<app-export-actions>`. | P-07, P-09 |
| **P-15** | S19 | 2 | P1 | **Integración de bajo acoplamiento con Presupuesto y Asistencia:** enlace opcional a línea de presupuesto por comité en creación/detalle de evento y acceso directo desde evento confirmado/completado hacia `/attendance` prellenando fecha/reunión. | P-12 |
| **P-16** | S19 | 2 | P1 | **Auditoría final, pruebas unitarias Angular y validación de calidad:** specs de `calendar-grid.helper.ts` y componentes, `node scripts/check-native-title.js` (`0` usos), `npm run db:comments:check -- --db`, `npm run typecheck`, suites Vitest completas y builds de producción. | P-01..P-15 |

### Definition of Done transversal por Sprint
1. Cero referencias nuevas hacia `ministries.prisma` (que se conserva intacto y congelado); esquema `planning.prisma` 100 % documentado (`///`) y validado contra MariaDB (`db:comments:check -- --db`).
2. `npm run typecheck`, `npm run test` y `npm run build` en verde en `backend/`; `npx ng test --watch=false`, `npm run build` y `node scripts/check-native-title.js` (`0` usos) en verde en `frontend/`.
3. Cero colores literales en archivos `.scss` y cero claves PII en llamadas a `buildAuditChanges` / `SmartLogger`.

---

## 11. Riesgos Técnicos y Decisiones Confirmadas

### Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación en el diseño |
| --- | --- | --- | --- |
| Sobrecarga visual en la vista de 12 meses cuando existan >4 eventos el mismo día. | Alta | Alto | Diseño dual: puntos de color + densidad en miniceldas + `[appCustomTooltip]` en hover + **Drawer lateral del día** completo al hacer clic + botón `+N más` en Vista Mes (cero truncamiento). |
| Confusión entre borradores cargados pendientes de Junta y actividades oficiales. | Media | Alto | Separación explícita en BD (`WorkPlanItem` vs `ScheduleEvent`) + capa toggle apagada por defecto (*«Ver propuestas pendientes de Junta»*) con estilo punteado distintivo. |
| Desfase horario entre servidor UTC y fechas locales al exportar `.ics` o revisar el día actual. | Media | Medio | `startsOn`/`endsOn` en `@db.Date` + minutos enteros locales, `TZID=America/Bogota` en `.ics` y reloj centralizado [Clock](../backend/src/common/time/bogota-time.ts). |
| Sobrecarga operativa en Secretaría al digitar todos los planes recibidos. | Media | Alto | Grilla de captura rápida en lote (`items/batch`), plantilla CSV/Excel importable (`items/import`) y copia del cronograma del año anterior (`schedules/copy`). |
| Cruces involuntarios al permitir eventos simultáneos de distintas directivas. | Media | Medio | 5 reglas `WARNING` en vivo en `check-conflicts`, confirmación explícita `warningsAcknowledged`, columnas paralelas *sweep-line* en Vista Semana/Día e insignias visuales en los 12 meses. |

### Decisiones confirmadas (2026-12-07)

| Decisión | Resolución confirmada | Impacto en el diseño |
| --- | --- | --- |
| **Acceso al sistema de las directivas** | **No tienen acceso al sistema; Secretaría carga los planes** | Cada directiva entrega su plan por canal externo (físico, Word/PDF, Excel, WhatsApp, correo o en reunión) y Secretaría lo registra (individual, lote o CSV/Excel) antes de radicarlo a Junta Local. RBAC simplificado a 3 permisos sin rol adicional. |
| **Eventos simultáneos entre directivas o en el mismo día/hora** | **Permitidos con advertencia (`WARNING`), no bloqueantes** | Únicamente `DUPLICATE_EVENT` (evento idéntico repetido de la misma directiva) bloquea con `HTTP 409`. Las demás reglas (`SPACE_CONFLICT`, `EXCLUSIVE_CONGREGATION_CONFLICT`, `RESPONSIBLE_CONFLICT`, `DIRECTIVE_OVERLAP`, `CROSS_DIRECTIVE_CONCURRENCY`) emiten advertencia clara y permiten guardar con `acknowledgeWarnings: true` y `conflictNote` opcional. |
| **Disposición de `ministries.prisma`** | **Se conserva intacto y congelado (NO se elimina)** | Aunque tiene `0` referencias en código y proviene de tablas sin columnas del `DICCIONARIO DE DATOS.docx`, permanece intacto para evitar borrados innecesarios o riesgos de migración; cualquier retiro futuro requerirá orden explícita previa verificación de `0` filas. |
