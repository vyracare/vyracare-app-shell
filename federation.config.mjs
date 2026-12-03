import { withNativeFederation, fromPackageJson } from '@angular-architects/native-federation/config';

export default withNativeFederation({
  name: 'vyracare-app-shell',


  //shareScope: autoShareScope({level: 'minor'}),

  shared: fromPackageJson()
    .patch(['@angular/*'], {includeSecondaries: { keepAll: true } } ),

  //sharedMappings: mappingsFromWorkspace({ singleton: true }).filter(['@my-org/*']).get(),

  skip: [
    '@module-federation/enhanced',
    '@module-federation/enhanced/runtime',
    'rxjs/ajax',
    'rxjs/fetch',
    'rxjs/testing',
    'rxjs/webSocket',
  ],

  // Please read our docs about configuring native federation:
  // https://native-federation.com/docs/v4/angular-adapter/configuration/

  features: {
    denseChunking: true,
    denseExternals: true,
    strictImports: false
  },
});
