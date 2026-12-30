/** What takeSync.ts measures. Type-only, so the e2e spec can import it without browser code. */
export interface Heard {
  /** When each click sounded, in seconds since capture began. */
  stems: number[];
  take: number[];
  /** How late the Take sounds against the Stems, in ms. NaN if either is silent. */
  lagMs: number;
}
