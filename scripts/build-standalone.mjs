import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const rootDir = process.cwd();
const distDir = path.resolve(rootDir, 'dist');
const assetsDir = path.resolve(distDir, 'assets');
const outHtmlPath = path.resolve(distDir, 'world-block-completo.html');

function extractTitle(indexHtml) {
  const match = indexHtml.match(/<title>([\s\S]*?)<\/title>/i);
  return match ? match[1].trim() : 'World Block Java Edition';
}

async function buildStandalone() {
  const viteBin = path.resolve(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  execFileSync(process.execPath, [viteBin, 'build'], {
    cwd: rootDir,
    stdio: 'pipe',
  });

  let cssContent = '';
  if (fs.existsSync(assetsDir)) {
    const cssFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css')).sort();
    for (const file of cssFiles) {
      cssContent += fs.readFileSync(path.join(assetsDir, file), 'utf8') + '\n';
    }
  }

  const indexHtmlPath = path.resolve(rootDir, 'index.html');
  const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
  const title = extractTitle(indexHtml);

  const result = await esbuild.build({
    entryPoints: [path.resolve(rootDir, 'src', 'main.tsx')],
    bundle: true,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    write: false,
    define: {
      'process.env.NODE_ENV': '"production"',
    },
    plugins: [
      {
        name: 'ignore-css-imports',
        setup(build) {
          build.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
        },
      },
    ],
  });

  const bundledJs = (result.outputFiles[0]?.text || '').replace(/<\/script>/gi, '<\\/script>');
  const safeCss = cssContent.replace(/<\/style>/gi, '<\\/style>');

  const standaloneHtml = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title} (Offline)</title>
    <meta name="description" content="World Block Java Edition completo para navegador (offline)." />
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${bundledJs}</script>
  </body>
</html>
`;

  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(outHtmlPath, standaloneHtml, 'utf8');
  return outHtmlPath;
}

const built = await buildStandalone();
const stat = fs.statSync(built);
console.log(`Built standalone HTML: ${built} (${(stat.size / 1024).toFixed(1)} KB)`);
