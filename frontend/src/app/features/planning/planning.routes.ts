import { Routes } from '@angular/router';
import { HttpPlanningRepository } from './data/http-planning.repository';
import { PlanningRepository } from './data/planning.repository';
import { PlanningPage } from './planning.page';

export const PLANNING_ROUTES: Routes = [
  {
    path: '',
    component: PlanningPage,
    providers: [{ provide: PlanningRepository, useClass: HttpPlanningRepository }],
  },
];

export default PLANNING_ROUTES;
