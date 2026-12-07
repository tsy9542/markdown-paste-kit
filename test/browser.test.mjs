import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

let browser;
let temporary;
let url;

before(async () => {
  temporary = mkdtempSync(join(tmpdir(), 'markdown-paste-kit-'));
  const artifact = join(temporary, 'index.html');
  execFileSync(process.execPath, [fileURLToPath(new URL('../build.mjs', import.meta.url)), pathToFileURL(artifact).href]);
  url = pathToFileURL(artifact).href;
  browser = await chromium.launch({ executablePath: process.env.NOTEPASTE_CHROMIUM || undefined });
});

after(async () => {
  await browser?.close();
  if (temporary) rmSync(temporary, { recursive: true, force: true });
});

async function openTool(t, beforeLoad) {
  const context = await browser.newContext({ locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'] });
  t.after(() => context.close());
  const page = await context.newPage();
  await beforeLoad?.(page);
  await page.goto(url);
  return page;
}

function convert(page, source) {
  return page.evaluate((input) => MarkdownPasteKit.convert(input, 'zh-Hant'), source);
}

test('recovers an escaped table, bullets, bold headings and conditional probability', async (t) => {
  const page = await openTool(t);
  await page.locator('#language').selectOption('zh-Hant');
  await page.locator('#source').fill(String.raw`### 測試筆記

| 階段與題目 | 理論依據 | 教材 |
| --- | --- | --- |
| \*\*初始化\*\*• 設定前置時間• 進行成本估計 | 缺貨成本 \\(b_i = 10v_i\\) | **講義** |
| \*\*條件誤差分布\*\*• \\(G(\varepsilon \\             | X\_{ijt})\\) | 估計誤差分布。 |
| **預測策略**• \\(S*{ijt}=s\_{ijt}+\exp(d)\hat{\mu}*{ijt}\\) | 調整水位。 | **講義** |

1. 核對假設。
2. 比較策略。
   - 註明期間。`);
  await page.locator('#preview table').waitFor();
  assert.equal(await page.locator('#preview table').count(), 1);
  assert.equal(await page.locator('#preview tbody tr').count(), 3);
  const row = page.locator('#preview tbody tr').nth(1);
  assert.equal(await row.locator('td').count(), 3);
  assert.match(await row.locator('td').first().innerText(), /G\(ε[^X]*[∣|][^X]*Xijt\)/u);
  assert.match(await row.locator('td').first().locator('strong').innerText(), /條件誤差分布/);
  assert.equal(await row.locator('td').last().innerText(), '');
  assert.equal(await page.locator('#preview tbody tr').first().locator('br').count(), 2);
  assert.equal(await page.locator('#preview ol li').count(), 3);
  assert.match(await page.locator('#warnings').innerText(), /缺少的欄位已留白/);
  assert.match(await page.locator('#warnings').innerText(), /2 處疑似索引/);
  assert.equal(await page.locator('#preview').getByText(/疑似索引/).count(), 0);
});

test('preserves Markdown headings, emphasis, nesting and a valid hyperlink', async (t) => {
  const page = await openTool(t);
  const { html } = await convert(page, '### 標題\r\n\r\n**粗體** 和 *斜體*\r\n\r\n1. 前項\r\n   - 後項\r\n\r\n[講義](https://example.com/note?q=1&x=2)');
  assert.match(html, /<h3>標題<\/h3>/);
  assert.match(html, /<strong>粗體<\/strong> 和 <em>斜體<\/em>/);
  assert.match(html, /<ol>[\s\S]*<ul>/);
  assert.match(html, /href="https:\/\/example\.com\/note\?q=1&amp;x=2"/);
});

test('keeps literal and code pipes inside their original table cells', async (t) => {
  const page = await openTool(t);
  const source = ['| A | B |', '| --- | ---: |', '| `a|b` | c\\|d |', '| x | y | z |'].join('\n');
  const result = await convert(page, source);
  assert.match(result.html, /<code>a\|b<\/code>/);
  assert.match(result.html, /text-align:right;">c\|d<\/td>/);
  assert.match(result.html, />y \| z<\/td>/);
  assert.match(result.warnings[0], /第 4 行/);
});

test('renders scripts, Greek letters, roots, hats and fractions as readable HTML', async (t) => {
  const page = await openTool(t);
  const input = String.raw`\(\hat{\mu}_{ijt} \neq 0\)

$$
\frac{1}{M} \sum_{m=1}^{M} \sqrt{D_t^{(m)}}
$$`;
  const result = await convert(page, input);
  assert.equal(result.formulas, 2);
  assert.equal(result.warnings.length, 0);
  assert.match(result.html, /μ̂<sub>ijt<\/sub>≠0/);
  assert.match(result.html, /\(1\) \/ \(M\)∑<sub>m=1<\/sub><sup>M<\/sup>√\(D<sub>t<\/sub><sup>\(m\)<\/sup>\)/);
});

test('preserves unrecognized formulas and escapes markup inside them', async (t) => {
  const page = await openTool(t);
  const input = String.raw`\(\unsupported{<img src=x>}\)`;
  const result = await convert(page, input);
  assert.match(result.html, /<code>\\\(\\unsupported\{&lt;img src=x&gt;\}\\\)<\/code>/);
  assert.match(result.warnings[0], /LaTeX/);
});

test('leaves currency and code untouched while rendering nearby formulas', async (t) => {
  const page = await openTool(t);
  const input = ['成本 $10 and $20。', '另有 $x^2$。', '', '```text', '| A | B |', '| --- | --- |', '$x^2$ <x>', '```', '', '`$x^2$`'].join('\n');
  const result = await convert(page, input);
  assert.equal(result.formulas, 1);
  assert.equal(result.tables, 0);
  assert.match(result.html, /成本 \$10 and \$20。/);
  assert.match(result.html, /x<sup>2<\/sup>/);
  assert.match(result.html, /\$x\^2\$ &lt;x&gt;/);
  assert.match(result.html, /<code>\$x\^2\$<\/code>/);
});

test('does not render pasted raw HTML or unsafe links', async (t) => {
  const page = await openTool(t);
  const result = await convert(page, '<img src=x onerror=alert(1)>\n\n[bad](javascript:alert) ![示意圖片](https://example.com/p.png)');
  assert.doesNotMatch(result.html, /<(?:img|a)\b/);
  assert.match(result.html, /&lt;img/);
  assert.match(result.html, /bad 示意圖片/);
});

test('writes actual HTML and Unicode text to the clipboard from a local HTML file', async (t) => {
  const page = await openTool(t);
  await page.locator('#sample').click();
  await page.locator('#copy').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Copied.'));
  const data = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType('text/html')).text();
    const text = await (await item.getType('text/plain')).text();
    return { html, text };
  });
  assert.match(data.html, /<table[\s>]/);
  assert.match(data.html, /x̄=/);
  assert.match(data.html, /<sub>i<\/sub>/);
  assert.match(data.html, /Project notes/);
  assert.match(data.text, /Project notes/);
  assert.doesNotMatch(data.text, /<table>/);
});

