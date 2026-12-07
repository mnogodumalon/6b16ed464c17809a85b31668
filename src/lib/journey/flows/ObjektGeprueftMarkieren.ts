/**
 * useObjektGeprueftMarkierenFlow — the plumbing of the flow « Objekt als geprüft markieren », generated from the plan.
 *
 * Changes `denkmalobjekte`: the record to change is picked (`flow.pick('denkmalobjekte')`), the form is prefilled with its values; asks `eigentuemer_zustimmung`; sets `zuletzt_geprueft` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 3)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useObjektGeprueftMarkierenFlow({
 *     steps: { denkmalobjekte: 1, eigentuemer_zustimmung: 2 },
 *     items: { denkmalobjekte: r => ({ id: r.id, title: fieldText(r, 'objektname') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     // the record this flow changes: <EntitySelectStep {...flow.picks.denkmalobjekte.select} {...flow.pick('denkmalobjekte')} />
 *     <Bound form={flow.forms.denkmalobjekte} name="eigentuemer_zustimmung" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} undo={flow.undo} />}
 *   </IntentWizardShell>
 */
import { useEffect, useRef, useState } from 'react';
import { readJourneyExtra, writeJourneyExtra } from '@/lib/journey/draft';
import { DOOR_PARENTS, nounOne } from '@/config/plan';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type PlanContext,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { readOnly } from '@/lib/journey/port';
import { requestWizardStep } from '@/lib/journey/useStepForm';
import { reportReadFailure } from '@/lib/journey/readFailures';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type ObjektGeprueftMarkierenFieldKey = 'denkmalobjekte' | 'eigentuemer_zustimmung';

export interface ObjektGeprueftMarkierenForms {
  denkmalobjekte: StepForm<'denkmalobjekte'>;
}

// Alias so the option generics stay readable.
type Key = ObjektGeprueftMarkierenFieldKey;

export interface ObjektGeprueftMarkierenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    denkmalobjekte?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    denkmalobjekte?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

