-- DropForeignKey
ALTER TABLE `funds` DROP FOREIGN KEY `funds_denomination_id_fkey`;

-- DropIndex
DROP INDEX `funds_denomination_id_name_key` ON `funds`;

-- AlterTable
ALTER TABLE `fund_opening_balances` ADD COLUMN `acta_reference` VARCHAR(120) NULL COMMENT 'Número o referencia del acta o comprobante que soporta el saldo inicial; opcional.',
    ADD COLUMN `created_by_id` INTEGER NULL COMMENT 'Usuario que registró o actualizó el saldo inicial (FK a users.id); nulo en arrastres históricos.',
    ADD COLUMN `effective_on` DATE NULL COMMENT 'Fecha efectiva de corte cuando el empalme o arranque ocurre a mitad de año (fecha ISO); nula si es al 1 de enero.',
    ADD COLUMN `notes` VARCHAR(255) NULL COMMENT 'Notas o aclaraciones del saldo inicial registrado; opcional.',
    ADD COLUMN `source` ENUM('INITIAL_ONBOARDING', 'YEAR_END_CARRYOVER', 'DIRECTIVE_HANDOVER', 'MANUAL_ADJUSTMENT') NOT NULL DEFAULT 'INITIAL_ONBOARDING' COMMENT 'Origen del saldo inicial: INITIAL_ONBOARDING, YEAR_END_CARRYOVER, DIRECTIVE_HANDOVER o MANUAL_ADJUSTMENT.',
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de la última actualización del saldo inicial (UTC).';

-- AlterTable
ALTER TABLE `funds` ADD COLUMN `congregation_id` INTEGER NULL COMMENT 'Sede dueña cuando el fondo es local de una congregación; nulo cuando es fondo compartido de la denominación (FK compuesta a congregations.id).',
    ADD COLUMN `scope_key` VARCHAR(40) NOT NULL DEFAULT 'D' COMMENT 'Clave de unicidad de alcance para distinguir fondos denominacionales («D») y locales por sede («C:<congregationId>»).';

