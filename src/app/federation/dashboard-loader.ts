import { Routes } from '@angular/router';
import { ErrorComponent } from '../pages/error/error.component';

type DashboardModule = { ROUTES?: Routes; routes?: Routes };

export interface DashboardLoaders {
  useLegacy: boolean;
  loadLegacy: () => Promise<DashboardModule>;
  loadNative: () => Promise<DashboardModule>;
}

export function shouldUseLegacyDashboard(environment: {
  dashboardReleasePointerUrl: string;
  dashboardNativeRemoteEntry: string;
}): boolean {
  return !environment.dashboardReleasePointerUrl && !environment.dashboardNativeRemoteEntry;
}

export async function loadDashboardRoutes(loaders: DashboardLoaders): Promise<Routes> {
  try {
    const remote = await (loaders.useLegacy ? loaders.loadLegacy() : loaders.loadNative());
    return remote.ROUTES ?? remote.routes ?? [];
  } catch (error) {
    console.error('Nao foi possivel carregar o dashboard remoto', error);
    return [{ path: '**', component: ErrorComponent }];
  }
}
