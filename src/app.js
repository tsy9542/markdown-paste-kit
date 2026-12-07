(function () {
  'use strict';

  const messages = {
    en: {
      intro: 'Turn Markdown into rich text you can copy into your editor.',
      local: 'Processed on your device', language: 'Language',
      source: 'Markdown input', sample: 'Load example', clear: 'Clear',
      placeholder: 'Paste Markdown or plain text here.',
      preview: 'Preview', select: 'Select preview', copy: 'Copy rich text',
      empty: 'Your formatted text will appear here.', warnings: 'Formatting notes',
      stats: (tables, formulas) => `${tables} ${tables === 1 ? 'table' : 'tables'} · ${formulas} ${formulas === 1 ? 'formula' : 'formulas'}`,
      copied: 'Copied. Paste into your editor and keep the source formatting if prompted.',
      blocked: 'Automatic copy is unavailable. Choose “Select preview”, then use your usual copy shortcut.',
      selected: 'Preview selected. Copy the selection and paste it into your editor.',
      replace: 'Replace the current text with the example?',
      example: String.raw`### Project notes

| Measure | Definition | Status |
| --- | --- | --- |
| **Average** | \(\bar{x}=\frac{\sum_{i=1}^{n} x_i}{n}\) | Ready |
| **Conditional probability** | \(P(A \mid B)\) | To review |

1. Check the assumptions and data sources.
2. Share the results and *next steps*.
   - Include the calculation in the appendix.`,
    },
    'zh-Hant': {
      intro: '把 Markdown 轉成富文字，複製到你常用的編輯器。',
      local: '內容在本機轉換', language: '語言',
      source: 'Markdown 輸入', sample: '載入範例', clear: '清除',
      placeholder: '在此貼上 Markdown 或純文字。',
      preview: '貼上預覽', select: '選取預覽', copy: '複製富文字',
      empty: '轉換後的內容會顯示在這裡。', warnings: '格式檢查提醒',
      stats: (tables, formulas) => `${tables} 張表格 · ${formulas} 處公式`,
      copied: '已複製。請貼到編輯器，若出現貼上選項，可選擇「保留來源格式」。',
      blocked: '無法自動複製。請按「選取預覽」，再用鍵盤快捷鍵複製。',
      selected: '已選取預覽。請複製選取的內容，再貼到編輯器。',
      replace: '要用範例取代目前的內容嗎？',
      example: String.raw`### 專案筆記

| 指標 | 定義 | 進度 |
| --- | --- | --- |
| **平均值** | \(\bar{x}=\frac{\sum_{i=1}^{n} x_i}{n}\) | 已確認 |
| **條件機率** | \(P(A \mid B)\) | 待核對 |

1. 核對假設與資料來源。
2. 分享結果與*後續行動*。
   - 把計算過程放進附錄。`,
    },
  };

  const get = (id) => document.getElementById(id);
  const source = get('source');
  const preview = get('preview');
  const copy = get('copy');
  const status = get('status');
  const select = get('select');
  const stats = get('stats');
  const warnings = get('warnings');
  const clear = get('clear');
  const language = get('language');
  let locale = navigator.language.toLowerCase().startsWith('zh') ? 'zh-Hant' : 'en';
  let renderTimer;
  let renderedSource;
  let copying = false;

  function render(force = false) {
    clearTimeout(renderTimer);
    if (!force && renderedSource === source.value) return;
    const text = messages[locale];
    status.textContent = '';
    select.hidden = true;
    const result = MarkdownPasteKit.convert(source.value, locale);
    renderedSource = source.value;
    clear.disabled = !source.value;
    copy.disabled = copying || !result.html;
    preview.innerHTML = result.html
      ? `<div style="font-family:'Segoe UI','Microsoft JhengHei',sans-serif">${result.html}</div>`
      : `<p class="hint">${text.empty}</p>`;
    stats.textContent = text.stats(result.tables, result.formulas);
    stats.hidden = !result.html;
    warnings.replaceChildren(...result.warnings.map((message) => {
      const item = document.createElement('li');
      item.textContent = message;
      return item;
    }));
    warnings.hidden = !result.warnings.length;
  }

  function copyWithEvent(html, plain) {
    const selection = getSelection();
    const previous = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const range = document.createRange();
    range.selectNodeContents(preview);
    const active = document.activeElement;
    preview.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(range);
    let wrote = false;
    const handleCopy = (event) => {
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/html', html);
      event.clipboardData.setData('text/plain', plain);
      event.preventDefault();
      wrote = true;
    };
    document.addEventListener('copy', handleCopy);
    try {
      return document.execCommand('copy') && wrote;
    } catch {
      return false;
    } finally {
      document.removeEventListener('copy', handleCopy);
      selection.removeAllRanges();
      if (previous) selection.addRange(previous);
      active?.focus({ preventScroll: true });
    }
  }

  async function copyNote() {
    render();
    if (copying || copy.disabled) return;
    copying = true;
    const copiedSource = renderedSource;
    const html = preview.innerHTML;
    const plain = preview.innerText;
    let success = false;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      })]);
      success = true;
    } catch {
      if (source.value === copiedSource) success = copyWithEvent(html, plain);
    } finally {
      copying = false;
      copy.disabled = !renderedSource?.trim();
    }
    if (source.value !== copiedSource) return;
    select.hidden = success;
    status.textContent = success ? messages[locale].copied : messages[locale].blocked;
  }

  source.addEventListener('input', () => {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 120);
  });
  get('sample').addEventListener('click', () => {
    const text = messages[locale];
    if (source.value.trim() && source.value !== text.example && !confirm(text.replace)) return;
    source.value = text.example;
    render();
  });
  clear.addEventListener('click', () => {
    source.value = '';
    render();
    source.focus();
  });
  copy.addEventListener('click', copyNote);
  select.addEventListener('click', () => {
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(preview);
    preview.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = messages[locale].selected;
  });
  preview.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link && /^https?:/i.test(link.href)) {
      event.preventDefault();
      window.open(link.href, '_blank', 'noopener,noreferrer');
    }
  });
  function applyLanguage() {
    document.documentElement.lang = locale;
    const text = messages[locale];
    for (const element of document.querySelectorAll('[data-text]')) element.textContent = text[element.dataset.text];
    for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', text[element.dataset.label]);
    source.placeholder = text[source.dataset.placeholder];
    render(true);
  }
  language.value = locale;
  language.addEventListener('change', () => {
    locale = language.value;
    applyLanguage();
  });
  applyLanguage();
})();
