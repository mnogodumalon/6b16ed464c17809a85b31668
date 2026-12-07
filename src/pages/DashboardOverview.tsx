import { useMemo, useState } from 'react';
import { differenceInDays, parseISO } from 'date-fns';
import { IconAlertTriangle, IconCopy, IconEye, IconHistory, IconMapPin, IconPlus } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedDenkmalobjekte } from '@/types/enriched';
import { formatDate, lookupKey } from '@/lib/formatters';
import { appLabel, lookupLabel, tx } from '@/i18n';
import { gruss, namen, useClock } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { MapWidget, type MapMarker } from '@/components/widgets/MapWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';

type Filter = 'stale' | 'dup' | 'public';

// Nach dieser Zeit ohne Prüfung gilt ein Objekt als "lange nicht geprüft".
const STALE_DAYS = 730;
const ERFASSEN_HASH = '/intents/denkmalobjekt-erfassen';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const clock = useClock();
  const [filter, setFilter] = useState<Filter | null>(null);

  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'denkmalobjekte') return undefined;
      const go = flowActionFor('denkmalobjekte', 'zuletzt_geprueft', top.record.record_id);
      return go ? { label: tx('Als geprüft markieren'), onClick: go } : undefined;
    },
  });
  const objekte = crud.enriched.denkmalobjekte;

  const isDup = (o: EnrichedDenkmalobjekte) => !!o.fields.hauptobjekt;
  const isPrivateNoConsent = (o: EnrichedDenkmalobjekte) =>
    lookupKey(o.fields.eigentum) === 'privat' && !o.fields.eigentuemer_zustimmung;
  const isPublic = (o: EnrichedDenkmalobjekte) => !isDup(o) && !isPrivateNoConsent(o);
  const ageDays = (o: EnrichedDenkmalobjekte) => {
    const v = o.fields.zuletzt_geprueft;
    if (!v) return Infinity;
    try { return differenceInDays(clock, parseISO(v)); } catch { return Infinity; }
  };
  const isStale = (o: EnrichedDenkmalobjekte) => ageDays(o) > STALE_DAYS;

  const stale = useMemo(
    () => objekte.filter(isStale).sort((a, b) => ageDays(b) - ageDays(a)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [objekte, clock],
  );
  const dups = objekte.filter(isDup);
  const hidden = objekte.filter(isPrivateNoConsent);
  const publicCount = objekte.filter(isPublic).length;

  const goErfassen = () => { window.location.hash = ERFASSEN_HASH; };

  const markers: MapMarker[] = objekte
    .filter(o => !filter || (filter === 'stale' ? isStale(o) : filter === 'dup' ? isDup(o) : isPublic(o)))
    .flatMap(o => {
      const geo = o.fields.position;
      if (!geo) return [];
      return [{
        id: `denkmal:${o.record_id}`,
        lat: geo.lat,
        long: geo.long,
        title: o.fields.objektname ?? '—',
        subtitle: [o.fields.gemeinde, o.fields.art?.label].filter(Boolean).join(' · '),
        tone: isPrivateNoConsent(o) ? 'destructive' as const : isDup(o) ? 'warning' as const : 'primary' as const,
      }];
    });

  const rows = useMemo<ChartRow<EnrichedDenkmalobjekte>[]>(
    () => objekte.map(o => ({ id: `denkmal:${o.record_id}`, data: o })),
    [objekte],
  );

  const openById = (id: string) => {
    const r = objekte.find(o => o.record_id === id);
    if (r) crud.denkmalobjekte.openDetail(r);
  };

  const toggle = (f: Filter) => setFilter(cur => (cur === f ? null : f));

  // Kontextzeile — nennt in jedem Zweig Objekte beim Namen
  const name = (o: EnrichedDenkmalobjekte) => o.fields.objektname ?? '';
  let context: string;
  if (objekte.length === 0) {
    context = tx('Noch keine Denkmalobjekte erfasst — leg das erste an.');
  } else if (hidden.length > 0) {
    const n = namen(hidden.map(name));
    context = tx`${n} ist in Privatbesitz, aber noch nicht freigegeben und deshalb nicht öffentlich sichtbar.`;
  } else if (stale.length > 0) {
    const n = namen(stale.slice(0, 3).map(name));
    context = tx`Am längsten nicht geprüft: ${n}.`;
  } else {
    const n = namen(objekte.slice(0, 3).map(name));
    context = tx`Alles geprüft und freigegeben — zuletzt gepflegt: ${n}.`;
  }

  const hero = objekte.length === 0
    ? (
      <HeroBanner
        tone="primary"
        icon={<IconMapPin size={48} />}
        action={{ label: tx('Erstes Objekt erfassen'), onClick: goErfassen }}
      >
        {tx('Richte das Denkmalverzeichnis ein: Baudenkmäler, Wegkreuze und Grenzsteine erscheinen dann auf der öffentlichen Karte.')}
      </HeroBanner>
    )
    : hidden.length > 0
      ? (
        <HeroBanner
          icon={<IconAlertTriangle size={18} />}
          action={{
            label: tx('Zustimmung klären'),
            onClick: () => {
              const first = hidden[0];
              const go = flowActionFor('denkmalobjekte', 'eigentuemer_zustimmung', first.record_id);
              if (go) go(); else crud.denkmalobjekte.openEdit(first);
            },
          }}
        >
          <b>{namen(hidden.map(name))}</b> {hidden.length === 1
            ? tx('steht in Privatbesitz ohne Zustimmung des Eigentümers — das Objekt bleibt auf der öffentlichen Karte ausgeblendet.')
            : tx('stehen in Privatbesitz ohne Zustimmung der Eigentümer — sie bleiben auf der öffentlichen Karte ausgeblendet.')}
        </HeroBanner>
      )
      : undefined;

  const kpis = objekte.length === 0 ? undefined : (
    <StatStrip>
      <StatStripItem
        title={tx('Lange nicht geprüft')}
        value={stale.length}
        icon={<IconHistory size={18} className="text-muted-foreground" />}
        tone={stale.length > 0 ? 'warning' : 'default'}
        onClick={() => toggle('stale')}
        active={filter === 'stale'}
      />
      <StatStripItem
        title={tx('Doppelt erfasst')}
        value={dups.length}
        icon={<IconCopy size={18} className="text-muted-foreground" />}
        onClick={() => toggle('dup')}
        active={filter === 'dup'}
      />
      <StatStripItem
        title={tx('Öffentlich sichtbar')}
        value={`${publicCount} / ${objekte.length}`}
        icon={<IconEye size={18} className="text-muted-foreground" />}
        tone="primary"
        onClick={() => toggle('public')}
        active={filter === 'public'}
      />
    </StatStrip>
  );

  const aside = (
    <>
      <WorkList
        title={tx('Lange nicht geprüft')}
        icon={<IconHistory size={16} />}
        items={stale.map(o => {
          const go = flowActionFor('denkmalobjekte', 'zuletzt_geprueft', o.record_id);
          return {
            id: o.record_id,
            title: o.fields.objektname ?? '—',
            secondLine: (
              <>
                <span className="font-medium text-amber-600">
                  {o.fields.zuletzt_geprueft ? tx('Veraltet') : tx('Nie geprüft')}
                </span>
                <span className="text-muted-foreground">
                  {' · '}{o.fields.gemeinde}{o.fields.zuletzt_geprueft ? ` · ${formatDate(o.fields.zuletzt_geprueft)}` : ''}
                </span>
              </>
            ),
            action: go ? { label: tx('Geprüft'), onClick: go } : undefined,
          };
        })}
        onItemClick={openById}
        empty={{
          text: tx('Alle Objekte sind aktuell geprüft.'),
          action: crud.denkmalobjekte.canWrite ? { label: tx('Objekt erfassen'), onClick: goErfassen } : undefined,
        }}
      />
      <WorkList
        title={tx('Doppelt erfasst')}
        icon={<IconCopy size={16} />}
        items={dups.map(o => ({
          id: o.record_id,
          title: o.fields.objektname ?? '—',
          secondLine: (
            <>
              <span className="font-medium text-amber-600">{tx('Ausgeblendet')}</span>
              <span className="text-muted-foreground"> · {tx`Hauptobjekt: ${o.hauptobjektName || '—'}`}</span>
            </>
          ),
        }))}
        onItemClick={openById}
        empty={{ text: tx('Keine Doppelerfassungen — jedes Objekt steht nur einmal auf der Karte.') }}
      />
      <ChartWidget<EnrichedDenkmalobjekte>
        title={tx('Objekte je Art')}
        rows={rows}
        dimension={{ kind: 'category', accessor: r => r.data.fields.art, label: tx('Art'), mark: 'donut' }}
      />
      <ChartWidget<EnrichedDenkmalobjekte>
        title={tx('Objekte je Epoche')}
        rows={rows}
        dimension={{
          kind: 'category',
          accessor: r => {
            const k = r.data.fields.stilepoche;
            return k ? (lookupLabel('denkmalobjekte', 'stilepoche', k) ?? k) : null;
          },
          label: tx('Epoche'),
        }}
      />
    </>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {crud.denkmalobjekte.canWrite && (
          <Button asChild>
            <a href={`#${ERFASSEN_HASH}`}>
              <IconPlus size={16} className="shrink-0" />
              {tx('Objekt erfassen')}
            </a>
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="wide"
        hero={hero}
        kpis={kpis}
        aside={aside}
        primary={
          <MapWidget
            markers={markers}
            legend={[
              { label: tx('Öffentlich sichtbar'), tone: 'primary' },
              { label: tx('Doppelt erfasst (ausgeblendet)'), tone: 'warning' },
              { label: tx('Privat ohne Zustimmung'), tone: 'destructive' },
            ]}
            onMarkerClick={m => openById(m.id.split(':')[1])}
          />
        }
      />
      {crud.surfaces}
    </div>
  );
}
