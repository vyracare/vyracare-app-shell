import { initFederation } from '@angular-architects/native-federation';
import { initLegacyBridge } from './legacy-pilot';
import { environment } from './environments/environments';
import { resolveNativeRelease } from './app/federation/release-resolver';

const options = { hostRemoteEntry: { url: new URL('./remoteEntry.json', import.meta.url).href } };
async function start(): Promise<void> {
  let entry: string | null = null;
  try {
    entry = await resolveNativeRelease({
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
start().catch(err => {
  console.error('Falha ao iniciar o aplicativo', err);
  const host = document.querySelector('app-root');
  if (!host) return;

  const message = document.createElement('section');
  message.setAttribute('role', 'alert');
  message.className = 'startup-error';
  const title = document.createElement('h1');
  title.textContent = 'Não foi possível iniciar o VyraCare';
  const description = document.createElement('p');
  description.textContent = 'Verifique sua conexão e tente novamente.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Tentar novamente';
  retry.addEventListener('click', () => window.location.reload());
  message.append(title, description, retry);
  host.replaceChildren(message);
});
