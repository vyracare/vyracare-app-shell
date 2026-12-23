const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const readJson = (relativePath) => JSON.parse(read(relativePath));
const check = (condition, message) => assert.ok(condition, message);

const packageJson = readJson('package.json');
const packageLock = readJson('package-lock.json');
const angular = readJson('angular.json');
const project = angular.projects['vyracare-app-shell'];
const targets = project.architect ?? project.targets;

check(packageJson.engines.node === '>=26.15.1 <27', 'Node engine range changed unexpectedly');
check(
  packageJson.scripts['build:native:dev'] === 'ng build --configuration dev',
  'Native dev build script must use the default Native target'
);
check(
  packageJson.scripts['build:native:hml'] === 'ng build --configuration hml',
  'Native HML build script must use the default Native target'
);
check(
  packageJson.scripts['build:native:production'] === 'ng build --configuration production',
  'Native production build script must use the default Native target'
);
check(
  packageLock.packages[''].devDependencies['@angular-architects/native-federation'] ===
    packageJson.devDependencies['@angular-architects/native-federation'],
  'Native Federation package lock does not match package.json'
);
check(packageJson.dependencies['@vyracare/design-system'] === '^2.2.1', 'Design system 2.2.1 must be included in this candidate');
check(
  packageLock.packages[''].dependencies['@vyracare/design-system'] === '^2.2.1' &&
    packageLock.packages['node_modules/@vyracare/design-system'].version === '2.2.1',
  'Design system lock must resolve to 2.2.1'
);

check(
  targets.build.builder === '@angular-architects/native-federation:build',
  'Default build must use Native Federation to prevent the shared CD replacing the Native shell'
);
check(
  targets['build-webpack'].builder === '@angular-builders/custom-webpack:browser' &&
    targets['build-webpack'].options.main === 'src/main.ts',
  'Legacy Webpack build must remain available only under its explicit target'
);
check(
  targets['application-native'].options.browser === 'src/main.native.ts',
  'Native build must use its separate entrypoint'
);
check(
  targets['application-native'].options.outputPath === 'dist/native/vyracare-app-shell',
  'Native build must stay in its isolated output directory'
);
check(
  targets.build.configurations.dev.target ===
    'vyracare-app-shell:application-native:dev',
  'Default Native dev target must reference the Native application target'
);
check(
  targets.build.configurations.hml.target ===
    'vyracare-app-shell:application-native:hml',
  'Default Native HML target must reference the Native application target'
);
check(
  targets.build.configurations.production.target ===
    'vyracare-app-shell:application-native:production',
  'Default Native production target must reference the Native application target'
);
check(
  targets['application-native'].configurations.hml.fileReplacements.some(replacement =>
    replacement.with === 'src/environments/environments.hml.ts'),
  'Native HML build must select the HML environment file'
);
check(
  targets['application-native'].configurations.production.fileReplacements.some(replacement =>
    replacement.with === 'src/environments/environments.prod.ts'),
  'Native production build must select the production environment file'
);

const appRoutes = read('src/app/app.routes.ts');
const legacyBootstrap = read('src/bootstrap.ts');
const nativeEntrypoint = read('src/main.native.ts');
const routeLoader = read('src/app/federation/remote-routes-loader.ts');
const releaseResolver = read('src/app/federation/release-resolver.ts');
const routeLoaderSpec = read('src/app/federation/remote-routes-loader.spec.ts');
const releaseResolverSpec = read('src/app/federation/release-resolver.spec.ts');
const remoteNames = [
  'vyracare-app-dashboard-mfe',
  'vyracare-app-user-mfe',
  'vyracare-app-profile-mfe',
  'vyracare-app-proceedings-mfe',
  'vyracare-app-finance-mfe'
];

