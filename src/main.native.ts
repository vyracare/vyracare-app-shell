import { initFederation } from '@angular-architects/native-federation';

async function start(): Promise<void> {
  const runtime = await initFederation({});
  const { bootstrapNative } = await import('./bootstrap.native');
  await bootstrapNative(runtime);
}

void start().catch((error: unknown) => {
  console.error('Falha ao inicializar o build Native Federation', error);
  const root = document.querySelector('app-root');
  if (root) {
    root.textContent = 'Não foi possível iniciar esta versão de validação. Tente novamente.';
  }
});
