import { bootstrapApplication } from '@angular/platform-browser';
import { loadRemoteModule } from '@angular-architects/module-federation';
import { LEGACY_REMOTE_ROUTES_LOADER } from './app/federation/remote-routes-loader';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, {
  ...appConfig,
  providers: [
    ...(appConfig.providers ?? []),
    {
      provide: LEGACY_REMOTE_ROUTES_LOADER,
      useValue: (legacyRemoteEntry: string) => loadRemoteModule({
        type: 'module',
        remoteEntry: legacyRemoteEntry,
        exposedModule: './Routes'
      })
    }
  ]
}).catch((err) => console.error(err));
