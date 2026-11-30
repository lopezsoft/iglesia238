export interface OpeningBalanceLockContext {
  readonly congregationScoped: boolean;
  readonly hasMovementsInYear: boolean;
  readonly hasClosedPeriodsInYear: boolean;
}

export interface OpeningBalanceLockReason {
  readonly code: string;
  readonly message: string;
}

/** True when the opening balance of a fund cannot be edited directly in the current scope/year. */
export function isOpeningBalanceLocked(
  context: OpeningBalanceLockContext,
): boolean {
  return (
    !context.congregationScoped ||
    context.hasMovementsInYear ||
    context.hasClosedPeriodsInYear
  );
}

/**
 * Business reason preventing direct manual edits to a congregation's opening balance, or null when
 * editable. Callers verify congregation scope separately when an amount is actually submitted.
 */
export function openingBalanceLockReason(
  context: OpeningBalanceLockContext,
): OpeningBalanceLockReason | null {
  if (!context.congregationScoped) {
    return null;
  }
  if (context.hasMovementsInYear) {
    return {
      code: 'OPENING_BALANCE_LOCKED',
      message:
        'El fondo ya tiene movimientos este año: el saldo inicial solo se ajusta con un comprobante.',
    };
  }
  if (context.hasClosedPeriodsInYear) {
    return {
      code: 'OPENING_BALANCE_LOCKED',
      message:
        'El año ya tiene periodos contables cerrados: el saldo inicial solo se ajusta con un comprobante.',
    };
  }
  return null;
}
