/**
 * pages — the plan's DESIGNED public pages as data: ONE spec per page (`orchestrator/pagespec.py`), generated
 * from plan + structure. Its parts are in the plural (sources with their role, creates, selections,
 * counters, previews, extras); `src/config/entries.ts` and `src/config/lists.ts` are VIEWS of it.
 */
import type { PageSpec } from '@/lib/journey/pageSpec';

/** slug → the page's spec. Empty when the plan has no designed page shape. */
export const PAGES: Record<string, PageSpec> = {
  "denkmalkarte": {
    "slug": "denkmalkarte",
    "shape": "list",
    "frame": {
      "link": null
    },
    "sources": [
      {
        "role": "directory",
        "entity": "denkmalobjekte",
        "columns": [
          "objektname",
          "art",
          "stilepoche",
          "gemeinde",
          "standort",
          "position",
          "wikipedia_link"
        ],
        "title": "objektname",
        "filterable": [
          "art",
          "stilepoche"
        ],
        "searchable": [
          "objektname",
          "gemeinde",
          "standort",
          "wikipedia_link"
        ],
        "geo": "position"
      }
    ],
    "creates": [],
    "selections": [],
    "counters": [],
    "previews": [],
    "extras": [],
    "reads": {}
  }
};
