export const environment = {
  production: true,
  dashboardRemoteEntry: 'https://d3dtvolcohpeqn.cloudfront.net/remoteEntry.js',
  userRemoteEntry: 'https://d2r6ze9ogurvf9.cloudfront.net/remoteEntry.js',
  profileRemoteEntry: 'https://d3ko4u9he32ku6.cloudfront.net/remoteEntry.js',
  proceedingsRemoteEntry: 'https://d358sdfw6lk7th.cloudfront.net/remoteEntry.js',
  financeRemoteEntry: 'https://d13ueuillnqp0s.cloudfront.net/remoteEntry.js',
  nativeReleases: {
    dashboard: { pointerUrl: 'https://d3sds5ygadkhv7.cloudfront.net/pointers/production/current.json', allowedOrigin: 'https://d3sds5ygadkhv7.cloudfront.net', environment: 'production' as const, allowInsecureLocalhost: false, fallbackEntry: '' },
    user: { pointerUrl: 'https://d4k830p3xjyw0.cloudfront.net/pointers/production/current.json', allowedOrigin: 'https://d4k830p3xjyw0.cloudfront.net', environment: 'production' as const, allowInsecureLocalhost: false, fallbackEntry: '' },
    profile: { pointerUrl: 'https://d3n9hgo8cj0zs0.cloudfront.net/pointers/production/current.json', allowedOrigin: 'https://d3n9hgo8cj0zs0.cloudfront.net', environment: 'production' as const, allowInsecureLocalhost: false, fallbackEntry: '' },
    proceedings: { pointerUrl: 'https://d3rrv346gf00mj.cloudfront.net/pointers/production/current.json', allowedOrigin: 'https://d3rrv346gf00mj.cloudfront.net', environment: 'production' as const, allowInsecureLocalhost: false, fallbackEntry: '' },
    finance: { pointerUrl: 'https://d1e1d7c97pcu7b.cloudfront.net/pointers/production/current.json', allowedOrigin: 'https://d1e1d7c97pcu7b.cloudfront.net', environment: 'production' as const, allowInsecureLocalhost: false, fallbackEntry: '' }
  },
  apiUrl: 'https://bj6riwfeni.execute-api.us-east-1.amazonaws.com/api/auth',
  appointmentsApiUrl: 'https://clsyv1me94.execute-api.us-east-1.amazonaws.com/api/appointments',
  financeApiUrl: 'https://e60pd8ki1b.execute-api.us-east-1.amazonaws.com/api/finance'
};
