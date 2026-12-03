# Experimento Native Federation: NAO PUBLICAR

Esta branch e um prototipo local para avaliar a convivencia do shell e dashboard Native Federation com remotos Webpack. O endereco nativo local e usado apenas no experimento; dev, hml e prod permanecem sem URL nativa configurada ate que seus artefatos existam. A seguranca, esteiras, carregamento versionado e rollback ainda nao estao prontos. Nao mesclar nem implantar como esta.

Com Node 24, instalar dependencias com `npm ci --legacy-peer-deps`, compilar esta branch e a branch experimental do dashboard com `npx ng build --configuration development`. Servir com `NF_DASHBOARD_BROWSER` apontando para a pasta `dist/vyracare-app-dashboard-mfe/browser` e `node experiments/native-federation/serve.cjs`. O servidor atende localhost:4300 e localhost:4301; confirmar que essas portas estao livres.

Os testes `smoke.cjs` e `remote-offline.cjs` usam `playwright-core` 1.65.1 e Chrome instalado no caminho indicado pelos arquivos. Preparar essa dependencia em ambiente de teste isolado. O smoke simula sessao/API e baixa os remotos Webpack publicados em dev; nao prova autenticacao real, isolamento de tenant ou compatibilidade do aplicativo instalado. Ele nao deve ser executado contra dados de producao.

A ponte valida e importa os singletons antes de sinalizar que estao carregados para o runtime Webpack, evitando NG0203. O loader nativo e fornecido pela instancia injetada. A abordagem ainda requer revisao independente, validacao de CORS/CSP, desempenho, seguranca e autenticacao real antes de modificar a inicializacao publicada.
