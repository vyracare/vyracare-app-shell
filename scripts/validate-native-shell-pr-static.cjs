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
check(packageJson.dependencies['@vyracare/design-system'] === '^2.2.1', 'Design system 2.2.1 must be included in this candidate');
check(
  packageLock.packages[''].dependencies['@vyracare/design-system'] === '^2.2.1' &&
    packageLock.packages['node_modules/@vyracare/design-system'].version === '2.2.1',
  'Design system lock must resolve to 2.2.1'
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

const prWorkflow = read('.github/workflows/native-shell-pr-validation.yml');
const buildWorkflow = read('.github/workflows/native-dev-shell-build.yml');
check(prWorkflow.includes('pull_request:'), 'Static source checks must run for pull requests');
check(!prWorkflow.includes('push:'), 'PR workflow must not duplicate the trusted build');
check(!/AWS_ROLE_ARN|CodeArtifact|npm ci|npm test/.test(prWorkflow), 'PR job must not use AWS or private package credentials');
check(prWorkflow.includes('node --test scripts/package-native-shell-release.test.cjs'), 'PR workflow must run package-script tests');
check(buildWorkflow.includes('name: Native dev shell versioned build'), 'Trusted workflow name is missing');
check(buildWorkflow.includes('native-five-route-loader-20261220'), 'Trusted build must be limited to its candidate branch');
check(!buildWorkflow.includes('pull_request:'), 'Private dependencies must not be fetched by pull requests');
check(buildWorkflow.includes('role-to-assume: ${{ secrets.AWS_ROLE_ARN }}'), 'Trusted push job role input is missing');
check(buildWorkflow.includes('npm ci --legacy-peer-deps'), 'Trusted push job must install the locked dependency set');
check(buildWorkflow.includes('npm run build:native:dev'), 'Trusted build must compile the Native dev target');
check(buildWorkflow.includes('npm test -- --runInBand'), 'Trusted build must run the Jest suite');
check(buildWorkflow.includes('package-native-shell-release.cjs dist/native/vyracare-app-shell/browser native-artifact'), 'Trusted build must package Angular browser output');
check(buildWorkflow.includes('native-dev-versioned-web-${{ github.sha }}'), 'Uploaded artifact must match the dispatcher name');
check(buildWorkflow.includes('actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02'), 'Artifact upload action must be pinned');
check(!/aws s3|cloudfront|native-shell-dispatch/i.test(buildWorkflow), 'Trusted build must not deploy or dispatch a release');

const packager = read('scripts/package-native-shell-release.cjs');
const packagerSpec = read('scripts/package-native-shell-release.test.cjs');
check(packager.includes('shell-releases/${environment}/${sourceSha}/${packageSha256}/'), 'Release assets must use immutable environment/SHA/hash paths');
check(packager.includes("manifest?.name !== 'vyracare-app-shell'"), 'Package validation must verify the shell federation manifest');
check(packagerSpec.includes('packages an immutable dev artifact matching the release dispatcher contract'), 'Packager tests must cover the immutable artifact contract');

console.log('Static Native shell PR checks passed.');
console.log('Scope: source/config and artifact packaging only; no Angular build, Jest, private-package install, AWS call, deployment, or remote load.');
