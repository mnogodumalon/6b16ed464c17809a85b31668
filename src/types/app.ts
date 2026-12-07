import { lookupLabel } from '@/i18n';

// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
/** A raw record URL (applookup reference). NEVER render this directly
 *  in JSX — it is a URL, not a display value. Show the enriched `*Name`
 *  field or resolve it via the entity map instead. Assignable to/from
 *  string everywhere; the `& {}` keeps the alias NAME visible in tsc
 *  error messages (a plain primitive alias gets normalized away). */
export type RecordUrl = string & {};
export type GeoLocation = { lat: number; long: number; info?: string };
/** A geo value as the REST API takes it on WRITE: `info` is required there
 *  (400 illegal_field_value "must contain the key 'info'" without it). A point
 *  nobody named — the device's position, a map click — is named by its
 *  coordinates. Every write path calls this (service, public client); anything
 *  that is not a point passes through untouched. */
export function geoForWire(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const g = v as { lat?: unknown; long?: unknown; info?: unknown };
  if (typeof g.lat !== 'number' || typeof g.long !== 'number') return v;
  if (typeof g.info === 'string' && g.info.trim()) return v;
  return { ...g, info: `${g.lat.toFixed(5)}, ${g.long.toFixed(5)}` };
}

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface BaumeisterUndArchitekten {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    vorname?: string;
    nachname?: string;
    beruf?: LookupValue;
    lebensdaten?: string;
    bemerkung?: string;
  };
}

export interface Denkmalobjekte {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    hauptobjekt?: RecordUrl; // applookup -> URL zu 'Denkmalobjekte' Record
    objektname?: string;
    art?: LookupValue;
    stilepoche?: string;
    gemeinde?: string;
    standort?: string;
    position?: GeoLocation; // { lat, long, info }
    foto?: string;
    baumeister?: RecordUrl[];
    wikipedia_link?: string;
    zuletzt_geprueft?: string; // Format: YYYY-MM-DD oder ISO String
    eigentum?: LookupValue;
    eigentuemer_zustimmung?: boolean;
  };
}

export const APP_IDS = {
  BAUMEISTER_UND_ARCHITEKTEN: '6b16ed0bd3f7ea5e25c464be',
  DENKMALOBJEKTE: '6b16ed21fb251afba222584e',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'baumeister_und_architekten': {
    beruf: [{ key: "baumeister", get label() { return lookupLabel('baumeister_und_architekten', 'beruf', "baumeister") ?? "Baumeister"; } }, { key: "architekt", get label() { return lookupLabel('baumeister_und_architekten', 'beruf', "architekt") ?? "Architekt"; } }, { key: "beides", get label() { return lookupLabel('baumeister_und_architekten', 'beruf', "beides") ?? "Baumeister und Architekt"; } }],
  },
  'denkmalobjekte': {
    art: [{ key: "baudenkmal", get label() { return lookupLabel('denkmalobjekte', 'art', "baudenkmal") ?? "Baudenkmal"; } }, { key: "wegkreuz", get label() { return lookupLabel('denkmalobjekte', 'art', "wegkreuz") ?? "Wegkreuz"; } }, { key: "grenzstein", get label() { return lookupLabel('denkmalobjekte', 'art', "grenzstein") ?? "Grenzstein"; } }],
    eigentum: [{ key: "oeffentlich", get label() { return lookupLabel('denkmalobjekte', 'eigentum', "oeffentlich") ?? "Öffentlich"; } }, { key: "privat", get label() { return lookupLabel('denkmalobjekte', 'eigentum', "privat") ?? "Privat"; } }],
  },
};

// Optimistic LookupValue writes: never re-type a label — resolve the schema
// option instead (its label is a locale-aware getter; falls back to the key).
// WRONG: status: { key: 'offen', label: 'Offen' }   (frozen in one language)
// RIGHT: status: lookupOption('<appKey>', 'status', 'offen')
export function lookupOption(app: string, field: string, key: string): LookupValue {
  return LOOKUP_OPTIONS[app]?.[field]?.find(o => o.key === key) ?? { key, label: key };
}

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'baumeister_und_architekten': {
    'vorname': 'string/text',
    'nachname': 'string/text',
    'beruf': 'lookup/radio',
    'lebensdaten': 'string/text',
    'bemerkung': 'string/textarea',
  },
  'denkmalobjekte': {
    'hauptobjekt': 'applookup/select',
    'objektname': 'string/text',
    'art': 'lookup/radio',
    'stilepoche': 'lookup/choice',
    'gemeinde': 'string/text',
    'standort': 'string/text',
    'position': 'geo',
    'foto': 'file',
    'baumeister': 'multipleapplookup/select',
    'wikipedia_link': 'string/url',
    'zuletzt_geprueft': 'date/datetimeminute',
    'eigentum': 'lookup/radio',
    'eigentuemer_zustimmung': 'bool',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateBaumeisterUndArchitekten = StripLookup<BaumeisterUndArchitekten['fields']>;
export type CreateDenkmalobjekte = StripLookup<Denkmalobjekte['fields']>;