import { Routes } from '@angular/router';
import { DirectivesPage } from './directives.page';
import { DirectivesRepository } from './data/directives.repository';
import { HttpDirectivesRepository } from './data/http-directives.repository';

export const DIRECTIVES_ROUTES: Routes = [
  {
    path: '',
    component: DirectivesPage,
    providers: [{ provide: DirectivesRepository, useClass: HttpDirectivesRepository }],
  },
];

export default DIRECTIVES_ROUTES;
