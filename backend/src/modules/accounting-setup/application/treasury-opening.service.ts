import { Inject, Injectable } from '@nestjs/common';
import {
  MAX_MONEY_AMOUNT,
  VoucherTypes,
  fromCents,
  toCents,
  yearMonthOf,
} from '../../../common/accounting/accounting-rules.js';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import { openingBalanceLockReason } from '../../../common/accounting/opening-balance.policy.js';
import { reconcileOpeningBalances } from '../../../common/accounting/opening-balance-reconciliation.js';
import { buildAuditChanges } from '../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import {
  BusinessRuleException,
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../common/errors/domain.exception.js';
import { isIsoDate } from '../../../common/mappers/value-mappers.js';
import { DocumentNumberingService } from '../../../common/numbering/document-numbering.service.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import { Clock } from '../../../common/time/bogota-time.js';
import type {
  CreateInternalTransferInput,
  CreateTreasuryHandoverInput,
  InternalTransferView,
  OpeningBalancesMatrixView,
  SaveOpeningBalancesInput,
  SaveTreasuryAccountInput,
  TreasuryAccountRowView,
  TreasuryHandoverView,
} from './treasury.models.js';
import {
  TREASURY_REPOSITORY,
  type TreasuryRepository,
} from './treasury.repository.js';

