// Convierte la web exportada en una app instalable en la pantalla de inicio.
import { readFile, writeFile } from 'node:fs/promises';

import { splash, splashStyle } from './splash.mjs';

const base = process.env.BASE_URL ?? '';
const head = `
  <link rel="manifest" href="${base}/manifest.webmanifest">
  <link rel="apple-touch-icon" href="${base}/apple-touch-icon.png">
  <meta name="theme-color" content="#000000">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black">
  <meta name="apple-mobile-web-app-title" content="AutoCut">
  <style>html, body { background: #000; }${splashStyle}</style>
`;

const file = new URL('../dist/index.html', import.meta.url);
const html = (await readFile(file, 'utf8'))
  .replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
  .replace('</head>', () => `${head}</head>`)
  .replace('<div id="root"></div>', (root) => `${root}\n${splash}`);
if (!html.includes('id="boot"')) throw new Error('La página ha cambiado y no se ha podido poner la presentación.');
await writeFile(file, html);
// GitHub Pages sirve 404.html en las rutas que no son archivos: así se puede recargar cualquier pantalla.
await writeFile(new URL('../dist/404.html', import.meta.url), html);
