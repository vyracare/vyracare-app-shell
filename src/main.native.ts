import { initFederation } from '@angular-architects/native-federation';
import { bootstrapNative } from './bootstrap.native';

async function start(): Promise<void> {
  const runtime = await initFederation({});
  await bootstrapNative(runtime);
}

void start().catch((error: unknown) => {
  console.error('Falha ao inicializar o build Native Federation', error);
  const root = document.querySelector('app-root');
  if (root) {
    root.textContent = 'Não foi possível iniciar esta versão de validação. Tente novamente.';
  }
});
