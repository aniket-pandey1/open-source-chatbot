import type { RetrievedPassage } from '../types/knowledge';
import { decodeEntities } from './http-entities';

function extractFirstTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  if (!match?.[1]) return '';
  return cleanXmlText(match[1]);
}

function extractAllTags(block: string, tagName: string): string[] {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    if (match[1]) {
      results.push(cleanXmlText(match[1]));
    }
  }
  return results;
}

function extractPrimaryCategory(block: string): string {
  const primaryMatch =
    /<(?:arxiv:)?primary_category[^>]*\bterm=["']([^"']+)["'][^>]*\/?>/i.exec(block) ??
    /<category[^>]*\bterm=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  return primaryMatch?.[1]?.trim() ?? '';
}

function cleanXmlText(raw: string): string {
  const unwrapped = raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1');
  return decodeEntities(unwrapped).replace(/\s+/g, ' ').trim();
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Pure TypeScript Atom XML parser for arXiv API feeds.
 * Safe to execute inside Web Workers and Node/Vitest without DOMParser.
 */
export function parseArxivAtomXml(xml: string): RetrievedPassage[] {
  if (!xml || !xml.includes('<entry')) {
    return [];
  }

  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  const passages: RetrievedPassage[] = [];
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(xml)) !== null) {
    const entryXml = match[1];
    if (!entryXml) continue;

    const rawId = extractFirstTag(entryXml, 'id');
    const title = extractFirstTag(entryXml, 'title');
    const summary = extractFirstTag(entryXml, 'summary');
    const published = extractFirstTag(entryXml, 'published');
    const authorBlocks = extractAllTags(entryXml, 'author');
    const authors = authorBlocks
      .map((authorBlock) => {
        const name = extractFirstTag(authorBlock, 'name');
        return name || authorBlock;
      })
      .filter(Boolean);
    const category = extractPrimaryCategory(entryXml);

    if (!title || !rawId) continue;

    const url = rawId.startsWith('http://') ? rawId.replace('http://', 'https://') : rawId;
    const authorLine =
      authors.length > 3
        ? `${authors.slice(0, 3).join(', ')} et al.`
        : authors.join(', ');
    const year = published ? published.slice(0, 4) : '';
    const prefixParts = [authorLine, year, category].filter(Boolean);
    const snippetBody = truncateText(summary || 'No abstract provided.', 480);
    const snippet =
      prefixParts.length > 0 ? `${prefixParts.join(' • ')} — ${snippetBody}` : snippetBody;

    passages.push({
      id: `arxiv:${url}`,
      sourceId: 'arxiv',
      sourceName: 'arXiv',
      title,
      snippet,
      url,
      license: 'arXiv Non-Exclusive License',
      publishedAt: published || undefined,
      metadata: {
        ...(authors.length > 0 ? { authors: authorLine } : {}),
        ...(category ? { category } : {}),
      },
    });
  }

  return passages;
}
