import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { ChatMessage, ChatThread } from '../types/knowledge';

marked.setOptions({
  breaks: true,
  gfm: true,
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

export function renderSafeMarkdown(markdownText: string): string {
  ensurePurifyHook();
  const rawHtml = marked.parse(markdownText, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'code', 'pre', 'blockquote',
      'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'a', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sup',
    ],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel'],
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
