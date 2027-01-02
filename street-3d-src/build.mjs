// Builds the two street files in netlify-site/, and digonce-offline.html: the whole site in one file that opens with a
// double click, for a demo with no server and no internet.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const site = new URL('../netlify-site/', import.meta.url), here = new URL('./', import.meta.url), path = (f, base) => decodeURIComponent(new URL(f, base).pathname).replace(/^\/(\w:)/, '$1');
for (const [from, to] of [['stage.js', 'street-3d.js'], ['city-scene.js', 'street-scene.js']]) {
  await build({ entryPoints: [path(from, here)], outfile: path(to, site), bundle: true, minify: true, format: 'iife', legalComments: 'none', nodePaths: process.env.NODE_PATH ? [process.env.NODE_PATH] : [] });
}
const read = f => readFileSync(new URL(f, site), 'utf8'), script = f => `<script>${read(f).replaceAll('</script', '<\\/script')}</script>`;
let css = read('style.css'); for (const f of css.match(/url\([\w-]+\.webp\)/g) ?? []) { const name = f.slice(4, -1); css = css.replaceAll(f, `url(data:image/webp;base64,${readFileSync(new URL(name, site)).toString('base64')})`); }
let page = read('index.html').replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`).replace(/<link rel="icon"[^>]*>/, '');
page = page.replace('<script src="scheduler.js">', t => ['streets-data.js', 'street-scene.js'].map(script).join('\n') + '\n' + t).replace(/<script src="([\w-]+\.js)"><\/script>/g, (_, f) => script(f));
if (/<script[^>]+src=/.test(page.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw Error('A script was left out of digonce-offline.html');
writeFileSync(new URL('../digonce-offline.html', import.meta.url), page);
