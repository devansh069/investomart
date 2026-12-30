import { fetch as expoFetch } from 'expo/fetch';
import { env } from '../../config/env';
import type { ApiEnvelope, ApiErrorBody } from './types';

const REQUEST_TIMEOUT_MS = 15_000;

let unauthorized: ((token: string) => void) | undefined;

export function onUnauthorized(handler: (token: string) => void) {
  unauthorized = handler;
  return () => {
    if (unauthorized === handler) unauthorized = undefined;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: ApiErrorBody,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
  accessToken?: string;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const controller = new AbortController();
  const form = options.body instanceof FormData ? options.body : undefined;
  const timeout = setTimeout(() => controller.abort(), form ? 90000 : REQUEST_TIMEOUT_MS);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (!form && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  try {
    const send = form ? expoFetch : fetch;
    const response = await send(`${env.apiBaseUrl}/${path.replace(/^\//, '')}`, {
      method: options.method ?? 'GET',
      body: options.body === undefined ? undefined : form ?? JSON.stringify(options.body),
      headers,
      signal: controller.signal,
    });

    if (response.status === 401 && options.accessToken) unauthorized?.(options.accessToken);
    if (response.status === 413) {
      throw new ApiError('The server rejected the file size. Choose a smaller photo (up to 10 MB).', 413);
    }
    let payload: ApiEnvelope<T> | ApiErrorBody;
    try {
      payload = await response.json() as ApiEnvelope<T> | ApiErrorBody;
    } catch {
      throw new ApiError(`The server returned an unexpected response (HTTP ${response.status}).`, response.status);
    }

    if (!response.ok || !payload.success) {
      const errorBody = payload as ApiErrorBody;
      throw new ApiError(errorBody.message || 'The request failed.', response.status, errorBody);
    }

    return payload as ApiEnvelope<T>;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('The request timed out.', 408);
    }

    if (form) {
      throw new ApiError('Photo transfer failed. Check your connection and reselect the photo.', 0);
    }
    throw new ApiError('Unable to reach the InvestorMart service.', 0);
  } finally {
    clearTimeout(timeout);
  }
}
