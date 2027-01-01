/**
 * Rendu sûr sans innerHTML : blocs ``` -> <pre>, code inline -> <code>, texte brut préservé.
 */
export function renderMarkdown(container, text) {
  container.textContent = '';
  const source = String(text ?? '');
  const parts = source.split('```');

  parts.forEach((part, index) => {
    if (!part) return;
    if (index % 2 === 1) {
      const pre = document.createElement('pre');
      pre.textContent = part.replace(/^[\w+-]*\n/, '');
      container.append(pre);
      return;
    }
    appendInlineText(container, part);
  });
}

function appendInlineText(container, text) {
  const tokens = text.split(/(`[^`\n]+`)/g);
  for (const token of tokens) {
    if (!token) continue;
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      const code = document.createElement('code');
      code.textContent = token.slice(1, -1);
      container.append(code);
    } else {
      container.append(token);
    }
  }
}
