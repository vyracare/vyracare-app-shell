export interface DashboardReleaseConfig {
  pointerUrl: string;
  allowedOrigin: string;
  environment: 'dev' | 'hml' | 'production';
  allowInsecureLocalhost: boolean;
  fallbackEntry: string;
  timeoutMs?: number;
}

/** Experimental only: reject untrusted origins and cross-environment releases. */
export async function resolveDashboardRelease(config: DashboardReleaseConfig): Promise<string | null> {
  if (!config.pointerUrl) return config.fallbackEntry || null;
  const origin = new URL(config.allowedOrigin);
  const pointer = new URL(config.pointerUrl);
  const local = config.allowInsecureLocalhost && origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname);
  if ((!local && origin.protocol !== 'https:') || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || pointer.origin !== origin.origin || pointer.username || pointer.password || pointer.pathname !== `/pointers/${config.environment}/current.json` || pointer.search || pointer.hash) {
    throw new Error('Configuracao de origem da referencia invalida');
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Tempo limite da referencia esgotado')); }, config.timeoutMs ?? 5000);
    });
    const load = (async () => {
      const response = await fetch(pointer.href, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
      if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) throw new Error('Referencia indisponivel ou invalida');
      const body = await response.text();
      if (body.length > 4096) throw new Error('Referencia excede o tamanho permitido');
      const data: unknown = JSON.parse(body);
      if (!data || typeof data !== 'object' || !('nativeEntry' in data) || typeof data.nativeEntry !== 'string') throw new Error('Referencia sem entrada nativa');
      const entry = new URL(data.nativeEntry);
      const pattern = new RegExp(`^/releases/${config.environment}/[a-f0-9]{40}/[a-f0-9]{64}/native/remoteEntry\\.json$`);
      if (entry.origin !== origin.origin || entry.username || entry.password || entry.search || entry.hash || !pattern.test(entry.pathname)) throw new Error('Entrada nativa fora da origem ou do ambiente autorizado');
      return entry.href;
    })();
    return await Promise.race([load, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
