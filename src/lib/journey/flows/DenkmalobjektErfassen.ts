/**
 * useDenkmalobjektErfassenFlow — the plumbing of the flow « Denkmalobjekt erfassen », generated from the plan.
 *
 * Writes `denkmalobjekte`: asks `objektname`, `art`, `stilepoche`, `gemeinde`, `standort`, `position`, `foto`, `baumeister`, `wikipedia_link`, `eigentum`, `eigentuemer_zustimmung`, `hauptobjekt`; sets `zuletzt_geprueft` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 4)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useDenkmalobjektErfassenFlow({
 *     steps: { baumeister: 1, hauptobjekt: 2, objektname: 3, art: 3, stilepoche: 3, gemeinde: 3, standort: 3, position: 3, foto: 3, wikipedia_link: 3, eigentum: 3, eigentuemer_zustimmung: 3 },
 *     items: { baumeister: r => ({ id: r.id, title: fieldText(r, 'vorname') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     <EntitySelectStep {...flow.picks.baumeister.select} {...flow.pickMany('baumeister')} />
 *     <EntitySelectStep {...flow.picks.hauptobjekt.select} {...flow.pick('hauptobjekt')} />
 *     <Bound form={flow.forms.denkmalobjekte} name="objektname" />
 *     <Bound form={flow.forms.denkmalobjekte} name="art" />
 *     <Bound form={flow.forms.denkmalobjekte} name="stilepoche" />
 *     <Bound form={flow.forms.denkmalobjekte} name="gemeinde" />
 *     <Bound form={flow.forms.denkmalobjekte} name="standort" />
 *     <Bound form={flow.forms.denkmalobjekte} name="position" />
 *     <Bound form={flow.forms.denkmalobjekte} name="foto" />
 *     <Bound form={flow.forms.denkmalobjekte} name="wikipedia_link" />
 *     <Bound form={flow.forms.denkmalobjekte} name="eigentum" />
 *     <Bound form={flow.forms.denkmalobjekte} name="eigentuemer_zustimmung" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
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
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';

export type DenkmalobjektErfassenFieldKey = 'art' | 'baumeister' | 'eigentuemer_zustimmung' | 'eigentum' | 'foto' | 'gemeinde' | 'hauptobjekt' | 'objektname' | 'position' | 'standort' | 'stilepoche' | 'wikipedia_link';

export interface DenkmalobjektErfassenForms {
  denkmalobjekte: StepForm<'denkmalobjekte'>;
}

// Alias so the option generics stay readable.
type Key = DenkmalobjektErfassenFieldKey;

export interface DenkmalobjektErfassenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    baumeister?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
    hauptobjekt?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
  /** A page-side narrowing per pick, on top of the plan's filter (J-3): the
   *  questions of the picked event, the open ones — `r => fieldRef(r, 'veranstaltung') === eventId`. */
  where?: {
    baumeister?: (record: JourneyRecord) => boolean;
    hauptobjekt?: (record: JourneyRecord) => boolean;
  };
  /** The plan's checks BEFORE the write (custom-block spec, step 2: they had no way into the send — the page may
   *  not call useJourneySubmit next to its hook): fresh reads, the sentence that refuses, or null. */
  check?: (ctx: PlanContext) => Promise<string | null | undefined> | string | null | undefined;
}

const DEFAULT_STEPS: Record<string, number> = {"art": 3, "baumeister": 1, "eigentuemer_zustimmung": 3, "eigentum": 3, "foto": 3, "gemeinde": 3, "hauptobjekt": 2, "objektname": 3, "position": 3, "standort": 3, "stilepoche": 3, "wikipedia_link": 3};
/** The door a page of this flow reads through — one stable object, no write on it. */
const flowReadPort = readOnly(servicePort);

export const DENKMALOBJEKTERFASSEN_REVIEW_STEP = 4;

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