for (const remoteName of remoteNames) {
  check(appRoutes.includes(`name: '${remoteName}'`), `Missing remote route: ${remoteName}`);
}
check(!appRoutes.includes("@angular-architects/module-federation"), 'Route configuration must not pull the legacy Federation runtime into Native builds');
check(appRoutes.includes('inject(LEGACY_REMOTE_ROUTES_LOADER, { optional: true })'), 'Legacy route loader must be injected only when provided');
check(legacyBootstrap.includes("from '@angular-architects/module-federation'"), 'Webpack bootstrap must own the legacy Federation import');
check(legacyBootstrap.includes("exposedModule: './Routes'"), 'Webpack fallback must expose ./Routes');
check(!nativeEntrypoint.includes("@angular-architects/module-federation'"), 'Native entrypoint must not import the Webpack Federation runtime');
check(
  !nativeEntrypoint.includes("import { bootstrapNative } from './bootstrap.native'"),
  'Native entrypoint must not statically load Angular bootstrap dependencies before installing the import map'
);
const federationInitIndex = nativeEntrypoint.indexOf('await initFederation({})');
const nativeBootstrapIndex = nativeEntrypoint.indexOf("await import('./bootstrap.native')");
check(
  federationInitIndex >= 0 && nativeBootstrapIndex > federationInitIndex,
  'Native bootstrap must be dynamically loaded only after initFederation installs the shared import map'
);
check(appRoutes.includes('canMatch: [AuthMatchGuard, FinanceMatchGuard]'), 'Finance canMatch guards changed');
check(appRoutes.includes('canActivate: [AuthGuard, FinanceGuard]'), 'Finance activation guards changed');
check(appRoutes.includes('loadRemoteRoutes({'), 'Remote route helper is not used by the routes');

check(routeLoader.includes('if (!runtime)'), 'Webpack path must be selected when Native runtime is absent');
check(routeLoader.includes('remote = await loadLegacy(config.legacyRemoteEntry)'), 'Webpack fallback loader is missing');
check(routeLoader.includes('if (!loadLegacy)'), 'Missing legacy loader must fail closed with the remote error route');
check(routeLoader.includes('await resolveRelease(config)'), 'Native path must resolve the release pointer');
check(routeLoader.includes("'./Routes'"), 'Native path must load ./Routes');
check(routeLoader.includes("{ path: '**', component: ErrorComponent }"), 'Remote failure route is missing');
check(
  releaseResolver.includes('if (!config.pointerUrl) return config.fallbackEntry || null;'),
  'Missing Native pointer must use the configured fallback or return null'
);
check(
  routeLoaderSpec.includes('keeps Webpack selected when the Native runtime is absent, even with a configured pointer'),
  'Route tests must cover pointer presence without a Native runtime'
);
check(
  routeLoaderSpec.includes('returns the error route for an unavailable Native release without falling back to Webpack'),
  'Route tests must cover an absent Native entry without legacy fallback'
);
check(
  releaseResolverSpec.includes('uses an explicitly configured static entry when the pointer is disabled'),
  'Resolver tests must cover an absent pointer and fallback entry'
);

const hmlEnvironment = read('src/environments/environments.hml.ts');
const hmlPointers = [
  'https://d15yqd5pbrwdud.cloudfront.net/pointers/hml/current.json',
  'https://d2bd6w4o0b92ro.cloudfront.net/pointers/hml/current.json',
  'https://d2o78hztoi8xc.cloudfront.net/pointers/hml/current.json',
  'https://d2r7wwi7l31m8c.cloudfront.net/pointers/hml/current.json',
  'https://d1iy4ytzngbghf.cloudfront.net/pointers/hml/current.json'
];
for (const pointerUrl of hmlPointers) {
  check(hmlEnvironment.includes(`pointerUrl: '${pointerUrl}'`), `Missing confirmed HML pointer: ${pointerUrl}`);
}
check((hmlEnvironment.match(/environment: 'hml' as const/g) ?? []).length === 5, 'All five HML pointers must be environment-scoped');
check((hmlEnvironment.match(/fallbackEntry: ''/g) ?? []).length === 5, 'HML legacy fallback must stay disabled in the Native build');

