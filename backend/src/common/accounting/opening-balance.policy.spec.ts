import {
  isOpeningBalanceLocked,
  openingBalanceLockReason,
} from './opening-balance.policy.js';

describe('opening-balance.policy', () => {
  it('locks editing when the session is not congregation-scoped', () => {
    const context = {
      congregationScoped: false,
      hasMovementsInYear: false,
      hasClosedPeriodsInYear: false,
    };

    expect(isOpeningBalanceLocked(context)).toBe(true);
    expect(openingBalanceLockReason(context)).toBeNull();
  });

  it('allows editing in a congregation when the year has neither movements nor closed periods', () => {
    const context = {
      congregationScoped: true,
      hasMovementsInYear: false,
      hasClosedPeriodsInYear: false,
    };

    expect(isOpeningBalanceLocked(context)).toBe(false);
    expect(openingBalanceLockReason(context)).toBeNull();
  });

  it('locks with OPENING_BALANCE_LOCKED when the fund already has movements in the year', () => {
    const context = {
      congregationScoped: true,
      hasMovementsInYear: true,
      hasClosedPeriodsInYear: false,
    };

    expect(isOpeningBalanceLocked(context)).toBe(true);
    expect(openingBalanceLockReason(context)).toEqual({
      code: 'OPENING_BALANCE_LOCKED',
      message:
        'El fondo ya tiene movimientos este año: el saldo inicial solo se ajusta con un comprobante.',
    });
  });

  it('locks with OPENING_BALANCE_LOCKED when the year already has closed periods even without movements', () => {
    const context = {
      congregationScoped: true,
      hasMovementsInYear: false,
      hasClosedPeriodsInYear: true,
    };

    expect(isOpeningBalanceLocked(context)).toBe(true);
    expect(openingBalanceLockReason(context)).toEqual({
      code: 'OPENING_BALANCE_LOCKED',
      message:
        'El año ya tiene periodos contables cerrados: el saldo inicial solo se ajusta con un comprobante.',
    });
  });
});