test('uses a copy event if the modern clipboard method is denied', async (t) => {
  const page = await openTool(t, (page) => page.addInitScript(() => {
    navigator.clipboard.write = () => Promise.reject(new Error('blocked for test'));
  }));
  await page.locator('#source').fill('**備用複製**');
  await page.locator('#copy').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Copied.'));
  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return (await item.getType('text/html')).text();
  });
  assert.match(clipboard, /<strong>備用複製<\/strong>/);
});

test('selects the preview if both clipboard methods are unavailable', async (t) => {
  const page = await openTool(t, (page) => page.addInitScript(() => {
    navigator.clipboard.write = () => Promise.reject(new Error('blocked for test'));
    document.execCommand = () => false;
  }));
  await page.locator('#source').fill('# 手動複製');
  await page.locator('#copy').click();
  await page.locator('#select').click();
  assert.match(await page.evaluate(() => getSelection().toString()), /手動複製/);
  await page.locator('#clear').click();
  assert.equal(await page.locator('#copy').isDisabled(), true);
});


test('pastes rich text into a generic browser editing surface', async (t) => {
  const page = await openTool(t);
  await page.locator('#sample').click();
  await page.locator('#copy').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Copied.'));
  await page.evaluate(() => {
    const editor = document.createElement('div');
    editor.id = 'generic-editor';
    editor.contentEditable = 'true';
    document.body.append(editor);
    editor.focus();
  });
  await page.keyboard.press('Control+v');
  const editor = page.locator('#generic-editor');
  await editor.locator('table').waitFor();
  assert.match(await editor.innerText(), /Conditional probability/);
  assert.equal(await editor.locator('table tbody tr').count(), 2);
});

test('switches the interface and diagnostics without replacing input', async (t) => {
  const page = await openTool(t);
  const value = '| One | Two |\n| --- | --- |\n| Only one |';
  await page.locator('#source').fill(value);
  await page.locator('#warnings li').waitFor();
  assert.match(await page.locator('#warnings').innerText(), /Missing cells/);
  await page.locator('#language').selectOption('zh-Hant');
  assert.equal(await page.locator('#source').inputValue(), value);
  assert.match(await page.locator('#warnings').innerText(), /缺少的欄位已留白/);
  assert.equal(await page.locator('#copy').innerText(), '複製富文字');
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
});
