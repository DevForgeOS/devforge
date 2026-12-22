/* Portable, deliberately small Markdown structure parser. It never interprets HTML. */
(() => {
  'use strict';
  function parse(text) {
    const blocks = [];
    let offset = 0;
    let fence;
    for (const part of String(text).match(/[^\n]*(?:\n|$)/g) || []) {
      if (!part) continue;
      const line = part.endsWith('\n') ? part.slice(0, -1).replace(/\r$/, '') : part;
      const marker = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (marker && marker[1][0] === fence.marker[0] && marker[1].length >= fence.marker.length && /^\s*(?:`+|~+)\s*$/.test(line)) {
          blocks.push({ kind: 'code', text: fence.lines.join('\n'), offset: fence.offset }); fence = undefined;
        } else fence.lines.push(line);
      } else if (marker) fence = { marker: marker[1], lines: [], offset };
      else {
        const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
        const list = /^\s*(?:[-*+]\s+|\d+[.)]\s+)(.*)$/.exec(line);
        const quote = /^\s*>\s?(.*)$/.exec(line);
        if (heading) blocks.push({ kind: 'heading', text: heading[2], level: heading[1].length, offset });
        else if (list) blocks.push({ kind: 'list', text: list[1], offset });
        else if (quote) blocks.push({ kind: 'quote', text: quote[1], offset });
        else if (line.trim()) blocks.push({ kind: 'paragraph', text: line, offset });
      }
      offset += part.length;
    }
    if (fence) blocks.push({ kind: 'code', text: fence.lines.join('\n'), offset: fence.offset });
    return blocks;
  }
  globalThis.DevForgeDocumentModel = Object.freeze({ parse });
})();
