import { parseArxivAtomXml } from '../engine/arxivParser';
import { rankAndDeduplicatePassages } from '../engine/bm25';
import {
  STRUCTURED_AI_JSON_SCHEMA,
  StructuredAiOutputSchema,
} from '../engine/structurer';
import type { AiProgressEvent, RetrievedPassage } from '../types/knowledge';
import type { WorkerRequest, WorkerResponse } from './messages';

type TextGeneratorFn = (
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  options: Record<string, unknown>,
) => Promise<Array<{ generated_text?: Array<{ role?: string; content?: string }> | string }>>;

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

interface WebLlmEngine {
  chat: {
    completions: {
      create(options: Record<string, unknown>): Promise<{
        choices?: Array<{ message?: { content?: string | null } }>;
      }>;
    };
  };
}

interface WebLlmModule {
  CreateMLCEngine: (
    model: string,
    options?: {
      initProgressCallback?: (report: { text?: string; progress?: number }) => void;
    },
  ) => Promise<WebLlmEngine>;
}

const TRANSFORMERS_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
const WEBLLM_CDN_URL = 'https://esm.run/@mlc-ai/web-llm';
const DEFAULT_WEBLLM_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';

let cachedModelId: string | null = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';
let cachedPipelinePromise: Promise<TextGeneratorFn> | null = null;

let cachedWebLlmModel: string | null = null;
let cachedWebLlmPromise: Promise<WebLlmEngine> | null = null;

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

async function getTransformersPipeline(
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

    return transformers.pipeline('text-generation', modelId, {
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
  })().catch((err) => {
    cachedPipelinePromise = null;
    throw err;
  });

  const generator = await cachedPipelinePromise;
  return { generator, device };
}

async function getWebLlmEngine(
  modelId: string,
  onProgress: (event: AiProgressEvent) => void,
): Promise<WebLlmEngine> {
  const effectiveModel = modelId.includes('-MLC') ? modelId : DEFAULT_WEBLLM_MODEL;
  if (cachedWebLlmPromise && cachedWebLlmModel === effectiveModel) {
    return cachedWebLlmPromise;
  }

  cachedWebLlmModel = effectiveModel;
  cachedWebLlmPromise = (async () => {
    const webllm = (await import(/* @vite-ignore */ WEBLLM_CDN_URL)) as WebLlmModule;
    return webllm.CreateMLCEngine(effectiveModel, {
      initProgressCallback: (report) => {
        onProgress({
          status: report.text ?? 'loading WebLLM',
          progress:
            typeof report.progress === 'number'
              ? Math.round(report.progress * 100)
              : undefined,
        });
      },
    });
  })().catch((err) => {
    cachedWebLlmPromise = null;
    throw err;
  });

  return cachedWebLlmPromise;
}

function buildSourceContext(passages: readonly RetrievedPassage[]): string {
  return passages
    .slice(0, 6)
    .map((p, idx) => `[${idx + 1}] (${p.sourceName}) ${p.title}: ${p.snippet}`)
    .join('\n\n');
}

function buildGroundedPrompt(
  query: string,
  passages: readonly RetrievedPassage[],
): Array<{ role: 'system' | 'user'; content: string }> {
  return [
    {
      role: 'system',
      content:
        'You are a concise, factual research assistant. Answer ONLY from the numbered sources provided. Organize with a short summary paragraph and bulleted key findings citing facts inline with [1], [2], etc.',
    },
    {
      role: 'user',
      content: `Question: ${query}\n\nSources:\n${buildSourceContext(passages)}\n\nProvide a clear structured summary with inline citations:`,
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
      if (msg.engine === 'webllm') {
        const device = await pickComputeDevice();
        if (device !== 'webgpu') {
          throw new Error('WebLLM structured synthesis requires WebGPU support.');
        }

        const engine = await getWebLlmEngine(msg.modelId, (progress) => {
          post({ id: msg.id, type: 'AI_PROGRESS', progress });
        });

        const completion = await engine.chat.completions.create({
          messages: [
            {
              role: 'system',
              content:
                'Synthesize the numbered sources into the requested JSON schema. Cite claims accurately using 1-based citation_indices.',
            },
            {
              role: 'user',
              content: `Question: ${msg.query}\n\nSources:\n${buildSourceContext(msg.passages)}`,
            },
          ],
          response_format: {
            type: 'json_object',
            schema: STRUCTURED_AI_JSON_SCHEMA,
          },
          temperature: 0.2,
          max_tokens: 450,
        });

        const rawJson = completion.choices?.[0]?.message?.content?.trim() ?? '';
        const parsed = StructuredAiOutputSchema.parse(JSON.parse(rawJson));
        post({
          id: msg.id,
          type: 'SYNTHESIZE_AI_RESULT',
          text: parsed.summary,
          deviceLabel: 'WebLLM WebGPU JSON',
          structuredJson: parsed,
        });
        return;
      }

      const { generator, device } = await getTransformersPipeline(
        msg.modelId,
        (progress) => {
          post({ id: msg.id, type: 'AI_PROGRESS', progress });
        },
      );

      const messages = buildGroundedPrompt(msg.query, msg.passages);
      const output = await generator(messages, {
        max_new_tokens: 260,
        temperature: 0.2,
        do_sample: false,
      });

      const text = extractGeneratedReply(output);
      if (!text) {
        throw new Error('Local AI model returned an empty response.');
      }
      post({
        id: msg.id,
        type: 'SYNTHESIZE_AI_RESULT',
        text,
        deviceLabel: `Transformers.js ${device.toUpperCase()}`,
      });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Worker task failed';
    post({ id: msg.id, type: 'ERROR', error: errorMessage });
  }
};
