(function () {
  'use strict';

  const textEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => textEntities[char]);
  const font = "'Cambria Math', 'Segoe UI', sans-serif";
  const cellStyle = 'border:1px solid #a8b7c4;padding:6px 9px;vertical-align:top;text-align:';

  function codeEnd(line, start) {
    const opening = /^`+/.exec(line.slice(start))[0];
    const ticks = /`+/g;
    ticks.lastIndex = start + opening.length;
    for (const run of line.matchAll(ticks)) {
      if (run[0].length === opening.length) return run.index + opening.length;
    }
    return start + opening.length;
  }

  function splitRow(line) {
    const cells = [];
    let cell = '';
    let separators = 0;
    let finalSeparator = -1;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '\\' && i + 1 < line.length) {
        cell += char + line[++i];
      } else if (char === '`') {
        const end = codeEnd(line, i);
        cell += line.slice(i, end).replace(/(?<!\\)\|/g, '\\|');
        i = end - 1;
      } else if (char === '|') {
        cells.push(cell.trim());
        cell = '';
        separators++;
        finalSeparator = i;
      } else {
        cell += char;
      }
    }
    if (finalSeparator !== line.length - 1) cells.push(cell.trim());
    if (line.startsWith('|')) cells.shift();
    return { cells, separators };
  }

  function formatCell(cell) {
    const chunks = cell.split(/(`+[^`]*`+)/g);
    return chunks.map((chunk, index) => {
      if (index % 2) return chunk;
      const heading = index ? chunk : chunk.replace(/^\\\*\\\*(.+?)\\\*\\\*/, '**$1**');
      return heading.replace(/\s*•\s*/g, (bullet, offset) => {
        if (!index && !offset) return '• ';
        if (/<br\s*\/?\s*>\s*$/i.test(heading.slice(0, offset))) return '• ';
        return '<br>• ';
      });
    }).join('');
  }

  function formatTables(lines, warnings, messages) {
    let columns = 0;
    const tableLine = (cells) => `| ${cells.join(' | ')} |`;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.literal) {
        columns = 0;
        continue;
      }
      const trimmed = line.text.trim();
      const row = splitRow(trimmed);
      if (!columns && row.separators && row.cells.length && lines[i + 1] && !lines[i + 1].literal) {
        const delimiter = splitRow(lines[i + 1].text.trim());
        if (delimiter.cells.length === row.cells.length && delimiter.cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
          columns = row.cells.length;
          line.text = tableLine(row.cells.map(formatCell));
          lines[++i].text = tableLine(delimiter.cells);
          continue;
        }
      }
      if (!columns || !row.separators || /^(?:#{1,6}\s|>|[-+*]\s|\d+[.)]\s)/.test(trimmed)) {
        columns = 0;
        continue;
      }
      if (row.cells.length < columns) {
        warnings.push(messages.shortRow(line.number, row.cells.length));
        while (row.cells.length < columns) row.cells.push('');
      } else if (row.cells.length > columns) {
        warnings.push(messages.longRow(line.number, row.cells.length));
        const remaining = row.cells.splice(columns - 1);
        row.cells.push(remaining.join(' \\| '));
      }
      line.text = tableLine(row.cells.map(formatCell));
    }
  }

  function maskInlineMath(line, addMath) {
    const tokens = /(?<!\\)\\{1,2}[([]|(?<![\\$])\$\$?(?!\$)|`+/g;
    let output = '';
    let previous = 0;
    let match;
    while ((match = tokens.exec(line))) {
      const marker = match[0];
      if (marker.startsWith('`')) {
        tokens.lastIndex = codeEnd(line, match.index);
        continue;
      }
      const start = tokens.lastIndex;
      let closing;
      if (marker.endsWith('(')) closing = /\\{1,2}\)/g;
      else if (marker.endsWith('[')) closing = /\\{1,2}\]/g;
      else if (marker === '$$') closing = /(?<![\\$])\$\$(?!\$)/g;
      else {
        if (/^\s|^\d[\d.,]*\s+[A-Za-z]{2,}\b/.test(line.slice(start))) continue;
        closing = /(?<![\\\s$])\$(?![\p{L}\p{N}$])/gu;
      }
      closing.lastIndex = start;
      const end = closing.exec(line);
      if (!end || !line.slice(start, end.index).trim()) continue;
      output += line.slice(previous, match.index);
      output += addMath(line.slice(start, end.index), marker, marker === '$$' || marker.endsWith('['));
      previous = closing.lastIndex;
      tokens.lastIndex = previous;
    }
    return output + line.slice(previous);
  }

  function prepareLines(source, addMath) {
    const raw = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let fence = null;
    for (let i = 0; i < raw.length; i++) {
      const text = raw[i];
      const number = i + 1;
      const edge = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
      if (fence || edge) {
        if (!fence) fence = edge[1];
        else if (edge && edge[1][0] === fence[0] && edge[1].length >= fence.length && !edge[2].trim()) fence = null;
        output.push({ text, number, literal: true });
        continue;
      }
      const display = /^\s*(\$\$|\\{1,2}\[)\s*$/.exec(text);
      if (display) {
        let end = i + 1;
        const close = display[1] === '$$' ? /^\s*\$\$\s*$/ : /^\s*\\{1,2}\]\s*$/;
        while (end < raw.length && !close.test(raw[end]) && !/^ {0,3}(?:`{3,}|~{3,})/.test(raw[end])) end++;
        if (end < raw.length && close.test(raw[end])) {
          output.push({ text: addMath(raw.slice(i + 1, end).join('\n'), display[1], true), number });
          i = end;
          continue;
        }
      }
      output.push({ text: maskInlineMath(text, addMath), number });
    }
    return output;
  }

  function readableMath(node) {
    const render = readableMath;
    const children = [...node.children];
    const wrap = (tag, content) => `<${tag}>${content}</${tag}>`;
    switch (node.localName) {
      case 'math': case 'semantics': case 'mrow': case 'mstyle': case 'mpadded':
        return children.map(render).join('');
      case 'annotation': case 'mphantom':
        return '';
      case 'mi': case 'mn': case 'mo': case 'mtext':
        return escapeHtml(node.textContent.replace(/\u2061/g, ''));
      case 'mspace':
        return ' ';
      case 'msub': case 'munder':
        return render(children[0]) + wrap('sub', render(children[1]));
      case 'msup':
        return render(children[0]) + wrap('sup', render(children[1]));
      case 'msubsup': case 'munderover':
        return render(children[0]) + wrap('sub', render(children[1])) + wrap('sup', render(children[2]));
      case 'mfrac':
        return `(${render(children[0])}) / (${render(children[1])})`;
      case 'msqrt':
        return `√(${children.map(render).join('')})`;
      case 'mroot':
        return `${wrap('sup', render(children[1]))}√(${render(children[0])})`;
      case 'mover': {
        if (node.getAttribute('accent') !== 'true') return render(children[0]) + wrap('sup', render(children[1]));
        const accents = { '^': '\u0302', 'ˆ': '\u0302', '˜': '\u0303', '~': '\u0303', 'ˉ': '\u0304', '¯': '\u0305', '‾': '\u0305', '→': '\u20d7', '˙': '\u0307', '¨': '\u0308' };
        const accent = accents[children[1].textContent];
        if (accent && [...children[0].textContent].length === 1) return render(children[0]) + accent;
        throw new Error('Unsupported mathematical accent');
      }
      default:
        throw new Error(`Unsupported MathML element ${node.localName}`);
    }
  }

  function renderMath({ source, marker, display }, stats) {
    let latex = source.trim();
    if (marker.startsWith('\\\\')) {
      latex = latex.replace(/\\{2}[ \t]+\|/g, '\\mid ');
      latex = latex.replace(/\\{2}(?=[A-Za-z_{}%#])/g, '\\');
      latex = latex.replace(/(?<=[\p{L}\p{N}}])\*\{([A-Za-z][A-Za-z0-9,]{0,11})\}/gu, (full, index) => {
        stats.recoveredIndices++;
        return `_{${index}}`;
      });
    }
    latex = latex.replace(/\\_(?=\{)/g, '_');
    try {
      const rendered = katex.renderToString(latex, { displayMode: display, output: 'mathml', trust: false, strict: 'ignore', maxExpand: 500, maxSize: 12 });
      const template = document.createElement('template');
      template.innerHTML = rendered;
      const html = readableMath(template.content.querySelector('math'));
      return `<span style="font-family:${font}">${html}</span>`;
    } catch {
      stats.rawMath++;
      let close = marker;
      if (marker.endsWith('(')) close = marker.replace('(', ')');
      if (marker.endsWith('[')) close = marker.replace('[', ']');
      return `<code>${escapeHtml(marker + source + close)}</code>`;
    }
  }

  function safeLink(href) {
    try {
      const url = new URL(href);
      return ['https:', 'http:', 'mailto:'].includes(url.protocol);
    } catch {
      return false;
    }
  }

  const diagnostics = {
    en: {
      shortRow: (line, count) => `Line ${line} has ${count} table cells. Missing cells were left blank.`,
      longRow: (line, count) => `Line ${line} has ${count} table cells. Extra content was kept in the last cell.`,
      indices: (count) => `Check ${count} possible *{…} subscripts converted in escaped formulas.`,
      math: (count) => `${count} formulas were kept as LaTeX text.`,
    },
    'zh-Hant': {
      shortRow: (line, count) => `第 ${line} 行的表格列有 ${count} 欄，缺少的欄位已留白。`,
      longRow: (line, count) => `第 ${line} 行的表格列有 ${count} 欄，多出的內容已用直線保留在最後一欄。`,
      indices: (count) => `已將 ${count} 處疑似索引的 *{…} 轉為下標，請核對預覽。`,
      math: (count) => `有 ${count} 處公式以 LaTeX 文字保留。`,
    },
  };

  function convert(source, locale = 'en') {
    const messages = Object.hasOwn(diagnostics, locale) ? diagnostics[locale] : diagnostics.en;
    if (!source.trim()) return { html: '', warnings: [], tables: 0, formulas: 0 };
    const formulas = [];
    const warnings = [];
    const stats = { recoveredIndices: 0, rawMath: 0 };
    let tables = 0;
    let prefix = '\uE000m';
    while (source.includes(prefix)) prefix += 'm';
    const pattern = new RegExp(`^${prefix}(\\d+)\uE001`);
    const lines = prepareLines(source, (raw, marker, display) => {
      formulas.push({ source: raw, marker, display });
      return `${prefix}${formulas.length - 1}\uE001`;
    });
    formatTables(lines, warnings, messages);

    const parser = new marked.Marked({ gfm: true });
    parser.use({
      extensions: [{
        name: 'noteMath', level: 'inline',
        start(src) { return src.indexOf(prefix); },
        tokenizer(src) {
          const match = pattern.exec(src);
          if (match) return { type: 'noteMath', raw: match[0], formula: formulas[Number(match[1])] };
        },
        renderer(token) { return renderMath(token.formula, stats); },
      }],
      renderer: {
        html({ raw }) { return /^<br\s*\/?>$/i.test(raw) ? '<br>' : escapeHtml(raw); },
        link({ href, title, tokens }) {
          const text = this.parser.parseInline(tokens);
          return safeLink(href) ? `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</a>` : text;
        },
        image({ text }) { return escapeHtml(text); },
        table(token) {
          tables++;
          const renderRow = (cells) => this.tablerow({ text: cells.map((cell) => this.tablecell(cell)).join('') });
          const header = renderRow(token.header);
          const rows = token.rows.map(renderRow).join('');
          return `<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse"><thead>${header}</thead><tbody>${rows}</tbody></table>\n`;
        },
        tablecell(token) {
          const tag = token.header ? 'th' : 'td';
          const align = ['center', 'right'].includes(token.align) ? token.align : 'left';
          const color = token.header ? 'background-color:#e9f1f8;' : '';
          return `<${tag} style="${cellStyle}${align};${color}">${this.parser.parseInline(token.tokens)}</${tag}>`;
        },
        code({ text }) {
          return `<pre style="white-space:pre-wrap;font-family:Consolas,monospace"><code>${escapeHtml(text)}</code></pre>\n`;
        },
      },
    });

    const html = parser.parse(lines.map((line) => line.text).join('\n'));
    if (stats.recoveredIndices) warnings.push(messages.indices(stats.recoveredIndices));
    if (stats.rawMath) warnings.push(messages.math(stats.rawMath));
    return { html, warnings, tables, formulas: formulas.length };
  }

  globalThis.MarkdownPasteKit = { convert };
})();