const DEFAULT_STEPS: Record<string, number> = {"denkmalobjekte": 1, "eigentuemer_zustimmung": 2};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const OBJEKTGEPRUEFTMARKIEREN_REVIEW_STEP = 3;
// a label of the plan in the page's language
function labelIn(m: Record<string, string>): string {
  const l = (typeof document !== 'undefined' ? document.documentElement.lang : '') || 'de';
  return m[l.slice(0, 2)] ?? m.de ?? Object.values(m)[0] ?? '';
}
// the counter-action (plan: undo) — what puts the changed record back
const UNDO_SETS: Record<string, unknown> = {"eigentuemer_zustimmung": false};

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
// local calendar day — the ISO-string of a Date is UTC and flips the date in the evening (J-7)
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}
// The picked record as `?record=<id>` in the address — a reload or a shared
// address opens the flow on the same record (J-8). replaceState: no navigation.
function mirrorRecordParam(id: string | null): void {
  try {
    const [base, query = ''] = window.location.hash.split('?');
    const q = new URLSearchParams(query);
    if (id) q.set('record', id); else q.delete('record');
    const qs = q.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${base}${qs ? `?${qs}` : ''}`);
  } catch {
    /* ignore */
  }
}

export function useObjektGeprueftMarkierenFlow(options: ObjektGeprueftMarkierenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const [denkmalobjekteTargetId, setDenkmalobjekteTargetId] = useState<string | null>(null);
  const denkmalobjekte = useStepForm('denkmalobjekte', {
    fields: ["eigentuemer_zustimmung"],
    steps: only(steps, ["eigentuemer_zustimmung"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["eigentuemer_zustimmung"]),
    messages: only(options.messages as Record<string, string> | undefined, ["eigentuemer_zustimmung"]),
  });
  const forms: ObjektGeprueftMarkierenForms = { denkmalobjekte };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [denkmalobjekte];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    denkmalobjekte: useRecordSearch(servicePort, 'denkmalobjekte', withPickPolicy('denkmalobjekte', {
      searchFields: ["objektname", "gemeinde"] as never,
      where: options.where?.denkmalobjekte,
      toItem: options.items?.denkmalobjekte as never,
      includeTaken: true,
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:objekt-geprueft-markieren:read:${entity}`);
  const picks = {
    denkmalobjekte: { ...searches.denkmalobjekte, select: { ...searches.denkmalobjekte.select, create: false as boolean, hint: hintFor('denkmalobjekte', 'denkmalobjekte', null as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'denkmalobjekte', entity: 'denkmalobjekte', form: denkmalobjekte, label: nounOne('denkmalobjekte', entityLabel('denkmalobjekte')), primary: true,
      updates: () => denkmalobjekteTargetId ?? undefined,
      // the review names the record this step changes; "Ändern" leads back to its pick
      target: () => denkmalobjekteTargetId
        ? { key: 'target:denkmalobjekte', label: nounOne('denkmalobjekte', entityLabel('denkmalobjekte')), value: picks.denkmalobjekte.labelOf(denkmalobjekteTargetId) ?? denkmalobjekteTargetId, step: steps.denkmalobjekte }
        : undefined,
      values: (): FormValues => ({
        zuletzt_geprueft: policyFixedValue('denkmalobjekte', 'zuletzt_geprueft') ?? nowIso(),
      }),
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'objekt-geprueft-markieren', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
    // EF-51: a created or changed parent record keeps its pair of doors in step (made, closed, reopened)
    for (const [k, rec] of Object.entries(r.records)) {
      const ent = plan.find(s => s.key === k)?.entity;
      if (ent && Object.values(DOOR_PARENTS).some(d => d.entity === ent)) void syncDoorsAfterWrite(ent, rec.id, rec.fields);
    }
  } });

  // A typed field the plan prefills from the picked record (`user:from_pick`),
  // still the person's to change: filled once, only while empty (PV-12)
  const prefillFrom = (pickKey: string, rec: JourneyRecord) => {
    void pickKey; void rec;
  };

  // Opened with `?<field>=<value>` for a field this flow asks — a dashboard
  // link that pre-picks the event, a form that hands the question on (J-2):
  // a typed field takes the value while it is empty (a draft wins), a pick
  // loads the record, takes it into the pick and selects it WITH its name.
  // `initial` with a bare record id gets its name the same way.
  const [linkedParams] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  useEffect(() => {
    let on = true;
    const coerce = (form: StepForm, key: string, raw: string): unknown => {
      const kind = form.rules[key]?.kind;
      if (kind === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
      if (kind === 'bool') return raw === 'true' || raw === '1' || raw === 'ja';
      return raw;
    };
    { const v = linkedParams.get('eigentuemer_zustimmung'); if (v !== null && isEmptyValue(denkmalobjekte.get('eigentuemer_zustimmung'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('eigentuemer_zustimmung', coerce(denkmalobjekte, 'eigentuemer_zustimmung', v)); }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** The record(s) this flow CHANGES: picked through {...flow.picks.<entity>.select} {...flow.pick('<entity>')};
   *  picking prefills the form with the record's current values, and the plan step updates that record. */
  const targets = {
    denkmalobjekte: {
      selectedId: denkmalobjekteTargetId,
      onSelect: (id: string) => {
        setDenkmalobjekteTargetId(id);
        const rec = picks.denkmalobjekte.recordOf(id);
        if (rec) denkmalobjekte.reset({ eigentuemer_zustimmung: rec.fields["eigentuemer_zustimmung"] === true, });
        // survives a reload: in the draft's side data, and as `?record=` in the address (J-8)
        writeJourneyExtra('objekt-geprueft-markieren', 'target:denkmalobjekte', id);
        mirrorRecordParam(id);
      },
      get record(): JourneyRecord | undefined { return denkmalobjekteTargetId ? picks.denkmalobjekte.recordOf(denkmalobjekteTargetId) : undefined; },
    },
  };
  // Opened for one record — `#/intents/objekt-geprueft-markieren?record=<id>`, the dashboard's
  // flowActionFor(): that record is the one to change. Loaded, taken into the
  // pick and selected — when this flow may change it at all (the pick's rule).
  // After a reload the pick comes back the same way: from the address, else
  // from the draft's side data (J-8).
  const [linkedId] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('record')
    ?? readJourneyExtra<string>('objekt-geprueft-markieren', 'target:denkmalobjekte'));
  useEffect(() => {
    if (!linkedId) return;
    let on = true;
    void servicePort.get('denkmalobjekte', linkedId).then(rec => {
      if (!on || !rec) return;
      reportReadFailure('objekt-geprueft-markieren:linked', null);
      picks.denkmalobjekte.adopt(rec);
      targets.denkmalobjekte.onSelect(rec.id);
      // the link named the record — start after the steps that pick it, without the start screen
      const after = Math.max(...Object.keys(targets).map(k => steps[k] ?? 1)) + 1;
      if (new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('record') === linkedId) requestWizardStep(after);
    }).catch(() => { if (on) reportReadFailure('objekt-geprueft-markieren:linked', 'denkmalobjekte'); });
    return () => { on = false; reportReadFailure('objekt-geprueft-markieren:linked', null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, [linkedId]);
  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: ObjektGeprueftMarkierenFieldKey) => {
    if (field in targets) {
      const t = targets[field as keyof typeof targets];
      return { selectedId: t.selectedId, onSelect: t.onSelect };
    }
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined; recordOf?(id: string): JourneyRecord | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => {
        (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id));
        const rec = search?.recordOf?.(id);
        if (rec) prefillFrom(field, rec);
      },
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: ObjektGeprueftMarkierenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)))    && Object.entries(targets).every(([k, t]) => steps[k] !== n || !!t.selectedId);
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); setDenkmalobjekteTargetId(null); writeJourneyExtra('objekt-geprueft-markieren', 'target:denkmalobjekte', null); mirrorRecordParam(null); };

  /** The counter-action of the changed record — `undo={flow.undo}` on <SuccessStep> (PV-15). */
  const flowUndo = denkmalobjekteTargetId
    ? { label: labelIn({"de": "Zustimmung zur\u00fccknehmen", "en": "Withdraw consent"}), run: async () => {
        const id = denkmalobjekteTargetId;
        await servicePort.update('denkmalobjekte', id, UNDO_SETS);
        // the way back is a write like any other: the record's doors follow (a reopened record
        // takes submissions again, EF-58) and the overview re-reads
        if (Object.values(DOOR_PARENTS).some(d => d.entity === 'denkmalobjekte')) await syncDoorsAfterWrite('denkmalobjekte', id, UNDO_SETS);
        window.dispatchEvent(new CustomEvent('assistant:data-changed'));
      } }
    : undefined;
  return {
    slug: 'objekt-geprueft-markieren' as const,
    draftKey: 'objekt-geprueft-markieren' as const,    undo: flowUndo,    entity: 'denkmalobjekte' as const,
    form: denkmalobjekte,
    forms, formList, picks, submit, steps, targets,    reviewStep: OBJEKTGEPRUEFTMARKIEREN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type ObjektGeprueftMarkierenFlow = ReturnType<typeof useObjektGeprueftMarkierenFlow>;
