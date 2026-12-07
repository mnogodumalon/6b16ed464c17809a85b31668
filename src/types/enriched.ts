import type { Denkmalobjekte } from './app';

export type EnrichedDenkmalobjekte = Denkmalobjekte & {
  hauptobjektName: string;
  baumeisterName: string;
};
