-- CreateTable
CREATE TABLE `congregation_spaces` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede propietaria del espacio físico (FK compuesta a congregations.id).',
    `name` VARCHAR(100) NOT NULL COMMENT 'Nombre del espacio (Templo Principal, Salón Dorcas, Auditorio Infantil, Virtual).',
    `capacity` INTEGER NULL COMMENT 'Capacidad estimada de asistentes; nula si no aplica.',
    `color_token` VARCHAR(24) NOT NULL DEFAULT 'slate' COMMENT 'Código de color visual para el calendario (token lógico de paleta, sin hex libre).',
    `is_exclusive` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si el espacio está previsto para un solo evento principal; si otro evento coincide en fecha y horario, el motor emite advertencia WARNING no bloqueante.',
    `is_active` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si el espacio sigue disponible para nuevas reservas.',

    UNIQUE INDEX `uq_cs_cong_name`(`congregation_id`, `name`),
    UNIQUE INDEX `uq_cs_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Espacio físico o modalidad de la sede (Templo principal, Salón juvenil, Parque, Virtual) para detectar cruces de reserva en el cronograma anual.';

-- CreateTable
CREATE TABLE `annual_schedules` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede dueña del cronograma anual (FK compuesta a congregations.id).',
    `year` INTEGER NOT NULL COMMENT 'Año calendario del cronograma (cuatro dígitos).',
    `status` ENUM('DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'CLOSED') NOT NULL DEFAULT 'DRAFT' COMMENT 'Estado del cronograma anual: DRAFT, IN_REVIEW, APPROVED, PUBLISHED o CLOSED.',
    `approval_acta_ref` VARCHAR(120) NULL COMMENT 'Número o referencia del acta de Junta Local que aprobó el cronograma del año; opcional.',
    `approved_at` DATETIME(3) NULL COMMENT 'Fecha y hora de aprobación por la Junta Local (UTC); nula si aún no se aprueba.',
    `approved_by_id` INTEGER NULL COMMENT 'Usuario que registró la aprobación de la Junta (FK a users.id).',
    `published_at` DATETIME(3) NULL COMMENT 'Fecha y hora de publicación oficial del cronograma vigente (UTC); nula mientras no se publica.',
    `closed_at` DATETIME(3) NULL COMMENT 'Fecha y hora de cierre anual definitivo (UTC); nula mientras sigue vigente.',
    `notes` VARCHAR(500) NULL COMMENT 'Notas generales o lema anual del cronograma congregacional; opcional.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    UNIQUE INDEX `uq_as_cong_year`(`congregation_id`, `year`),
    UNIQUE INDEX `uq_as_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Cronograma maestro anual de una sede; consolida todos los planes cargados por Secretaría y aprobados por Junta Local para los 12 meses del año.';

