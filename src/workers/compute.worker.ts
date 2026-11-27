import { parseArxivAtomXml } from '../engine/arxivParser';
import { rankAndDeduplicatePassages } from '../engine/bm25';
import type { AiProgressEvent, RetrievedPassage } from '../types/knowledge';
import type { WorkerRequest, WorkerResponse } from './messages';

type TextGeneratorFn = (
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  options: Record<string, unknown>,
) => Promise<Array<{ generated_text?: Array<{ role?: string; content?: string }> | string }>>;

let cachedModelId: string | null = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';
let cachedPipelinePromise: Promise<TextGeneratorFn> | null = null;

async function pickComputeDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    if (nav?.gpu?.requestAdapter) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fall back to WebAssembly
  }
  return 'wasm';
}

interface TransformersRuntime {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  };
  pipeline: (
    task: 'text-generation',
    model: string,
    options: Record<string, unknown>,
  ) => Promise<TextGeneratorFn>;
}

const TRANSFORMERS_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';

async function getGeneratorPipeline(
  modelId: string,
  onProgress: (event: AiProgressEvent) => void,
): Promise<{ generator: TextGeneratorFn; device: 'webgpu' | 'wasm' }> {
  const device = await pickComputeDevice();
  if (cachedPipelinePromise && cachedModelId === modelId && cachedDevice === device) {
    const generator = await cachedPipelinePromise;
    return { generator, device };
  }

  cachedModelId = modelId;
  cachedDevice = device;
  cachedPipelinePromise = (async () => {
    const transformers = (await import(
      /* @vite-ignore */ TRANSFORMERS_CDN_URL
    )) as TransformersRuntime;
    transformers.env.allowLocalModels = false;
    transformers.env.useBrowserCache = true;

    const pipe = await transformers.pipeline('text-generation', modelId, {
      device,
      dtype: device === 'webgpu' ? 'q4f16' : 'q4',
      progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
        onProgress({
          status: info.status ?? 'loading',
          file: info.file,
          progress: typeof info.progress === 'number' ? Math.round(info.progress) : undefined,
        });
      },
    });
    return pipe;
  })().catch((err) => {
    cachedPipelinePromise = null;
    throw err;
  });

  const generator = await cachedPipelinePromise;
  return { generator, device };
}

function buildGroundedPrompt(
  query: string,
  passages: readonly RetrievedPassage[],
): Array<{ role: 'system' | 'user'; content: string }> {
  const contextBlocks = passages
    .slice(0, 5)
    .map(
      (p, idx) =>
        `[${idx + 1}] (${p.sourceName}) ${p.title}: ${p.snippet}`,
    )
    .join('\n\n');

  return [
    {
      role: 'system',
      content:
        'You are a concise, factual assistant. Answer the user question using ONLY the numbered sources provided. Cite facts inline using [1], [2], etc. Never invent facts outside the provided sources.',
    },
    {
      role: 'user',
      content: `Question: ${query}\n\nSources:\n${contextBlocks}\n\nProvide a clear summary with inline citations:`,
    },
  ];
}

function extractGeneratedReply(
  output: Array<{ generated_text?: Array<{ role?: string; content?: string }> | string }>,
): string {
  const first = output[0]?.generated_text;
  if (Array.isArray(first)) {
    const last = first[first.length - 1];
    return last?.content?.trim() ?? '';
  }
  if (typeof first === 'string') {
    return first.trim();
  }
  return '';
}

function post(message: WorkerResponse): void {
  self.postMessage(message);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === 'PARSE_ARXIV') {
      const passages = parseArxivAtomXml(msg.xml);
      post({ id: msg.id, type: 'PARSE_ARXIV_RESULT', passages });
      return;
    }

    if (msg.type === 'RANK_PASSAGES') {
      const passages = rankAndDeduplicatePassages(msg.query, msg.passages, {
        maxResults: msg.maxResults,
      });
      post({ id: msg.id, type: 'RANK_PASSAGES_RESULT', passages });
      return;
    }

    if (msg.type === 'SYNTHESIZE_AI') {
      const { generator, device } = await getGeneratorPipeline(msg.modelId, (progress) => {
        post({ id: msg.id, type: 'AI_PROGRESS', progress });
      });

      const messages = buildGroundedPrompt(msg.query, msg.passages);
      const output = await generator(messages, {
        max_new_tokens: 240,
        temperature: 0.2,
        do_sample: false,
      });

      const text = extractGeneratedReply(output);
      if (!text) {
        throw new Error('Local AI model returned an empty response.');
      }
      post({ id: msg.id, type: 'SYNTHESIZE_AI_RESULT', text, device });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Worker task failed';
    post({ id: msg.id, type: 'ERROR', error: errorMessage });
  }
};
