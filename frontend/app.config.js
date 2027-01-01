module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  return {
    ...config,
    ...(process.env.LOCAL_TESTFLIGHT === '1' && {
      ios: {
        ...config.ios,
        infoPlist: {
          ...config.ios?.infoPlist,
          NSLocalNetworkUsageDescription: 'Connect to the InvestorMart test server on your Wi-Fi to load properties and messages.',
          NSAppTransportSecurity: {
            NSAllowsLocalNetworking: true,
            NSExceptionDomains: {
              [new URL(process.env.EXPO_PUBLIC_API_BASE_URL).hostname]: {
                NSExceptionAllowsInsecureHTTPLoads: true,
              },
            },
          },
        },
      },
    }),
    ...(projectId && { extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } } }),
    android: { ...config.android, ...(googleServicesFile && { googleServicesFile }) },
    plugins: [...config.plugins, ['expo-notifications', { defaultChannel: 'builder' }]],
  };
};
