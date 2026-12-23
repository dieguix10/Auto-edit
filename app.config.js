/**
 * Ajusta app.json según cómo se publique la web:
 * - BASE_URL: subcarpeta en la que se sirve, por ejemplo «/autocut-ai» en GitHub Pages.
 * - FLAT_WEB: todo el código en un solo archivo, para `npm run build:flat`.
 */
module.exports = ({ config }) => ({
  ...config,
  plugins: process.env.FLAT_WEB ? config.plugins.map((p) => (p === 'expo-router' ? ['expo-router', { asyncRoutes: false }] : p)) : config.plugins,
  experiments: { ...config.experiments, baseUrl: process.env.BASE_URL ?? '' },
});
