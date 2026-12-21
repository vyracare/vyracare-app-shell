import { bootstrapApplication } from '@angular/platform-browser';
import type { NativeFederationResult } from '@angular-architects/native-federation';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { NATIVE_FEDERATION } from './app/federation/native-runtime.token';

export function bootstrapNative(runtime: NativeFederationResult): Promise<unknown> {
  return bootstrapApplication(App, {
    ...appConfig,
    providers: [...(appConfig.providers ?? []), { provide: NATIVE_FEDERATION, useValue: runtime }]
  });
}
