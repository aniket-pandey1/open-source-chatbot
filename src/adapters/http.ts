import { decodeEntities } from '../engine/http-entities';

export { decodeEntities };

export class TimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
  }
}

export class RateLimitError extends Error {
  readonly retryAfterSeconds?: number;

  constructor(message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number, statusText: string) {
    super(`HTTP ${status}${statusText ? `: ${statusText}` : ''}`);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

export function assertHttpsUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`Refused non-HTTPS external request: ${parsed.protocol}`);
  }
  return parsed;
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const numeric = Number(headerValue.trim());
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.ceil(numeric);
  }
  const timestamp = Date.parse(headerValue);
  if (!Number.isNaN(timestamp)) {
    const diffSeconds = Math.ceil((timestamp - Date.now()) / 1000);
    return diffSeconds > 0 ? diffSeconds : undefined;
  }
  return undefined;
}

export interface FetchOptions {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly headers?: Record<string, string>;
}

async function performFetch(
  url: string,
  options: FetchOptions,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = (): void => {
    controller.abort(options.signal?.reason);
  };

  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort(options.signal.reason);
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new TimeoutError(options.timeoutMs));
  }, options.timeoutMs);

  try {
    return await fetch(url, {
      method: 'GET',
      headers: options.headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new TimeoutError(options.timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchWithTimeout(
  url: string,
  options: FetchOptions,
): Promise<Response> {
  assertHttpsUrl(url);
  const response = await performFetch(url, options);

  if (response.status === 429) {
    const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
    throw new RateLimitError(
      retryAfter
        ? `Rate limited (HTTP 429). Retry after ~${retryAfter}s.`
        : 'Rate limited by upstream API (HTTP 429).',
      retryAfter,
    );
  }

  return response;
}

export async function fetchJson<T>(
  url: string,
  options: FetchOptions & { readonly allow404?: boolean },
): Promise<T | null> {
  const response = await fetchWithTimeout(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...options.headers,
    },
  });

  if (options.allow404 && response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new HttpStatusError(response.status, response.statusText);
  }

  return (await response.json()) as T;
}

export async function fetchText(
  url: string,
  options: FetchOptions,
): Promise<string> {
  const response = await fetchWithTimeout(url, options);
  if (!response.ok) {
    throw new HttpStatusError(response.status, response.statusText);
  }
  return response.text();
}

export async function fetchSameOriginText(
  pathOrUrl: string,
  options: FetchOptions,
): Promise<string> {
  const response = await performFetch(pathOrUrl, options);
  if (!response.ok) {
    throw new HttpStatusError(response.status, response.statusText);
  }
  return response.text();
}

export function stripHtmlToText(html: string, maxLength = 520): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|br|h[1-6]|pre|blockquote)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const cleaned = decodeEntities(withoutBlocks).replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}
