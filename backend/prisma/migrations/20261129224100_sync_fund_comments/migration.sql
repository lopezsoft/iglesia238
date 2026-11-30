-- Sincroniza COMMENT de tabla y columnas actualizadas en funds y fund_opening_balances.
ALTER TABLE `funds`
    COMMENT = 'Fondo o comité contable (Fondo Local, Dorcas, Jóvenes, Escuela Dominical, Construcción...). Puede ser denominacional (compartido por todas las sedes) o local de una sede. Cada movimiento de caja y cada línea de presupuesto se imputa a un fondo; el nombre es único dentro del alcance (scope_key) y denominación.',
    MODIFY COLUMN `name` VARCHAR(120) NOT NULL COMMENT 'Nombre del fondo o comité, único dentro de la denominación y alcance (máx. 120 caracteres).';

ALTER TABLE `fund_opening_balances`
    MODIFY COLUMN `amount` DECIMAL(14, 2) NOT NULL COMMENT 'Saldo del fondo en la sede al corte de apertura del año, en la moneda de la denominación (dos decimales).';
