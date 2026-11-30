-- AlterTable
ALTER TABLE `budget_lines` ADD COLUMN `frequency` ENUM('MONTHLY', 'BIMONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL') NOT NULL DEFAULT 'MONTHLY' COMMENT 'Periodicidad de referencia para proyectar el valor anual desde el valor del periodo: MONTHLY (×12), BIMONTHLY (×6), QUARTERLY (×4), SEMIANNUAL (×2) o ANNUAL (×1).';

-- CreateTable
CREATE TABLE `congregation_treasury_profiles` (
    `id` INTEGER NOT NULL AUTO_INCREMENT COMMENT 'Identificador interno autoincremental.',
    `denomination_id` INTEGER NOT NULL COMMENT 'Denominación dueña del registro; aísla los datos entre iglesias (FK a denominations.id).',
    `congregation_id` INTEGER NOT NULL COMMENT 'Sede a la que pertenece la ficha de firmantes (FK compuesta a congregations.id).',
    `pastor_name` VARCHAR(150) NULL COMMENT 'Nombre del pastor actual mostrado en actas y balances cuando se sobrescribe el periodo pastoral activo; opcional.',
    `pastor_document` VARCHAR(40) NULL COMMENT 'Número de documento o cédula del pastor para el pie de firma en liquidaciones y actas; opcional.',
    `pastor_document_place` VARCHAR(120) NULL COMMENT 'Ciudad o lugar de expedición de la cédula del pastor (ej. «El Carmen de Bolívar (Bol.)»); opcional.',
    `treasurer_name` VARCHAR(150) NULL COMMENT 'Nombre del tesorero o tesorera que firma actas, comprobantes y libros oficiales; opcional.',
    `fiscal_name` VARCHAR(150) NULL COMMENT 'Nombre del fiscal o revisor que avala informes y actas de tesorería; opcional.',
    `motto` VARCHAR(255) NULL COMMENT 'Lema bíblico o nota institucional impresa en balances presupuestales y comprobantes; opcional.',
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'Fecha y hora de la última actualización de la ficha de tesorería (UTC).',

    UNIQUE INDEX `uq_ctp_den_cong`(`denomination_id`, `congregation_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT='Ficha de configuración de tesorería y firmantes por congregación (pastor, cédula y lugar de expedición, tesorero, fiscal y lema bíblico/institucional). Ámbito: por sede; permite sobrescribir o completar los datos que imprimen las actas, comprobantes y balances oficiales.';

-- AddForeignKey
ALTER TABLE `congregation_treasury_profiles` ADD CONSTRAINT `fk_ctp_denomination` FOREIGN KEY (`denomination_id`) REFERENCES `denominations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `congregation_treasury_profiles` ADD CONSTRAINT `fk_ctp_congregation` FOREIGN KEY (`denomination_id`, `congregation_id`) REFERENCES `congregations`(`denomination_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
