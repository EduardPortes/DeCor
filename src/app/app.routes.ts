import { Routes } from '@angular/router';
import { AddScreen } from './screens/add/add';
import { ConnectionScreen } from './screens/connection/connection';
import { ReviewScreen } from './screens/review/review';
import { TodayScreen } from './screens/today/today';

export const routes: Routes = [
  { path: '', component: TodayScreen },
  { path: 'revisao', component: ReviewScreen },
  { path: 'adicionar', component: AddScreen },
  { path: 'conexao', component: ConnectionScreen },
];
