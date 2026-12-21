export const environment = {
  production: false,
  dashboardRemoteEntry: 'https://d2injcyipyvtvj.cloudfront.net/remoteEntry.js',
  userRemoteEntry: 'https://d1qmra1m75dpb9.cloudfront.net/remoteEntry.js',
  profileRemoteEntry: 'https://dof426tafo2g9.cloudfront.net/remoteEntry.js',
  proceedingsRemoteEntry: 'https://d2k3jf7r93hruy.cloudfront.net/remoteEntry.js',
  financeRemoteEntry: 'https://d3o6c5c7jpe5f0.cloudfront.net/remoteEntry.js',
  nativeReleases: {
    dashboard: { pointerUrl: 'https://d2pa8v44197z59.cloudfront.net/pointers/dev/current.json', allowedOrigin: 'https://d2pa8v44197z59.cloudfront.net', environment: 'dev' as const, allowInsecureLocalhost: false, fallbackEntry: '', timeoutMs: 15000 },
    user: { pointerUrl: 'https://d2710smrq75ddz.cloudfront.net/pointers/dev/current.json', allowedOrigin: 'https://d2710smrq75ddz.cloudfront.net', environment: 'dev' as const, allowInsecureLocalhost: false, fallbackEntry: '', timeoutMs: 5000 },
    profile: { pointerUrl: 'https://d1lpmzrhig7ps0.cloudfront.net/pointers/dev/current.json', allowedOrigin: 'https://d1lpmzrhig7ps0.cloudfront.net', environment: 'dev' as const, allowInsecureLocalhost: false, fallbackEntry: '', timeoutMs: 5000 },
    proceedings: { pointerUrl: 'https://ditp5s2gar1bq.cloudfront.net/pointers/dev/current.json', allowedOrigin: 'https://ditp5s2gar1bq.cloudfront.net', environment: 'dev' as const, allowInsecureLocalhost: false, fallbackEntry: '', timeoutMs: 5000 },
    finance: { pointerUrl: 'https://d1kcvdw68tlji9.cloudfront.net/pointers/dev/current.json', allowedOrigin: 'https://d1kcvdw68tlji9.cloudfront.net', environment: 'dev' as const, allowInsecureLocalhost: false, fallbackEntry: '', timeoutMs: 5000 }
  },
  apiUrl: 'https://axswteu0u1.execute-api.us-east-1.amazonaws.com/api/auth',
  appointmentsApiUrl: 'https://b7bbqimau6.execute-api.us-east-1.amazonaws.com/api/appointments',
  financeApiUrl: 'https://mspd7uj8ne.execute-api.us-east-1.amazonaws.com/api/finance'
};
