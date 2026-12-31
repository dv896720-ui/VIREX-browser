// VIREX Browser V2.0 — build script
// Bundles src/main.ts (+ imported CSS) with esbuild and inlines everything into a single
// self-contained dist/index.html (no external requests, no external fonts/images/CDNs).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = join(root, 'dist');
const outFile = join(outDir, 'index.html');

function escapeInlineScript(js) {
  // Prevent premature closing of the <script> element (and HTML comment-like sequences).
  return js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}
function escapeInlineStyle(css) {
  return css.replace(/<\/style/gi, '<\\/style');
}

async function main() {
  const t0 = Date.now();
  const result = await build({
    entryPoints: [join(root, 'src', 'main.ts')],
    absWorkingDir: root,
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['chrome110'],
    charset: 'utf8',
    outdir: outDir,
    write: false,
    legalComments: 'none',
    logLevel: 'warning',
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  let js = '';
  let css = '';
  for (const f of result.outputFiles) {
    if (f.path.endsWith('.js')) js = f.text;
    else if (f.path.endsWith('.css')) css = f.text;
  }
  if (!js) throw new Error('esbuild did not produce a JS bundle');

  const template = await readFile(join(root, 'index.html'), 'utf8');
  if (!template.includes('<!--STYLE-->') || !template.includes('<!--SCRIPT-->')) {
    throw new Error('index.html template is missing <!--STYLE--> or <!--SCRIPT--> placeholders');
  }
  const html = template
    .replace('<!--STYLE-->', () => escapeInlineStyle(css))
    .replace('<!--SCRIPT-->', () => escapeInlineScript(js));

  await mkdir(outDir, { recursive: true });
  await writeFile(outFile, html, 'utf8');

  const htmlBytes = Buffer.byteLength(html, 'utf8');
  const gzBytes = gzipSync(Buffer.from(html, 'utf8')).length;
  const kb = (n) => (n / 1024).toFixed(1) + ' KB';
  console.log(`[virex-ui] built ${resolve(outFile)}`);
  console.log(`[virex-ui] JS ${kb(Buffer.byteLength(js))} · CSS ${kb(Buffer.byteLength(css))} · HTML ${kb(htmlBytes)} (gzip ${kb(gzBytes)}) · ${Date.now() - t0} ms`);
}

main().catch((err) => {
  console.error('[virex-ui] build failed:', err);
  process.exit(1);
});
