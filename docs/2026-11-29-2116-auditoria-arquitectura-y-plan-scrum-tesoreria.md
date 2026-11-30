# Auditoría de Arquitectura, Operación de Tesorería y Plan Scrum (Sprints 9–15) — Iglesia 238

| | |
|---|---|
| **Fecha** | 2026-11-29 |
| **Versión base auditada** | `0.24.0` |
| **Alcance** | Auditoría arquitectónica integral (Backend NestJS 12, Prisma 7 / MariaDB 11.8, Frontend Angular 22, Seguridad, Cloud/DevOps), diseño de **Directivas e Integrantes**, **Saldos Iniciales (Contabilidad General y por Directiva)**, **Brechas operativas para un Tesorero de congregación (Día 0 a cierre anual)** y **Plan Scrum (Sprints 9–15, Épicas H–M)**. |
| **Documentos relacionados** | [Auditoría inicial](2026-11-02-0058-auditoria-estado-proyecto.md) · [Plan Scrum base](2026-11-02-0215-plan-implementacion-scrum.md) · [Modelo de datos](2026-11-05-2342-modelo-de-datos.md) · [Asistente de IA](2026-11-08-1230-asistente-ia.md) · [README](../README.md) |

---

## 1. Resumen Ejecutivo y Línea Base (`v0.24.0`)

El presente documento consolida la auditoría integral de **Iglesia 238** en su versión `0.24.0`, contrastando la arquitectura implementada con las necesidades reales de gobierno congregacional (directivas, integrantes y cambios) y la operación financiera completa de un **Tesorero de congregación** desde la recepción del cargo hasta el cierre anual, reportes a la junta y certificaciones tributarias.

### 1.1 Fortalezas confirmadas en la línea base

El proyecto parte de una base técnica sólida y disciplinada:

1. **Aislamiento multi-tenant reforzado en base de datos:** 73 modelos distribuidos en 7 archivos de esquema en [`backend/prisma/schema/`](../backend/prisma/schema/), con claves foráneas compuestas `(denomination_id, id)` y `(denomination_id, congregation_id, id)` más 24 reglas `CHECK` activas en [`constraints.sql`](../backend/prisma/sql/constraints.sql) e incorporadas en la migración inicial.
2. **Arquitectura Hexagonal (Puertos y Adaptadores):** Los módulos de backend definen interfaces puerto (`*Repository`, `*Reader`, `*Writer`) desacopladas mediante tokens `Symbol` hacia adaptadores Prisma; el frontend aplica repositorios abstractos (`*.repository.ts` / `http-*.repository.ts`) enlazados en las rutas.
3. **Disciplina de código y estándares transversales:**
   - **0 fugas de `console.log`** en `backend/src/` (100 % sobre `SmartLoggerService` con redacción automática de PII) y en `frontend/src/` (`DebugService` silenciado fuera de desarrollo, con única excepción documentada en `main.ts` durante el arranque).
   - **0 atributos HTML `title` nativos** en el frontend, validado automáticamente con [`scripts/check-native-title.js`](../scripts/check-native-title.js) mediante la directiva propia `[appCustomTooltip]`.
   - **0 colores hardcodeados** en hojas `.scss` de componentes ni en globales (`_theme.scss` y `_tokens.scss` con soporte listo para temas).
   - **Angular 22 moderno:** 100 % standalone, `ChangeDetectionStrategy.OnPush`, `provideZonelessChangeDetection()`, Signals (`signal`, `computed`, `rxResource`) y control flow nativo.
4. **Primitivas criptográficas y seguridad base:** `scrypt` con parámetros OWASP y verificación en tiempo constante ([`scrypt-password-hasher.ts`](../backend/src/infrastructure/security/scrypt-password-hasher.ts)), rotación de *refresh tokens* con detección de reuso por familia, cookies `HttpOnly + SameSite=Strict`, tokens opacos/MCP con hash SHA-256, cifrado AES-256-GCM para claves BYOK de IA y enlaces de verificación QR en certificados firmados con HMAC-SHA256.

### 1.2 Semáforo de madurez por capacidad

| Capacidad / Dominio | Estado actual | Madurez | Diagnóstico ejecutivo |
| --- | --- | --- | --- |
| **Directivas y sus integrantes** | No implementado | **0 %** | Fragmentado en 4 artefactos desconectados: `ministries.prisma` es hipótesis muerta (0 código), `MemberPosition` es plano sin comité ni sede, `Fund` es etiqueta contable denominacional y `PastoralTerm` cubre solo pastores. |
| **Cambios de directivas y empalmes** | No implementado | **0 %** | No existen vigencias/periodos de directiva, reemplazos interinos, motivos de retiro, actas de entrega ni revocación de accesos al cambiar liderazgo. `PASTOR` carece de `users.manage`. |
| **Saldos iniciales (general y por directiva)** | Parcial con bugs críticos | **~45 %** | Existe `FundOpeningBalance` por `(sede, fondo, año)` y arrastre de diciembre, pero faltan cajas/bancos, fecha de corte a mitad de año, edición masiva/wizard, y hay riesgo de pérdida silenciosa de saldo en cierre de diciembre. |
| **Operación diaria de tesorería** | Funcional con fricciones | **~55 %** | Existen aportes (`REC`), consolidación (`CI`), egresos (`CE`), votos y presupuesto; faltan beneficiario/tercero en egresos, adjuntos de facturas, captura en lote dominical, caja menor, transferencias internas y conciliación bancaria. |
| **Informes financieros y certificaciones** | Parcial | **~50 %** | Libro de caja y liquidación `LD` ya generan PDF; sin embargo, `/reports` y `/accounting/budgets` **no tienen exportación PDF ni Excel**, no hay rol `FISCAL`, y `DON` mezcla efectivo con bancarizado y omite donantes externos o emisión masiva. |
| **Seguridad y multi-tenancy** | Hallazgos P0 | **Atención urgente** | Cadena crítica en autorregistro público de sedes + enumeración PII entre sedes (`prisma-people-search.repository.ts`), sobreprivilegios/batch DoS en MCP, enlaces `PASSWORD_RESET` en claro en producción y TOCTOU en cierres/saldos. |
| **SOLID, rendimiento y Cloud/DevOps** | Hallazgos P1/P2 | **Mejorable** | `Dockerfile` corre como `root`, `docker-compose.prod.yml` carece de volumen para `storage/`, Redis subutilizado (3–4 queries por request), N+1 en reportes/IA (`24` queries en `MembershipSummaryTool`), 0 tests contra MariaDB/Redis reales y duplicación en pickers Angular. |

---

## 2. Análisis Profundo: Directivas, Integrantes y Cambios (Relevos y Empalmes)

### 2.1 Diagnóstico actual (evidencia en el repositorio)

Hoy en día no existe el concepto de **Directiva** (junta local o comité con mesa directiva, integrantes, periodo de vigencia y relevos) en ningún módulo de backend ni en pantalla alguna del frontend. El dominio está partido en cuatro piezas que no conversan entre sí:

1. **Jerarquía provisional sin implementar en [`ministries.prisma`](../backend/prisma/schema/ministries.prisma):**
   - Define 8 tablas (`Ministry > WorkGroup > WorkBlock > WorkTeam > WorkTeamMember`, `Schedule`, `Topic`, `ScheduleTopic`) basadas únicamente en nombres sin columnas hallados en [`DICCIONARIO DE DATOS.docx`](../resources/DICCIONARIO%20DE%20DATOS.docx).
   - **Uso real:** 0 módulos en `backend/src/modules/` y 0 vistas en `frontend/src/app/features/`. El propio esquema advierte que es una hipótesis sin validar.
   - **Defectos estructurales para el negocio real:**
     - Obliga a crear 4 niveles jerárquicos (`Ministerio > Grupo > Bloque > Equipo`) antes de poder asignar a un integrante.
     - `WorkTeamMember.teamRole` es un texto libre `VARCHAR(80)` sin catálogo ni restricción de unicidad, propenso a inconsistencias (`"Tesorero"`, `"Tesorera"`, `"Tesorero(a)"`).
     - **Pérdida de aislamiento por sede:** `WorkGroup`, `WorkBlock`, `WorkTeam` y `WorkTeamMember` omiten `congregation_id` y usan FK `(denomination_id, id)`; la base de datos no impide asignar un miembro de la Sede A al equipo de una directiva de la Sede B.
     - No tiene relación con `Fund`, ni periodo/vigencia de directiva, ni motivo de cambio.
2. **Cargos planos en la ficha individual ([`membership.prisma`](../backend/prisma/schema/membership.prisma), [`positions-tab.component.ts`](../frontend/src/app/features/membership/members/components/positions-tab.component.ts)):**
   - `ChurchPosition` y `MemberPosition` solo guardan `(memberId, positionId, startedOn, endedOn)`.
   - No guardan `congregationId` (al trasladarse internamente se pierde en qué sede ejerció el cargo), ni comité/directiva, ni periodo/vigencia.
   - `AssignPositionUseCase` en [`member-positions.use-cases.ts`](../backend/src/modules/membership/application/use-cases/member-positions.use-cases.ts) valida duplicados en memoria sin bloqueo de BD; no hay constraint único de cargo activo.
   - No existe pantalla CRUD en el frontend para administrar los catálogos `church_positions` ni `pastoral_ranks`.
   - *Precedente positivo reutilizable:* [`close-open-positions.ts`](../backend/src/modules/membership/application/use-cases/close-open-positions.ts) cierra automáticamente los cargos abiertos de un miembro cuando pasa a `INACTIVE`, `TRANSFERRED` o `DECEASED`.
