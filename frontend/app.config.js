module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  return {
    ...config,
    ...(projectId && { extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } } }),
    android: { ...config.android, ...(googleServicesFile && { googleServicesFile }) },
    plugins: [...config.plugins, ['expo-notifications', { defaultChannel: 'builder' }]],
  };
};
