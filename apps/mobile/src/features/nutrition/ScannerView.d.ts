import type { ReactElement } from 'react';

export interface ScannerViewProps {
  /** Called with a scanned or manually entered barcode value. */
  onBarcodeDetected: (barcode: string) => void;
  /** Pauses camera scanning while a lookup, result card, or logging sheet is active. */
  paused?: boolean;
  /** Displays loading state on manual lookup submission. */
  lookupLoading?: boolean;
  /** Navigates to text food search. */
  onSearchByName: () => void;
  /** Navigates to custom food creation. */
  onCreateCustomFood: () => void;
}

export declare function ScannerView(props: ScannerViewProps): ReactElement;
