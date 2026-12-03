import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import type { NativeFederationResult } from '@angular-architects/native-federation';
import { NATIVE_FEDERATION } from './app/federation/native-runtime.token';

export function bootstrap(runtime: NativeFederationResult): Promise<unknown> {
  return bootstrapApplication(App, {
    ...appConfig,
    providers: [...(appConfig.providers ?? []), { provide: NATIVE_FEDERATION, useValue: runtime }]
  }).catch((err) => console.error(err));
}
