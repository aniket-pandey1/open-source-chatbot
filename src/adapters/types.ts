import type { RetrievedPassage, SourceMetadata } from '../types/knowledge';

export interface AdapterContext {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly parseArxivXml: (xml: string) => Promise<RetrievedPassage[]>;
}

export interface KnowledgeAdapter {
  readonly metadata: SourceMetadata;
  search(query: string, context: AdapterContext): Promise<RetrievedPassage[]>;
}
