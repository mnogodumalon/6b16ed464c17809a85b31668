// Auto-generated. Per-entity form-enhancements config for "Denkmalobjekte".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["objektname", {"row": ["art", "stilepoche"], "cols": "1fr 1fr"}, {"row": ["gemeinde", "standort"], "cols": "1fr 2fr"}, "eigentum", "baumeister", "hauptobjekt", "zuletzt_geprueft", "wikipedia_link", "eigentuemer_zustimmung"],
  defaults: {
    'zuletzt_geprueft': { kind: 'today', withTime: true },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
