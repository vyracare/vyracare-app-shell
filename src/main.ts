import { initFederation } from '@angular-architects/native-federation';
import { initLegacyBridge } from './legacy-pilot';
const options = { hostRemoteEntry: { url: './remoteEntry.json' } };
initFederation('federation.manifest.json', options)
  .catch(err => { console.error('Manifesto remoto indisponivel no piloto', err); return initFederation({}, options); })
  .then(async nf => { await initLegacyBridge(nf); return import('./bootstrap'); })
  .catch(err => console.error(err));
