/**
 * useDenkmalkartePage — the workings of the public list page „denkmalkarte“, generated from the plan.
 *
 * Besucher sehen alle veröffentlichten Denkmalobjekte (Baudenkmäler, Wegkreuze, Grenzsteine) auf einer Karte, filtern nach Epoche und Art und suchen nach Name und Gemeinde. Es erscheinen nur Hauptobjekte ohne Doppelerfassung; Objekte in Privatbesitz erscheinen nur mit Zustimmung des Eigentümers. Die Seite nimmt nichts entgegen.
 *
 * A surface draws what this returns and nothing else: it loads no config, makes no port and
 * reads nothing itself.
 *
 * States: loading · unavailable (not published, or the list could not be read — `retry`) · ready.
 */
import { usePublicList, type PublicListView } from '@/lib/journey/usePublicList';
import type { PublicPageBase } from '@/lib/journey/usePublicPage';
import { usePageFrame } from '@/lib/journey/pageFrame';
import { useCounters, type Counters } from '@/lib/journey/useCounters';
import { LISTS } from '@/config/lists';
import { PAGES } from '@/config/pages';
import { LIST_DESIGNS } from '@/config/designs';

export const DenkmalkarteSlug = 'denkmalkarte';

export interface DenkmalkartePage {
  state: 'loading' | 'unavailable' | 'ready';
  /** the page's own title (Seitenverwaltung) */
  heading: string;
  lead: string;
  list: PublicListView;
  /** the display counters per listed record („noch 7 frei“) — empty without a count source */
  counters: Counters;
  retry(): void;
  base: PublicPageBase;
}

export function useDenkmalkartePage(): DenkmalkartePage {
  // the frame (base, door, link); a list page has no link record of its own to read
  const { base } = usePageFrame(DenkmalkarteSlug, null);
  const design = LIST_DESIGNS[DenkmalkarteSlug];
  const list = usePublicList({ port: base.port, spec: LISTS[DenkmalkarteSlug], search: design.search, filters: design.filters, linkedId: base.linkedId });
  const counters = useCounters(base.port, PAGES[DenkmalkarteSlug]);
  const state = base.status === 'loading' || base.status === 'missing-link' ? (base.status === 'loading' ? 'loading' : 'unavailable')
    : base.status === 'unavailable' ? 'unavailable'
      : list.status === 'loading' ? 'loading'
        : list.status === 'error' ? 'unavailable' : 'ready';
  return { state, heading: base.title, lead: base.description, list, counters, retry: () => { list.reload(); counters.reload(); }, base };
}
