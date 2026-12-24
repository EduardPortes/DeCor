import { Routes } from '@angular/router';
import { AddScreen } from './screens/add/add';
import { ConnectionScreen } from './screens/connection/connection';
import { PackScreen } from './screens/packs/pack';
import { PacksScreen } from './screens/packs/packs';
import { ReviewScreen } from './screens/review/review';
import { TodayScreen } from './screens/today/today';
import { VerseScreen } from './screens/verse/verse';
import { VersesScreen } from './screens/verses/verses';

export const routes: Routes = [
  { path: '', component: TodayScreen },
  { path: 'revisao', component: ReviewScreen },
  { path: 'adicionar', component: AddScreen },
  { path: 'pacotes', component: PacksScreen },
  { path: 'pacotes/:id', component: PackScreen },
  { path: 'versiculos', component: VersesScreen },
  { path: 'versiculos/:id', component: VerseScreen },
  { path: 'conexao', component: ConnectionScreen },
];
