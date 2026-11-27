import type { RetrievedPassage } from '../types/knowledge';

interface ChromeSummarizerInstance {
  summarize(input: string): Promise<string>;
  destroy?: () => void;
}

interface ChromeSummarizerStatic {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable' | 'no' | 'readily'>;
  create(options?: {
    type?: 'key-points' | 'tl;dr' | 'tldr' | 'teaser' | 'headline';
    format?: 'markdown' | 'plain-text';
    length?: 'short' | 'medium' | 'long';
  }): Promise<ChromeSummarizerInstance>;
}

interface ChromeLanguageModelInstance {
  prompt(input: string): Promise<string>;
  destroy?: () => void;
}

interface ChromeLanguageModelStatic {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable' | 'no' | 'readily'>;
  create(options?: { systemPrompt?: string }): Promise<ChromeLanguageModelInstance>;
}

function getChromeGlobal(): {
  Summarizer?: ChromeSummarizerStatic;
  LanguageModel?: ChromeLanguageModelStatic;
} {
  if (typeof globalThis === 'undefined') return {};
  return globalThis as unknown as {
    Summarizer?: ChromeSummarizerStatic;
    LanguageModel?: ChromeLanguageModelStatic;
  };
}

export async function detectChromeBuiltInAi(): Promise<boolean> {
  try {
    const g = getChromeGlobal();
    if (g.LanguageModel) {
      const avail = await g.LanguageModel.availability();
      if (avail === 'available' || avail === 'readily') return true;
    }
    if (g.Summarizer) {
      const avail = await g.Summarizer.availability();
      if (avail === 'available' || avail === 'readily') return true;
    }
  } catch {
    // Not supported in this browser
  }
  return false;
}

export async function synthesizeWithChromeBuiltInAi(
  query: string,
  passages: readonly RetrievedPassage[],
): Promise<string> {
  const g = getChromeGlobal();
  const contextText = passages
    .slice(0, 6)
    .map((p, idx) => `[${idx + 1}] (${p.sourceName}) ${p.title}: ${p.snippet}`)
    .join('\n\n');

  if (g.LanguageModel) {
    const avail = await g.LanguageModel.availability();
    if (avail === 'available' || avail === 'readily') {
      const session = await g.LanguageModel.create({
        systemPrompt:
          'Synthesize a well-structured Markdown answer (Summary heading + Key Points bullets) using ONLY the numbered sources. Cite claims with [1], [2], etc.',
      });
      try {
        const result = await session.prompt(
          `Question: ${query}\n\nSources:\n${contextText}\n\nStructured Markdown Answer:`,
        );
        if (result.trim()) return result.trim();
      } finally {
        session.destroy?.();
      }
    }
  }

  if (g.Summarizer) {
    const avail = await g.Summarizer.availability();
    if (avail === 'available' || avail === 'readily') {
      const summarizer = await g.Summarizer.create({
        type: 'key-points',
        format: 'markdown',
        length: 'medium',
      });
      try {
        const summary = await summarizer.summarize(
          `Question: ${query}\n\n${contextText}`,
        );
        if (summary.trim()) return summary.trim();
      } finally {
        summarizer.destroy?.();
      }
    }
  }

  throw new Error('Chrome Built-in AI (Gemini Nano) is not active in this browser');
}