export function useDenkmalobjektErfassenFlow(options: DenkmalobjektErfassenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const denkmalobjekte = useStepForm('denkmalobjekte', {
    fields: ["objektname", "art", "stilepoche", "gemeinde", "standort", "position", "foto", "baumeister", "wikipedia_link", "eigentum", "eigentuemer_zustimmung", "hauptobjekt"],
    steps: only(steps, ["objektname", "art", "stilepoche", "gemeinde", "standort", "position", "foto", "baumeister", "wikipedia_link", "eigentum", "eigentuemer_zustimmung", "hauptobjekt"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["objektname", "art", "stilepoche", "gemeinde", "standort", "position", "foto", "baumeister", "wikipedia_link", "eigentum", "eigentuemer_zustimmung", "hauptobjekt"]),
    messages: only(options.messages as Record<string, string> | undefined, ["objektname", "art", "stilepoche", "gemeinde", "standort", "position", "foto", "baumeister", "wikipedia_link", "eigentum", "eigentuemer_zustimmung", "hauptobjekt"]),
  });
  const forms: DenkmalobjektErfassenForms = { denkmalobjekte };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [denkmalobjekte];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    baumeister: useRecordSearch(servicePort, 'baumeister_und_architekten', withPickPolicy('baumeister', {
      searchFields: ["vorname", "nachname", "lebensdaten"] as never,
      where: options.where?.baumeister,
      toItem: options.items?.baumeister as never,
      claim: 'denkmalobjekte.baumeister',
    })),
    hauptobjekt: useRecordSearch(servicePort, 'denkmalobjekte', withPickPolicy('hauptobjekt', {
      searchFields: ["objektname", "gemeinde"] as never,
      filter: "r.v_hauptobjekt is None",
      where: (r: JourneyRecord) => (isEmptyValue(r.fields["hauptobjekt"])) && (options.where?.hauptobjekt?.(r) ?? true),
      toItem: options.items?.hauptobjekt as never,
      claim: 'denkmalobjekte.hauptobjekt',
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:denkmalobjekt-erfassen:read:${entity}`);
  const picks = {
    baumeister: { ...searches.baumeister, select: { ...searches.baumeister.select, create: false as boolean, hint: hintFor('baumeister', 'baumeister_und_architekten', null as PickWhere | null) } },
    hauptobjekt: { ...searches.hauptobjekt, select: { ...searches.hauptobjekt.select, create: false as boolean, hint: hintFor('hauptobjekt', 'denkmalobjekte', {"conditions": [{"field": "hauptobjekt", "op": "empty"}], "mode": "all"} as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'denkmalobjekte', entity: 'denkmalobjekte', form: denkmalobjekte, label: nounOne('denkmalobjekte', entityLabel('denkmalobjekte')), primary: true,
      values: (): FormValues => ({
        zuletzt_geprueft: policyFixedValue('denkmalobjekte', 'zuletzt_geprueft') ?? nowIso(),
      }),

      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "auf jetzt", "id": "pruefdatum-erfassung", "question": "Wie wird der Pr\u00fcfzeitpunkt beim Anlegen gesetzt?"}],
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'denkmalobjekt-erfassen', ...(options.check ? { check: options.check } : {}), onSuccess: (r) => {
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
    { const v = linkedParams.get('objektname'); if (v !== null && isEmptyValue(denkmalobjekte.get('objektname'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('objektname', coerce(denkmalobjekte, 'objektname', v)); }
    { const v = linkedParams.get('art'); if (v !== null && isEmptyValue(denkmalobjekte.get('art'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('art', coerce(denkmalobjekte, 'art', v)); }
    { const v = linkedParams.get('stilepoche'); if (v !== null && isEmptyValue(denkmalobjekte.get('stilepoche'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('stilepoche', coerce(denkmalobjekte, 'stilepoche', v)); }
    { const v = linkedParams.get('gemeinde'); if (v !== null && isEmptyValue(denkmalobjekte.get('gemeinde'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('gemeinde', coerce(denkmalobjekte, 'gemeinde', v)); }
    { const v = linkedParams.get('standort'); if (v !== null && isEmptyValue(denkmalobjekte.get('standort'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('standort', coerce(denkmalobjekte, 'standort', v)); }
    { const v = linkedParams.get('position'); if (v !== null && isEmptyValue(denkmalobjekte.get('position'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('position', coerce(denkmalobjekte, 'position', v)); }
    { const v = linkedParams.get('foto'); if (v !== null && isEmptyValue(denkmalobjekte.get('foto'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('foto', coerce(denkmalobjekte, 'foto', v)); }
    { const v = linkedParams.get('wikipedia_link'); if (v !== null && isEmptyValue(denkmalobjekte.get('wikipedia_link'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('wikipedia_link', coerce(denkmalobjekte, 'wikipedia_link', v)); }
    { const v = linkedParams.get('eigentum'); if (v !== null && isEmptyValue(denkmalobjekte.get('eigentum'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('eigentum', coerce(denkmalobjekte, 'eigentum', v)); }
    { const v = linkedParams.get('eigentuemer_zustimmung'); if (v !== null && isEmptyValue(denkmalobjekte.get('eigentuemer_zustimmung'))) (denkmalobjekte.set as (k: string, v: unknown) => void)('eigentuemer_zustimmung', coerce(denkmalobjekte, 'eigentuemer_zustimmung', v)); }
    {
      const cur = forms.denkmalobjekte.get('baumeister');
      const fromLink = linkedParams.get('baumeister');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.denkmalobjekte.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('baumeister_und_architekten', id).then(rec => {
        if (!on || !rec) return;
        picks.baumeister.adopt(rec);
        const name = picks.baumeister.labelOf(rec.id) ?? rec.id;
        forms.denkmalobjekte.remember(rec.id, name);
        (forms.denkmalobjekte.set as (k: string, v: unknown, l?: string) => void)('baumeister', [rec.id], name);
      }).catch(() => undefined);
    }
    {
      const cur = forms.denkmalobjekte.get('hauptobjekt');
      const fromLink = linkedParams.get('hauptobjekt');
      const unnamed = typeof cur === 'string' && cur !== '' && !forms.denkmalobjekte.labels[cur] ? cur : null;
      const id = fromLink && isEmptyValue(cur) ? fromLink : unnamed;
      if (id) void servicePort.get('denkmalobjekte', id).then(rec => {
        if (!on || !rec) return;
        picks.hauptobjekt.adopt(rec);
        const name = picks.hauptobjekt.labelOf(rec.id) ?? rec.id;
        (forms.denkmalobjekte.set as (k: string, v: unknown, l?: string) => void)('hauptobjekt', rec.id, name);
        prefillFrom('hauptobjekt', rec);
      }).catch(() => undefined);
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, []);

  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: DenkmalobjektErfassenFieldKey) => {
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
  const pickMany = (field: DenkmalobjektErfassenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)));
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); };

  return {
    slug: 'denkmalobjekt-erfassen' as const,
    draftKey: 'denkmalobjekt-erfassen' as const,    entity: 'denkmalobjekte' as const,
    form: denkmalobjekte,
    forms, formList, picks, submit, steps,    reviewStep: DENKMALOBJEKTERFASSEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    // READ ONLY (list, count, get): the hook's submit plan is the one way this flow
    // writes — `flow.port.create` / `.update` do not exist, in the type or at runtime.
    port: flowReadPort,
  };
}

export type DenkmalobjektErfassenFlow = ReturnType<typeof useDenkmalobjektErfassenFlow>;
