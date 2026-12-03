import { initFederation } from '@angular-architects/native-federation';
import { initLegacyBridge } from './legacy-pilot';
import { environment } from './environments/environments';
import { resolveDashboardRelease } from './app/federation/dashboard-release';

const options = { hostRemoteEntry: { url: './remoteEntry.json' } };
async function start(): Promise<void> {
  let entry: string | null = null;
  try {
    entry = await resolveDashboardRelease({
      pointerUrl: environment.dashboardReleasePointerUrl,
      allowedOrigin: environment.dashboardReleaseOrigin,
      environment: environment.dashboardReleaseEnvironment,
      allowInsecureLocalhost: environment.dashboardReleaseAllowLocalHttp,
      fallbackEntry: environment.dashboardNativeRemoteEntry
    });
  } catch (err) {
    console.error('Referencia do dashboard indisponivel no piloto', err);
  }
  const remotes: Record<string, string> = entry ? { 'vyracare-app-dashboard-mfe': entry } : {};
  const nf = await initFederation(remotes, options)
    .catch(err => { console.error('Remoto indisponivel no piloto', err); return initFederation({}, options); });
  try { await initLegacyBridge(nf); } catch (err) { console.error('Ponte legada indisponivel no piloto', err); }
  const module = await import('./bootstrap');
  await module.bootstrap(nf);
}
start().catch(err => console.error(err));