@Injectable()
export class TreasuryAccountsService {
  constructor(
    @Inject(TREASURY_REPOSITORY)
    private readonly treasury: TreasuryRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  list(tenant: TenantContext): Promise<TreasuryAccountRowView[]> {
    const scope = tenant.tenantScope();
    const year = Number(this.clock.today().slice(0, 4));
    return this.treasury.listAccounts(scope, year);
  }

  async create(
    tenant: TenantContext,
    input: SaveTreasuryAccountInput,
    ipAddress: string | null = null,
  ): Promise<TreasuryAccountRowView> {
    const sede = requireCongregationScope(tenant, 'crear cuentas o cajas');
    const name = normalizeName(input.name);
    const currencyCode = normalizeCurrency(input.currencyCode);
    const year = Number(this.clock.today().slice(0, 4));

    const id = await this.transactions.run(async (transaction) => {
      if (await this.treasury.hasAccountName(sede, name, null, transaction)) {
        throw new ConflictDomainException(
          'Ya existe una caja o cuenta bancaria con ese nombre en la sede.',
          'TREASURY_ACCOUNT_NAME_TAKEN',
        );
      }
      if (
        input.directiveId !== null &&
        !(await this.treasury.directiveExists(sede, input.directiveId, transaction))
      ) {
        throw new NotFoundDomainException('La directiva asociada no existe.');
      }
      const createdId = await this.treasury.createAccount(
        sede,
        { ...input, name, currencyCode },
        transaction,
      );
      await this.audit.record(
        {
          action: 'TREASURY_ACCOUNT_CREATED',
          entity: 'TreasuryAccount',
          entityId: createdId,
          actor: tenant,
          ipAddress,
          changes: buildAuditChanges(
            null,
            { kind: input.kind, name, currencyCode, isActive: input.isActive },
            ['kind', 'name', 'currencyCode', 'isActive'],
          ),
        },
        transaction,
      );
      return createdId;
    });

    return (await this.treasury.findAccount(sede, id, year))!;
  }

  async update(
    tenant: TenantContext,
    id: number,
    input: SaveTreasuryAccountInput,
    ipAddress: string | null = null,
  ): Promise<TreasuryAccountRowView> {
    const sede = requireCongregationScope(tenant, 'editar cuentas o cajas');
    const name = normalizeName(input.name);
    const currencyCode = normalizeCurrency(input.currencyCode);
    const year = Number(this.clock.today().slice(0, 4));

    await this.transactions.run(async (transaction) => {
      const existing = await this.treasury.findAccount(
        sede,
        id,
        year,
        transaction,
      );
      if (!existing) {
        throw new NotFoundDomainException('La caja o cuenta bancaria no existe.');
      }
      if (await this.treasury.hasAccountName(sede, name, id, transaction)) {
        throw new ConflictDomainException(
          'Ya existe una caja o cuenta bancaria con ese nombre en la sede.',
          'TREASURY_ACCOUNT_NAME_TAKEN',
        );
      }
      if (
        input.directiveId !== null &&
        !(await this.treasury.directiveExists(sede, input.directiveId, transaction))
      ) {
        throw new NotFoundDomainException('La directiva asociada no existe.');
      }
      await this.treasury.updateAccount(
        sede,
        id,
        { ...input, name, currencyCode },
        transaction,
      );
      await this.audit.record(
        {
          action: 'TREASURY_ACCOUNT_UPDATED',
          entity: 'TreasuryAccount',
          entityId: id,
          actor: tenant,
          ipAddress,
          changes: buildAuditChanges(
            {
              kind: existing.kind,
              name: existing.name,
              isActive: existing.isActive,
            },
            { kind: input.kind, name, isActive: input.isActive },
            ['kind', 'name', 'isActive'],
          ),
        },
        transaction,
      );
    });

    return (await this.treasury.findAccount(sede, id, year))!;
  }

  async remove(
    tenant: TenantContext,
    id: number,
    ipAddress: string | null = null,
  ): Promise<void> {
    const sede = requireCongregationScope(tenant, 'eliminar cuentas o cajas');
    const year = Number(this.clock.today().slice(0, 4));

    await this.transactions.run(async (transaction) => {
      const existing = await this.treasury.findAccount(
        sede,
        id,
        year,
        transaction,
      );
      if (!existing) {
        throw new NotFoundDomainException('La caja o cuenta bancaria no existe.');
      }
      if (existing.inUse) {
        throw new ConflictDomainException(
          'La caja o cuenta tiene saldos o transferencias: desactívala en lugar de eliminarla.',
          'TREASURY_ACCOUNT_IN_USE',
        );
      }
      await this.treasury.deleteAccount(sede, id, transaction);
      await this.audit.record(
        {
          action: 'TREASURY_ACCOUNT_DELETED',
          entity: 'TreasuryAccount',
          entityId: id,
          actor: tenant,
          ipAddress,
          changes: { isActive: { from: existing.isActive, to: null } },
        },
        transaction,
      );
    });
  }
}

@Injectable()
export class OpeningBalancesService {
  constructor(
    @Inject(TREASURY_REPOSITORY)
    private readonly treasury: TreasuryRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  getMatrix(
    tenant: TenantContext,
    requestedYear: number | null,
  ): Promise<OpeningBalancesMatrixView> {
    const year = requestedYear ?? Number(this.clock.today().slice(0, 4));
    assertYear(year);
    return this.treasury.getOpeningMatrix(tenant.tenantScope(), year);
  }

  async saveMatrix(
    tenant: TenantContext,
    input: SaveOpeningBalancesInput,
    ipAddress: string | null = null,
  ): Promise<OpeningBalancesMatrixView> {
    const sede = requireCongregationScope(
      tenant,
      'guardar la matriz de saldos iniciales',
    );
    assertYear(input.year);
    if (input.effectiveOn !== null && !isIsoDate(input.effectiveOn)) {
      throw new InvalidInputException(
        'La fecha de corte no es válida.',
        'INVALID_DATE',
      );
    }

    const normalizedFunds = input.funds.map((item) => ({
      fundId: item.fundId,
      amount: normalizeNonNegativeMoney(item.amount, 'fondo'),
    }));
    const normalizedAccounts = input.treasuryAccounts.map((item) => ({
      treasuryAccountId: item.treasuryAccountId,
      amount: normalizeNonNegativeMoney(item.amount, 'caja o banco'),
    }));

    return this.transactions.run(async (transaction) => {
      const currentMatrix = await this.treasury.getOpeningMatrix(
        sede,
        input.year,
        transaction,
      );
      const fundIds = normalizedFunds.map((item) => item.fundId);
      const accountIds = normalizedAccounts.map(
        (item) => item.treasuryAccountId,
      );
      const [validFunds, validAccounts] = await Promise.all([
        this.treasury.countVisibleFunds(sede, fundIds, transaction),
        this.treasury.countSedeAccounts(sede, accountIds, transaction),
      ]);
      if (validFunds !== new Set(fundIds).size) {
        throw new NotFoundDomainException('Alguno de los fondos no existe.');
      }
      if (validAccounts !== new Set(accountIds).size) {
        throw new NotFoundDomainException(
          'Alguna caja o cuenta bancaria no existe en la sede.',
        );
      }

      const snapshots = await this.treasury.listFundOpeningSnapshots(
        sede,
        input.year,
        fundIds,
        transaction,
      );
      const changedFunds: Array<{ fundId: number; amount: number }> = [];
      for (const entry of normalizedFunds) {
        const snap = snapshots.get(entry.fundId);
        if (!snap) {
          continue;
        }
        if (toCents(snap.currentAmount) === toCents(entry.amount)) {
          continue;
        }
        const lock = openingBalanceLockReason({
          congregationScoped: true,
          hasMovementsInYear: snap.hasMovementsInYear,
          hasClosedPeriodsInYear: snap.hasClosedPeriodsInYear,
        });
        if (lock) {
          throw new ConflictDomainException(lock.message, lock.code);
        }
        changedFunds.push(entry);
      }

      const mergedFundAmounts = currentMatrix.funds.map((existing) => {
        const override = normalizedFunds.find(
          (item) => item.fundId === existing.fundId,
        );
        return override ? override.amount : existing.amount;
      });
      const mergedAccountAmounts = currentMatrix.treasuryAccounts.map(
        (existing) => {
          const override = normalizedAccounts.find(
            (item) => item.treasuryAccountId === existing.treasuryAccountId,
          );
          return override ? override.amount : existing.amount;
        },
      );
      const reconciliation = reconcileOpeningBalances(
        mergedFundAmounts,
        mergedAccountAmounts,
      );
      if (input.requireBalanced && !reconciliation.isBalanced) {
        throw new BusinessRuleException(
          'El total de cajas y bancos debe coincidir exactamente con el total de fondos y directivas.',
          'OPENING_BALANCES_UNBALANCED',
        );
      }

      if (changedFunds.length > 0) {
        await this.treasury.saveFundOpeningBalances(
          sede,
          input.year,
          changedFunds,
          {
            effectiveOn: input.effectiveOn,
            actaReference: input.actaReference,
            notes: input.notes,
            source: input.source,
            createdById: tenant.userId,
          },
          transaction,
        );
      }
      if (normalizedAccounts.length > 0) {
        await this.treasury.saveAccountOpeningBalances(
          sede,
          input.year,
          normalizedAccounts,
          {
            effectiveOn: input.effectiveOn,
            actaReference: input.actaReference,
            notes: input.notes,
            createdById: tenant.userId,
          },
          transaction,
        );
      }

      await this.audit.record(
        {
          action: 'OPENING_BALANCES_MATRIX_SAVED',
          entity: 'FundOpeningBalance',
          entityId: `${sede.requireCongregationId()}-${input.year}`,
          actor: tenant,
          ipAddress,
          changes: {
            year: { from: null, to: input.year },
            totalFunds: { from: null, to: reconciliation.totalFunds },
            totalTreasuryAccounts: {
              from: null,
              to: reconciliation.totalTreasuryAccounts,
            },
          },
        },
        transaction,
      );

      return this.treasury.getOpeningMatrix(sede, input.year, transaction);
    });
  }
}

@Injectable()
export class TreasuryHandoversService {
  constructor(
    @Inject(TREASURY_REPOSITORY)
    private readonly treasury: TreasuryRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  list(
    tenant: TenantContext,
    year: number | null,
  ): Promise<TreasuryHandoverView[]> {
    return this.treasury.listHandovers(tenant.tenantScope(), year);
  }

  async create(
    tenant: TenantContext,
    input: CreateTreasuryHandoverInput,
    ipAddress: string | null = null,
  ): Promise<TreasuryHandoverView> {
    const sede = requireCongregationScope(
      tenant,
      'registrar el acta de empalme de tesorería',
    );
    assertYear(input.year);
    if (!isIsoDate(input.effectiveOn)) {
      throw new InvalidInputException(
        'La fecha del empalme no es válida.',
        'INVALID_DATE',
      );
    }

    return this.transactions.run(async (transaction) => {
      const matrix = await this.treasury.getOpeningMatrix(
        sede,
        input.year,
        transaction,
      );
      const created = await this.treasury.createHandover(
        sede,
        {
          ...input,
          totalFundsOpening: matrix.reconciliation.totalFunds,
          totalAccountsOpening: matrix.reconciliation.totalTreasuryAccounts,
          createdById: tenant.userId,
        },
        transaction,
      );
      await this.audit.record(
        {
          action: 'TREASURY_HANDOVER_CREATED',
          entity: 'TreasuryHandover',
          entityId: created.id,
          actor: tenant,
          ipAddress,
          changes: {
            year: { from: null, to: created.year },
            totalFundsOpening: { from: null, to: created.totalFundsOpening },
            totalAccountsOpening: {
              from: null,
              to: created.totalAccountsOpening,
            },
          },
        },
        transaction,
      );
      return created;
    });
  }

  async sign(
    tenant: TenantContext,
    id: number,
    ipAddress: string | null = null,
  ): Promise<TreasuryHandoverView> {
    const sede = requireCongregationScope(
      tenant,
      'firmar el acta de empalme de tesorería',
    );

    return this.transactions.run(async (transaction) => {
      const existing = await this.treasury.findHandover(sede, id, transaction);
      if (!existing) {
        throw new NotFoundDomainException(
          'El acta de empalme de tesorería no existe.',
        );
      }
      if (existing.status === 'SIGNED') {
        throw new ConflictDomainException(
          'El acta de empalme ya fue firmada.',
          'HANDOVER_ALREADY_SIGNED',
        );
      }
      const signed = await this.treasury.signHandover(
        sede,
        id,
        this.clock.now(),
        transaction,
      );
      await this.audit.record(
        {
          action: 'TREASURY_HANDOVER_SIGNED',
          entity: 'TreasuryHandover',
          entityId: signed.id,
          actor: tenant,
          ipAddress,
          changes: { status: { from: 'DRAFT', to: 'SIGNED' } },
        },
        transaction,
      );
      return signed;
    });
  }
}

@Injectable()
export class InternalTransfersService {
  constructor(
    @Inject(TREASURY_REPOSITORY)
    private readonly treasury: TreasuryRepository,
    private readonly numbering: DocumentNumberingService,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  list(
    tenant: TenantContext,
    year: number | null,
  ): Promise<InternalTransferView[]> {
    return this.treasury.listTransfers(tenant.tenantScope(), year);
  }

  async create(
    tenant: TenantContext,
    input: CreateInternalTransferInput,
    ipAddress: string | null = null,
  ): Promise<InternalTransferView> {
    const sede = requireCongregationScope(
      tenant,
      'registrar transferencias internas',
    );
    const today = this.clock.today();
    if (!isIsoDate(input.postedOn)) {
      throw new InvalidInputException(
        'La fecha del traslado no es válida.',
        'INVALID_DATE',
      );
    }
    if (input.postedOn > today) {
      throw new BusinessRuleException(
        'La fecha del traslado no puede ser futura.',
        'FUTURE_DATE',
      );
    }
    const amount = fromCents(toCents(input.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY_AMOUNT) {
      throw new InvalidInputException(
        'El monto de la transferencia debe ser mayor que cero.',
        'INVALID_AMOUNT',
      );
    }
    const description = input.description.trim();
    if (description.length < 3 || description.length > 255) {
      throw new InvalidInputException(
        'La descripción debe tener entre 3 y 255 caracteres.',
        'INVALID_DESCRIPTION',
      );
    }

    const hasFundPair = input.fromFundId !== null || input.toFundId !== null;
    const hasAccountPair =
      input.fromTreasuryAccountId !== null || input.toTreasuryAccountId !== null;
    if (!hasFundPair && !hasAccountPair) {
      throw new InvalidInputException(
        'Indica los fondos o las cajas/cuentas bancarias entre las que trasladas dinero.',
        'INVALID_TRANSFER_TARGETS',
      );
    }
    if (hasFundPair && (input.fromFundId === null || input.toFundId === null)) {
      throw new InvalidInputException(
        'Selecciona tanto el fondo origen como el fondo destino.',
        'INVALID_TRANSFER_TARGETS',
      );
    }
    if (
      hasFundPair &&
      input.fromFundId !== null &&
      input.fromFundId === input.toFundId
    ) {
      throw new BusinessRuleException(
        'El fondo origen y el fondo destino deben ser distintos.',
        'SAME_TRANSFER_TARGET',
      );
    }
    if (
      hasAccountPair &&
      (input.fromTreasuryAccountId === null ||
        input.toTreasuryAccountId === null)
    ) {
      throw new InvalidInputException(
        'Selecciona tanto la cuenta origen como la cuenta destino.',
        'INVALID_TRANSFER_TARGETS',
      );
    }
    if (
      hasAccountPair &&
      input.fromTreasuryAccountId !== null &&
      input.fromTreasuryAccountId === input.toTreasuryAccountId
    ) {
      throw new BusinessRuleException(
        'La caja/cuenta origen y destino deben ser distintas.',
        'SAME_TRANSFER_TARGET',
      );
    }

    const { year, month } = yearMonthOf(input.postedOn);

    return this.transactions.run(async (transaction) => {
      const period = await this.treasury.findTransferPeriod(
        sede,
        year,
        month,
        transaction,
      );
      if (!period) {
        throw new ConflictDomainException(
          'No hay periodo contable abierto para la fecha de la transferencia.',
          'NO_OPEN_PERIOD',
        );
      }
      if (period.status !== 'OPEN') {
        throw new ConflictDomainException(
          'El periodo contable de esa fecha está cerrado.',
          'PERIOD_CLOSED',
        );
      }

      if (hasFundPair && input.fromFundId !== null && input.toFundId !== null) {
        const count = await this.treasury.countVisibleFunds(
          sede,
          [input.fromFundId, input.toFundId],
          transaction,
        );
        if (count !== 2) {
          throw new NotFoundDomainException('Alguno de los fondos no existe.');
        }
      }
      if (
        hasAccountPair &&
        input.fromTreasuryAccountId !== null &&
        input.toTreasuryAccountId !== null
      ) {
        const count = await this.treasury.countSedeAccounts(
          sede,
          [input.fromTreasuryAccountId, input.toTreasuryAccountId],
          transaction,
        );
        if (count !== 2) {
          throw new NotFoundDomainException(
            'Alguna de las cajas o cuentas bancarias no existe.',
          );
        }
      }

      const voucherNumber = await this.numbering.nextVoucherNumber(
        sede,
        VoucherTypes.transfer,
        transaction,
      );
      const created = await this.treasury.createTransfer(
        sede,
        {
          periodId: period.id,
          voucherNumber,
          postedOn: input.postedOn,
          amount,
          fromFundId: input.fromFundId,
          toFundId: input.toFundId,
          fromTreasuryAccountId: input.fromTreasuryAccountId,
          toTreasuryAccountId: input.toTreasuryAccountId,
          description,
          createdById: tenant.userId,
        },
        transaction,
      );

      await this.audit.record(
        {
          action: 'INTERNAL_TRANSFER_CREATED',
          entity: 'InternalTransfer',
          entityId: created.id,
          actor: tenant,
          ipAddress,
          changes: {
            amount: { from: null, to: created.amount },
            fromFundId: { from: null, to: created.fromFundId },
            toFundId: { from: null, to: created.toFundId },
          },
        },
        transaction,
      );

      return created;
    });
  }

  async voidTransfer(
    tenant: TenantContext,
    id: number,
    rawReason: string,
    ipAddress: string | null = null,
  ): Promise<InternalTransferView> {
    const sede = requireCongregationScope(
      tenant,
      'anular transferencias internas',
    );
    const reason = rawReason.trim();
    if (reason.length < 3 || reason.length > 255) {
      throw new InvalidInputException(
        'Indica el motivo de anulación (3 a 255 caracteres).',
        'INVALID_VOID_REASON',
      );
    }

    return this.transactions.run(async (transaction) => {
      const existing = await this.treasury.findTransfer(sede, id, transaction);
      if (!existing) {
        throw new NotFoundDomainException('La transferencia interna no existe.');
      }
      if (existing.voidedAt !== null) {
        throw new ConflictDomainException(
          'La transferencia interna ya fue anulada.',
          'TRANSFER_ALREADY_VOIDED',
        );
      }
      const { year, month } = yearMonthOf(existing.postedOn);
      const period = await this.treasury.findTransferPeriod(
        sede,
        year,
        month,
        transaction,
      );
      if (!period || period.status !== 'OPEN') {
        throw new ConflictDomainException(
          'El periodo contable de la transferencia está cerrado.',
          'PERIOD_CLOSED',
        );
      }

      const voided = await this.treasury.voidTransfer(
        sede,
        id,
        existing.voucherId,
        this.clock.now(),
        reason,
        transaction,
      );
      await this.audit.record(
        {
          action: 'INTERNAL_TRANSFER_VOIDED',
          entity: 'InternalTransfer',
          entityId: voided.id,
          actor: tenant,
          ipAddress,
          changes: { voidedAt: { from: null, to: voided.voidedAt } },
        },
        transaction,
      );
      return voided;
    });
  }
}

function normalizeName(raw: string): string {
  const name = raw.trim();
  if (name.length < 3 || name.length > 120) {
    throw new InvalidInputException(
      'El nombre debe tener entre 3 y 120 caracteres.',
      'INVALID_NAME',
    );
  }
  return name;
}

function normalizeCurrency(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    throw new InvalidInputException(
      'El código de moneda debe tener 3 letras ISO (ej. COP, USD).',
      'INVALID_CURRENCY',
    );
  }
  return code;
}

function assertYear(year: number): void {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new InvalidInputException(
      'El año contable debe estar entre 2000 y 2100.',
      'INVALID_YEAR',
    );
  }
}

function normalizeNonNegativeMoney(raw: number, label: string): number {
  if (!Number.isFinite(raw) || raw < 0 || raw > MAX_MONEY_AMOUNT) {
    throw new InvalidInputException(
      `El saldo inicial de ${label} no es válido.`,
      'INVALID_AMOUNT',
    );
  }
  return fromCents(toCents(raw));
}
