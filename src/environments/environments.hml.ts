export const environment = {
  production: true,
  dashboardRemoteEntry: 'https://d35rxv8ljd0ck6.cloudfront.net/remoteEntry.js',
  userRemoteEntry: 'https://d3nh52q3cqgnr4.cloudfront.net/remoteEntry.js',
  profileRemoteEntry: 'https://d35wbckhaythdp.cloudfront.net/remoteEntry.js',
  proceedingsRemoteEntry: 'https://d2d4tgin9gsc7m.cloudfront.net/remoteEntry.js',
  financeRemoteEntry: 'https://dfbztyfkhd77y.cloudfront.net/remoteEntry.js',
  nativeReleases: {
    dashboard: {
      pointerUrl: 'https://d15yqd5pbrwdud.cloudfront.net/pointers/hml/current.json',
      allowedOrigin: 'https://d15yqd5pbrwdud.cloudfront.net',
      environment: 'hml' as const,
      allowInsecureLocalhost: false,
      fallbackEntry: ''
    },
    user: {
      pointerUrl: 'https://d2bd6w4o0b92ro.cloudfront.net/pointers/hml/current.json',
      allowedOrigin: 'https://d2bd6w4o0b92ro.cloudfront.net',
      environment: 'hml' as const,
      allowInsecureLocalhost: false,
      fallbackEntry: ''
    },
    profile: {
      pointerUrl: 'https://d2o78hztoi8xc.cloudfront.net/pointers/hml/current.json',
      allowedOrigin: 'https://d2o78hztoi8xc.cloudfront.net',
      environment: 'hml' as const,
      allowInsecureLocalhost: false,
      fallbackEntry: ''
    },
    proceedings: {
      pointerUrl: 'https://d2r7wwi7l31m8c.cloudfront.net/pointers/hml/current.json',
      allowedOrigin: 'https://d2r7wwi7l31m8c.cloudfront.net',
      environment: 'hml' as const,
      allowInsecureLocalhost: false,
      fallbackEntry: ''
    },
    finance: {
      pointerUrl: 'https://d1iy4ytzngbghf.cloudfront.net/pointers/hml/current.json',
      allowedOrigin: 'https://d1iy4ytzngbghf.cloudfront.net',
      environment: 'hml' as const,
      allowInsecureLocalhost: false,
      fallbackEntry: ''
    }
  },
  apiUrl: 'https://jkvfvgsw4l.execute-api.us-east-1.amazonaws.com/api/auth',
  appointmentsApiUrl: 'https://dvlrcs8lg0.execute-api.us-east-1.amazonaws.com/api/appointments',
  financeApiUrl: 'https://u93rhr9p30.execute-api.us-east-1.amazonaws.com/api/finance'
};
