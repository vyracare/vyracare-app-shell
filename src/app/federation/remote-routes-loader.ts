import { Routes } from '@angular/router';
import type { NativeFederationResult } from '@angular-architects/native-federation';
import { ErrorComponent } from '../pages/error/error.component';
import { NativeReleaseConfig, resolveNativeRelease } from './release-resolver';

export interface FederatedRoutesModule {
  ROUTES?: Routes;
  routes?: Routes;
}

export interface FederatedRemoteRouteConfig extends NativeReleaseConfig {
  label: string;
  remoteName: string;
  legacyRemoteEntry: string;
}

export type LegacyRemoteRoutesLoader = () => Promise<FederatedRoutesModule>;
export type NativeReleaseResolver = (config: NativeReleaseConfig) => Promise<string | null>;

/**
 * Selects Native only when its runtime was explicitly provided by the Native bootstrap.
 * A pointer in environment configuration alone never changes the default Webpack path.
 */
export async function loadFederatedRoutes(
  config: FederatedRemoteRouteConfig,
  runtime: NativeFederationResult | null,
  loadLegacy: LegacyRemoteRoutesLoader,
  resolveRelease: NativeReleaseResolver = resolveNativeRelease
): Promise<Routes> {
  try {
    let remote: FederatedRoutesModule;
    if (!runtime) {
      remote = await loadLegacy();
    } else {
      const entry = await resolveRelease(config);
      if (!entry) throw new Error(`${config.label}: Native release unavailable`);
      await runtime.initRemoteEntry(entry, config.remoteName);
      remote = await runtime.loadRemoteModule<FederatedRoutesModule>(config.remoteName, './Routes');
    }
    return remote.ROUTES ?? remote.routes ?? [];
  } catch (error) {
    console.error(config.label, error);
    return [{ path: '**', component: ErrorComponent }];
  }
}
