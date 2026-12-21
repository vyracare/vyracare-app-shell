import { fromPackageJson, withNativeFederation } from '@angular-architects/native-federation/config';

export default withNativeFederation({
  name: 'vyracare-app-shell',
  shared: fromPackageJson().patch(['@angular/*'], { includeSecondaries: { keepAll: true } }),
  skip: ['rxjs/ajax', 'rxjs/fetch', 'rxjs/testing', 'rxjs/webSocket'],
  features: {
    denseChunking: true,
    denseExternals: true,
    strictImports: false
  }
});