3. **Fondos contables sobrecargados como comités ([`accounting.prisma`](../backend/prisma/schema/accounting.prisma)):**
   - `Fund` agrupa tanto fondos generales (*Fondo Local*, *Construcción*) como comités (*Damas Dorcas*, *Jóvenes*, *Escuela Dominical*, siguiendo la hoja `PTO COMITES` de [`PROGRAMA CONTABILIDAD LA PRIMAVERA - CARTAGENA.xls`](../resources/PROGRAMA%20CONTABILIDAD%20LA%20PRIMAVERA%20-%20CARTAGENA.xls)).
   - Sin embargo, `Fund` es de ámbito **denominacional** (`denomination_id`), carece de `congregation_id`, no registra integrantes, ni cargos, ni vigencia, ni tesorero responsable.
4. **Periodos pastorales aislados y RBAC rígido ([`secretariat.prisma`](../backend/prisma/schema/secretariat.prisma), [`identity.prisma`](../backend/prisma/schema/identity.prisma), [`seed.ts`](../backend/prisma/seed.ts), [`role-policy.ts`](../backend/src/modules/users/application/role-policy.ts)):**
   - `PastoralTerm` modela únicamente el periodo del Pastor de sede ([`pastoral-term.use-cases.ts`](../backend/src/modules/secretariat-records/application/use-cases/pastoral-term.use-cases.ts)), con cierre atómico del antecesor y validación de no solapamiento. No existe nada equivalente para Junta Local ni directivas de comités.
   - `UserRole` admite solo 3 alcances (`PLATFORM`, `DENOMINATION`, `CONGREGATION`) y 5 roles fijos (`PLATFORM_ADMIN`, `DENOMINATION_ADMIN`, `PASTOR`, `SECRETARY`, `TREASURER`).
   - **Cuello de botella en relevos:** `PASTOR` no posee `users.manage` ([`seed.ts`](../backend/prisma/seed.ts)). En congregaciones creadas por autorregistro (que no tienen `DENOMINATION_ADMIN`), la iglesia local no puede relevar a su Secretario o Tesorero ni revocar accesos sin soporte de plataforma.
   - **Desconexión de seguridad:** cerrar un periodo pastoral, cerrar un cargo o trasladar/inactivar un miembro **no revoca** sus `user_roles` ni sus `ai_access_tokens`.
   - **Ausencia de rol `FISCAL`:** los PDFs de Libro de Caja y Liquidación de Diezmo imprimen espacio de firma para **"Fiscal"**, pero dicho rol/cargo no existe en base de datos.

### 2.2 Arquitectura objetivo para Directivas, Integrantes y Cambios

En lugar de construir módulos sobre la hipótesis no validada de 4 niveles en `ministries.prisma`, se recomienda introducir un contexto acotado (**Bounded Context `governance`**) con alcance explícito por sede, aplicando **SRP**, **OCP**, **DIP** y **bajo acoplamiento** mediante eventos de dominio internos:

```mermaid
flowchart LR
  C["Congregation (Sede)"] --> D["Directive (Junta / Comite / Ministerio)"]
  D -->|"1:N vigencias"| T["DirectiveTerm (Vigencia y estado)"]
  T -->|"1:N integrantes"| DM["DirectiveMember (activeKey, status, replacesMemberId)"]
  DR["DirectiveRole (Catalogo: Presidente, Tesorero, Secretario, Fiscal, Vocal)"] --> DM
  M["Member (Membresia)"] --> DM
  T -->|"0..1 acta de entrega"| H["DirectiveHandover (Empalme y saldo de entrega)"]
  D -.->|"0..1 vinculo opcional"| F["Fund (Propósito contable)"]
  DM -.->|"Evento de dominio"| RBAC["UserRole / Permisos por directiva"]
```

**Componentes clave del modelo propuesto:**

1. **`Directive` (ámbito `(denominationId, congregationId)`):**
   - Representa cada órgano o comité de la sede (`kind: LOCAL_BOARD | COMMITTEE | MINISTRY`, `name`, `description`, `isActive`, `fundId?`).
   - Puede nacer desde plantillas sugeridas por la denominación (por ejemplo *Junta Local*, *Jóvenes*, *Damas Dorcas*, *Caballeros*, *Escuela Dominical*, *Evangelismo*), permitiendo a cada sede activar o crear comités propios (como *Pro-Templo* o *Misiones*) sin contaminar a otras congregaciones.
2. **`DirectiveRole` (catálogo configurable por denominación):**
   - Define los cargos posibles dentro de una directiva (`Presidente`, `Vicepresidente`, `Secretario(a)`, `Tesorero(a)`, `Fiscal`, `Vocal`, `Coordinador(a)`), con `displayOrder` y `isExclusive` (`true` para Presidente/Tesorero/Secretario, `false` para Vocales).
3. **`DirectiveTerm` (vigencia anual o por periodo):**
   - Modela cada periodo formal de una directiva: `label` (p. ej. `"Vigencia 2026"`), `startedOn`, `endedOn`, `status` (`PLANNED | ACTIVE | CLOSED`), `electionDate`, `actaReference`, y `activeKey` (`1` mientras `ACTIVE`, `NULL` al cerrar) reutilizando el patrón probado en `user_roles` (`constraints.sql`) para asegurar en MariaDB **como máximo una vigencia activa por directiva**.
4. **`DirectiveMember` (integrantes, reemplazos e historial):**
   - Modela cada titularidad o suplencia: `directiveTermId`, `memberId`, `roleId`, `startedOn`, `endedOn`, `status` (`ACTIVE | RESIGNED | REMOVED | REPLACED | TERM_ENDED | INTERIM`), `changeReason`, `replacesMemberId` (auto-referencia al integrante saliente), `activeKey` (impide dos titulares activos en un cargo con `isExclusive = true`), `createdById`, `closedById`.
5. **`DirectiveHandover` (Acta de Entrega / Empalme):**
   - Vincula la vigencia saliente con la entrante (`outgoingTermId`, `incomingTermId`), fecha de entrega, observaciones, saldo contable del fondo asociado en la fecha de corte (`deliveredBalance`), estado (`DRAFT | SIGNED`) y nombres/firmas de saliente, entrante y pastor/fiscal.
6. **Casos de uso atómicos y eventos de dominio (bajo acoplamiento):**
   - `RenewDirectiveTermUseCase` (**relevo anual**): en una sola transacción con bloqueo de fila sobre `Directive`, cierra los integrantes vigentes (`TERM_ENDED`), abre la nueva vigencia con la nueva plancha de integrantes y genera el borrador de `DirectiveHandover` tomando el saldo real de caja del fondo vinculado a la fecha.
   - `ReplaceDirectiveMemberUseCase` (**cambio interino o renuncia**): cierra el registro del integrante saliente con `status` y `changeReason`, inserta al reemplazo apuntando a `replacesMemberId` y registra auditoría.
   - **Eventos de dominio internos:** cuando `membership` cambia un miembro a `INACTIVE`, `TRANSFERRED` o `DECEASED`, emite `MemberDeactivatedEvent`; `governance` lo escucha para cerrar o marcar vacante su cargo de directiva, y `users` notifica o revoca roles delegados sin acoplamiento directo entre módulos.
7. **Evolución de RBAC (OCP):**
   - Habilitar a `PASTOR` gestión de usuarios/roles **exclusivamente dentro de su sede** (sin poder tocar `DENOMINATION_ADMIN` ni `PLATFORM_ADMIN`).
   - Agregar el rol `FISCAL` (lectura completa de libro de caja, aportes, presupuestos, liquidaciones, reportes y auditoría de su sede, **cero escritura**).
   - Evaluar alcance secundario opcional por directiva/fondo (`directiveId` / `fundId`) para que el Tesorero de una directiva (p. ej. Jóvenes) pueda consultar o registrar movimientos únicamente de su propio fondo.

---

## 3. Análisis Profundo: Registro Inicial de Saldos (Contabilidad General y por Directiva)

### 3.1 Realidad de los libros de la iglesia vs. implementación actual

En el libro legado [`PROGRAMA CONTABILIDAD LA PRIMAVERA - CARTAGENA.xls`](../resources/PROGRAMA%20CONTABILIDAD%20LA%20PRIMAVERA%20-%20CARTAGENA.xls), la hoja `CONTABILIDAD GENERAL UNIFICADA` registra el `Saldo Anterior` en la fila 6 (`Código 40`, `COP 707.300`) antes de los movimientos del año, y la hoja `PTO COMITES` desglosa los comités (*Fondo Local, Damas Dorcas, Jóvenes, Escuela Dominical, Construcción, Misionera Nacional*).

