import { useState } from 'react';
import { CmsGate } from '../components/cms/CmsGate';
import { QueryClientProvider } from '@tanstack/react-query';
import { ArticlesCms } from '../components/cms/ArticlesCms';
import { PeriodizationCms } from '../components/cms/periodization/PeriodizationCms';
import { TelemetryCms } from '../components/cms/telemetry/TelemetryCms';
import { Nav } from '../components/layout/Nav';
import { Container } from '../components/primitives/Container';
import { Eyebrow } from '../components/primitives/Eyebrow';
import { Seo } from '../components/primitives/Seo';
import { createCmsQueryClient } from '../lib/cms-query';
import { cn } from '../lib/utils';

/** The CMS's sections, switched inside the page: the URL stays `/cms`. */
const SECTIONS = [
  {
    id: 'articles',
    label: 'Articles',
    intro: 'Add, edit, publish and order the articles behind every metric. Drafts are visible only here.',
    access: 'writes go to',
  },
  {
    id: 'periodization',
    label: 'Periodization',
    intro: 'The exercise library the plan engine picks from, and the lists behind its dropdowns.',
    access: 'writes go to',
  },
  {
    id: 'telemetry',
    label: 'Telemetry',
    intro: 'How athletes use the app: what they open, when, and how fast it loads. Visible to admins only.',
    access: 'reads from',
  },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

/**
 * The CMS: Articles, Periodization and Telemetry, one page. Picking a section swaps the
 * content below the header; nothing else on the site links here.
 *
 * Dev and staging only (see App.tsx): the service's write routes are
 * unguarded until CMS-S1, so this page talks only to a local qyne-service in
 * dev, through the `/cms-api` proxy.
 */
function CmsContent() {
  // One cache for the CMS, made once per visit to /cms and kept until it is
  // left: data loaded on one tab or section is still there on coming back.
  const [queryClient] = useState(createCmsQueryClient);
  const [section, setSection] = useState<SectionId>('articles');
  // A section opened once stays on the page, hidden: switching back shows it
  // as it was left, with nothing loaded again.
  const [visited, setVisited] = useState<ReadonlySet<SectionId>>(() => new Set(['articles']));
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const openSection = (id: SectionId) => {
    setSection(id);
    setVisited((was) => (was.has(id) ? was : new Set(was).add(id)));
  };

  return (
    <QueryClientProvider client={queryClient}>
      <Seo
        title="CMS — QYNE"
        description="QYNE’s articles, the periodization exercise library and app usage."
        path="/cms"
        noindex
      />

      {/* The site's own header, as on every page. It has no link here: the CMS
          is reached by typing /cms. */}
      <Nav />

      <section className="relative overflow-hidden border-b border-border pt-26">
        <div aria-hidden className="grid-bg pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_70%_90%_at_30%_50%,#000_20%,transparent_75%)]" />
        <Container className="relative">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Eyebrow>CMS</Eyebrow>
              <p className="mt-3 text-[15px] text-muted">{current.intro}</p>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-medium tracking-[0.06em] text-warning">
              {import.meta.env.DEV
                ? `DEV ONLY · ${current.access} a local qyne-service`
                : `STAGING · ${current.access} the staging qyne-service`}
            </span>
          </div>
          <div role="tablist" aria-label="CMS sections" className="mt-6 flex gap-1">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={section === s.id}
                onClick={() => openSection(s.id)}
                className={cn(
                  'border-b-2 px-4 pb-3 text-[15px] font-medium transition-colors',
                  section === s.id ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Container>
      </section>

      <div hidden={section !== 'articles'}>
        <ArticlesCms isShown={section === 'articles'} />
      </div>
      {visited.has('periodization') && (
        <main id={section === 'periodization' ? 'main' : undefined} hidden={section !== 'periodization'} className="pt-10 pb-24">
          <Container>
            <PeriodizationCms />
          </Container>
        </main>
      )}
      {visited.has('telemetry') && (
        <main id={section === 'telemetry' ? 'main' : undefined} hidden={section !== 'telemetry'} className="pt-10 pb-24">
          <Container>
            <TelemetryCms />
          </Container>
        </main>
      )}
    </QueryClientProvider>
  );
}

/**
 * Admin only. The CMS itself is unchanged; `CmsGate` shows a sign-in (and,
 * for a non-admin, a plain notice) until the token names an admin. The gate
 * is UX — qyne-service's admin guard is what protects the write API.
 */
export default function Cms() {
  return (
    <CmsGate>
      <CmsContent />
    </CmsGate>
  );
}
