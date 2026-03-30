// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export interface Kategorien {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    kategorie_name?: string;
    kategorie_beschreibung?: string;
  };
}

export interface Personen {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    vorname?: string;
    nachname?: string;
    email?: string;
    telefon?: string;
    webseite?: string;
    strasse?: string;
    hausnummer?: string;
    postleitzahl?: string;
    stadt?: string;
    aktiv?: boolean;
    alter?: number;
    geburtsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    termin?: string; // Format: YYYY-MM-DD oder ISO String
    notizen?: string;
    dokument?: string;
    standort?: GeoLocation; // { lat, long, info }
    zugeordnete_kategorien?: string;
  };
}

export const APP_IDS = {
  KATEGORIEN: '69b4183fe070b28ce081a24e',
  PERSONEN: '69b4184b55f007664c32588d',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'kategorien': {
    'kategorie_name': 'string/text',
    'kategorie_beschreibung': 'string/textarea',
  },
  'personen': {
    'vorname': 'string/text',
    'nachname': 'string/text',
    'email': 'string/email',
    'telefon': 'string/tel',
    'webseite': 'string/url',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'postleitzahl': 'string/text',
    'stadt': 'string/text',
    'aktiv': 'bool',
    'alter': 'number',
    'geburtsdatum': 'date/date',
    'termin': 'date/datetimeminute',
    'notizen': 'string/textarea',
    'dokument': 'file',
    'standort': 'geo',
    'zugeordnete_kategorien': 'multipleapplookup/select',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateKategorien = StripLookup<Kategorien['fields']>;
export type CreatePersonen = StripLookup<Personen['fields']>;