Iglesia 238 resolvió correctamente sacar el saldo inicial de los ingresos operativos mediante `FundOpeningBalance` ([`accounting.prisma`](../backend/prisma/schema/accounting.prisma#L158-L174)) con clave `(congregationId, fundId, year)`. Sin embargo, la auditoría del código reveló **7 bugs y vacíos críticos** que comprometen la integridad del arranque y del cambio de año.

### 3.2 Los 7 bugs y vacíos críticos verificados en código

| # | Severidad | Archivo y evidencia | Descripción del problema |
| --- | --- | --- | --- |
| **1** | **P0 (Crítico)** | [`prisma-cash-book.repository.ts`](../backend/src/modules/cash-book/infrastructure/prisma-cash-book.repository.ts#L207-L262) | **Pérdida silenciosa de saldo en cierre de diciembre:** `carryOpeningBalances` calcula el saldo final de cada fondo al cerrar diciembre del año `Y`, pero omite silenciosamente todo fondo que ya tenga una fila en `fund_opening_balances` para `Y + 1` (`!taken.has(fundId)`). Si el 2 de enero (antes de cerrar diciembre) el tesorero guarda o crea un fondo (como `FundsService.currentYear()` ya apunta al año nuevo, crea fila con `0`), al cerrar diciembre después **el arrastre ignora ese fondo y el saldo del año anterior desaparece sin error ni alerta**. |
| **2** | **P0 (Crítico)** | [`cash-balance.widgets.ts`](../backend/src/modules/reports/application/widgets/cash-balance.widgets.ts#L44-L51), [`accounting-periods.service.ts`](../backend/src/modules/accounting-setup/application/accounting-periods.service.ts#L85-L149), [`funds.service.ts`](../backend/src/modules/accounting-setup/application/funds.service.ts#L164-L290) | **Abismo del 1 de enero y ruptura de continuidad interanual:** (a) El 1 de enero, antes de cerrar diciembre anterior, el dashboard cambia al año nuevo y muestra `COP 0` en caja; (b) `AccountingPeriodsService.open` permite abrir enero `Y + 1` con diciembre `Y` aún `OPEN`, mostrando saldo inicial `0` en libro de caja y reportes; (c) tras cerrar diciembre, `FundsService.applyOpening` solo bloquea edición si `hasMovementsInYear` es verdadero, permitiendo **sobreescribir el saldo arrastrado** antes del primer movimiento del nuevo año (rompiendo `Cierre 31/12 = Apertura 01/01`) y permitiendo editar el saldo inicial de un fondo sin movimientos aunque enero–marzo ya estén `CLOSED`. |
| **3** | **P0 (Crítico)** | [`setup.controllers.ts`](../backend/src/modules/accounting-setup/presentation/setup.controllers.ts#L57-L142), [`seed.ts`](../backend/prisma/seed.ts#L153-L207) | **Fuga de alcance multi-sede en `Fund` y catálogos contables:** `FundsController`, `AccountsController`, `ContributionTypesController` y `TitheRulesController` exigen `budgets.manage`, permiso asignado **solo al `TREASURER` de congregación** (y no al `DENOMINATION_ADMIN`). Como `Fund`, `Account`, `ContributionType` y `TitheSettlementRule` son denominacionales, un tesorero de la Sede A puede renombrar o desactivar fondos (comités), cuentas o reglas de diezmo compartidas por **todas las sedes de la denominación**. |
| **4** | **P1 (Alto)** | [`accounting.prisma`](../backend/prisma/schema/accounting.prisma#L236-L282), [`L350`](../backend/prisma/schema/accounting.prisma#L350) | **Ausencia de Cajas y Bancos (`TreasuryAccount`) y Transferencias Internas:** no existe modelo para distinguir **dónde** está físicamente el dinero (*Caja General*, *Caja Menor*, *Bancolombia*, *Nequi*, *Caja Directiva Jóvenes*) frente a **a qué fondo/directiva pertenece**. `PaymentMethod` solo existe en `Contribution` y se pierde al consolidar. Además, mover dinero entre Fondo Local y una Directiva exige fingir un egreso y un ingreso, **inflando falsamente los totales del Estado de Resultados**. |
| **5** | **P1 (Alto)** | [`funds.service.ts`](../backend/src/modules/accounting-setup/application/funds.service.ts#L251-L262), [`fund-form-dialog.component.ts`](../frontend/src/app/features/accounting/setup/components/fund-form-dialog.component.ts#L96) | **Contradicción con saldos negativos:** `CashMovementsService` no bloquea sobregiros y `carryOpeningBalances` puede insertar saldos iniciales negativos en BD (sin `CHECK`), pero `FundsService.validOpening` y el formulario rechazan `< 0` con HTTP 400, impidiendo editar el fondo si quedó con saldo negativo. |
| **6** | **P1 (Alto)** | [`accounting.prisma`](../backend/prisma/schema/accounting.prisma#L158-L174), [`setup-overview.service.ts`](../backend/src/modules/accounting-setup/application/setup-overview.service.ts#L51-L63) | **Sin fecha de corte a mitad de año, sin años históricos y discrepancia de totales:** `FundOpeningBalance` solo admite `year` (asume 1 de enero), carece de `effectiveOn`, `source` (`INITIAL_ONBOARDING`, `YEAR_END_CARRYOVER`, `DIRECTIVE_HANDOVER`), `actaReference`, `lockedAt`, `createdById` y timestamps. Tanto `FundsService` como `AccountingPeriodsService` fijan el año al actual (`currentYear()`), impidiendo cargar historia de años anteriores. Además, `SetupOverviewService.openingTotal` suma solo fondos activos, discrepando de `CashBook` y `Reports` si un fondo inactivo tiene saldo. |
| **7** | **P1 (Alto)** | [`accounting-setup.page.ts`](../frontend/src/app/features/accounting/setup/accounting-setup.page.ts#L125-L147), [`funds-panel.component.ts`](../frontend/src/app/features/accounting/setup/components/funds-panel.component.ts#L46-L91), [`accounting-setup.page.html`](../frontend/src/app/features/accounting/setup/accounting-setup.page.html#L177) | **Trampa UX `openingLocked` y fricciones:** `todos()` no verifica ni alerta sobre cargar saldos iniciales antes de abrir el primer periodo y operar (si el tesorero registra 1 movimiento, el saldo inicial queda bloqueado). La tabla no muestra indicador visual de candado en cada fondo, obliga a editar fondo por fondo en modales individuales, tiene `COP` y `step="1"` fijos en el modal y un fallback hardcodeado `?? 2026` en plantilla. |

### 3.3 Arquitectura objetivo para Saldos Iniciales (General + Por Directiva)

1. **Separar Propósito (`Fund`) de Custodia (`TreasuryAccount`):**
   - **`Fund`:** agrega `scope: DENOMINATION | CONGREGATION` (con `congregationId` nullable) y vínculo opcional `directiveId`. Los fondos estándar los gobierna `DENOMINATION_ADMIN`; cada sede gestiona únicamente sus fondos/directivas locales sin afectar a las demás.
   - **`TreasuryAccount` (por sede):** cuentas físicas o bancarias (`CASH_BOX` Caja General/Menor/Directiva, `BANK_ACCOUNT`, `DIGITAL_WALLET`) con `currencyCode CHAR(3)` y responsable opcional.
   - **Ecuación de cuadre obligatorio en el Asiento / Matriz de Apertura:**
     $$\sum \text{Saldo Inicial en Cajas y Bancos (Custodia)} = \sum \text{Saldo Inicial por Fondo y Directiva (Propósito)}$$
     La interfaz lo presenta como un **Wizard de Apertura Contable** amigable en dos columnas (Cajas/Bancos a la izquierda, Fondos/Directivas a la derecha) con indicador de cuadre en vivo (`Diferencia: COP 0`).
2. **Desacoplar `OpeningBalancesService` de `FundsService` (SRP):**
   - Endpoint propio `PUT /api/accounting/opening-balances` (carga masiva transaccional con `year`, `effectiveOn` fecha de corte, `actaReference`, `source`, y detalle por `fundId` y `treasuryAccountId`).
   - Política centralizada **`OpeningBalancePolicy`** (Patrón *Policy / Specification*): bloquea edición manual si `source === 'YEAR_END_CARRYOVER'`, si existen periodos `CLOSED` en ese año o si ya existen movimientos en el fondo (salvo flujo explícito y auditado de reapertura antes del primer cierre).
3. **Unificar cálculo de saldos (`FundBalanceCalculator`):**
   - Eliminar las 4 copias dispersas (`carryOpeningBalances`, `openingBase`, `financial-report.builder`, `cash-balance.widgets`) en un servicio de dominio único en `common/accounting/`, calculando arrastre provisional automático en enero si diciembre del año anterior sigue abierto (con etiqueta visual de *"Cierre de diciembre pendiente"*).
4. **`InternalTransfer` (`TR`):**
   - Entidad atómica para traslados entre fondos o entre caja y banco (`fromFundId`/`toFundId`, `fromTreasuryAccountId`/`toTreasuryAccountId`, monto positivo y comprobante `TR`), excluida de ingresos y egresos operativos en el Estado de Resultados.

---

## 4. Mejoras Requeridas para Operar como Tesorero de Congregación (Día 0 a Cierre Anual)

Pensando en la operación real de un Tesorero desde el día en que recibe el cargo, se evaluó cada etapa del ciclo contable y administrativo contra lo que hoy ofrece la aplicación:

### Etapa 1 — Día 0: Entrega, Empalme y Puesta en Marcha
- **Hoy:** solo permite abrir el mes actual y editar un número de saldo inicial por fondo en modales individuales. No existe acta de recepción, ni arqueo de efectivo/bancos, ni registro de cuentas por pagar heredadas.
- **Mejoras recomendadas:**
  1. **Acta Digital de Recepción / Empalme de Tesorería:** registro formal de la entrega con tesorero saliente, entrante, pastor y fiscal; fecha de corte; desglose de efectivo contado (arqueo), extractos bancarios y saldos por cada fondo/directiva, con PDF firmado para archivo.
  2. **Wizard Guiado de Arranque ("Puesta en Marcha"):** ordena los pasos antes de habilitar movimientos: (1) verificar plan de cuentas y fondos/directivas locales, (2) definir cajas y cuentas bancarias, (3) cargar saldos iniciales (o año histórico si viene de Excel) con cuadre automático, (4) revisar cartera de votos activos heredados y cuentas por pagar pendientes (ej. servicios o aportes al distrito del mes anterior), (5) abrir primer periodo contable.

### Etapa 2 — Operación Dominical y Semanal (Recaudos, Sobres y Aportes)
- **Hoy:** `RecordContributionUseCase` registra un aporte a la vez desde un diálogo modal (`new-contribution-dialog`); luego `ConsolidationService` agrupa aportes pendientes en un `CI`.
- **Mejoras recomendadas:**
  1. **Captura Rápida en Lote (Planilla de Culto / Sobres):** en un culto dominical el tesorero digita entre 20 y 60 sobres de diezmo, primicias y votos. Se requiere una grilla tipo teclado/tabulación rápida con total acumulado en vivo que permita validar contra el efectivo/transferencias contadas antes de emitir todos los recibos `REC` en una sola transacción.
  2. **Acta de Conteo de Culto (2 testigos):** registro del conteo de ofrendas y diezmos al finalizar el culto (desglose de billetes/monedas opcional + transferencias verificadas + firma de tesorería y testigo/diácono de conteo) que concilie con la consolidación `CI`.
  3. **Trazabilidad de Medio de Pago hasta Caja/Banco:** mantener `paymentMethod` (`CASH`, `BANK_TRANSFER`, `CARD`, `BANK_DEPOSIT`) desde `Contribution` hacia `CashTransaction` y `TreasuryAccount` para saber automáticamente cuánto entró a la caja física y cuánto entró directamente al banco/Nequi.
  4. **Comprobante `REC` flexible y envío digital:** opción de formato tirilla/media carta para recibos de aporte y envío directo de constancia o enlace por correo/WhatsApp al aportante.

### Etapa 3 — Egresos, Soportes Digitales, Cajas Menores y Conciliación Bancaria
- **Hoy:** `CashTransaction` (`CE`) solo guarda `accountId`, `fundId`, `postedOn`, `amount`, `description` y un único `signerId` opcional en `Voucher`. No guarda a quién se pagó, qué factura respalda ni en qué cuenta bancaria o caja salió el dinero.
- **Mejoras recomendadas:**
  1. **Tercero / Beneficiario y Referencia en Egresos (`CE`):** campos `payeeName`, `payeeDocument` (CC/NIT), `externalDocumentRef` (número de factura/cuenta de cobro), `paymentMethod` y `treasuryAccountId`; además incluir en [`pdfkit-voucher.renderer.ts`](../backend/src/modules/cash-book/infrastructure/pdfkit-voucher.renderer.ts) el bloque **"Recibí conforme: Nombre / Cédula / Firma"** indispensable para auditoría y fiscalía local.
  2. **Soportes Digitales Adjuntos:** permitir subir foto o PDF de la factura, tirilla de consignación o comprobante Nequi/PSE directamente sobre el movimiento `CE`/`CI`/`LD` usando `FileStorage` (con adaptador S3 en producción).
  3. **Anticipos, Caja Menor y Gastos Recurrentes:**
     - Plantillas rápidas para pagos mensuales fijos (energía, acueducto, internet, seguridad social, arriendo, aporte distrital).
     - Control simple de **Caja Menor** (fondo fijo con reembolsos y legalización de vales) y **Anticipos por legalizar** (ej. dinero entregado a un comité para un evento pendiente de traer facturas).
  4. **Conciliación Bancaria y Arqueo Mensual:** checklist mensual donde el tesorero compara el saldo de cada cuenta bancaria en el sistema vs. el extracto bancario (marcando partidas en tránsito) y registra el **arqueo de efectivo** de caja antes de cerrar el mes.

### Etapa 4 — Cierre Mensual, Liquidación de Diezmos y Rol Fiscal
- **Hoy:** el cierre mensual no revisa todos los fondos en la confirmación de pantalla ([`close-period-dialog.component.ts`](../frontend/src/app/features/accounting/cash-book/components/close-period-dialog.component.ts)), `tithe_settlements.pastor_id` queda en `null`, los códigos `530505`/`530510` y `'Fondo Local'` están quemados en código ([`tithe-settlement.config.ts`](../backend/src/modules/tithe-settlements/application/tithe-settlement.config.ts)), y no existe rol `FISCAL`.
- **Mejoras recomendadas:**
  1. **Rol `FISCAL` (Auditor Local de Solo Lectura):** permiso de consulta sobre libro de caja, aportes, presupuestos, liquidaciones `LD`, comprobantes, reportes y auditoría de su sede, sin permisos de escritura; además habilitar vista solo lectura para `PASTOR` y `DENOMINATION_ADMIN` (activando el `<app-read-only-notice>` que hoy es código muerto en 6 pantallas por bloqueo en `permissionGuard`).
  2. **Cierre Mensual Integral:** mostrar en `ClosePeriodDialogComponent` la tabla de **todos los fondos y cajas** con su saldo de cierre antes de confirmar, verificar aportes pendientes y conciliación/arqueo, y ejecutar todo con bloqueo pesimista `FOR UPDATE` en BD.
  3. **Liquidación de Diezmos (`LD`) más completa:** poblar automáticamente `pastorId` desde el `PastoralTerm` vigente; configurar en `TitheSettlementRule` las cuentas de egreso y el fondo destino por FK (eliminando texto/códigos quemados); permitir adjuntar soporte de transferencia del envío nacional/distrital y opcionalmente el neto pastoral.

### Etapa 5 — Informes Financieros Oficiales (Junta, Asamblea, Pastor, Distrito y Directivas)
- **Hoy:** [`reports.controller.ts`](../backend/src/modules/reports/presentation/reports.controller.ts) solo devuelve JSON en pantalla y CSV de detalle de aportes; [`budgets.controller.ts`](../backend/src/modules/budgets/presentation/budgets.controller.ts) no tiene exportación alguna. No hay PDF oficial del Informe Financiero mensual/anual ni comparativo de presupuesto exportable.
- **Mejoras recomendadas:**
  1. **Informe Financiero Oficial en PDF y Excel (`.xlsx`):** endpoint `GET /api/reports/financial.pdf` y `.xlsx` con membrete, rango, resumen ejecutivo, movimientos por fondo/directiva (`Saldo inicial + Ingresos - Egresos = Saldo final`), estado de resultados por cuenta, desglose por medio de pago y **pie de firmas (Tesorero, Pastor, Fiscal)**.
  2. **Informe de Ejecución Presupuestal en PDF y Excel:** comparativo mensual y anual (`Presupuestado vs. Ejecutado vs. Variación %`) tanto para presupuesto fijo como por comités/directivas.
  3. **Paquete de Cierre Mensual (1 solo PDF):** genera en un clic el paquete completo para la reunión mensual de Junta Local o envío al Distrito (Informe Financiero + Libro de Caja por fondo + Liquidaciones de Diezmo `LD` del mes + Ejecución Presupuestal + Arqueo/Conciliación).
  4. **Libro de Caja Consolidado Multi-Fondo y Reporte por Directiva:** ver y exportar todos los fondos consolidados en un libro general o filtrar la **Rendición de Cuentas de una Directiva específica** (integrantes vigentes + saldo inicial + ingresos/egresos + presupuesto + saldo final).
  5. **Comparativo Interanual y Reporte de Cartera de Votos:** comparar ingresos/egresos `Año N vs. Año N-1` (hoy `report-range.ts` prohíbe cruzar años) y listar votos activos con valor prometido, abonado, saldo pendiente y vencidos.

### Etapa 6 — Certificaciones y Cumplimiento Tributario (DIAN / Colombia)
- **Hoy:** el sistema ya cuenta con [`DON`](../backend/src/modules/certificates/infrastructure/prisma-certificate-donation.reader.ts) (`Certificado de donaciones`) y verificación QR. Sin embargo, al revisar el código real para una tesorería se detectaron 5 brechas clave:
  1. **Rigor tributario en Certificado de Donación (`DON`):** actualmente `PrismaCertificateDonationReader` suma **todos** los aportes `RECORDED` incluyendo `CASH` (efectivo). En Colombia (Arts. 125-2 y 257 del Estatuto Tributario), las donaciones con beneficio tributario deben realizarse mediante cheque, tarjeta, transferencia o consignación bancaria. Se recomienda ofrecer dos modalidades claras: **Constancia Congregacional de Aportes** (incluye todos los medios) y **Certificado Tributario de Donación** (filtra únicamente `BANK_TRANSFER`, `BANK_DEPOSIT`, `CARD` y lista referencia/medio).
  2. **Donantes externos y personas jurídicas:** hoy `DON` exige `memberId`; debe permitir certificar a donantes no miembros o empresas registradas como `Person` / entidad aportante.
  3. **Firmantes tributarios legales reales:** en [`certificate-document.ts`](../backend/src/modules/certificates/application/certificate-document.ts#L480-L486), la línea del Tesorero deja el nombre en `null` (*"no name is printed"*). Para certificados tributarios debe tomar automáticamente el nombre del **Tesorero vigente** (desde `DirectiveMember`/`UserRole`), más campos configurables en `LegalEntity` para **Representante Legal** y **Contador Público / Revisor Fiscal (con número de Tarjeta Profesional)**.
  4. **Emisión masiva anual de certificados:** en temporada de renta (enero–marzo), poder generar en lote todos los certificados `DON` del año anterior para los aportantes elegibles (descarga ZIP o envío masivo por correo con auditoría).
  5. **Nuevas certificaciones para Tesorería:** (a) **Estado de Cuenta / Paz y Salvo de Votos** por miembro; (b) **Resumen Anual de Asignaciones Pastorales (`LD`)** como soporte de ingresos del pastor y reporte distrital; (c) **Constancia Consolidada de Envíos Nacionales/Misioneros** hacia la denominación.

---

## 5. Auditoría Transversal de Arquitectura (SOLID, Clean Code, Patrones, Seguridad y Cloud)

### 5.1 Hallazgos P0 — Seguridad, Multi-Tenancy e Integridad Contable (Bloqueantes)

1. **Cadena crítica: Autorregistro público sin aprobación + Enumeración PII entre sedes:**
   - [`public.controller.ts`](../backend/src/modules/public/presentation/public.controller.ts) y [`prisma-congregation-registration.store.ts`](../backend/src/modules/public/infrastructure/prisma-congregation-registration.store.ts) activan de inmediato cualquier congregación autorregistrada (`isActive: true`, `acceptsApplications: true`) y otorgan `PASTOR`, `SECRETARY` y `TREASURER` sin aprobación de la denominación.
   - Una vez dentro de la denominación, [`prisma-people-search.repository.ts`](../backend/src/modules/membership/infrastructure/prisma-people-search.repository.ts#L97-L131) devuelve `{}` (sin filtro `congregationId`) en `FAMILY_CANDIDATE`, `CONTRIBUTOR` y `UNLINKED_PERSON`, permitiendo enumerar miembros de **todas las sedes** de la denominación (incluso desde una sede legítima A hacia la sede B).
   - *Corrección:* restringir las búsquedas de personas al `congregationId` activo (salvo alcance explícito `DENOMINATION`), y exigir estado `PENDING_APPROVAL` o código de invitación denominacional para activar sedes nuevas.
2. **Vulnerabilidades en Asistente IA y servidor MCP:**
   - **Escalamiento de permisos:** [`authenticate-mcp-token.use-case.ts`](../backend/src/modules/ai-assistant/application/use-cases/authenticate-mcp-token.use-case.ts#L52-L61) concede a todo token MCP **todos** los permisos del catálogo (incluyendo `attendance.write` y `tithe-settlements.write`), aunque un `PASTOR` que crea el token carece de ellos.
   - **Bypass de denominación suspendida:** [`prisma-ai-settings.repository.ts`](../backend/src/modules/ai-assistant/infrastructure/prisma-ai-settings.repository.ts#L178-L212) valida `congregation.isActive`, pero **nunca verifica `denomination.isActive && denomination.deletedAt === null`**.
   - **Amplificación DoS:** [`mcp-server.ts`](../backend/src/modules/ai-assistant/application/mcp/mcp-server.ts#L70-L87) procesa arreglos JSON-RPC batch sin límite máximo de elementos.
   - **Inyección de historial y costos:** `AiChatUseCase` acepta hasta 20 mensajes con turnos `assistant` controlados por el cliente sin cuota de gasto/tokens por sede y con timeout Anthropic de 90 s por ronda vs. `proxy_read_timeout 60s` en Nginx.
   - *Corrección:* limitar tokens MCP a permisos de lectura explícitos acotados al creador, verificar denominación y creador activos, imponer `MAX_BATCH_SIZE = 10`, validar `Origin`, auditar cada `tools/call` y controlar presupuestos de tokens.
3. **Bypass de separación de funciones en enlaces de restablecimiento:**
   - [`invitations.use-cases.ts`](../backend/src/modules/users/application/invitations.use-cases.ts#L323-L406) retorna en JSON el enlace en claro de `PASSWORD_RESET` incluso en producción y la ruta `POST /api/users/:userId/reset-link` no tiene `@RateLimit`. Un `DENOMINATION_ADMIN` (sin permisos contables) puede generar el enlace de un `TREASURER` y tomar su cuenta.
   - *Corrección:* entregar `PASSWORD_RESET` exclusivamente por correo al titular cuando SMTP esté configurado (sin devolver el enlace en respuesta HTTP) y añadir `@RateLimit`.
4. **Usuarios desactivados (`isActive = false`) conservan acceso parcial:**
   - [`prisma-session-validator.ts`](../backend/src/infrastructure/prisma/prisma-session-validator.ts#L14-L29) y `EmailVerifiedGuard` no comprueban `user.isActive`; en rutas sin `@RequirePermissions` un usuario desactivado sigue operando. Además falta endpoint para desactivar/reactivar usuarios y revocar sesiones.
5. **Condiciones de carrera (TOCTOU) y exactitud contable:**
   - `PeriodCloseService`, `FundsService`, `CashMovementsService.record`, `RecordContributionUseCase` y `ConsolidationService` validan estado de periodo/aportes/movimientos **fuera de `$transaction`**. Deben moverse dentro de la transacción con bloqueo pesimista `FOR UPDATE` (patrón ya usado en `RecordPastoralTerm`).
   - Reversas cross-año en [`prisma-budget.reader.ts`](../backend/src/modules/budgets/infrastructure/prisma-budget.reader.ts#L41) alteran retroactivamente la ejecución presupuestal del año cerrado; comprobantes `LD` anulados duplican `linesAmount` en `PrismaVoucherReadRepository`; `CashMovementsService.reverse` permite fechar antes del movimiento original; `SaveBudgetLineUseCase` no redondea a centavos antes de guardar.

### 5.2 Hallazgos P1 — Rendimiento, Observabilidad y Cloud / DevOps

1. **Cuellos de botella SQL y Redis subutilizado:**
   - `MembershipSummaryTool` ([`ai-tools.ts`](../backend/src/modules/ai-assistant/application/tools/ai-tools.ts#L290-L316)) ejecuta **24 queries SQL** en una sola invocación descartando la mayoría de filas; `GetFinancialReportUseCase` dispara hasta 12 `groupBy` separados en lugar de agrupar por `MONTH(posted_on)`; `TitheRulesService.toViews` tiene patrón `1 + N`; cada petición autenticada ejecuta 3–4 queries de sesión/permisos sin caché y `CatalogsController` hace 6 queries solo para calcular el `ETag`.
   - `RedisService` solo se usa para *rate-limiting* y *healthcheck*; debe incorporarse caché de catálogos estáticos y snapshot breve de sesión/RBAC con invalidación por evento.
   - `audit-logs` permite escanear toda la tabla si falta `from` o `to`; `GetAttendanceStats` agrega sesiones en memoria con complejidad O(n²).
2. **Endurecimiento Cloud / Docker / CI-CD (`P0/P1` de despliegue):**
   - El [`Dockerfile`](../Dockerfile) unificado de producción ejecuta Nginx + Node como **`root`**, incluye todos los `devDependencies` y el `src/` TypeScript, y [`entrypoint.prod.sh`](../docker/entrypoint.prod.sh) ejecuta la API usando el usuario dueño del esquema (anulando el usuario DML de mínimo privilegio `APP_DB_USER` definido en `docker-compose.prod.yml`).
   - [`docker-compose.prod.yml`](../docker-compose.prod.yml) **no monta volumen persistente para `STORAGE_DIR`** (los logos subidos se pierden en cada redespliegue) y omite `CERTIFICATE_VERIFICATION_SECRET`, `AI_SECRETS_KEY`, `STORAGE_DRIVER` y `STORAGE_DIR`.
   - Healthchecks apuntan a `/api/health` (liveness estático) en vez de `/api/health/ready` (verificación real de MariaDB + Redis).
   - [`ci-cd.yml`](../.github/workflows/ci-cd.yml) dispara CD a producción desde la rama `feat/backend-frontend` (inyectando `refs/heads/main`) y **nunca ejecuta `test:e2e` ni `lint:check`**.
   - Nginx (`dokploy.conf`) tiene `proxy_read_timeout 60s` incompatible con turnos largos de IA (90 s+), y le falta `Strict-Transport-Security` en `app.iglesia238.com` y `api.iglesia238.com`.
   - Falta estrategia automatizada de backups cifrados off-host (`TEC-02`).
3. **Observabilidad y privacidad en logs:**
   - Falta `X-Request-Id` / correlación en logs, access logging estructurado y métricas Prometheus/OpenTelemetry.
   - [`sensitive-data-redactor.ts`](../backend/src/common/logging/sensitive-data-redactor.ts) no redacta claves `sk-ant-...` ni tokens `i238_mcp_...` ni campos socioeconómicos Ley 1581 (`sisben`, `displaced`, `occupation`); `records.controllers.ts` omite `@ClientIp()` en todas sus mutaciones.

### 5.3 Hallazgos P2 — SOLID, Patrones de Diseño, BD y Frontend Angular

| Principio / Dimensión | Hallazgo concreto | Patrón / Mejora recomendada |
| --- | --- | --- |
| **DIP + Acoplamiento (`contributions <-> vows`)** | `VowsModule` exporta clase concreta `PrismaVowPledgeLedger` inyectada en `PrismaContributionsRepository`, mientras `PrismaVowsRepository` importa código desde `contributions/infrastructure/`. | Definir puerto `VowPledgeLedgerPort` (token Symbol) en `common/accounting/` para invertir ambas dependencias. |
| **ISP (Interfaces gordas)** | `CashBookRepository` (20 métodos), `ContributionsRepository` y `VowsRepository` mezclan lectura, escritura y catálogos. | Segregar en puertos `*Reader` y `*Writer` (CQRS ligero como ya hacen `budgets` y `tithe-settlements`). |
| **SRP + Capas (Domain Leakage)** | Lógica de negocio dentro de adaptadores Prisma (`carryOpeningBalances`, `PrismaTitheSettlementWriter` con `new Date()`, `cancelReasonOf` leyendo `audit_logs`, `PrismaFinancialDataReader.contributionWhere`). | Mover reglas a Domain Services (`FundBalanceCalculator`, `OpeningBalancePolicy`) e inyectar siempre `Clock`. |
| **OCP (Configuración rígida)** | Códigos `'530505'`/`'530510'` y nombre `'Fondo Local'` hardcodeados en `tithe-settlement.config.ts`; `ROLE_SCOPE_KIND` y `chk_user_roles_scope` rígidos a 5 roles. | Referencias por FK configurable en `TitheSettlementRule` y política de roles extensible por metadata. |
| **God Repository (`membership-applications`)** | `prisma-membership-registry.ts` (947 líneas) escribe directo en 10 tablas de `membership/`, duplicando código y con `findOrCreate*` sin captura de `P2002`. | Delegar altas a fachadas de `MembershipModule` y capturar `P2002` idempotentemente. |
| **Calidad de Esquema BD** | Sin `currencyCode CHAR(3)` en `LegalEntity`/`Congregation`; `AttendanceCount` sin `denominationId`; colisión de `deletedAt` + `UNIQUE`; faltan índices compuestos y `CHECK` de orden de fechas; `ai.prisma` falta en `CONTEXT_ORDER` de `schema-docs.ts`. | Agregar `currencyCode`, `denominationId`, `activeKey` en entidades con `deletedAt`, índices compuestos y actualizar `schema-docs.ts` + diccionario. |
| **Higiene Backend** | 7 paquetes muertos (`passport*`, `@fastify/static`), 3 pipes de ID distintos (`PositiveIntPipe` / `IdPipe` / `ParseIntPipe`), identificadores en español en `ai-tools.ts` (`AiSedeRecord`, `findSede`, claves de entrada/salida). | Limpiar dependencias, estandarizar `PositiveIntPipe` y renombrar identificadores internos al inglés. |
| **Pruebas reales en BD** | 13/13 `*.e2e-spec.ts` usan stubs de `PrismaService` y `RedisService` sobre >6.000 líneas de fakes en memoria. | Suite de integración contra MariaDB 11.8 + Redis 8 en CI verificando `CHECK`s, FKs compuestas, `FOR UPDATE` y migraciones. |
| **Frontend DRY / Acoplamiento** | 2 pickers de municipio (751 líneas + cruce `membership -> organization`) y 4 pickers de persona (546 líneas); 4 formas de debounce; `CommandState` y `YearMonth` duplicados. | Promover `MunicipalityPickerComponent` y `PersonAutocompleteComponent` (con ARIA combobox) a `shared/ui/`, y utilidades a `shared/utils/`. |
| **Frontend Consistencia, UX y Perf** | 4 páginas recientes (`ai-settings`, `ai-chat`, `certificate-templates`, `branding`) no usan `<app-page-header>`, `<app-error-banner>` ni `rxResource`; `MembersPage` busca sin debounce; `UserRolesPage` dispara 5 requests al montar; `AccountingSetupPage` carga 6 `rxResource` eager; monolitos >400L y `_components.scss` (789L); `CustomTooltipDirective` registra 45+ listeners globales; faltan `<app-character-counter>` y `<app-text-suggestion>` en los 14 `<textarea>`; faltan specs en `budget.page`, `tithe-settlements.page` y `shared/ui`. | Estandarizar las 4 páginas, añadir debounce y carga diferida de pestañas, consolidar endpoint KPI de usuarios, particionar SCSS y monolitos, optimizar `CustomTooltipDirective` y completar cobertura Vitest. |
| **Documentación y Pre-Lanzamiento** | `Checklist de Pre-Lanzamiento.mdx` vacío (0 bytes); `2026-11-05-2342-modelo-de-datos.md` desactualizado (71 vs 73 tablas); `GETTING-STARTED.md` / `INITIALIZATION-SUMMARY.md` obsoletos; imprecisiones en `README.md` y `landing/`. | Sincronizar diccionario (`npm run db:dictionary`), archivar guías de 2025 y completar el checklist de pre-lanzamiento. |

---

## 6. Plan de Implementación con Metodología SCRUM (Sprints 9–15)

Dando continuidad al [Plan de Implementación Scrum base](2026-11-02-0215-plan-implementacion-scrum.md) (Sprints 0–8, versión `0.24.0`), se definen **6 nuevas Épicas (`H` a `M`)** ejecutadas en **7 Sprints de 2 semanas** (Sprints 9 a 15), priorizadas para habilitar primero seguridad e integridad contable, luego el **Go-Live operativo del Tesorero**, y posteriormente el módulo completo de **Directivas** y la deuda de escalabilidad.

### 6.1 Marco Scrum y Definición de Terminado (DoD) ampliada

- **Duración del Sprint:** 2 semanas · **Estimación:** Fibonacci (1, 2, 3, 5, 8; historias >8 se dividen).
- **DoD adicional obligatorio para Sprints 9–15:**
  - [ ] Identificadores de código y BD en **inglés**; textos visibles al usuario y comentarios en **español**.
  - [ ] Pruebas unitarias + pruebas e2e + prueba de aislamiento cross-sede / cross-denominación.
  - [ ] Cero usos de atributo `title` nativo (`node scripts/check-native-title.js` en verde) y cero `console.log`.
  - [ ] Formularios con redacción libre incluyen `<app-character-counter>` y `<app-text-suggestion>` donde aplique.
  - [ ] CI en verde (`lint:check`, `typecheck`, `test`, `test:e2e`, `build` y `db:comments:check`).
  - [ ] Versionado SemVer sincronizado en `package.json`, `environment.ts`, `CHANGELOG.md` y `README.md`.

### 6.2 Backlog por Épicas e Historias de Usuario

#### Épica H — Blindaje de Seguridad, Integridad Contable y Producción (P0) · ~34 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **H-01** | Cerrar enumeración cross-sede y endurecer autorregistro público | Back | 5 | `FAMILY_CANDIDATE`, `CONTRIBUTOR` y `UNLINKED_PERSON` filtran por `congregationId` salvo alcance `DENOMINATION`; autorregistro exige aprobación o código de invitación antes de activar accesos y listado público. |
| **H-02** | Endurecer IA/MCP (permisos mínimos, denominación activa, batch limit y timeouts) | Back/Infra | 5 | Tokens MCP restringidos al subconjunto de lectura del creador (`attendance.read`, `tithe-settlements.read`); validación de `denomination.isActive`; límite batch JSON-RPC (`<= 10`); validación de `Origin`; auditoría por `tools/call`; timeout Nginx IA ajustado. |
| **H-03** | Corregir `PASSWORD_RESET` en claro, verificación de `user.isActive` y baja de usuarios | Back/Front | 5 | Con SMTP activo el enlace reset nunca se retorna en JSON; `@RateLimit` en `reset-link`; `JwtAuthGuard` verifica `user.isActive`; endpoint transaccional de desactivación con revocación de sesiones y tokens. |
| **H-04** | Corregir bugs de cierre diciembre (`carryOpeningBalances`), abismo 1 de enero y sobreescritura | Back | 8 | `carryOpeningBalances` reconcilia y actualiza saldos provisionales sin perder montos de diciembre; bloqueo de apertura/edición protegido por `OpeningBalancePolicy`; proyección provisional de enero cuando dic. `Y-1` sigue abierto; soporte a saldo negativo arrastrado. |
| **H-05** | Eliminar condiciones de carrera TOCTOU y errores de reversas / presupuestos / `LD` | Back | 5 | Validaciones de periodo, movimientos y consolidación dentro de `$transaction` con `FOR UPDATE`; `reversal.postedOn >= original.postedOn`; `PrismaBudgetReader` y `PrismaVoucherReadRepository` netean correctamente por periodo/dirección; `SaveBudgetLineUseCase` redondea con `Money`. |
| **H-06** | Corregir fuga de alcance en catálogos contables (`setup.controllers.ts`) | Back/Front | 3 | Solo `DENOMINATION_ADMIN` (o alcance denominación) muta catálogos denominacionales globales; fondos locales pertenecen exclusivamente a su sede. |
| **H-07** | Endurecer `Dockerfile`, `docker-compose.prod.yml` y `ci-cd.yml` | DevOps | 3 | Contenedor sin `root`, sin `src/` ni `devDependencies`; usuario DML `APP_DB_USER` respetado en API; volumen persistente `storage_data` + `AI_SECRETS_KEY`/`CERTIFICATE_VERIFICATION_SECRET`; healthchecks a `/api/health/ready`; HSTS en todos los hosts; CD solo desde `main`/tags con `test:e2e` y `lint:check` en CI. |

#### Épica I — Arranque de Tesorería, Cajas/Bancos y Saldos Iniciales v2 (P0/P1) · ~32 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **I-01** | Modelo `TreasuryAccount` (Cajas y Bancos), `currencyCode` y `Fund` con alcance dual | BD/Back | 8 | Migración con `treasury_accounts`, `currency_code` en `legal_entities`/`congregations`, `scope`/`congregation_id` en `funds`, y columnas de trazabilidad en `fund_opening_balances` (`effective_on`, `source`, `acta_reference`, `locked_at`). |
| **I-02** | Servicio `OpeningBalancesService` y endpoint masivo `PUT /api/accounting/opening-balances` | Back | 5 | Desacoplado de `FundsService`; valida ecuación `Σ Cajas/Bancos = Σ Fondos/Directivas`; soporta fecha de corte a mitad de año y carga de años históricos anteriores; auditado con `OpeningBalancePolicy`. |
| **I-03** | Unificar `FundBalanceCalculator` en `common/accounting/` | Back | 3 | Elimina las 4 implementaciones duplicadas; alimenta `CashBook`, `Reports`, `Dashboard` y `PeriodClose` con una sola fuente de verdad. |
| **I-04** | Entidad y flujo de `InternalTransfer` (`TR`) entre fondos y cajas/bancos | Back/Front | 5 | Registra traslados atómicos (`OUT` + `IN` ligados) con comprobante `TR` sin inflar ingresos ni egresos operativos en reportes. |
| **I-05** | Acta Digital de Recepción / Empalme de Tesorería (Día 0) y cartera heredada | Back/Front | 5 | Registra tesorero saliente, entrante, pastor, fiscal, arqueo inicial, saldos de apertura y cuentas por pagar iniciales, generando PDF oficial de recepción. |
| **I-06** | Wizard Guiado de Puesta en Marcha Contable y matriz de saldos iniciales en Angular | Front | 6 | Reemplaza la edición modal 1 a 1; muestra candados visibles por fondo, indicador de cuadre en vivo Cajas vs. Fondos, selector de año (sin `?? 2026` ni `COP` hardcodeado) y alertas en `todos()` antes de abrir el primer periodo. |

#### Épica J — Operación Diaria de Tesorería, Soportes y Control del Fiscal (P1) · ~31 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **J-01** | Beneficiario/tercero, medio de pago, cuenta custodia y firma "Recibí conforme" en `CE` | BD/Back/Front | 5 | `CashTransaction` registra `treasuryAccountId`, `paymentMethod`, `payeeName`, `payeeDocument`, `externalDocumentRef`; PDF de `CE` imprime bloque de recepción con cédula. |
| **J-02** | Planilla rápida de conteo dominical (captura en lote de aportes + Acta de Conteo) | Back/Front | 8 | Grilla de carga rápida de múltiples sobres en una transacción con cuadre por denominación de efectivo/transferencia, 2 testigos y emisión de recibos `REC`. |
| **J-03** | Soportes digitales adjuntos en comprobantes y adaptador S3 en `FileStorage` | Back/Front | 5 | Carga de PDF/imagen (facturas, tirillas) ligada a `Voucher` / `CashTransaction` con hash SHA-256, descarga segura con verificación de permisos y soporte `STORAGE_DRIVER=s3` para producción. |
| **J-04** | Conciliación Bancaria mensual, Arqueo de Caja y resumen completo en cierre de periodo | Back/Front | 5 | Pantalla mensual de conciliación por `TreasuryAccount` (saldo libros vs. extracto + arqueo físico) y `ClosePeriodDialogComponent` muestra todos los fondos y cajas antes de cerrar el mes. |
| **J-05** | Control de Caja Menor, anticipos por legalizar y plantillas de egresos recurrentes | Back/Front | 5 | Plantillas de pagos fijos mensuales y seguimiento de anticipos entregados pendientes de factura. |
| **J-06** | Rol `FISCAL` (solo lectura) + habilitar lectura contable para `PASTOR` y `DENOMINATION_ADMIN` | Back/Front | 3 | Nuevo rol `FISCAL` en seed; `ACCESS` actualizado para activar modo solo lectura (`<app-read-only-notice>`) en contabilidad para Pastor/Fiscal/Admin denominación; `cash-balance.widgets` visible con `reports.read`. |

#### Épica K — Informes Financieros Oficiales y Certificaciones Tributarias (P1) · ~34 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **K-01** | Informe Financiero Oficial en PDF (con firmas Tesorero/Pastor/Fiscal) y Excel `.xlsx` | Back/Front | 8 | `GET /api/reports/financial.pdf` y `.xlsx` usando motor PDFKit + branding denominacional + desglose por fondo, cuentas y medio de pago. |
| **K-02** | Exportación de Ejecución Presupuestal en PDF y Excel + comparativo interanual | Back/Front | 5 | Exporta presupuesto fijo y por comités con desviaciones %; `report-range` habilita comparativo `Año N vs. Año N-1`. |
| **K-03** | Paquete de Cierre Mensual Consolidado (PDF único) y Libro de Caja Multi-Fondo | Back/Front | 5 | Descarga en 1 archivo PDF para Junta/Distrito: Informe Financiero + Libro de Caja consolidado + Liquidaciones `LD` + Ejecución Presupuestal. |
| **K-04** | Certificado `DON` tributario (Art. 125-2/257 E.T.), donantes externos y firmantes legales | BD/Back/Front | 8 | Separa modalidad tributaria (solo pagos bancarizados con referencias) vs. constancia general; admite `Person` no miembro; incluye nombre del Tesorero vigente + Representante Legal + Contador/Revisor Fiscal (T.P.) en `LegalEntity`. |
| **K-05** | Emisión masiva anual de certificados `DON` (ZIP + envío por correo) | Back/Front | 5 | Job/endpoint por sede para generar y descargar/enviar en lote certificados de todos los aportantes del año fiscal, registrado en auditoría. |
| **K-06** | Nuevas certificaciones/reportes: Paz y Salvo de Votos, Resumen Pastoral `LD` y Reporte de Cartera de Votos | Back/Front | 3 | PDF de estado de cuenta de votos, resumen anual de asignaciones pastorales (`pastorId` ya poblado) y listado de cartera de votos activos/vencidos. |

#### Épica L — Directivas, Integrantes, Vigencias y Relevos (`governance`) (P1/P2) · ~34 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **L-01** | Modelo de dominio y esquema `governance` (`Directive`, `DirectiveRole`, `DirectiveTerm`, `DirectiveMember`, `DirectiveHandover`) | BD/Back | 8 | Migración con FKs compuestas `(denomination_id, congregation_id)` y restricciones `active_key` + `CHECK` de fechas; decide disposición final de la hipótesis `ministries.prisma`. |
| **L-02** | CRUD de Directivas, Catálogo de Cargos y Catálogos pendientes (`ChurchPosition`, `PastoralRank`) | Back/Front | 5 | Gestión de directivas por sede (vinculadas opcionalmente a `Fund`) y CRUD administrativo de cargos/grados hoy inexistente en frontend. |
| **L-03** | Gestión de vigencias, relevo anual atómico y reemplazos interinos de integrantes | Back/Front | 8 | Casos de uso `RenewDirectiveTermUseCase` y `ReplaceDirectiveMemberUseCase`; historial completo con `replacesMemberId` y motivo; cierre automático ante baja/traslado de miembro vía evento de dominio. |
| **L-04** | Actas de Empalme de Directiva y Reporte de Rendición de Cuentas por Directiva | Back/Front | 5 | PDF oficial del cambio de directiva con nómina saliente, entrante, saldo de entrega del fondo y resumen financiero de gestión por directiva. |
| **L-05** | Gestión local de usuarios/roles por `PASTOR` y permisos acotados por Directiva/Fondo | Back/Front | 5 | `PASTOR` gestiona roles de su propia sede (sin escalar a admin); soporte opcional de `COMMITTEE_TREASURER` acotado al `fundId` de su directiva; revocación guiada al cerrar cargos. |
| **L-06** | Consolidar módulo de `TitheSettlement` (poblar `pastorId`, FKs en `TitheSettlementRule`, soporte de giro) | Back/Front | 3 | Elimina códigos `'530505'`/`'530510'` y `'Fondo Local'` hardcodeados; toma pastor activo desde `PastoralTerm` y adjunta soporte del envío nacional. |

#### Épica M — Escalabilidad, Refactor SOLID/DRY, Observabilidad y Pruebas Reales (P2) · ~29 pts

| ID | Historia / Tarea | Capa | Pts | Criterios de Aceptación clave |
| --- | --- | --- | --- | --- |
| **M-01** | Caché Redis (catálogos + sesión/RBAC) y eliminación de queries N+1 (`MembershipSummaryTool`, reportes, `TitheRules`, `audit-logs`) | Back | 5 | Reducción de queries por request de 3–4 a 0–1 en hit; `MembershipSummaryTool` pasa de 24 queries a 1 consulta agregada; `audit-logs` exige rango acotado por defecto; `GetAttendanceStats` agrega en SQL. |
| **M-02** | Suite de integración real contra MariaDB 11.8 + Redis 8 en CI (`TEC-01` completo) | Back/CI | 5 | Pipeline CI levanta servicios MariaDB y Redis ejecutando migraciones, seed, tests de `CHECK` constraints, FKs compuestas, `FOR UPDATE` y `test:e2e`. |
| **M-03** | Refactorización SOLID/CQRS backend (`VowPledgeLedgerPort`, dividir repos gordos y `PrismaMembershipRegistry`) | Back | 5 | Elimina acoplamiento bidireccional `contributions <-> vows`; divide `CashBookRepository` en `Reader`/`Writer`; extrae escritura de `PrismaMembershipRegistry` (947L) a fachadas de `MembershipModule`; limpia 7 dependencias muertas y uniforma `PositiveIntPipe`. |
| **M-04** | Deduplicación y optimización Frontend (pickers compartidos, 4 páginas estándar, perf, tooltips, IA en textareas y specs) | Front | 8 | Unifica `MunicipalityPickerComponent` y `PersonAutocompleteComponent` en `shared/ui/`; migra las 4 páginas imperativas a `rxResource` + `<app-page-header>`; añade debounce en `MembersPage`, KPI único en `UserRolesPage`, carga diferida de pestañas en `AccountingSetupPage`, `<app-character-counter>`/`<app-text-suggestion>` en textareas y specs faltantes. |
| **M-05** | Observabilidad (`X-Request-Id`, métricas, redacción PII ampliada) y Backups cifrados off-host (`TEC-02`) | Back/DevOps | 3 | Trazabilidad por `requestId`; redacción de `sk-ant-`/`i238_mcp_` y Ley 1581; script/cron automatizado de respaldo cifrado de MariaDB + `storage/` con prueba de restauración documentada. |
| **M-06** | Sincronización documental, diccionario de datos (`ai` incluido) y `Checklist de Pre-Lanzamiento.mdx` | Docs | 3 | Regeneración `npm run db:dictionary`; archivo de docs obsoletos de 2025; actualización de `README.md`, `landing/` y diligenciamiento completo de `resources/prompts/Checklist de Pre-Lanzamiento.mdx`. |

### 6.3 Cronograma de Sprints (Sprints 9–15)

```mermaid
flowchart LR
  S9["Sprint 9 (Sem 1-2): Epica H - Blindaje P0"] --> S10["Sprint 10 (Sem 3-4): Epica I - Cajas y Saldos Iniciales v2"]
  S10 --> S11["Sprint 11 (Sem 5-6): Epicas J+K - HITO GO-LIVE TESORERO"]
  S11 --> S12["Sprint 12 (Sem 7-8): Cierre K + Inicio L (Directivas)"]
  S12 --> S13["Sprint 13 (Sem 9-10): Cierre Epica L - HITO GOBIERNO COMPLETO"]
  S13 --> S14["Sprint 14 (Sem 11-12): Epica M (Redis, N+1, DB Tests, CQRS)"]
  S14 --> S15["Sprint 15 (Sem 13-14): Cierre M (Frontend DRY, Backups TEC-02, Docs)"]
```

| Sprint | Semanas | Épicas / Historias | Incremento entregable |
| --- | --- | --- | --- |
| **Sprint 9** | 1–2 | `H-01` a `H-07` (~34 pts) | Plataforma blindada en seguridad multi-sede, MCP, integridad contable transaccional y despliegue Docker/CI seguro. |
| **Sprint 10** | 3–4 | `I-01` a `I-06` (~32 pts) | Arranque contable completo: Cajas/Bancos, Saldos Iniciales v2 con fecha de corte y cuadre, Transferencias `TR`, Acta de Empalme y Wizard de Apertura. |
| **Sprint 11** | 5–6 | `J-01`..`J-04`, `J-06`, `K-01`, `K-02`, `K-04` (~42 pts / ajustar a capacidad) | **HITO 1 — GO-LIVE TESORERO:** Operación real completa desde Día 0: beneficiario en `CE`, conteo dominical en lote, soportes adjuntos, conciliación bancaria, Rol `FISCAL`, Informes Oficiales PDF/Excel y Certificado `DON` tributario. |
| **Sprint 12** | 7–8 | `J-05`, `K-03`, `K-05`, `K-06`, `L-01`, `L-02` (~31 pts) | Paquete de cierre mensual, emisión masiva anual `DON`, certificados de votos/pastor, caja menor y modelo base de Directivas y catálogos. |
| **Sprint 13** | 9–10 | `L-03` a `L-06` (~21 pts) | **HITO 2 — GOBIERNO COMPLETO:** Directivas, integrantes, relevos anuales, reemplazos interinos, actas de empalme, gestión local por Pastor y permisos por directiva/fondo. |
| **Sprint 14** | 11–12 | `M-01` a `M-03` (~15 pts) | Caché Redis, corrección de N+1, pruebas reales contra MariaDB/Redis en CI y refactorización CQRS/DIP backend. |
| **Sprint 15** | 13–14 | `M-04` a `M-06` (~14 pts) | Deduplicación frontend, observabilidad, backups cifrados off-host (`TEC-02`), diccionario actualizado y Checklist Pre-Lanzamiento completo. |

*(Nota de capacidad: si el equipo ejecuta ~28–32 puntos por sprint de 2 semanas, las historias `K-02` o `J-04` del Sprint 11 pueden desplazarse al Sprint 12 sin comprometer el Hito de Go-Live de Tesorería.)*

---

## 7. Guía Práctica para el Tesorero Entrante y Decisiones de Producto

### 7.1 Checklist operativo del Tesorero (Día 0 → Mes 1 → Cierre Anual)

1. **Al recibir el cargo (Día 0 — Empalme):**
   - Exigir arqueo físico del efectivo (Caja General, Caja Menor y cajas en poder de Directivas) y extracto bancario oficial a la fecha de corte.
   - Cuadrar que la suma de efectivo + bancos coincida exactamente con la suma de saldos por Fondo/Directiva recibidos (`Fondo Local`, `Dorcas`, `Jóvenes`, `Construcción`, `Escuela Dominical`, etc.).
   - Si el periodo contable viene desde el 1 de enero del año en curso y aún no hay movimientos en el sistema, cargar todos los saldos iniciales **antes** de registrar el primer comprobante para evitar el bloqueo `openingLocked`.
   - Verificar que el **Pastor** y los datos de **Razón Social (`NIT`)** estén vigentes y correctos para la emisión de recibos, liquidaciones y certificados.
2. **Operación semanal (cada culto):**
   - Registrar diezmos, ofrendas, primicias y abonos de votos con su medio de pago real (`Efectivo`, `Transferencia`, `Consignación`, `Datáfono`) y referencia bancaria cuando aplique.
   - Consolidar los aportes en el Libro de Caja (`CI`) antes del cierre del mes y verificar que cada egreso (`CE`) tenga soporte físico/digital y firma de recibido.
   - Realizar la liquidación periódica del diezmo (`LD`) sin solapar rangos de fechas.
3. **Cierre mensual:**
   - Confirmar que **cero aportes** queden pendientes de consolidar en el mes.
   - Conciliar el saldo del sistema contra extractos bancarios y arqueo de caja.
   - Cerrar el mes en estricto orden cronológico; generar y archivar el paquete mensual firmado por Tesorería, Pastor y Fiscal.
4. **Cierre anual (diciembre) y temporada de certificaciones (enero–marzo):**
   - Cerrar diciembre **antes** de editar o crear fondos en el año nuevo (para evitar el bug actual `H-04` de `carryOpeningBalances`) y verificar que los saldos iniciales del año `Y + 1` coincidan centavo a centavo con los cierres al 31 de diciembre del año `Y`.
   - Emitir los certificados anuales de donaciones (`DON`) verificando previamente los requisitos bancarios y datos tributarios del donante y de la razón social.

### 7.2 Decisiones de Producto (Product Owner) requeridas antes de implementar

Antes de escribir las migraciones de las Épicas `I`, `K` y `L`, el Product Owner debe confirmar estas 6 definiciones:

| # | Decisión abierta | Opciones y recomendación arquitectónica |
| --- | --- | --- |
| **1** | **Alcance de Directivas y Fondos** | **Recomendado:** Plantilla sugerida por denominación + autonomía total por sede para activar, nombrar y crear directivas/fondos locales sin afectar a otras sedes. |
| **2** | **Custodia del dinero de las Directivas** | **Recomendado:** Modelo flexible por sede: una directiva puede compartir la caja/banco general (separación lógica por fondo) o tener asignada una `TreasuryAccount` propia con arqueo en su acta de entrega. |
| **3** | **Permisos de Pastor, Fiscal y Directivas** | **Recomendado:** `PASTOR` administra roles dentro de su propia sede; crear rol `FISCAL` (solo lectura total en contabilidad/auditoría); permitir permiso opcional acotado a una directiva/fondo (`COMMITTEE_TREASURER`). |
| **4** | **Fecha de corte y años históricos** | **Recomendado:** Soportar carga de saldo inicial en cualquier fecha de corte dentro del año (`effectiveOn`) y permitir cargar/cerrar periodos de años anteriores para migraciones desde Excel. |
| **5** | **Modalidad tributaria en Certificado `DON`** | **Recomendado:** Distinguir en la emisión entre *Certificado Tributario de Donaciones* (solo medios bancarizados conforme a Arts. 125-2 / 257 E.T. en Colombia) y *Constancia de Aportes* (incluyendo efectivo), además de soportar donantes no miembros. |
| **6** | **Almacenamiento de soportes adjuntos en producción** | **Recomendado:** Implementar adaptador S3/R2 en `FILE_STORAGE` (`STORAGE_DRIVER=s3`) para recibos/facturas/logos en producción, manteniendo almacenamiento local persistente como respaldo para despliegues sencillos en un único servidor. |
