(() => {
  const escapeText = (text) => text.replace(/[\\`*_[\]<>|]/g, "\\$&");
  const compact = (text) => text.replace(/[\t\n\r\f\u00a0 ]+/g, " ");

  function linkFor(node, text) {
    try {
      const url = new URL(node.getAttribute("href"), document.baseURI);
      if (["https:", "http:", "mailto:"].includes(url.protocol)) {
        return `[${text || escapeText(url.href)}](<${url.href}>)`;
      }
    } catch {
      // Preserve the anchor text if the browser has no usable destination.
    }
    return text;
  }

  function codeSpan(text) {
    const longest = Math.max(0, ...(text.match(/`+/g) || []).map((run) => run.length));
    const fence = "`".repeat(longest + 1);
    return `${fence} ${text} ${fence}`;
  }

  function children(node) {
    let contents = "";
    for (const child of node.childNodes) {
      const part = render(child);
      contents += contents.endsWith("\n\n") && part.startsWith("\n\n") ? part.slice(2) : part;
    }
    return contents;
  }

  function renderList(node) {
    const ordered = node.tagName === "OL";
    const start = ordered ? Number(node.getAttribute("start") || 1) : 1;
    const lines = [...node.children].filter((child) => child.tagName === "LI").map((item, index) => {
      const marker = ordered ? `${(Number.isFinite(start) ? start : 1) + index}. ` : "- ";
      const parts = children(item).trim().split("\n");
      return marker + parts.map((part, lineIndex) =>
        (lineIndex && part ? " ".repeat(marker.length) : "") + part).join("\n");
    });
    return lines.length ? `\n\n${lines.join("\n")}\n\n` : "";
  }

  function render(node) {
    if (node.nodeType === Node.TEXT_NODE) return escapeText(compact(node.nodeValue));
    if (node.nodeType !== Node.ELEMENT_NODE || node.hidden ||
        node.matches('script, style, button, iframe, video, audio, [aria-hidden="true"]') ||
        getComputedStyle(node).display === "none") return "";

    const tag = node.tagName;
    if (tag === "BR") return "  \n";
    if (tag === "HR") return "\n\n---\n\n";
    if (tag === "OL" || tag === "UL") return renderList(node);
    if (tag === "PRE") {
      const code = node.textContent.replace(/\n$/, "");
      const longest = Math.max(2, ...(code.match(/`+/g) || []).map((run) => run.length));
      const fence = "`".repeat(longest + 1);
      return `\n\n${fence}\n${code}\n${fence}\n\n`;
    }
    if (tag === "CODE") return codeSpan(node.textContent);

    const rendered = children(node);
    const text = rendered.trim();
    if (!text) return rendered;
    if (tag === "A") return rendered.replace(text, () => linkFor(node, text));
    const emphasis = { B: "**", STRONG: "**", EM: "*", I: "*", S: "~~", DEL: "~~" }[tag];
    if (emphasis) return rendered.replace(text, () => emphasis + text + emphasis);
    if (/^H[1-6]$/.test(tag)) return `\n\n${"#".repeat(Math.min(Number(tag[1]) + 1, 6))} ${text}\n\n`;
    if (tag === "BLOCKQUOTE") return `\n\n${text.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n")}\n\n`;
    if (tag === "TR") return `\n${text}\n`;
    if (tag === "TH" || tag === "TD") return `${text} | `;
    if (["P", "DIV", "SECTION", "ARTICLE", "TABLE"].includes(tag)) return `\n\n${text}\n\n`;
    return rendered;
  }

  function collectLessonNote(title) {
    const bodies = [...document.querySelectorAll('.skool-editor2[contenteditable="false"], .tiptap.ProseMirror[contenteditable="false"]')];
    const body = bodies
      .filter((node) => node.getClientRects().length && !node.closest('aside, nav, header, footer, [role="dialog"]'))
      .map((node) => children(node).trim())
      .filter(Boolean)
      .join("\n\n");
    return body && { title, markdown: `# ${escapeText(title)}\n\n${body}\n` };
  }

  globalThis.collectLessonNote = collectLessonNote;
})();
