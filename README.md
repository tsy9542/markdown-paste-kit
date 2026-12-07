# Markdown Paste Kit

Convert Markdown into rich text you can paste into a document editor, notes app, or rich-text field. The included [standalone HTML file](index.html) runs in your browser, offline. The interface is available in English and Traditional Chinese.

## Use it

1. Open [index.html](index.html) on GitHub and use **Download raw file**. Open the downloaded file in Chrome or Edge.
2. Paste Markdown from a chat, notes app, exported file, or any other source. Select **Load example** to try it first.
3. Check the preview, select **Copy rich text**, and paste into your target editor. Choose **Keep source formatting** if your editor offers it.

The tool writes both HTML and plain text to the clipboard. Your target editor determines which format and styles it accepts. If the browser blocks automatic copying, select **Select preview** and copy the selection with the keyboard. Notes stay in the open browser tab. The tool makes no network requests during conversion and requires no account or API key.

### Formats

- Headings, emphasis, lists, links, and code blocks.
- Markdown tables with multiline bullets inside cells. Missing columns are left blank and flagged. An unescaped pipe within recognized math is kept in its cell.
- Common LaTeX notation, including Greek letters and subscripts, converted into rich text. Fractions use a linear layout. Unrecognized or unsupported formulas stay as LaTeX text and are flagged. Pasted math is readable text with formatting, so the destination will not receive a native equation object.

Images are represented by their alt text. Destination editors that accept only plain text may flatten tables and styling.

## Develop

Use Node.js 20 or later.

```sh
npm ci
npm run build
npx playwright install chromium
npm test
```

`src/app.html` and `src/app.js` implement the preview and clipboard workflow. `src/converter.js` repairs common escaping issues and converts Markdown with Marked and math with KaTeX. `npm run build` inlines the source and dependencies into `index.html`. Browser tests cover the output, clipboard formats, copy fallbacks, and pasting into a generic rich-text editor. App-specific paste behavior can vary.

## 繁體中文

Markdown Paste Kit 會把 Markdown 轉成可貼到文件、筆記軟體或富文字欄位的格式。下載 [index.html](index.html)，用 Chrome 或 Edge 開啟即可離線使用。筆記只在目前瀏覽器分頁中處理。

1. 在 GitHub 開啟檔案，按 **Download raw file**，再開啟下載的 HTML 檔。
2. 貼上 Markdown，檢查表格、公式與格式提示。
3. 按 **「複製富文字」** 並貼到你的編輯器。若自動複製受限，按「選取預覽」再用鍵盤複製。

常見公式會轉成數學符號與上下標。較複雜的公式會保留 LaTeX 文字。剪貼簿同時提供 HTML 和純文字，貼上時保留哪些格式，取決於目的地程式。

## License

[MIT](LICENSE). The standalone file includes the Marked and KaTeX license notices.
