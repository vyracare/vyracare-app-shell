import { initFederation } from '@angular-architects/native-federation';
import { initLegacyBridge } from './legacy-pilot';
import { environment } from './environments/environments';
const options = { hostRemoteEntry: { url: './remoteEntry.json' } };
const remotes: Record<string, string> = environment.dashboardNativeRemoteEntry
  ? { 'vyracare-app-dashboard-mfe': environment.dashboardNativeRemoteEntry }
  : {};
initFederation(remotes, options)
  .catch(err => { console.error('Remoto indisponivel no piloto', err); return initFederation({}, options); })
  .then(async nf => {
    try { await initLegacyBridge(nf); } catch (err) { console.error('Ponte legada indisponivel no piloto', err); }
    return import('./bootstrap').then(module => module.bootstrap(nf));
  })
  .catch(err => console.error(err));
