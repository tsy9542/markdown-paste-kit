import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const [page, license, marked, markedLicense, katex, katexLicense, converter, app] = await Promise.all([
  read('src/app.html'),
  read('LICENSE'),
  read('node_modules/marked/lib/marked.umd.js'),
  read('node_modules/marked/LICENSE.md'),
  read('node_modules/katex/dist/katex.min.js'),
  read('node_modules/katex/LICENSE'),
  read('src/converter.js'),
  read('src/app.js'),
]);
const script = (text) => `<script>\n${text.replace(/<\/script/gi, '<\\/script').replace(/^\/\/# sourceMappingURL=.*$/gm, '')}\n</script>`;
const bundle = [
  `<!-- Markdown Paste Kit\n\n${license}\n\nThird-party licenses\n\nMarked\n${markedLicense}\n\nKaTeX\n${katexLicense}\n-->`,
  script(marked), script(katex), script(converter), script(app),
].join('\n');
const output = process.argv[2] ?? 'index.html';
await writeFile(new URL(output, root), page.replace('<!-- BUNDLE_SCRIPTS -->', () => bundle));
