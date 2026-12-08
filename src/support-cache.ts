import { analyzeSupport } from '@evangwt/xmermaid';

// The workspace calls analyzeSupport on the same diagram sources several times
// per update (list signature, list items, capability recovery), and the scan is
// a full-source regex pass. Results are a pure function of the source, so each
// mounted workspace memoizes them in a bounded cache: the least recently used
// entry is evicted first, mirroring how the reading view bounds its render
// cache.
//
// An entry holds its whole source as the key, so a count alone would let a few
// huge diagrams pin megabytes of text after their document is gone. The text
// budget caps the retained key length (UTF-16 code units) as well.
export const SUPPORT_CACHE_LIMIT = 600;
export const SUPPORT_CACHE_TEXT_BUDGET = 1_000_000;

export type SupportCapability = ReturnType<typeof analyzeSupport>;

export class SupportAnalyzer {
  private readonly entries = new Map<string, SupportCapability>();
  private textLength = 0;

  constructor(
    private readonly limit: number = SUPPORT_CACHE_LIMIT,
    private readonly scan: (source: string) => SupportCapability = analyzeSupport,
    private readonly textBudget: number = SUPPORT_CACHE_TEXT_BUDGET,
  ) {}

  analyze(source: string): SupportCapability {
    const cached = this.entries.get(source);
    if (cached) {
      // Re-insert so the LRU order reflects use, not first insertion.
      this.entries.delete(source);
      this.entries.set(source, cached);
      return cached;
    }
    const capability = this.scan(source);
    // A source longer than the whole budget would be evicted the moment it
    // arrived: scan it every time and keep nothing.
    if (source.length <= this.textBudget) {
      this.entries.set(source, capability);
      this.textLength += source.length;
      while (this.entries.size > this.limit || this.textLength > this.textBudget) {
        const oldest = this.entries.keys().next().value;
        if (oldest === undefined) break;
        this.entries.delete(oldest);
        this.textLength -= oldest.length;
      }
    }
    return capability;
  }

  get size(): number {
    return this.entries.size;
  }

  get retainedTextLength(): number {
    return this.textLength;
  }

  clear(): void {
    this.entries.clear();
    this.textLength = 0;
  }
}
