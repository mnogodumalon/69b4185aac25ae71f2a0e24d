import type { Personen } from './app';

export type EnrichedPersonen = Personen & {
  zugeordnete_kategorienName: string;
};
