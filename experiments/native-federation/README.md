# Experimento Native Federation: NAO PUBLICAR

Esta branch e um prototipo local para avaliar a convivencia do shell e dashboard Native Federation com remotos Webpack. O endereco nativo local e usado apenas no experimento; dev, hml e prod permanecem sem URL nativa configurada ate que seus artefatos existam. A seguranca, esteiras, carregamento versionado e rollback ainda nao estao prontos. Nao mesclar nem implantar como esta.

Com Node 24, instalar dependencias com `npm ci --legacy-peer-deps`, compilar esta branch e a branch experimental do dashboard com `npx ng build --configuration development`. Servir com `NF_DASHBOARD_BROWSER` apontando para a pasta `dist/vyracare-app-dashboard-mfe/browser` e `node experiments/native-federation/serve.cjs`. O servidor atende localhost:4300 e localhost:4301; confirmar que essas portas estao livres.

Os testes `smoke.cjs` e `remote-offline.cjs` usam `playwright-core` 1.65.1 e Chrome instalado no caminho indicado pelos arquivos. Preparar essa dependencia em ambiente de teste isolado. O smoke simula sessao/API e baixa os remotos Webpack publicados em dev; nao prova autenticacao real, isolamento de tenant ou compatibilidade do aplicativo instalado. Ele nao deve ser executado contra dados de producao.

A ponte valida e importa os singletons antes de sinalizar que estao carregados para o runtime Webpack, evitando NG0203. O loader nativo e fornecido pela instancia injetada. A abordagem ainda requer revisao independente, validacao de CORS/CSP, desempenho, seguranca e autenticacao real antes de modificar a inicializacao publicada.

O experimento local le `current.json` ao iniciar e aceita somente entradas no dominio configurado e no caminho de release do ambiente. O servidor local fornece um ponteiro sintetico. Nos builds dev, hml e production o ponteiro e a origem continuam vazios; nao publicar essa branch. Se a referencia falhar, o login continua acessivel e o dashboard apresenta erro controlado. Uma sessao utiliza a referencia carregada na inicializacao; trocar o ponteiro nao substitui codigo ja carregado nessa sessao.

`versioned-smoke.cjs` usa `OLD_DUAL_PACKAGE` e `NEW_DUAL_PACKAGE` para os diretorios de dois artefatos de CI, `NODE_PATH` apontando para um node_modules com playwright-core e opcionalmente `CHROME_PATH`. O teste abre a versao antiga, nova e a anterior apos reversao, alem de verificar referencia invalida. Ele usa localhost, sessao sintetica e APIs simuladas, e nao substitui teste na CDN, autenticacao real, retencao nem dispositivo.

`host-offline.cjs` simula falha no `remoteEntry.json` do proprio shell, valida o aviso com role alert, botao de recuperacao e ausencia de overflow em viewport mobile, e confirma retorno ao login apos recarregar com o recurso disponivel. O teste usa Chrome e playwright-core com `NODE_PATH`; primeiro inicie `serve.cjs` conforme acima. O fallback nao depende de componentes Angular, pois a inicializacao de federacao pode ter falhado. Seu CSS esta em arquivo proprio do shell; a CSP real e a entrega desse arquivo ainda precisam ser avaliadas antes de qualquer implantacao.
O HTML inicial inclui mensagem e link de recarregamento para falhas anteriores a execucao de JavaScript. O teste `host-offline.cjs` tambem simula duas politicas CSP: com `blob:` permitido e `style-src self`, valida aviso de falha do manifesto; com `blob:` bloqueado, valida a mensagem estatica. Esse teste e artificial e nao define nem valida a politica final da aplicacao: o runtime experimental usa scripts blob e outras partes do build usam estilos inline e fontes externas.
## Perfil nativo local

O shell experimental resolve o ponteiro de perfil em `http://localhost:4303/pointers/dev/current.json` apenas quando a rota e acessada; dev, hml e production mantem ponteiro e URL nativa vazios e usam a rota Webpack configurada. O servidor local atende o perfil a partir de `NF_PROFILE_BROWSER`. Ponteiro e remoto indisponiveis ou invalidos sao tratados na rota de perfil, sem bloquear a inicializacao do dashboard.

