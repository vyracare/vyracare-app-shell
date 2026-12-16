import { Routes } from '@angular/router';
import { inject } from '@angular/core';
import { loadLegacyRemote as loadRemoteModule } from '../legacy-pilot';
import { NATIVE_FEDERATION } from './federation/native-runtime.token';
import { resolveNativeRelease } from './federation/release-resolver';
import { loadDashboardRoutes, shouldUseLegacyDashboard } from './federation/dashboard-loader';
import { AuthGuard, AuthMatchGuard } from './guards/auth.guard';
import { FinanceGuard, FinanceMatchGuard } from './guards/finance.guard';
import { TenantContextGuard } from './guards/tenant-context.guard';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';
import { FirstAccessComponent } from './pages/first-access/first-access.component';
import { ForgotPasswordComponent } from './pages/forgot-password/forgot-password.component';
import { ErrorComponent } from './pages/error/error.component';
import { environment } from '../environments/environments';
import { SearchResultsComponent } from './pages/search-results/search-results.component';
import { CompanyOnboardingComponent } from './pages/company-onboarding/company-onboarding.component';
import { NotificationsComponent } from './pages/notifications/notifications.component';
import { ProfileComponent } from './pages/profile/profile.component';

const financeRoutes: Routes = environment.financeRemoteEntry
  ? [{
      path: 'financeiro',
      canMatch: [AuthMatchGuard, FinanceMatchGuard],
      canActivate: [AuthGuard, FinanceGuard],
      loadChildren: () => {
        const runtime = inject(NATIVE_FEDERATION, { optional: true });
        const load = async () => {
          if (!environment.financeReleasePointerUrl && !environment.financeNativeRemoteEntry) {
            return loadRemoteModule({ type: 'module', remoteEntry: environment.financeRemoteEntry, exposedModule: './Routes' });
          }
          if (!runtime) throw new Error('Native Federation unavailable');
          const entry = await resolveNativeRelease({
            pointerUrl: environment.financeReleasePointerUrl,
            allowedOrigin: environment.financeReleaseOrigin,
            environment: environment.financeReleaseEnvironment,
            allowInsecureLocalhost: environment.financeReleaseAllowLocalHttp,
            fallbackEntry: environment.financeNativeRemoteEntry
          });
          if (!entry) throw new Error('Finance release unavailable');
          await runtime.initRemoteEntry(entry, 'vyracare-app-finance-mfe');
          return runtime.loadRemoteModule<{ ROUTES?: Routes; routes?: Routes }>('vyracare-app-finance-mfe', './Routes');
        };
        return load().then((m) => m.ROUTES ?? m.routes ?? []).catch((err) => {
          console.error('Nao foi possivel carregar o financeiro', err);
          return [{ path: '**', component: ErrorComponent }];
        });
      }
    }]
  : [];

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'first-access', component: FirstAccessComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent },
  { path: 'onboarding/empresa', component: CompanyOnboardingComponent, canActivate: [AuthGuard] },
  { path: 'busca', component: SearchResultsComponent, canActivate: [AuthGuard] },
  { path: 'notificacoes', component: NotificationsComponent, canActivate: [AuthGuard] },
  { path: 'meu-perfil', component: ProfileComponent, canActivate: [AuthGuard, TenantContextGuard] },
  ...financeRoutes,
  {
    path: 'dashboard',
    canActivate: [AuthGuard],
    loadChildren: () => {
      const runtime = inject(NATIVE_FEDERATION, { optional: true });
      return loadDashboardRoutes({
        useLegacy: shouldUseLegacyDashboard(environment),
        loadLegacy: () => loadRemoteModule({ type: 'module', remoteEntry: environment.dashboardRemoteEntry, exposedModule: './Routes' }),
        loadNative: () => runtime
          ? runtime.loadRemoteModule<{ ROUTES?: Routes; routes?: Routes }>('vyracare-app-dashboard-mfe', './Routes')
          : Promise.reject(new Error('Native Federation unavailable'))
      });
    }
  },
  {
    path: 'cadastro/funcionarios',
    canActivate: [AuthGuard],
    loadChildren: () => {
      const runtime = inject(NATIVE_FEDERATION, { optional: true });
      const load = async () => {
        if (!environment.profileReleasePointerUrl && !environment.profileNativeRemoteEntry) {
          return loadRemoteModule({ type: 'module', remoteEntry: environment.profileRemoteEntry, exposedModule: './Routes' });
        }
        if (!runtime) throw new Error('Native Federation unavailable');
        const entry = await resolveNativeRelease({
          pointerUrl: environment.profileReleasePointerUrl,
          allowedOrigin: environment.profileReleaseOrigin,
          environment: environment.profileReleaseEnvironment,
          allowInsecureLocalhost: environment.profileReleaseAllowLocalHttp,
          fallbackEntry: environment.profileNativeRemoteEntry
        });
        if (!entry) throw new Error('Profile release unavailable');
        await runtime.initRemoteEntry(entry, 'vyracare-app-profile-mfe');
        return runtime.loadRemoteModule<{ ROUTES?: Routes; routes?: Routes }>('vyracare-app-profile-mfe', './Routes');
      };
      return load().then((m) => m.ROUTES ?? m.routes ?? []).catch((err) => {
        console.error('Nao foi possivel carregar o cadastro de funcionarios', err);
        return [{ path: '**', component: ErrorComponent }];
      });
    }
  },
  {
    path: 'pacientes',
    canActivate: [AuthGuard],
    loadChildren: () => {
      const runtime = inject(NATIVE_FEDERATION, { optional: true });
      const load = async () => {
        if (!environment.userReleasePointerUrl && !environment.userNativeRemoteEntry) {
          return loadRemoteModule({ type: 'module', remoteEntry: environment.userRemoteEntry, exposedModule: './Routes' });
        }
        if (!runtime) throw new Error('Native Federation unavailable');
        const entry = await resolveNativeRelease({
          pointerUrl: environment.userReleasePointerUrl,
          allowedOrigin: environment.userReleaseOrigin,
          environment: environment.userReleaseEnvironment,
          allowInsecureLocalhost: environment.userReleaseAllowLocalHttp,
          fallbackEntry: environment.userNativeRemoteEntry
        });
        if (!entry) throw new Error('Patient release unavailable');
        await runtime.initRemoteEntry(entry, 'vyracare-app-user-mfe');
        return runtime.loadRemoteModule<{ ROUTES?: Routes; routes?: Routes }>('vyracare-app-user-mfe', './Routes');
      };
      return load().then((m) => m.ROUTES ?? m.routes ?? []).catch((err) => {
        console.error('Nao foi possivel carregar pacientes', err);
        return [{ path: '**', component: ErrorComponent }];
      });
    }
  },
  { path: 'cadastro/pacientes', pathMatch: 'full', redirectTo: 'pacientes/cadastro' },
  {
    path: 'cadastro/procedimentos',
    canActivate: [AuthGuard],
    loadChildren: () => {
      const runtime = inject(NATIVE_FEDERATION, { optional: true });
      const load = async () => {
        if (!environment.proceedingsReleasePointerUrl && !environment.proceedingsNativeRemoteEntry) {
          return loadRemoteModule({ type: 'module', remoteEntry: environment.proceedingsRemoteEntry, exposedModule: './Routes' });
        }
        if (!runtime) throw new Error('Native Federation unavailable');
        const entry = await resolveNativeRelease({
          pointerUrl: environment.proceedingsReleasePointerUrl,
          allowedOrigin: environment.proceedingsReleaseOrigin,
          environment: environment.proceedingsReleaseEnvironment,
          allowInsecureLocalhost: environment.proceedingsReleaseAllowLocalHttp,
          fallbackEntry: environment.proceedingsNativeRemoteEntry
        });
        if (!entry) throw new Error('Proceedings release unavailable');
        await runtime.initRemoteEntry(entry, 'vyracare-app-proceedings-mfe');
        return runtime.loadRemoteModule<{ ROUTES?: Routes; routes?: Routes }>('vyracare-app-proceedings-mfe', './Routes');
      };
      return load().then((m) => m.ROUTES ?? m.routes ?? []).catch((err) => {
        console.error('Nao foi possivel carregar o cadastro de procedimentos', err);
        return [{ path: '**', component: ErrorComponent }];
      });
    }
  }
];