-- CreateTable
CREATE TABLE `treasury_accounts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la cuenta o caja (FK compuesta a congregations.id).',
    `kind` ENUM('CASH_BOX', 'PETTY_CASH', 'BANK_ACCOUNT', 'DIGITAL_WALLET') NOT NULL DEFAULT 'CASH_BOX' COMMENT 'Tipo de cuenta custodia: CASH_BOX (caja física), PETTY_CASH (caja menor), BANK_ACCOUNT (banco) o DIGITAL_WALLET (billetera digital).',
    `name` VARCHAR(120) NOT NULL COMMENT 'Nombre visible de la cuenta o caja dentro de la sede (Caja General, Bancolombia Ahorros...).',
    `institution_name` VARCHAR(120) NULL COMMENT 'Entidad bancaria o plataforma financiera (Bancolombia, Davivienda, Nequi); opcional en cajas en efectivo.',
    `account_mask` VARCHAR(40) NULL COMMENT 'Últimos dígitos o máscara referencial de la cuenta bancaria; opcional y nunca número completo si no es necesario.',
    `currency_code` CHAR(3) NOT NULL DEFAULT 'COP' COMMENT 'Código ISO 4217 de la moneda de la cuenta (COP por defecto).',
    `responsible_name` VARCHAR(150) NULL COMMENT 'Nombre del responsable o custodio habitual de la caja/cuenta; opcional.',
    `directive_id` INTEGER NULL COMMENT 'Directiva asociada cuando la caja es custodiada por un comité específico (FK compuesta a directives.id); opcional.',
    `is_active` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si la cuenta custodia está activa para nuevas operaciones.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_ta_scope_active`(`denomination_id`, `congregation_id`, `is_active`),
    UNIQUE INDEX `uq_ta_cong_name`(`congregation_id`, `name`),
    UNIQUE INDEX `uq_ta_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Cuenta de custodia financiera de una sede (Caja General, Caja Menor, cuenta bancaria o billetera digital como Nequi/Daviplata). Permite distinguir físicamente dónde reposa el dinero (custodia) frente al fondo o directiva al que pertenece (propósito). Ámbito: por sede.';

-- CreateTable
CREATE TABLE `treasury_account_opening_balances` (
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece el saldo inicial (FK compuesta a congregations.id).',
    `treasury_account_id` INTEGER NOT NULL COMMENT 'Caja, cuenta bancaria o billetera a la que corresponde el saldo (FK compuesta a treasury_accounts.id).',
    `year` INTEGER NOT NULL COMMENT 'Año calendario (cuatro dígitos) al que pertenece la apertura.',
    `amount` DECIMAL(14, 2) NOT NULL COMMENT 'Saldo de apertura contado o conciliado en la cuenta custodia al corte del año (dos decimales).',
    `effective_on` DATE NULL COMMENT 'Fecha efectiva de corte cuando el empalme ocurre en fecha distinta al 1 de enero; opcional.',
    `acta_reference` VARCHAR(120) NULL COMMENT 'Número o referencia del acta o extracto bancario que respalda el saldo; opcional.',
    `notes` VARCHAR(255) NULL COMMENT 'Observaciones o detalle del arqueo/extracto; opcional.',
    `created_by_id` INTEGER NULL COMMENT 'Usuario que registró o actualizó el saldo de apertura (FK a users.id).',
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de la última actualización (UTC).',

    PRIMARY KEY (`congregation_id`, `treasury_account_id`, `year`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Saldo inicial de una caja, banco o billetera digital en un año y sede para cuadrarlo contra los saldos iniciales por fondo/directiva. Ámbito: por sede; la clave primaria es (congregation_id, treasury_account_id, year).';

-- CreateTable
CREATE TABLE `internal_transfers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la transferencia (FK compuesta a congregations.id).',
    `period_id` INTEGER NOT NULL COMMENT 'Periodo contable abierto al momento del traslado (FK compuesta a accounting_periods.id).',
    `voucher_id` INTEGER NULL COMMENT 'Comprobante TR generado automáticamente para respaldar el traslado (FK compuesta a vouchers.id).',
    `posted_on` DATE NOT NULL COMMENT 'Fecha contable del traslado interno (fecha ISO, sin hora).',
    `amount` DECIMAL(14, 2) NOT NULL COMMENT 'Importe trasladado en la moneda de la denominación, siempre mayor que cero (regla CHECK, dos decimales).',
    `from_fund_id` INTEGER NULL COMMENT 'Fondo origen cuando el traslado mueve recursos entre fondos (FK compuesta a funds.id); opcional.',
    `to_fund_id` INTEGER NULL COMMENT 'Fondo destino cuando el traslado mueve recursos entre fondos (FK compuesta a funds.id); opcional.',
    `from_treasury_account_id` INTEGER NULL COMMENT 'Caja o cuenta bancaria origen cuando mueve dinero físico/bancario (FK compuesta a treasury_accounts.id); opcional.',
    `to_treasury_account_id` INTEGER NULL COMMENT 'Caja o cuenta bancaria destino cuando mueve dinero físico/bancario (FK compuesta a treasury_accounts.id); opcional.',
    `description` VARCHAR(255) NOT NULL COMMENT 'Concepto o motivo de la transferencia interna (consignación a banco, traslado a comité...).',
    `voided_at` DATETIME(3) NULL COMMENT 'Fecha y hora de anulación de la transferencia (UTC); nula si está vigente.',
    `void_reason` VARCHAR(255) NULL COMMENT 'Motivo de la anulación registrado; nulo si la transferencia está vigente.',
    `created_by_id` INTEGER NOT NULL COMMENT 'Usuario que registró la transferencia interna (FK a users.id).',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',

    INDEX `ix_it_cong_date`(`congregation_id`, `posted_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Transferencia interna (TR) entre fondos o entre cajas y cuentas bancarias de la misma sede, sin alterar el estado de resultados operativo. Ámbito: por sede y periodo contable abierto. No se borra: se anula dejando constancia de motivo.';

-- CreateTable
CREATE TABLE `treasury_handovers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede donde se realiza la entrega de tesorería (FK compuesta a congregations.id).',
    `year` INTEGER NOT NULL COMMENT 'Año contable al que corresponde la recepción o apertura (cuatro dígitos).',
    `effective_on` DATE NOT NULL COMMENT 'Fecha efectiva de entrega y corte del empalme (fecha ISO, sin hora).',
    `acta_reference` VARCHAR(120) NULL COMMENT 'Número o referencia del acta física de junta o entrega; opcional.',
    `outgoing_treasurer_name` VARCHAR(150) NOT NULL COMMENT 'Nombre del tesorero saliente que realiza la entrega.',
    `incoming_treasurer_name` VARCHAR(150) NOT NULL COMMENT 'Nombre del tesorero entrante que recibe la tesorería.',
    `pastor_name` VARCHAR(150) NULL COMMENT 'Nombre del pastor presente en el empalme; opcional.',
    `fiscal_name` VARCHAR(150) NULL COMMENT 'Nombre del fiscal o auditor local presente en el empalme; opcional.',
    `total_funds_opening` DECIMAL(14, 2) NOT NULL COMMENT 'Total consolidado de saldos iniciales asignados a fondos y directivas en el momento del acta (dos decimales).',
    `total_accounts_opening` DECIMAL(14, 2) NOT NULL COMMENT 'Total consolidado de saldos iniciales en cajas, bancos y billeteras en el momento del acta (dos decimales).',
    `notes` TEXT NULL COMMENT 'Novedades, cuentas por pagar heredadas u observaciones de recepción; opcional.',
    `status` ENUM('DRAFT', 'SIGNED') NOT NULL DEFAULT 'DRAFT' COMMENT 'Estado del acta de tesorería: DRAFT (borrador) o SIGNED (firmada).',
    `signed_at` DATETIME(3) NULL COMMENT 'Fecha y hora de firma del acta en sistema (UTC); nula mientras está en borrador.',
    `created_by_id` INTEGER NOT NULL COMMENT 'Usuario que creó el acta (FK a users.id).',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_th_cong_year`(`congregation_id`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Acta digital de empalme o recepción de la tesorería de una sede, vinculando el cuadre entre saldos iniciales por fondo/directiva y cajas/bancos. Ámbito: por sede. Permite formalizar la entrega del cargo de tesorero ante el pastor y fiscal.';

-- CreateTable
CREATE TABLE `directive_roles` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `code` VARCHAR(40) NOT NULL COMMENT 'Código estable en mayúsculas dentro de la denominación (PRESIDENT, TREASURER, FISCAL, VOCAL).',
    `name` VARCHAR(100) NOT NULL COMMENT 'Nombre visible del cargo en español (Presidente, Tesorero(a), Secretario(a), Fiscal, Vocal).',
    `is_exclusive` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si solo puede existir un titular activo simultáneo en este cargo dentro de una misma vigencia.',
    `display_order` INTEGER NOT NULL DEFAULT 10 COMMENT 'Orden de presentación en nóminas, formularios y actas.',
    `is_active` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si el cargo está activo para nuevas asignaciones.',

    UNIQUE INDEX `uq_dr_den_code`(`denomination_id`, `code`),
    UNIQUE INDEX `uq_dr_den_name`(`denomination_id`, `name`),
    UNIQUE INDEX `uq_dr_den_id`(`denomination_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Catálogo de cargos disponibles para conformar directivas y comités dentro de la denominación (Presidente, Tesorero, Secretario, Fiscal, Vocal, etc.). Un cargo exclusivo solo puede tener una persona activa al mismo tiempo dentro de una vigencia.';

-- CreateTable
CREATE TABLE `directives` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la directiva (FK compuesta a congregations.id).',
    `kind` ENUM('LOCAL_BOARD', 'COMMITTEE', 'MINISTRY') NOT NULL DEFAULT 'COMMITTEE' COMMENT 'Clasificación organizacional: LOCAL_BOARD (Junta Local), COMMITTEE (Comité) o MINISTRY (Ministerio).',
    `name` VARCHAR(120) NOT NULL COMMENT 'Nombre de la directiva o comité dentro de la sede (Junta Local, Caballeros, Damas Dorcas, Jóvenes...).',
    `description` VARCHAR(500) NULL COMMENT 'Descripción del propósito o alcance de la directiva en la congregación; opcional.',
    `fund_id` INTEGER NULL COMMENT 'Fondo contable vinculado a esta directiva (FK a funds.id); nulo si no administra presupuesto propio.',
    `is_active` BOOLEAN NOT NULL DEFAULT true COMMENT 'Indica si la directiva está activa en la congregación.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_dir_scope_active`(`denomination_id`, `congregation_id`, `is_active`),
    UNIQUE INDEX `uq_dir_cong_name`(`congregation_id`, `name`),
    UNIQUE INDEX `uq_dir_cong_fund`(`congregation_id`, `fund_id`),
    UNIQUE INDEX `uq_dir_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Directiva, junta local, comité o ministerio formal de una sede. Puede estar vinculada a un fondo contable propio para presupuestos y saldos iniciales. Ámbito: por sede; nunca se elimina cuando tiene historial, sino que se inactiva.';

-- CreateTable
CREATE TABLE `directive_terms` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la vigencia (FK compuesta a congregations.id).',
    `directive_id` INTEGER NOT NULL COMMENT 'Directiva a la que corresponde la vigencia (FK compuesta a directives.id).',
    `label` VARCHAR(100) NOT NULL COMMENT 'Etiqueta legible del periodo (p. ej. «Vigencia 2026» o «Periodo 2026-2027»).',
    `started_on` DATE NOT NULL COMMENT 'Fecha de inicio de la vigencia (fecha ISO, sin hora).',
    `ended_on` DATE NULL COMMENT 'Fecha de cierre de la vigencia (fecha ISO); nula mientras está activa y nunca anterior a started_on.',
    `status` ENUM('PLANNED', 'ACTIVE', 'CLOSED') NOT NULL DEFAULT 'ACTIVE' COMMENT 'Estado de la vigencia: PLANNED (planeada), ACTIVE (en ejercicio) o CLOSED (cerrada).',
    `election_date` DATE NULL COMMENT 'Fecha en que fue elegida o ratificada la mesa directiva; opcional.',
    `acta_reference` VARCHAR(120) NULL COMMENT 'Número o referencia del acta de elección/posesión; opcional.',
    `notes` VARCHAR(500) NULL COMMENT 'Observaciones de la vigencia o notas del relevo; opcional.',
    `active_key` BOOLEAN NULL DEFAULT true COMMENT 'Clave de unicidad de vigencia activa: 1 cuando status = ACTIVE y NULL al cerrar o planear.',
    `created_by_id` INTEGER NULL COMMENT 'Usuario que registró la vigencia (FK a users.id); nulo si fue migración o sistema.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_dt_dir_status`(`directive_id`, `status`),
    UNIQUE INDEX `uq_dt_dir_active`(`directive_id`, `active_key`),
    UNIQUE INDEX `uq_dt_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Periodo o vigencia de una directiva (por ejemplo «Vigencia 2026»). Ámbito: por sede. active_key garantiza en base de datos que exista como máximo una vigencia ACTIVE por directiva.';

-- CreateTable
CREATE TABLE `directive_members` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la asignación (FK compuesta a congregations.id).',
    `directive_term_id` INTEGER NOT NULL COMMENT 'Vigencia de la directiva en la que participa el miembro (FK compuesta a directive_terms.id).',
    `member_id` INTEGER NOT NULL COMMENT 'Miembro que desempeña el cargo (FK compuesta a members.id).',
    `role_id` INTEGER NOT NULL COMMENT 'Cargo asignado dentro de la directiva (FK compuesta a directive_roles.id).',
    `started_on` DATE NOT NULL COMMENT 'Fecha de inicio de funciones en este cargo (fecha ISO, sin hora).',
    `ended_on` DATE NULL COMMENT 'Fecha de cierre o retiro del cargo (fecha ISO); nula mientras sigue activo y nunca anterior a started_on.',
    `status` ENUM('ACTIVE', 'INTERIM', 'REPLACED', 'RESIGNED', 'REMOVED', 'TERM_ENDED') NOT NULL DEFAULT 'ACTIVE' COMMENT 'Estado de la participación: ACTIVE, INTERIM, REPLACED, RESIGNED, REMOVED o TERM_ENDED.',
    `change_reason` VARCHAR(255) NULL COMMENT 'Motivo del cambio, renuncia, reemplazo o cierre; opcional.',
    `replaces_member_id` INTEGER NULL COMMENT 'Registro de integrante saliente al que este miembro reemplaza; nulo en nombramiento inicial.',
    `active_key` BOOLEAN NULL DEFAULT true COMMENT 'Clave de unicidad de asignación vigente: 1 mientras está ACTIVE o INTERIM, y NULL al cerrarse.',
    `exclusive_role_key` INTEGER NULL COMMENT 'Clave igual a role_id cuando el cargo es exclusivo y la asignación está vigente; NULL si no es exclusivo o cerró.',
    `created_by_id` INTEGER NULL COMMENT 'Usuario que registró la asignación (FK a users.id).',
    `closed_by_id` INTEGER NULL COMMENT 'Usuario que registró el cierre o reemplazo (FK a users.id); nulo mientras está vigente.',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_dm_member_status`(`member_id`, `status`),
    UNIQUE INDEX `uq_dm_den_cong_id`(`denomination_id`, `congregation_id`, `id`),
    UNIQUE INDEX `uq_dm_term_member_role_act`(`directive_term_id`, `member_id`, `role_id`, `active_key`),
    UNIQUE INDEX `uq_dm_term_excl_role`(`directive_term_id`, `exclusive_role_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Integrante asignado a una vigencia de directiva con su cargo, historial de reemplazos y motivo de retiro. Ámbito: por sede. La clave exclusive_role_key impide dos titulares activos simultáneos en cargos exclusivos (Presidente, Tesorero, etc.).';

-- CreateTable
CREATE TABLE `directive_handovers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece el acta (FK compuesta a congregations.id).',
    `directive_id` INTEGER NOT NULL COMMENT 'Directiva objeto de la entrega (FK compuesta a directives.id).',
    `outgoing_term_id` INTEGER NULL COMMENT 'Vigencia saliente; nula cuando se trata del acta de apertura inicial (FK compuesta a directive_terms.id).',
    `incoming_term_id` INTEGER NOT NULL COMMENT 'Vigencia entrante que recibe la administración (FK compuesta a directive_terms.id).',
    `handover_date` DATE NOT NULL COMMENT 'Fecha efectiva de entrega o corte del acta (fecha ISO, sin hora).',
    `delivered_balance` DECIMAL(14, 2) NOT NULL COMMENT 'Saldo contable del fondo asociado entregado en el empalme, con dos decimales.',
    `status` ENUM('DRAFT', 'SIGNED') NOT NULL DEFAULT 'DRAFT' COMMENT 'Estado del acta: DRAFT (borrador editable) o SIGNED (firmada).',
    `outgoing_leader_name` VARCHAR(150) NULL COMMENT 'Nombre del responsable o presidente/tesorero saliente; opcional.',
    `incoming_leader_name` VARCHAR(150) NULL COMMENT 'Nombre del responsable o presidente/tesorero entrante; opcional.',
    `witness_name` VARCHAR(150) NULL COMMENT 'Nombre del testigo, pastor o fiscal que avala la entrega; opcional.',
    `observations` TEXT NULL COMMENT 'Inventario, novedades y observaciones registradas en el acta de empalme; opcional.',
    `signed_at` DATETIME(3) NULL COMMENT 'Fecha y hora de firma del acta (UTC); nula mientras está en borrador.',
    `created_by_id` INTEGER NULL COMMENT 'Usuario que generó el acta (FK a users.id).',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de creación del registro (UTC).',
    `updated_at` DATETIME(3) NOT NULL COMMENT 'Fecha y hora de la última modificación (UTC).',

    INDEX `ix_dh_dir_date`(`directive_id`, `handover_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Acta formal de empalme o entrega de una directiva al cambiar de vigencia o mesa directiva. Ámbito: por sede. Registra las vigencias involucradas, responsables, saldo entregado del fondo vinculado y firma de aceptación.';

-- CreateIndex
CREATE INDEX `ix_funds_den_cong` ON `funds`(`denomination_id`, `congregation_id`);

-- CreateIndex
CREATE UNIQUE INDEX `uq_funds_den_scope_name` ON `funds`(`denomination_id`, `scope_key`, `name`);

-- AddForeignKey
ALTER TABLE `funds` ADD CONSTRAINT `funds_denomination_id_fkey` FOREIGN KEY (`denomination_id`) REFERENCES `denominations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `funds` ADD CONSTRAINT `fk_funds_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `fund_opening_balances` ADD CONSTRAINT `fk_fob_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_accounts` ADD CONSTRAINT `fk_ta_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_accounts` ADD CONSTRAINT `fk_ta_directive` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_id`) REFERENCES `directives`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_account_opening_balances` ADD CONSTRAINT `fk_tao_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_account_opening_balances` ADD CONSTRAINT `fk_tao_account` FOREIGN KEY (`denomination_id`, `congregation_id`, `treasury_account_id`) REFERENCES `treasury_accounts`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_account_opening_balances` ADD CONSTRAINT `fk_tao_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_period` FOREIGN KEY (`denomination_id`, `congregation_id`, `period_id`) REFERENCES `accounting_periods`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_voucher` FOREIGN KEY (`denomination_id`, `congregation_id`, `voucher_id`) REFERENCES `vouchers`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_from_fund` FOREIGN KEY (`denomination_id`, `from_fund_id`) REFERENCES `funds`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_to_fund` FOREIGN KEY (`denomination_id`, `to_fund_id`) REFERENCES `funds`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_from_account` FOREIGN KEY (`denomination_id`, `congregation_id`, `from_treasury_account_id`) REFERENCES `treasury_accounts`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_to_account` FOREIGN KEY (`denomination_id`, `congregation_id`, `to_treasury_account_id`) REFERENCES `treasury_accounts`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `internal_transfers` ADD CONSTRAINT `fk_it_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_handovers` ADD CONSTRAINT `fk_th_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `treasury_handovers` ADD CONSTRAINT `fk_th_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_roles` ADD CONSTRAINT `fk_dr_denomination` FOREIGN KEY (`denomination_id`) REFERENCES `denominations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directives` ADD CONSTRAINT `fk_dir_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directives` ADD CONSTRAINT `fk_dir_fund` FOREIGN KEY (`denomination_id`, `fund_id`) REFERENCES `funds`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_terms` ADD CONSTRAINT `fk_dt_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_terms` ADD CONSTRAINT `fk_dt_directive` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_id`) REFERENCES `directives`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_terms` ADD CONSTRAINT `fk_dt_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_term` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_term_id`) REFERENCES `directive_terms`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_member` FOREIGN KEY (`denomination_id`, `member_id`) REFERENCES `members`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_role` FOREIGN KEY (`denomination_id`, `role_id`) REFERENCES `directive_roles`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_replaces` FOREIGN KEY (`denomination_id`, `congregation_id`, `replaces_member_id`) REFERENCES `directive_members`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_members` ADD CONSTRAINT `fk_dm_closed_by` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_handovers` ADD CONSTRAINT `fk_dh_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_handovers` ADD CONSTRAINT `fk_dh_directive` FOREIGN KEY (`denomination_id`, `congregation_id`, `directive_id`) REFERENCES `directives`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_handovers` ADD CONSTRAINT `fk_dh_outgoing_term` FOREIGN KEY (`denomination_id`, `congregation_id`, `outgoing_term_id`) REFERENCES `directive_terms`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_handovers` ADD CONSTRAINT `fk_dh_incoming_term` FOREIGN KEY (`denomination_id`, `congregation_id`, `incoming_term_id`) REFERENCES `directive_terms`(`denomination_id`, `congregation_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `directive_handovers` ADD CONSTRAINT `fk_dh_created_by` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Reglas CHECK adicionales (reflejan sql/constraints.sql)
ALTER TABLE `funds`
  ADD CONSTRAINT `chk_funds_scope` CHECK (
    (`congregation_id` IS NULL AND `scope_key` = 'D')
    OR (`congregation_id` IS NOT NULL AND `scope_key` = CONCAT('C:', `congregation_id`))
  );