-- CreateTable
CREATE TABLE `directive_work_plans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece el plan (FK compuesta a congregations.id).',
    `annual_schedule_id` INTEGER NOT NULL COMMENT 'Cronograma anual maestro al que se somete este plan (FK compuesta a annual_schedules.id).',
    `directive_id` INTEGER NOT NULL COMMENT 'Directiva o comité autor del plan (FK compuesta a directives.id).',
    `directive_term_id` INTEGER NULL COMMENT 'Vigencia de la directiva asociada, cuando existe vigencia formal (FK compuesta a directive_terms.id).',
    `objective` VARCHAR(600) NULL COMMENT 'Objetivo general o enfoque espiritual del plan de trabajo anual; opcional.',
    `status` ENUM('DRAFT', 'PENDING_REVIEW', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'REVIEWED', 'CLOSED') NOT NULL DEFAULT 'DRAFT' COMMENT 'Estado del plan ante la Junta Local: DRAFT, PENDING_REVIEW, UNDER_REVIEW, CHANGES_REQUESTED, REVIEWED o CLOSED.',
    `received_on` DATE NULL COMMENT 'Fecha en que la directiva entregó físicamente o por medio digital su plan de trabajo a Secretaría (ISO, sin hora).',
    `received_channel` ENUM('PHYSICAL', 'DOCUMENT', 'SPREADSHEET', 'WHATSAPP', 'EMAIL', 'IN_MEETING') NULL COMMENT 'Canal de recepción externa del plan (PHYSICAL, DOCUMENT, SPREADSHEET, WHATSAPP, EMAIL o IN_MEETING).',
    `presenter_label` VARCHAR(120) NULL COMMENT 'Nombre o cargo de referencia de quien entregó el plan por la directiva; informativo y excluido de auditoría PII.',
    `loaded_by_id` INTEGER NULL COMMENT 'Usuario de Secretaría o Pastor que cargó el plan en el sistema (FK a users.id).',
    `submitted_for_review_at` DATETIME(3) NULL COMMENT 'Fecha y hora en que Secretaría radicó el plan para revisión de Junta Local (UTC).',
    `review_acta_ref` VARCHAR(120) NULL COMMENT 'Referencia del acta de revisión de Junta Local; opcional.',
    `review_summary` VARCHAR(500) NULL COMMENT 'Observaciones globales de la Junta Local sobre el plan; opcional.',
    `reviewed_at` DATETIME(3) NULL COMMENT 'Fecha y hora de última revisión de Junta Local (UTC).',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_dwp_cong_status`(`congregation_id`, `status`),
    UNIQUE INDEX `uq_dwp_schedule_directive`(`annual_schedule_id`, `directive_id`),
    UNIQUE INDEX `uq_dwp_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Plan de trabajo anual entregado externamente por una directiva o comité y cargado por Secretaría para revisión de la Junta Local.';

-- CreateTable
CREATE TABLE `work_plan_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece el ítem (FK compuesta a congregations.id).',
    `work_plan_id` INTEGER NOT NULL COMMENT 'Plan de trabajo al que pertenece esta propuesta (FK compuesta a directive_work_plans.id).',
    `title` VARCHAR(150) NOT NULL COMMENT 'Título completo de la actividad propuesta (máx. 150 caracteres).',
    `description` VARCHAR(1000) NULL COMMENT 'Descripción detallada, propósito y público objetivo; opcional.',
    `category` ENUM('SPECIAL_SERVICE', 'CAMPAIGN', 'WORKSHOP', 'RETREAT', 'EVANGELISM', 'SOCIAL_WORK', 'FUNDRAISING', 'VBS', 'MEETING', 'ANNIVERSARY', 'OTHER') NOT NULL DEFAULT 'OTHER' COMMENT 'Categoría pastoral u operativa de la actividad.',
    `scope` ENUM('CONGREGATION_WIDE', 'DIRECTIVE_ONLY', 'EXTERNAL') NOT NULL DEFAULT 'CONGREGATION_WIDE' COMMENT 'Alcance previsto: CONGREGATION_WIDE (toda la iglesia), DIRECTIVE_ONLY (interno) o EXTERNAL.',
    `proposed_starts_on` DATE NOT NULL COMMENT 'Fecha tentativa de inicio propuesta por la directiva (ISO, sin hora).',
    `proposed_ends_on` DATE NOT NULL COMMENT 'Fecha tentativa de fin propuesta por la directiva (ISO, sin hora).',
    `is_all_day` BOOLEAN NOT NULL DEFAULT false COMMENT 'Indica si ocupa todo el día calendario en la propuesta.',
    `start_minute` INTEGER NULL COMMENT 'Minuto inicial del día (0..1439) cuando no es todo el día.',
    `end_minute` INTEGER NULL COMMENT 'Minuto final del día (1..1440) cuando no es todo el día.',
    `preferred_space_id` INTEGER NULL COMMENT 'Espacio físico sugerido (FK compuesta a congregation_spaces.id).',
    `estimated_budget` DECIMAL(14, 2) NULL COMMENT 'Costo estimado en la moneda de la denominación; informativo para evaluación de la Junta y Tesorería.',
    `budget_line_id` INTEGER NULL COMMENT 'Línea presupuestal sugerida (ID lógico hacia budget_lines para bajo acoplamiento).',
    `status` ENUM('PROPOSED', 'ADJUSTMENT_REQUESTED', 'APPROVED', 'REJECTED', 'SCHEDULED', 'CANCELLED') NOT NULL DEFAULT 'PROPOSED' COMMENT 'Estado de revisión por la Junta Local: PROPOSED, ADJUSTMENT_REQUESTED, APPROVED, REJECTED, SCHEDULED o CANCELLED.',
    `decision_comment` VARCHAR(500) NULL COMMENT 'Motivo o instrucción de la Junta Local al aprobar con notas, pedir ajuste o desaprobar.',
    `decided_by_id` INTEGER NULL COMMENT 'Usuario miembro de la Junta o Pastor que emitió la decisión (FK a users.id).',
    `decided_at` DATETIME(3) NULL COMMENT 'Fecha y hora de la última decisión de Junta Local (UTC).',
    `display_order` INTEGER NOT NULL DEFAULT 10 COMMENT 'Orden de presentación dentro del plan de trabajo.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_wpi_plan_status`(`work_plan_id`, `status`),
    UNIQUE INDEX `uq_wpi_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Actividad individual cargada dentro del plan de trabajo de una directiva, sujeta a aprobación, ajuste o desaprobación de la Junta Local.';

-- CreateTable
CREATE TABLE `schedule_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede propietaria del evento (FK compuesta a congregations.id).',
    `annual_schedule_id` INTEGER NOT NULL COMMENT 'Cronograma anual al que pertenece el evento (FK compuesta a annual_schedules.id).',
    `directive_id` INTEGER NOT NULL COMMENT 'Directiva o comité responsable del evento (FK compuesta a directives.id).',
    `work_plan_item_id` INTEGER NULL COMMENT 'Ítem de plan de trabajo del que proviene; nulo si fue creado directamente por Secretaría de Junta Local.',
    `series_group_id` VARCHAR(36) NULL COMMENT 'Identificador de serie cuando el evento pertenece a una recurrencia (mensual, bimensual o trimestral).',
    `title` VARCHAR(150) NOT NULL COMMENT 'Título completo visible en calendario y reportes oficiales (sin truncar en BD).',
    `normalized_title` VARCHAR(150) NOT NULL COMMENT 'Título normalizado (comparableText) para detección rápida anti-duplicidad sin depender de colación.',
    `description` VARCHAR(1000) NULL COMMENT 'Descripción o agenda operativa del evento; opcional.',
    `category` ENUM('SPECIAL_SERVICE', 'CAMPAIGN', 'WORKSHOP', 'RETREAT', 'EVANGELISM', 'SOCIAL_WORK', 'FUNDRAISING', 'VBS', 'MEETING', 'ANNIVERSARY', 'OTHER') NOT NULL DEFAULT 'OTHER' COMMENT 'Categoría del evento (culto especial, campaña, taller, retiro, etc.).',
    `scope` ENUM('CONGREGATION_WIDE', 'DIRECTIVE_ONLY', 'EXTERNAL') NOT NULL DEFAULT 'CONGREGATION_WIDE' COMMENT 'Alcance operativo del evento: CONGREGATION_WIDE emite advertencia WARNING no bloqueante si se cruza con otra actividad en el mismo horario.',
    `starts_on` DATE NOT NULL COMMENT 'Fecha calendario inicial (ISO YYYY-MM-DD, hora Colombia).',
    `ends_on` DATE NOT NULL COMMENT 'Fecha calendario final inclusiva (ISO YYYY-MM-DD); igual a startsOn en eventos de un solo día.',
    `is_all_day` BOOLEAN NOT NULL DEFAULT false COMMENT 'Indica si ocupa todo el día calendario.',
    `start_minute` INTEGER NULL COMMENT 'Minuto de inicio dentro del día (0..1439); nulo cuando isAllDay = true.',
    `end_minute` INTEGER NULL COMMENT 'Minuto de finalización dentro del día (1..1440); nulo cuando isAllDay = true.',
    `space_id` INTEGER NULL COMMENT 'Espacio físico reservado (FK compuesta a congregation_spaces.id).',
    `external_location` VARCHAR(150) NULL COMMENT 'Lugar libre alternativo cuando el evento es externo o no usa catálogo de espacios; opcional.',
    `responsible_member_id` INTEGER NULL COMMENT 'Miembro responsable o coordinador asignado en la sede (FK compuesta a members.id).',
    `budget_line_id` INTEGER NULL COMMENT 'Referencia opcional a línea presupuestal aprobada (ID lógico hacia budget_lines).',
    `attendance_session_id` INTEGER NULL COMMENT 'Referencia opcional a sesión de asistencia creada tras el evento (ID lógico hacia attendance_sessions).',
    `status` ENUM('TENTATIVE', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'CONFIRMED' COMMENT 'Estado del evento: TENTATIVE, CONFIRMED, RESCHEDULED, COMPLETED o CANCELLED.',
    `has_warnings` BOOLEAN NOT NULL DEFAULT false COMMENT 'Indica si al guardar o reprogramar existían advertencias activas de eventos simultáneos.',
    `warnings_acknowledged` BOOLEAN NOT NULL DEFAULT false COMMENT 'Confirma que Secretaría revisó y aceptó expresamente las advertencias de simultaneidad.',
    `conflict_note` VARCHAR(255) NULL COMMENT 'Nota operativa breve opcional cuando coexisten actividades a la misma hora (p. ej. salones distintos o coordinación entre comités).',
    `active_key` BOOLEAN NULL DEFAULT true COMMENT 'Clave de unicidad para eventos activos (1 mientras status <> CANCELLED, NULL al cancelar para permitir re-creación).',
    `dedup_fingerprint` VARCHAR(64) NOT NULL COMMENT 'Huella determinista anti-duplicidad (hash corto de directiva + normalizedTitle + fecha + horario) para prevenir doble envío.',
    `created_by_id` INTEGER NULL COMMENT 'Usuario de Secretaría que creó o reprogramó el evento (FK a users.id).',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_se_cong_sched_dates`(`congregation_id`, `annual_schedule_id`, `starts_on`, `ends_on`),
    INDEX `ix_se_cong_dir_date`(`congregation_id`, `directive_id`, `starts_on`),
    INDEX `ix_se_cong_space_dates`(`congregation_id`, `space_id`, `starts_on`, `ends_on`),
    INDEX `ix_se_cong_resp_dates`(`congregation_id`, `responsible_member_id`, `starts_on`, `ends_on`),
    UNIQUE INDEX `uq_se_schedule_dedup_active`(`annual_schedule_id`, `dedup_fingerprint`, `active_key`),
    UNIQUE INDEX `uq_se_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Evento definitivo programado por Secretaría en el Cronograma Anual de 12 meses tras la aprobación de la Junta Local o por programación directa.';

-- CreateTable
CREATE TABLE `schedule_event_revisions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede propietaria del evento (FK compuesta a congregations.id).',
    `schedule_event_id` INTEGER NOT NULL COMMENT 'Evento del cronograma que fue reprogramado (FK compuesta a schedule_events.id).',
    `revision_number` INTEGER NOT NULL COMMENT 'Número consecutivo de revisión dentro del mismo evento (1, 2, 3...).',
    `previous_starts_on` DATE NOT NULL COMMENT 'Fecha inicial anterior antes del cambio (ISO, sin hora).',
    `previous_ends_on` DATE NOT NULL COMMENT 'Fecha final anterior antes del cambio (ISO, sin hora).',
    `previous_start_minute` INTEGER NULL COMMENT 'Minuto inicial anterior dentro del día; nulo si era todo el día.',
    `previous_end_minute` INTEGER NULL COMMENT 'Minuto final anterior dentro del día; nulo si era todo el día.',
    `previous_space_id` INTEGER NULL COMMENT 'Espacio físico anterior antes del cambio; nulo si no tenía espacio asignado.',
    `new_starts_on` DATE NOT NULL COMMENT 'Nueva fecha inicial aplicada al evento (ISO, sin hora).',
    `new_ends_on` DATE NOT NULL COMMENT 'Nueva fecha final aplicada al evento (ISO, sin hora).',
    `new_start_minute` INTEGER NULL COMMENT 'Nuevo minuto inicial dentro del día; nulo si es todo el día.',
    `new_end_minute` INTEGER NULL COMMENT 'Nuevo minuto final dentro del día; nulo si es todo el día.',
    `new_space_id` INTEGER NULL COMMENT 'Nuevo espacio físico asignado; nulo si no aplica.',
    `reason` VARCHAR(255) NOT NULL COMMENT 'Motivo breve de la reprogramación registrado por Secretaría o Junta.',
    `changed_by_id` INTEGER NULL COMMENT 'Usuario que ejecutó la reprogramación (FK a users.id).',
    `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora exacta en que se registró la reprogramación (UTC).',

    UNIQUE INDEX `uq_ser_event_rev`(`schedule_event_id`, `revision_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Historial inmutable de movimientos y reprogramaciones de un evento en el calendario anual (drag-and-drop o ajuste de Junta).';

-- CreateTable
CREATE TABLE `schedule_decision_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece el plan revisado (FK compuesta a congregations.id).',
    `work_plan_id` INTEGER NOT NULL COMMENT 'Plan de trabajo al que corresponde la decisión (FK compuesta a directive_work_plans.id).',
    `work_plan_item_id` INTEGER NULL COMMENT 'Ítem específico decidido cuando aplica a una actividad puntual; nulo si es decisión general sobre el plan.',
    `decision` VARCHAR(40) NOT NULL COMMENT 'Decisión registrada (SUBMITTED_FOR_REVIEW, APPROVED, ADJUSTMENT_REQUESTED, REJECTED o SCHEDULED).',
    `acta_reference` VARCHAR(120) NULL COMMENT 'Número o referencia del acta de Junta Local asociada; opcional.',
    `comment` VARCHAR(500) NULL COMMENT 'Observación o comentario formal emitido por la Junta Local; opcional.',
    `decided_by_id` INTEGER NULL COMMENT 'Usuario miembro de Junta o Pastor que emitió o registró la decisión (FK a users.id).',
    `decided_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora exacta en que se emitió la decisión (UTC).',

    INDEX `ix_sdl_plan_date`(`work_plan_id`, `decided_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Bitácora formal de decisiones emitidas por la Junta Local o Pastor sobre planes de trabajo e ítems propuestos.';

-- AddForeignKey
ALTER TABLE `congregation_spaces` ADD CONSTRAINT `fk_cs_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `annual_schedules` ADD CONSTRAINT `fk_as_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `annual_schedules` ADD CONSTRAINT `fk_as_approved_by` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_work_plans` ADD CONSTRAINT `fk_dwp_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_work_plans` ADD CONSTRAINT `fk_dwp_schedule` FOREIGN KEY (`denomination_id`, `congregation_id`, `annual_schedule_id`) REFERENCES `annual_schedules`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_work_plans` ADD CONSTRAINT `fk_dwp_directive` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_id`) REFERENCES `directives`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_work_plans` ADD CONSTRAINT `fk_dwp_term` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_term_id`) REFERENCES `directive_terms`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_work_plans` ADD CONSTRAINT `fk_dwp_loaded_by` FOREIGN KEY (`loaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_plan_items` ADD CONSTRAINT `fk_wpi_work_plan` FOREIGN KEY (`denomination_id`, `congregation_id`, `work_plan_id`) REFERENCES `directive_work_plans`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_plan_items` ADD CONSTRAINT `fk_wpi_space` FOREIGN KEY (`denomination_id`, `congregation_id`, `preferred_space_id`) REFERENCES `congregation_spaces`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_plan_items` ADD CONSTRAINT `fk_wpi_decided_by` FOREIGN KEY (`decided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_schedule` FOREIGN KEY (`denomination_id`, `congregation_id`, `annual_schedule_id`) REFERENCES `annual_schedules`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_directive` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_id`) REFERENCES `directives`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_plan_item` FOREIGN KEY (`denomination_id`, `congregation_id`, `work_plan_item_id`) REFERENCES `work_plan_items`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_space` FOREIGN KEY (`denomination_id`, `congregation_id`, `space_id`) REFERENCES `congregation_spaces`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_responsible` FOREIGN KEY (`denomination_id`, `responsible_member_id`) REFERENCES `members`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_events` ADD CONSTRAINT `fk_se_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_event_revisions` ADD CONSTRAINT `fk_ser_event` FOREIGN KEY (`denomination_id`, `congregation_id`, `schedule_event_id`) REFERENCES `schedule_events`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_event_revisions` ADD CONSTRAINT `fk_ser_changed_by` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_decision_logs` ADD CONSTRAINT `fk_sdl_work_plan` FOREIGN KEY (`denomination_id`, `congregation_id`, `work_plan_id`) REFERENCES `directive_work_plans`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `schedule_decision_logs` ADD CONSTRAINT `fk_sdl_decided_by` FOREIGN KEY (`decided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas CHECK del módulo de planeación anual (planning).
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
