// Pinta las portadas de las plantillas y de los estilos con el compositor de la app y las guarda en public/.
// Así la portada no tiene que pintarlas en el móvil cada vez que se abre. Necesita Playwright con Chromium.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const site = process.env.SITE ?? (await mkdtemp(join(tmpdir(), 'portadas-')));
const run = (args, env) => execFileSync('npx', args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

if (!existsSync(join(site, 'index.html'))) run(['expo', 'export', '-p', 'web', '--output-dir', site], { EXPO_PUBLIC_COVERS: 'paint' });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.ttf': 'font/ttf' };
const server = createServer(async (request, response) => {
  const path = join(site, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  const found = await stat(path).then((s) => s.isFile(), () => false);
  const file = found ? path : join(site, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(0);
const url = `http://localhost:${server.address().port}`;

const source = await readFile(join(root, 'src/core/templates.ts'), 'utf8');
const templates = [...source.matchAll(/^ {2}template\('([^']+)', '([^']+)'/gm)].map(([, id, name]) => ({ id, name }));
const styles = [...(await readFile(join(root, 'src/core/styles.ts'), 'utf8')).matchAll(/STYLE_ORDER[^=]*= \[([^\]]+)\]/g)][0][1].match(/[a-z]+/g);

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 430, height: 900 } });
page.setDefaultTimeout(60000);

/** La imagen ya pintada llega como dirección de datos; antes está la foto sin tratar. */
const save = async (selector, name) => {
  const data = await page.waitForFunction((s) => [...document.querySelectorAll(s)].map((img) => img.src).find((src) => src.startsWith('data:image/jpeg')), selector);
  await writeFile(join(root, `public/cover-${name}.jpg`), Buffer.from((await data.jsonValue()).split(',')[1], 'base64'));
  console.log(name);
};
try {
  await page.goto(`${url}/templates`);
  for (const { id, name } of templates) await save(`[aria-label^="${name}. "] img`, id);
  await page.goto(url);
  const featured = source.match(/FEATURED = \[([^\]]+)\]/)[1].match(/[a-z-]+/g);
  for (const id of featured) await save(`[aria-label^="${templates.find((t) => t.id === id).name}. "] img`, `${id}-plain`);
  for (const id of styles) {
    await page.goto(`${url}/project/new?style=${id}`);
    await save('#landing img', `style-${id}`);
  }
} finally {
  await browser.close();
  server.close();
  if (!process.env.SITE) await rm(site, { recursive: true });
}
run(['vitest', 'run', 'tests/covers.test.ts', '-u']);
