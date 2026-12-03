import { listAdminArticles, type AdminArticle, type ArticleMetric } from '../lib/cms-api';
import { cmsKeys } from '../lib/cms-query';
import type { Loadable } from './useArticles';
import { useCmsResource } from './useCmsResource';

/** What to load: one metric's articles, every article, or nothing yet. */
export type AdminArticlesScope = ArticleMetric | 'all' | null;

/**
 * The CMS's view of the catalogue, drafts included, from the CMS query cache:
 * a scope loaded once is answered from memory when the editor comes back to
 * it. After a write the CMS calls `reload`, which resolves once the fresh
 * list is in, and the current list stays on screen until then.
 */
export function useAdminArticles(scope: AdminArticlesScope): {
  state: Loadable<AdminArticle[]>;
  reload: () => Promise<void>;
} {
  return useCmsResource(scope === null ? null : cmsKeys.articles(scope), () =>
    listAdminArticles(scope === 'all' || scope === null ? undefined : scope),
  );
}
