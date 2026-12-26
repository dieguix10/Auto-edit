// Genera en dist-flat/ una web de archivos sueltos, sin carpetas. Desde el móvil no se pueden subir
// carpetas a GitHub, y esta versión funciona en cualquier dirección sin volver a compilarla.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { splash, splashStyle } from './splash.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'dist-flat');
const build = await mkdtemp(path.join(tmpdir(), 'autocut-'));
/** Hueco que ocupa la dirección en el código hasta que la página sabe dónde está. */
const MARK = '/__AUTOCUT_BASE__';

const { status } = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--clear', '--output-dir', build], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, BASE_URL: MARK, FLAT_WEB: '1' },
});
if (status !== 0) process.exit(status ?? 1);

const scripts = path.join(build, '_expo/static/js/web');
const bundles = await readdir(scripts);
const html = await readFile(path.join(build, 'index.html'), 'utf8');
const order = [...html.matchAll(/<script src="[^"]*\/([^/"]+\.js)"/g)].map((m) => m[1]);
if (order.length !== bundles.length) throw new Error(`El código ha salido en ${bundles.length} archivos y la página carga ${order.length}.`);
let code = (await Promise.all(order.map((f) => readFile(path.join(scripts, f), 'utf8')))).join('\n;\n');

const TYPES = { '.ttf': 'font/ttf', '.png': 'image/png' };
const assets = new Set([...code.matchAll(new RegExp(`"${MARK}(/assets/[^"]+)"`, 'g'))].map((m) => m[1]));
for (const asset of assets) {
  const type = TYPES[path.extname(asset)];
  if (!type) throw new Error(`No sé incrustar ${asset}`);
  const data = await readFile(path.join(build, asset), 'base64');
  code = code.replaceAll(`"${MARK}${asset}"`, `"data:${type};base64,${data}"`);
}
code = code
  // La copia de app.json que viaja en el código solo es informativa; va entre comillas escapadas.
  .replaceAll(`\\"${MARK}\\"`, '\\"\\"')
  .replaceAll(new RegExp(`"${MARK}([^"\\\\]*)"`, 'g'), '(window.__BASE__+"$1")');
const left = code.indexOf(MARK);
if (left >= 0) throw new Error(`Queda una dirección sin sustituir: ${code.slice(left - 80, left + 40)}`);

/** Cambia con el código: así una página nueva nunca arranca con el código antiguo que el móvil tenía guardado. */
const version = createHash('sha256').update(code).digest('hex').slice(0, 10);

const page = (body) => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>AutoCut AI</title>
${body}`;

const index = page(`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="favicon.ico">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="theme-color" content="#000000">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="AutoCut">
<style>
html, body { height: 100%; margin: 0; background: #000 }
body { overflow: hidden }
#root { display: flex; height: 100%; flex: 1 }
${splashStyle}</style>
<script>
{
  const here = new URL('.', location.href);
  window.__BASE__ = here.pathname.replace(/\\/$/, '');
  window.__ASSETS__ = here.href;
  // 404.html deja aquí la pantalla que se quería abrir.
  let route = '/';
  try { route = sessionStorage.getItem('autocut.route') || '/'; sessionStorage.removeItem('autocut.route'); } catch {}
  history.replaceState(null, '', window.__BASE__ + route);
}
</script>
</head>
<body>
<div id="root"></div>
${splash}
<noscript>AutoCut necesita JavaScript.</noscript>
<script>
document.body.append(Object.assign(document.createElement('script'), { src: window.__ASSETS__ + 'app.js?${version}', onerror: window.__LOST__ }));
</script>
</body>
</html>
`);

const missing = page(`<script>
{
  // GitHub Pages enseña esta página al recargar una pantalla interior. Se vuelve al inicio con la ruta guardada.
  const parts = location.pathname.split('/').filter(Boolean);
  const base = location.hostname.endsWith('.github.io') && parts.length ? '/' + parts[0] : '';
  let tried = null;
  try {
    tried = sessionStorage.getItem('autocut.tried');
    if (tried !== base) {
      sessionStorage.setItem('autocut.route', location.pathname.slice(base.length) + location.search);
      sessionStorage.setItem('autocut.tried', base);
      setTimeout(() => sessionStorage.removeItem('autocut.tried'), 0);
    }
  } catch {}
  location.replace(tried === base ? '/' : base + '/');
}
</script>
</head>
<body style="background:#000"></body>
</html>
`);

await rm(out, { recursive: true, force: true });
await cp(path.join(root, 'public'), out, { recursive: true });
await cp(path.join(build, 'favicon.ico'), path.join(out, 'favicon.ico'));
await Promise.all([
  writeFile(path.join(out, 'app.js'), code),
  writeFile(path.join(out, 'index.html'), index),
  writeFile(path.join(out, '404.html'), missing),
]);
await rm(build, { recursive: true, force: true });
console.log(`Lista en dist-flat/: ${(await readdir(out)).length} archivos.`);