ALTER TABLE `directive_terms`
  ADD CONSTRAINT `chk_directive_terms_active` CHECK (
    (`status` = 'ACTIVE' AND `active_key` = 1) OR (`status` <> 'ACTIVE' AND `active_key` IS NULL)
  ),
  ADD CONSTRAINT `chk_directive_terms_dates` CHECK (
    `ended_on` IS NULL OR `ended_on` >= `started_on`
  );

ALTER TABLE `directive_members`
  ADD CONSTRAINT `chk_directive_members_active` CHECK (
    (`status` IN ('ACTIVE', 'INTERIM') AND `active_key` = 1) OR (`status` NOT IN ('ACTIVE', 'INTERIM') AND `active_key` IS NULL)
  ),
  ADD CONSTRAINT `chk_directive_members_dates` CHECK (
    `ended_on` IS NULL OR `ended_on` >= `started_on`
  );

ALTER TABLE `internal_transfers`
  ADD CONSTRAINT `chk_internal_transfers_amount` CHECK (`amount` > 0),
  ADD CONSTRAINT `chk_internal_transfers_target` CHECK (
    (`from_fund_id` IS NOT NULL AND `to_fund_id` IS NOT NULL AND `from_fund_id` <> `to_fund_id`)
    OR (`from_treasury_account_id` IS NOT NULL AND `to_treasury_account_id` IS NOT NULL AND `from_treasury_account_id` <> `to_treasury_account_id`)
  );

-- Siembra idempotente de cargos estándar de directiva para denominaciones existentes
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'PRESIDENT', 'Presidente', 1, 10, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'VICE_PRESIDENT', 'Vicepresidente', 1, 20, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'SECRETARY', 'Secretario(a)', 1, 30, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'TREASURER', 'Tesorero(a)', 1, 40, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'FISCAL', 'Fiscal', 1, 50, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'VOCAL', 'Vocal', 0, 60, 1 FROM `denominations`;
INSERT IGNORE INTO `directive_roles` (`denomination_id`, `code`, `name`, `is_exclusive`, `display_order`, `is_active`)
SELECT `id`, 'COORDINATOR', 'Coordinador(a)', 0, 70, 1 FROM `denominations`;
