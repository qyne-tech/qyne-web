/**
 * The article CMS's calls to qyne-service: the authoring list (drafts
 * included) and every write. Each request goes through `cmsRequest`, the one
 * place the admin's credentials will be attached once the service guards these
 * routes (CMS-S1).
 *
 * Where it runs: `npm run dev`, talking to a local service through the
 * `/cms-api` proxy (see vite.config.ts); and staging builds made with
 * `VITE_ENABLE_CMS=true`, talking to the staging API via `apiUrl()`. The
 * deploy workflow forces the flag off for production.
 */
import { apiUrl } from './site';
import { accessToken } from './cms-auth';

/** The service's metric keys, in the order the app and the site list them. */
export const ARTICLE_METRICS = [
  'heart_rate',
  'resting_heart_rate',
  'hrv',
  'vo2_max',
  'strain',
  'stress',
  'sleep',
  'spo2',
  'skin_temperature',
  'calories',
  'steps',
  'workouts',
  'recovery',
  'energy',
] as const;

export type ArticleMetric = (typeof ARTICLE_METRICS)[number];

/** An article as the admin and write routes return it. */
export interface AdminArticle {
  id: string;
  slug: string;
  metric: ArticleMetric;
  title: string;
  source: string;
  readMinutes: number;
  url: string | null;
  thumbnailUrl: string | null;
  /** Sanitised HTML. */
  body: string | null;
  displayOrder: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `POST /articles`. The server appends the article to its metric's list. */
export interface ArticleCreate {
  slug: string;
  metric: ArticleMetric;
  title: string;
  source: string;
  readMinutes: number;
  body: string | null;
  url: string | null;
  thumbnailUrl: string | null;
  published: boolean;
}

/**
 * `PATCH /articles/:id`: only the fields that changed. Slug and metric are
 * permanent, so the type has no room for them; `null` clears a nullable field.
 */
export interface ArticleUpdate {
  title?: string;
  source?: string;
  readMinutes?: number;
  body?: string | null;
  url?: string | null;
  thumbnailUrl?: string | null;
}

/** The local proxy in dev; the deployment's API (staging) in an enabled build. */
function cmsBase(): string {
  return import.meta.env.DEV ? '/cms-api' : apiUrl();
}

const UNREACHABLE = import.meta.env.DEV
  ? 'Could not reach qyne-service. Is it running locally?'
  : 'Could not reach qyne-service.';

const TOO_MANY_REQUESTS = 'Too many requests, try again shortly';

/**
 * How long a CMS request may take before it is given up. The service cancels
 * a stuck read after 10 s; this is the browser's own limit, so a request that
 * never answers ends in an error with a retry instead of a spinner for ever.
 */
export const CMS_REQUEST_TIMEOUT_MS = 20_000;

const TIMED_OUT = 'qyne-service took too long to answer. Try again.';

/**
 * One problem the service found, pointing at the form field it is about
 * (`name`, `tags[1]`, `equipment[0].items[2].quantity`). The exercise library
 * answers its 409s and 422s with a list of these.
 */
export interface CmsFieldError {
  field: string;
  /** A stable code to switch on, e.g. `retired_code`, `stale_version`. */
  code: string;
  message: string;
  /** `warning` is shown but never blocks a save. */
  level: 'error' | 'warning';
}

/** A request the service refused, or one that never reached it (`status` 0). */
export class CmsApiError extends Error {
  readonly status: number;
  /** The service's machine-readable reason, when it gave one (`stale_version`). */
  readonly code?: string;
  /** Field errors from `details.errors`, for the form to show beside each input. */
  readonly fieldErrors: CmsFieldError[];

  constructor(status: number, message: string, code?: string, fieldErrors: CmsFieldError[] = []) {
    super(message);
    this.name = 'CmsApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

/**
 * Every CMS request, the article CMS's and the exercise library's. The admin's
 * auth header goes here once CMS-S1 lands.
 */
export async function cmsRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  // The admin's bearer token (CMS-S1). Attached to every CMS request so the
  // service's AdminGuard can authorise it; omitted only when signed out, where
  // the request will 401 and the gate will have shown the sign-in anyway.
  const token = await accessToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${cmsBase()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(CMS_REQUEST_TIMEOUT_MS),
    });
  } catch (caught) {
    const isTimeout = caught instanceof DOMException && caught.name === 'TimeoutError';
    throw new CmsApiError(0, isTimeout ? TIMED_OUT : UNREACHABLE);
  }

  if (!response.ok) throw await refusal(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * The error for a failed request: NestJS's message, and the `code` and
 * `details.errors` the service passes through on a 4xx when it has them.
 */
async function refusal(response: Response): Promise<CmsApiError> {
  if (response.status === 429) return new CmsApiError(429, TOO_MANY_REQUESTS);
  const fallback = `The request failed (${response.status}).`;
  let payload: { message?: unknown; code?: unknown; details?: { errors?: unknown } };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    // Not JSON: a proxy error page, or an empty body.
    return new CmsApiError(response.status, fallback);
  }
  const message =
    typeof payload.message === 'string' && payload.message
      ? payload.message
      : Array.isArray(payload.message) && payload.message.length > 0
        ? payload.message.join('. ')
        : fallback;
  const code = typeof payload.code === 'string' ? payload.code : undefined;
  const fieldErrors = Array.isArray(payload.details?.errors)
    ? (payload.details.errors as CmsFieldError[])
    : [];
  return new CmsApiError(response.status, message, code, fieldErrors);
}

/** Every article, drafts included: one metric's in display order, or all grouped by metric. */
export function listAdminArticles(metric?: ArticleMetric): Promise<AdminArticle[]> {
  const query = metric ? `?metric=${encodeURIComponent(metric)}` : '';
  return cmsRequest('GET', `/articles/admin${query}`);
}

export function createArticle(article: ArticleCreate): Promise<AdminArticle> {
  return cmsRequest('POST', '/articles', article);
}

export function updateArticle(id: string, changes: ArticleUpdate): Promise<AdminArticle> {
  return cmsRequest('PATCH', `/articles/${encodeURIComponent(id)}`, changes);
}

export function setPublished(id: string, published: boolean): Promise<AdminArticle> {
  return cmsRequest('PATCH', `/articles/${encodeURIComponent(id)}/publish`, { published });
}

export function deleteArticle(id: string): Promise<void> {
  return cmsRequest('DELETE', `/articles/${encodeURIComponent(id)}`);
}

/** Sets a metric's order. `orderedIds` must hold every one of its articles. */
export function reorderArticles(
  metric: ArticleMetric,
  orderedIds: string[],
): Promise<AdminArticle[]> {
  return cmsRequest('POST', '/articles/reorder', { metric, orderedIds });
}
