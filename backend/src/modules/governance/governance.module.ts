import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module.js';
import { DirectiveLifecycleService } from './application/directive-lifecycle.service.js';
import { DirectiveRolesService } from './application/directive-roles.service.js';
import { DirectivesService } from './application/directives.service.js';
import { GOVERNANCE_REPOSITORY } from './application/ports/governance.ports.js';
import { PrismaGovernanceRepository } from './infrastructure/prisma-governance.repository.js';
import { GovernanceController } from './presentation/governance.controller.js';

/**
 * Congregational governance: directives, boards, committees, leadership terms, member assignments,
 * replacements, handovers and automatic linkage with local accounting funds.
 */
@Module({
  imports: [PrismaModule],
  controllers: [GovernanceController],
  providers: [
    DirectiveRolesService,
    DirectivesService,
    DirectiveLifecycleService,
    { provide: GOVERNANCE_REPOSITORY, useClass: PrismaGovernanceRepository },
  ],
})
export class GovernanceModule {}
