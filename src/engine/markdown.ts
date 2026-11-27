import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import katex from 'katex';
import { Marked } from 'marked';
import type { ChatMessage, ChatThread } from '../types/knowledge';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('go', go);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('xml', xml);

const markedInstance = new Marked({
  breaks: true,
  gfm: true,
  renderer: {
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : undefined;
      const highlighted = language
        ? hljs.highlight(text, { language }).value
        : hljs.highlightAuto(text).value;
      const langClass = language ? ` language-${language}` : '';
      return `<pre><code class="hljs${langClass}">${highlighted}</code></pre>`;
    },
  },
});

let hookRegistered = false;

function ensurePurifyHook(): void {
  if (hookRegistered || typeof window === 'undefined') return;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') ?? '';
      if (href && !/^(https?:\/\/|#|\/)/i.test(href)) {
        node.removeAttribute('href');
      } else if (/^https?:\/\//i.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });
  hookRegistered = true;
}

const MATH_HINT_REGEX = /[\\^_=+\-*/{}()<>]/;

function renderMathExpressions(markdownText: string): string {
  // Temporarily protect fenced code blocks and inline code from math replacement
  const codePlaceholders: string[] = [];
  const protectedText = markdownText.replace(
    /(```[\s\S]*?```|`[^`\n]+`)/g,
    (match) => {
      const idx = codePlaceholders.push(match) - 1;
      return `@@CODE_BLOCK_${idx}@@`;
    },
  );

  // Display math $$...$$
  let rendered = protectedText.replace(
    /\$\$([\s\S]+?)\$\$/g,
    (_, expr: string) => {
      try {
        return `\n${katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false })}\n`;
      } catch {
        return expr;
      }
    },
  );

  // Inline math $...$ (avoids prices like $100 or $3.91T while allowing math like $2x + 1$ and $E = mc^2$)
  rendered = rendered.replace(
    /(^|[^$\\])\$(?!\s|\d+(?:[.,]\d+)?[TBMK%]?(?:\s|[.,;:!?)\]}]|$))([^\n$]{1,120}?)(?<!\s)\$(?!\d)/g,
    (full, prefix: string, expr: string) => {
      const trimmed = expr.trim();
      if (!trimmed || !MATH_HINT_REGEX.test(trimmed)) {
        return full;
      }
      try {
        return `${prefix}${katex.renderToString(trimmed, { displayMode: false, throwOnError: false })}`;
      } catch {
        return full;
      }
    },
  );

  return rendered.replace(
    /@@CODE_BLOCK_(\d+)@@/g,
    (_, idxStr: string) => codePlaceholders[Number(idxStr)] ?? '',
  );
}

export function renderSafeMarkdown(markdownText: string): string {
  ensurePurifyHook();
  const withMath = renderMathExpressions(markdownText);
  const rawHtml = markedInstance.parse(withMath, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'code', 'pre', 'blockquote',
      'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'a', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sup', 'span',
      'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'annotation',
    ],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel', 'class', 'aria-hidden', 'encoding'],
    ALLOW_DATA_ATTR: false,
  });
}

export function formatAnswerAsMarkdown(message: ChatMessage): string {
  const lines: string[] = [message.content.trim()];
  if (message.citations && message.citations.length > 0) {
    lines.push('', '### Sources');
    for (const cite of message.citations) {
      lines.push(
        `- **[${cite.index}] ${cite.sourceName}** — [${cite.title}](${cite.url}) *(${cite.license})*`,
      );
    }
  }
  return lines.join('\n');
}

export function formatAnswerAsPlainText(message: ChatMessage): string {
  const stripped = message.content
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .trim();

  if (!message.citations || message.citations.length === 0) {
    return stripped;
  }

  const refs = message.citations
    .map((c) => `[${c.index}] ${c.sourceName} - ${c.title}: ${c.url} (${c.license})`)
    .join('\n');

  return `${stripped}\n\nSources:\n${refs}`;
}

export function exportThreadAsMarkdown(thread: ChatThread): string {
  const header = [
    `# ${thread.title}`,
    `Exported: ${new Date().toISOString()}`,
    '',
    '---',
    '',
  ];

  const blocks = thread.messages.map((msg) => {
    const label = msg.role === 'user' ? '## User' : '## Assistant';
    const body =
      msg.role === 'assistant' ? formatAnswerAsMarkdown(msg) : msg.content.trim();
    return `${label}\n\n${body}\n`;
  });

  return [...header, ...blocks].join('\n');
}

export function exportThreadAsJson(thread: ChatThread): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'OpenKnowledge Chat',
      thread,
    },
    null,
    2,
  );
}