`profile-smoke.cjs` intercepta APIs locais e simula preenchimento e cadastro, sem acessar ou alterar dados reais. `profile-offline.cjs` bloqueia o remoto de perfil e verifica dashboard, mensagem de erro e login. Esses testes nao comprovam autenticacao, permissoes ou persistencia reais. A entrega de multiplos remotos, CSP, cache e politica de seguranca precisam de revisao antes de qualquer implantacao.
`profile-smoke.cjs` aceita `PROFILE_EXPECTED_API_HOST` para exigir o host esperado do POST simulado; requests para APIs AWS sao interceptadas e hosts desconhecidos abortados, e o restante da rede externa e bloqueado. Pode testar a pasta `native` do pacote dual de CI via `NF_PROFILE_BROWSER`, mas exige que o shell sirva seus arquivos localmente. Nunca remove a necessidade de validar cada ambiente real.
`profile-versioned-smoke.cjs` usa `OLD_PROFILE_PACKAGE`, `NEW_PROFILE_PACKAGE`, `NF_DASHBOARD_BROWSER` e `NODE_PATH` para servir dois pacotes duais de dev e o shell localmente nas portas 4300, 4301 e 4303. Verifica releases antiga → nova → antiga, sessao existente, rejeicao de origem invalida e recuperacao com recarregamento. A resposta do ponteiro permite cache no navegador e o teste confirma que cada nova pagina consulta o servidor novamente. APIs e rede externa sao simuladas ou bloqueadas. Servidores locais nao comprovam comportamento do cache CloudFront, autenticacao real ou rollout.

## Procedimentos nativo local

O ponteiro local de procedimentos usa a porta 4304 e so e consultado na rota de procedimentos; dev, hml e production mantem a configuracao nativa vazia. Para o servidor, informe `NF_PROCEEDINGS_BROWSER` com a pasta nativa de um pacote dual. O teste `proceedings-smoke.cjs` verifica carregamento tardio, cadastro simulado interceptado e falha isolada. Para pacotes de hml ou producao, informe o host esperado em `PROCEEDINGS_API_HOST`; o padrao e o host de dev. A rede externa e bloqueada ou simulada; nao comprova autenticacao, persistencia, permissao, CDN ou dispositivo reais.

## Pacientes nativo local

O ponteiro local usa a porta 4302 e so e consultado na rota de pacientes; dev, hml e production mantem a configuracao nativa vazia. Configure `NF_USER_BROWSER` com a pasta nativa e execute `user-smoke.cjs` com `NODE_PATH` apontando para playwright-core. O teste verifica listagem, abertura das telas de cadastro e edicao e falha isolada, com respostas sinteticas e rede externa bloqueada. Ele nao envia alteracoes, nem comprova autenticacao, permissoes, persistencia, CDN ou dispositivo reais.

## Financeiro nativo local

O ponteiro local usa a porta 4305; as configuracoes dev, hml e production mantem a configuracao nativa vazia. Configure `NF_FINANCE_BROWSER` com a pasta nativa e execute `finance-smoke.cjs`. O teste usa claims sinteticas para verificar a apresentacao e as rotas de proprietario, leitura e membro sem acesso; requisicoes externas sao simuladas ou bloqueadas. Isso nao valida autenticacao nem autorizacao das APIs reais ou integridade financeira.

## Cinco remotos na mesma sessao

Sirva o shell e os cinco pacotes dev com `serve.cjs`, configurando as variaveis `NF_DASHBOARD_BROWSER`, `NF_USER_BROWSER`, `NF_PROFILE_BROWSER`, `NF_PROCEEDINGS_BROWSER` e `NF_FINANCE_BROWSER`. `all-remotes-smoke.cjs` abre dashboard, pacientes, funcionarios, procedimentos e financeiro na mesma sessao sintetica e retorna ao dashboard. O teste bloqueia a rede externa ou simula respostas GET e nao envia dados. Ele valida navegacao local e carregamento compartilhado, nao autenticacao, permissao de APIs, persistencia, CDN, cache ou dispositivo instalado.

### Rollback financeiro local

`finance-rollback-smoke.cjs` usa somente servidores HTTP em loopback, ponteiros em memória, JWT sintético e respostas GET simuladas. Informe quatro diretórios de browser existentes em `NF_SHELL_BROWSER`, `NF_DASHBOARD_BROWSER`, `NF_FINANCE_OLD_BROWSER` e `NF_FINANCE_NEW_BROWSER`; disponibilize `playwright-core` via `NODE_PATH` e configure `CHROME_PATH` se necessário. O ensaio abre uma versão financeira anterior, troca para a nova, retorna à anterior e verifica que uma aba já aberta permanece funcional e que a versão nova continua acessível. Os prefixos têm valores sintéticos e não comprovam a proveniência dos pacotes.

O ensaio não verifica S3, CloudFront, ETag, autorização de API, armazenamento financeiro, autenticação real nem rollback implantado. Preserve os artefatos e evidências conforme o processo de CI antes de usá-lo para decisões de entrega.
