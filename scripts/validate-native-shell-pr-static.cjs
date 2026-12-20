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
  packageJson.scripts['build:native:dev'] === 'ng run vyracare-app-shell:build-native:dev',
  'Native dev build script must point to the additive target'
);
check(
  packageLock.packages[''].devDependencies['@angular-architects/native-federation'] ===
    packageJson.devDependencies['@angular-architects/native-federation'],
  'Native Federation package lock does not match package.json'
);

check(targets.build.options.main === 'src/main.ts', 'Default Webpack build entry changed');
check(
  targets.build.builder === '@angular-builders/custom-webpack:browser',
  'Default build must remain on the current Webpack builder'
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
  targets['build-native'].configurations.dev.target ===
    'vyracare-app-shell:application-native:dev',
  'Native dev target must reference the separate Native application target'
);

const appRoutes = read('src/app/app.routes.ts');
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
check(appRoutes.includes("exposedModule: './Routes'"), 'Webpack fallback must expose ./Routes');
check(appRoutes.includes('canMatch: [AuthMatchGuard, FinanceMatchGuard]'), 'Finance canMatch guards changed');
check(appRoutes.includes('canActivate: [AuthGuard, FinanceGuard]'), 'Finance activation guards changed');
check(appRoutes.includes('loadRemoteRoutes({'), 'Remote route helper is not used by the routes');

check(routeLoader.includes('if (!runtime)'), 'Webpack path must be selected when Native runtime is absent');
check(routeLoader.includes('remote = await loadLegacy()'), 'Webpack fallback loader is missing');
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

for (const environmentFile of ['environments.hml.ts', 'environments.prod.ts']) {
  const contents = read(path.join('src/environments', environmentFile));
  check((contents.match(/pointerUrl: ''/g) ?? []).length === 5, `${environmentFile} should have five disabled Native pointers`);
  check((contents.match(/fallbackEntry: ''/g) ?? []).length === 5, `${environmentFile} should have five empty Native fallbacks`);
}

const workflow = read('.github/workflows/native-shell-pr-validation.yml');
const staticJob = workflow.split('  static-pr:\n')[1]?.split('\n  native-build:\n')[0] ?? '';
const nativeJob = workflow.split('  native-build:\n')[1] ?? '';
check(staticJob.includes("if: github.event_name == 'pull_request'"), 'PR event must select the static job');
check(!/AWS_ROLE_ARN|CodeArtifact|npm ci|npm test/.test(staticJob), 'PR job must not use AWS or private package credentials');
check(nativeJob.includes("github.event_name == 'push'"), 'Native build must be restricted to push events');
check(nativeJob.includes("role-to-assume: ${{ secrets.AWS_ROLE_ARN }}"), 'Trusted push job role input is missing');
check(nativeJob.includes('npm ci --legacy-peer-deps'), 'Trusted push job must install the locked dependency set');

console.log('Static Native shell PR checks passed.');
console.log('Scope: source/config structure only; no Angular build, Jest, private-package install, AWS call, or remote load.');