const productionEnvironment = read('src/environments/environments.prod.ts');
const productionPointers = [
  'https://d3sds5ygadkhv7.cloudfront.net/pointers/production/current.json',
  'https://d4k830p3xjyw0.cloudfront.net/pointers/production/current.json',
  'https://d3n9hgo8cj0zs0.cloudfront.net/pointers/production/current.json',
  'https://d3rrv346gf00mj.cloudfront.net/pointers/production/current.json',
  'https://d1e1d7c97pcu7b.cloudfront.net/pointers/production/current.json'
];
for (const pointerUrl of productionPointers) {
  check(productionEnvironment.includes(`pointerUrl: '${pointerUrl}'`), `Missing confirmed production pointer: ${pointerUrl}`);
}
check((productionEnvironment.match(/environment: 'production' as const/g) ?? []).length === 5, 'All five production pointers must be environment-scoped');
check((productionEnvironment.match(/fallbackEntry: ''/g) ?? []).length === 5, 'Production legacy fallbacks must stay disabled in the Native build');

const prWorkflow = read('.github/workflows/native-shell-pr-validation.yml');
const buildWorkflow = read('.github/workflows/native-dev-shell-build.yml');
const hmlBuildWorkflow = read('.github/workflows/native-hml-shell-build.yml');
const productionBuildWorkflow = read('.github/workflows/native-production-shell-build.yml');
check(prWorkflow.includes('pull_request:'), 'Static source checks must run for pull requests');
check(!prWorkflow.includes('push:'), 'PR workflow must not duplicate the trusted build');
check(!/AWS_ROLE_ARN|CodeArtifact|npm ci|npm test/.test(prWorkflow), 'PR job must not use AWS or private package credentials');
check(prWorkflow.includes('node --test scripts/package-native-shell-release.test.cjs'), 'PR workflow must run package-script tests');
check(buildWorkflow.includes('name: Native dev shell versioned build'), 'Trusted workflow name is missing');
check(buildWorkflow.includes('native-five-route-loader-20261220') && buildWorkflow.includes("'release/v*'"), 'Trusted build must allow the candidate and IAM-trusted release branches');
check(buildWorkflow.includes('workflow_dispatch:'), 'Dev release artifact must be manually buildable');
check(!buildWorkflow.includes('pull_request:'), 'Private dependencies must not be fetched by pull requests');
check(buildWorkflow.includes('role-to-assume: ${{ secrets.AWS_ROLE_ARN }}'), 'Trusted push job role input is missing');
check(buildWorkflow.includes('npm ci --legacy-peer-deps'), 'Trusted push job must install the locked dependency set');
check(buildWorkflow.includes('npm run build:native:dev'), 'Trusted build must compile the Native dev target');
check(buildWorkflow.includes('npm test -- --runInBand'), 'Trusted build must run the Jest suite');
check(buildWorkflow.includes('package-native-shell-release.cjs dist/native/vyracare-app-shell/browser native-artifact'), 'Trusted build must package Angular browser output');
check(buildWorkflow.includes('native-dev-versioned-web-${{ github.sha }}'), 'Uploaded artifact must match the dispatcher name');
check(buildWorkflow.includes('actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02'), 'Artifact upload action must be pinned');
check(buildWorkflow.includes('name: mobile-shell-dist') && buildWorkflow.includes('path: dist/native/vyracare-app-shell/browser/'), 'Dev Native bundle must be available to the manual mobile OTA workflow');
check(!/aws s3|cloudfront|native-shell-dispatch/i.test(buildWorkflow), 'Trusted build must not deploy or dispatch a release');
check(hmlBuildWorkflow.includes('name: Native HML shell versioned build'), 'HML workflow name is missing');
check(hmlBuildWorkflow.includes('native-five-route-loader-20261220') && hmlBuildWorkflow.includes("'release/v*'"), 'HML trusted build must allow the candidate and IAM-trusted release branches');
check(hmlBuildWorkflow.includes('workflow_dispatch:'), 'HML release artifact must be manually buildable');
check(!hmlBuildWorkflow.includes('pull_request:'), 'Private HML dependencies must not be fetched by pull requests');
check(hmlBuildWorkflow.includes('role-to-assume: ${{ secrets.AWS_ROLE_ARN }}'), 'HML trusted build role input is missing');
check(hmlBuildWorkflow.includes('npm run build:native:hml'), 'Trusted HML build must compile the HML target');
check(hmlBuildWorkflow.includes('npm test -- --runInBand'), 'Trusted HML build must run the Jest suite');
check(hmlBuildWorkflow.includes('package-native-shell-release.cjs dist/native/vyracare-app-shell/browser native-artifact "$GITHUB_SHA" hml'), 'HML artifact must be packaged with its own environment namespace');
check(hmlBuildWorkflow.includes('native-hml-versioned-web-${{ github.sha }}'), 'Uploaded artifact must match the HML dispatcher name');
check(hmlBuildWorkflow.includes('name: mobile-shell-dist') && hmlBuildWorkflow.includes('path: dist/native/vyracare-app-shell/browser/'), 'HML Native bundle must be available to the manual mobile OTA workflow');
check(!/aws s3|cloudfront|native-shell-dispatch/i.test(hmlBuildWorkflow), 'Trusted HML build must not deploy or dispatch a release');
check(productionBuildWorkflow.includes('name: Native production shell versioned build'), 'Production workflow name is missing');
check(productionBuildWorkflow.includes('native-five-route-loader-20261220') && productionBuildWorkflow.includes("'release/v*'"), 'Production trusted build must allow the candidate and IAM-trusted release branches');
check(productionBuildWorkflow.includes('workflow_dispatch:'), 'Production release artifact must be manually buildable');
check(!productionBuildWorkflow.includes('pull_request:'), 'Private production dependencies must not be fetched by pull requests');
check(productionBuildWorkflow.includes('role-to-assume: ${{ secrets.AWS_ROLE_ARN }}'), 'Production build role input is missing');
check(productionBuildWorkflow.includes('npm ci --legacy-peer-deps'), 'Production trusted build must install the locked dependency set');
check(productionBuildWorkflow.includes('npm run build:native:production'), 'Trusted build must compile the Native production target');
check(productionBuildWorkflow.includes('npm test -- --runInBand'), 'Trusted production build must run the Jest suite');
check(productionBuildWorkflow.includes('package-native-shell-release.cjs dist/native/vyracare-app-shell/browser native-artifact "$GITHUB_SHA" production'), 'Production artifact must be packaged under its own environment namespace');
check(productionBuildWorkflow.includes('native-production-versioned-web-${{ github.sha }}'), 'Uploaded artifact must match the production dispatcher name');
check(productionBuildWorkflow.includes('name: mobile-shell-dist') && productionBuildWorkflow.includes('path: dist/native/vyracare-app-shell/browser/'), 'Production Native bundle must be available to the manual mobile OTA workflow');
check(!/aws s3|cloudfront|native-shell-dispatch/i.test(productionBuildWorkflow), 'Trusted production build must not deploy or dispatch a release');

const packager = read('scripts/package-native-shell-release.cjs');
const packagerSpec = read('scripts/package-native-shell-release.test.cjs');
check(packager.includes('shell-releases/${environment}/${sourceSha}/${packageSha256}/'), 'Release assets must use immutable environment/SHA/hash paths');
check(packager.includes("['dev', 'hml', 'production'].includes(environment)"), 'Production packaging must use its own immutable namespace');
check(packager.includes("manifest?.name !== 'vyracare-app-shell'"), 'Package validation must verify the shell federation manifest');
check(packagerSpec.includes('packages an immutable dev artifact matching the release dispatcher contract'), 'Packager tests must cover the immutable artifact contract');
check(packagerSpec.includes('packages an immutable HML artifact under the HML release namespace'), 'Packager tests must cover the HML artifact contract');
check(packagerSpec.includes('packages an immutable production artifact under the production release namespace'), 'Packager tests must cover the production artifact contract');

console.log('Static Native shell PR checks passed.');
console.log('Scope: source/config and artifact packaging only; no Angular build, Jest, private-package install, AWS call, deployment, or remote load.');
