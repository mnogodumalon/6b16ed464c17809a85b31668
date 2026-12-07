/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'baumeisterUndArchitekten'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.baumeisterUndArchitekten.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.baumeisterUndArchitekten.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.baumeisterUndArchitekten.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.baumeisterUndArchitekten              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   baumeister_und_architekten: vorname, nachname, beruf, lebensdaten, bemerkung  ·  ← denkmalobjekte (list + contextual + + choose existing)
 *   denkmalobjekte: hauptobjekt, objektname, art, stilepoche, gemeinde, standort, position, foto, …  ·  → denkmalobjekte · → baumeister_und_architekten
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { BaumeisterUndArchitekten, Denkmalobjekte } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordIds } from '@/services/livingAppsService';
import { enrichDenkmalobjekte } from '@/lib/enrich';
import type { EnrichedDenkmalobjekte } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { BaumeisterUndArchitektenDialog, type BaumeisterUndArchitektenDialogDefaults } from '@/components/dialogs/BaumeisterUndArchitektenDialog';
import { BaumeisterUndArchitektenDetails } from '@/components/details/BaumeisterUndArchitektenDetails';
import { DenkmalobjekteDialog, type DenkmalobjekteDialogDefaults } from '@/components/dialogs/DenkmalobjekteDialog';
import { DenkmalobjekteDetails } from '@/components/details/DenkmalobjekteDetails';
import { PickExistingDialog } from '@/components/PickExistingDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'baumeisterUndArchitekten'; record: BaumeisterUndArchitekten }
  | { type: 'denkmalobjekte'; record: EnrichedDenkmalobjekte };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  baumeisterUndArchitekten: EntityCrudApi<BaumeisterUndArchitekten, BaumeisterUndArchitektenDialogDefaults>;
  denkmalobjekte: EntityCrudApi<Denkmalobjekte, DenkmalobjekteDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { baumeisterUndArchitekten: BaumeisterUndArchitekten[]; denkmalobjekte: EnrichedDenkmalobjekte[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [baumeisterUndArchitektenDialog, setBaumeisterUndArchitektenDialog] = useState<{ defaults?: BaumeisterUndArchitektenDialogDefaults; editing?: BaumeisterUndArchitekten } | null>(null);
  const [denkmalobjekteDialog, setDenkmalobjekteDialog] = useState<{ defaults?: DenkmalobjekteDialogDefaults; editing?: Denkmalobjekte } | null>(null);
  // „Vorhandene wählen" für den Listenfeld-Rückbezug denkmalobjekte.baumeister → baumeister_und_architekten: hält die Hub-record_id.
  const [pickBaumeisterUndArchitektenDenkmalobjekte, setPickBaumeisterUndArchitektenDenkmalobjekte] = useState<string | null>(null);
  const enrichedDenkmalobjekte = useMemo(() => enrichDenkmalobjekte(data.denkmalobjekte, { denkmalobjekteMap: data.denkmalobjekteMap, baumeisterUndArchitektenMap: data.baumeisterUndArchitektenMap }), [data.denkmalobjekte, data.denkmalobjekteMap, data.baumeisterUndArchitektenMap]);

  function detailBaumeisterUndArchitekten(record: BaumeisterUndArchitekten, push = false) {
    const item: OverlayItem = { type: 'baumeisterUndArchitekten', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitBaumeisterUndArchitekten(fields: BaumeisterUndArchitekten['fields']) {
    const editing = baumeisterUndArchitektenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setBaumeisterUndArchitekten(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateBaumeisterUndArchitektenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('baumeister_und_architekten')} — ${t('crud_updated')}`, async () => {
        data.setBaumeisterUndArchitekten(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateBaumeisterUndArchitektenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('baumeister_und_architekten', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createBaumeisterUndArchitektenEntry(fields);
      undoToast(`${appLabel('baumeister_und_architekten')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('baumeister_und_architekten', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  // Link an EXISTING Denkmalobjekte to the BaumeisterUndArchitekten hub: append the hub URL to the
  // source's list field. Optimistic setter first, PATCH, undoToast counter-write.
  async function linkBaumeisterUndArchitektenDenkmalobjekte(sourceId: string) {
    const hub = pickBaumeisterUndArchitektenDenkmalobjekte;
    const src = data.denkmalobjekte.find(r => r.record_id === sourceId);
    if (!hub || !src) return;
    const ids = extractRecordIds(src.fields.baumeister);
    if (ids.includes(hub)) return;
    const next = [...ids, hub].map(id => createRecordUrl(APP_IDS.BAUMEISTER_UND_ARCHITEKTEN, id));
    data.setDenkmalobjekte(list => list.map(r => (r.record_id === sourceId ? { ...r, fields: { ...r.fields, baumeister: next } } : r)));
    try {
      await LivingAppsService.updateDenkmalobjekteEntry(sourceId, { baumeister: next });
    } catch (err) {
      data.fetchAll();
      throw err;
    }
    undoToast(`${appLabel('denkmalobjekte')} — ${t('pick_linked')}`, async () => {
      data.setDenkmalobjekte(list => list.map(r => (r.record_id === sourceId ? src : r)));
      try { await LivingAppsService.updateDenkmalobjekteEntry(sourceId, { baumeister: src.fields.baumeister }); } catch { data.fetchAll(); }
    });
  }

  function detailDenkmalobjekte(record: Denkmalobjekte, push = false) {
    const rec = enrichedDenkmalobjekte.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'denkmalobjekte', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitDenkmalobjekte(fields: Denkmalobjekte['fields']) {
    const editing = denkmalobjekteDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setDenkmalobjekte(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateDenkmalobjekteEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('denkmalobjekte')} — ${t('crud_updated')}`, async () => {
        data.setDenkmalobjekte(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateDenkmalobjekteEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('denkmalobjekte', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createDenkmalobjekteEntry(fields);
      undoToast(`${appLabel('denkmalobjekte')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('denkmalobjekte', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <BaumeisterUndArchitektenDialog
        open={baumeisterUndArchitektenDialog !== null}
        onClose={() => setBaumeisterUndArchitektenDialog(null)}
        onSubmit={submitBaumeisterUndArchitekten}
        defaultValues={baumeisterUndArchitektenDialog?.defaults}
        recordId={baumeisterUndArchitektenDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['BaumeisterUndArchitekten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['BaumeisterUndArchitekten']}
      />
      <DenkmalobjekteDialog
        open={denkmalobjekteDialog !== null}
        onClose={() => setDenkmalobjekteDialog(null)}
        onSubmit={submitDenkmalobjekte}
        defaultValues={denkmalobjekteDialog?.defaults}
        recordId={denkmalobjekteDialog?.editing?.record_id}
        denkmalobjekteList={data.denkmalobjekte}
        baumeisterUndArchitektenList={data.baumeisterUndArchitekten}
        enablePhotoScan={AI_PHOTO_SCAN['Denkmalobjekte']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Denkmalobjekte']}
      />
      <PickExistingDialog
        open={pickBaumeisterUndArchitektenDenkmalobjekte !== null}
        onClose={() => setPickBaumeisterUndArchitektenDenkmalobjekte(null)}
        title={t('pick_title', { title: appLabel('denkmalobjekte') })}
        items={data.denkmalobjekte
          .filter(r => !extractRecordIds(r.fields.baumeister).includes(pickBaumeisterUndArchitektenDenkmalobjekte ?? ''))
          .map(r => ({ id: r.record_id, label: String(displayNameOf('denkmalobjekte', r.fields as Record<string, unknown>) || appLabel('denkmalobjekte')), hint: displayPart(r.fields.zuletzt_geprueft) ? String(displayPart(r.fields.zuletzt_geprueft)) : undefined }))}
        onPick={linkBaumeisterUndArchitektenDenkmalobjekte}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'baumeisterUndArchitekten') {
            return (
              <>
                <RecordHeader title={displayNameOf('baumeister_und_architekten', top.record.fields as Record<string, unknown>) || appLabel('baumeister_und_architekten')} subtitle={undefined} />
                <BaumeisterUndArchitektenDetails
                  record={top.record}
                  denkmalobjekteList={data.denkmalobjekte}
                  onOpenDenkmalobjekte={(r) => detailDenkmalobjekte(r, true)}
                  onAddDenkmalobjekte={perms.canWrite('denkmalobjekte') ? () => setDenkmalobjekteDialog({ defaults: { baumeister: [createRecordUrl(APP_IDS.BAUMEISTER_UND_ARCHITEKTEN, top.record.record_id)] } }) : undefined}
                  onPickDenkmalobjekte={perms.canWrite('denkmalobjekte') ? () => setPickBaumeisterUndArchitektenDenkmalobjekte(top.record.record_id) : undefined}
                />
              </>
            );
          }
          if (top.type === 'denkmalobjekte') {
            return (
              <>
                <RecordHeader title={displayNameOf('denkmalobjekte', top.record.fields as Record<string, unknown>) || appLabel('denkmalobjekte')} subtitle={top.record.fields.zuletzt_geprueft ? formatDate(top.record.fields.zuletzt_geprueft) : undefined} />
                <DenkmalobjekteDetails
                  record={top.record}
                  denkmalobjekteList={data.denkmalobjekte}
                  onOpenDenkmalobjekte={(r) => detailDenkmalobjekte(r, true)}
                  baumeisterUndArchitektenList={data.baumeisterUndArchitekten}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'baumeisterUndArchitekten') return perms.canWrite('baumeister_und_architekten');
          if (top.type === 'denkmalobjekte') return perms.canWrite('denkmalobjekte');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'baumeisterUndArchitekten') setBaumeisterUndArchitektenDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'denkmalobjekte') setDenkmalobjekteDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    baumeisterUndArchitekten: {
      openCreate: (defaults?: BaumeisterUndArchitektenDialogDefaults) => (perms.canWrite('baumeister_und_architekten') ? setBaumeisterUndArchitektenDialog({ defaults }) : refuse()),
      openEdit: (record: BaumeisterUndArchitekten) => (perms.canWrite('baumeister_und_architekten') ? setBaumeisterUndArchitektenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: BaumeisterUndArchitekten) => detailBaumeisterUndArchitekten(record, false),
      canWrite: perms.canWrite('baumeister_und_architekten'),
    },
    denkmalobjekte: {
      openCreate: (defaults?: DenkmalobjekteDialogDefaults) => (perms.canWrite('denkmalobjekte') ? setDenkmalobjekteDialog({ defaults }) : refuse()),
      openEdit: (record: Denkmalobjekte) => (perms.canWrite('denkmalobjekte') ? setDenkmalobjekteDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Denkmalobjekte) => detailDenkmalobjekte(record, false),
      canWrite: perms.canWrite('denkmalobjekte'),
    },
    enriched: { baumeisterUndArchitekten: data.baumeisterUndArchitekten, denkmalobjekte: enrichedDenkmalobjekte },
  };
}
