import { init, type ModuleFederation } from '@module-federation/enhanced/runtime';
import { createGetShared } from '@softarc/native-federation-orchestrator/module-federation';
import type { NativeFederationResult } from '@angular-architects/native-federation';
import { environment } from './environments/environments';
let instance: ModuleFederation | undefined;
const remotes = [
  { name: 'user', entry: environment.userRemoteEntry, type: 'module' },
  { name: 'profile', entry: environment.profileRemoteEntry, type: 'module' },
  { name: 'proceedings', entry: environment.proceedingsRemoteEntry, type: 'module' },
  { name: 'finance', entry: environment.financeRemoteEntry, type: 'module' }
];
export async function initLegacyBridge(nf: NativeFederationResult): Promise<void> {
  const shared = createGetShared(nf.adapters)();
  for (const name of ['@angular/core', '@angular/common', '@angular/common/http', '@angular/router', '@angular/forms', 'rxjs', '@vyracare/design-system']) {
    for (const entry of shared[name] ?? []) {
      const lib = await entry.get();
      Object.assign(entry, { lib, loaded: true });
    }
  }
  instance = init({ name: 'vyracare-pilot', remotes, shared, shareStrategy: 'loaded-first' });
}
export function loadLegacyRemote(options: { type?: string; remoteEntry: string; exposedModule: string }): Promise<any> {
  const remote = remotes.find(item => item.entry === options.remoteEntry);
  if (!remote || !instance) return Promise.reject(new Error('Legacy remote unavailable'));
  return instance.loadRemote(`${remote.name}/${options.exposedModule.replace(/^\.\//, '')}`);
}
