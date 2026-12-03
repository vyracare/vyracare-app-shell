export const environment = {
  profileNativeRemoteEntry: 'http://localhost:4303/remoteEntry.json',
  dashboardReleasePointerUrl: 'http://localhost:4301/pointers/dev/current.json',
  dashboardReleaseOrigin: 'http://localhost:4301',
  dashboardReleaseEnvironment: 'dev' as const,
  dashboardReleaseAllowLocalHttp: true,
  dashboardNativeRemoteEntry: 'http://localhost:4301/remoteEntry.json',
  production: false,
  dashboardRemoteEntry: 'http://localhost:4201/remoteEntry.js',
  userRemoteEntry: 'http://localhost:4202/remoteEntry.js',
  profileRemoteEntry: 'http://localhost:4203/remoteEntry.js',
  proceedingsRemoteEntry: 'http://localhost:4204/remoteEntry.js',
  financeRemoteEntry: 'http://localhost:4205/remoteEntry.js',
  apiUrl: 'http://localhost:5000/api/auth',
  appointmentsApiUrl: 'http://localhost:5003/api/appointments',
  financeApiUrl: 'http://localhost:5004/api/finance'
};
