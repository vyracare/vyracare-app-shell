export const environment = {
  production: false,
  dashboardRemoteEntry: 'http://localhost:4201/remoteEntry.js',
  userRemoteEntry: 'http://localhost:4202/remoteEntry.js',
  profileRemoteEntry: 'http://localhost:4203/remoteEntry.js',
  proceedingsRemoteEntry: 'http://localhost:4204/remoteEntry.js',
  financeRemoteEntry: 'http://localhost:4205/remoteEntry.js',
  nativeReleases: {
    dashboard: { pointerUrl: 'http://localhost:4301/pointers/dev/current.json', allowedOrigin: 'http://localhost:4301', environment: 'dev' as const, allowInsecureLocalhost: true, fallbackEntry: 'http://localhost:4301/remoteEntry.json' },
    user: { pointerUrl: 'http://localhost:4302/pointers/dev/current.json', allowedOrigin: 'http://localhost:4302', environment: 'dev' as const, allowInsecureLocalhost: true, fallbackEntry: '' },
    profile: { pointerUrl: 'http://localhost:4303/pointers/dev/current.json', allowedOrigin: 'http://localhost:4303', environment: 'dev' as const, allowInsecureLocalhost: true, fallbackEntry: 'http://localhost:4303/remoteEntry.json' },
    proceedings: { pointerUrl: 'http://localhost:4304/pointers/dev/current.json', allowedOrigin: 'http://localhost:4304', environment: 'dev' as const, allowInsecureLocalhost: true, fallbackEntry: '' },
    finance: { pointerUrl: 'http://localhost:4305/pointers/dev/current.json', allowedOrigin: 'http://localhost:4305', environment: 'dev' as const, allowInsecureLocalhost: true, fallbackEntry: '' }
  },
  apiUrl: 'http://localhost:5000/api/auth',
  appointmentsApiUrl: 'http://localhost:5003/api/appointments',
  financeApiUrl: 'http://localhost:5004/api/finance'
};
