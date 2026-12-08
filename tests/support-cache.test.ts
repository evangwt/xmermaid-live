import { describe, expect, it, vi } from 'vitest';
import { analyzeSupport } from '@evangwt/xmermaid';
import { SUPPORT_CACHE_LIMIT, SUPPORT_CACHE_TEXT_BUDGET, SupportAnalyzer } from '../src/support-cache';

function countingScan(results: Record<string, Partial<ReturnType<typeof analyzeSupport>>>) {
  let calls = 0;
  const scan = vi.fn((source: string): ReturnType<typeof analyzeSupport> => {
    calls += 1;
    return {
      diagramType: 'flowchart',
      status: 'supported',
      message: '',
      unsupportedFeatures: [],
      ...results[source],
    };
  });
  return { scan, calls: () => calls };
}

describe('SupportAnalyzer', () => {
  it('scans each distinct source once and returns the memoized capability after that', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan);

    const first = analyzer.analyze('flowchart LR\nA-->B');
    const second = analyzer.analyze('flowchart LR\nA-->B');
    const third = analyzer.analyze('flowchart LR\nA-->B');

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(calls()).toBe(1);
    expect(analyzer.size).toBe(1);
  });

  it('caches by exact source text, not by diagram shape', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan);

    analyzer.analyze('flowchart LR\nA-->B');
    analyzer.analyze('flowchart LR\nB-->A');

    expect(calls()).toBe(2);
  });

  it('evicts the least recently used entry beyond the limit', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(2, scan);

    analyzer.analyze('one');   // [one]
    analyzer.analyze('two');   // [one, two]
    // Touch "one" so "two" becomes the least recently used.
    analyzer.analyze('one');   // [two, one]
    analyzer.analyze('three'); // evicts "two" → [one, three]

    expect(analyzer.size).toBe(2);
    expect(calls()).toBe(3);

    // "two" was evicted: a fresh scan, and its re-insertion evicts "one".
    analyzer.analyze('two');   // [three, two]
    expect(calls()).toBe(4);

    // "one" was evicted in turn, so it too costs a fresh scan.
    analyzer.analyze('one');   // [two, one]
    expect(calls()).toBe(5);

    // "two" survived as the most recently used entry, so it is still memoized.
    analyzer.analyze('two');
    expect(calls()).toBe(5);
  });

  it('bounds the cache at the documented workspace limit', () => {
    const { scan } = countingScan({});
    const analyzer = new SupportAnalyzer(SUPPORT_CACHE_LIMIT, scan);

    for (let index = 0; index < SUPPORT_CACHE_LIMIT + 50; index += 1) {
      analyzer.analyze(`source ${index}`);
    }

    expect(analyzer.size).toBe(SUPPORT_CACHE_LIMIT);
  });

  it('forwards to the real analyzer by default', () => {
    const analyzer = new SupportAnalyzer();

    const capability = analyzer.analyze('flowchart LR\nA-->B');

    expect(capability.status).toBe(analyzeSupport('flowchart LR\nA-->B').status);
    expect(analyzer.analyze('flowchart LR\nA-->B')).toBe(capability);
  });

  it('evicts by retained text before the entry limit is reached', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan, 100);

    const first = analyzer.analyze('a'.repeat(40));
    analyzer.analyze('b'.repeat(40));
    // 120 code units under a budget of 100: the oldest source gives way.
    const third = analyzer.analyze('c'.repeat(40));

    expect(analyzer.size).toBe(2);
    expect(analyzer.retainedTextLength).toBe(80);
    // The first source was evicted and costs a scan again; the third is memoized.
    expect(analyzer.analyze('a'.repeat(40))).not.toBe(first);
    expect(calls()).toBe(4);
    expect(analyzer.analyze('c'.repeat(40))).toBe(third);
    expect(calls()).toBe(4);
  });

  it('keeps the least recently used entries under the text budget', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan, 100);

    analyzer.analyze('a'.repeat(60)); // [a]
    analyzer.analyze('b'.repeat(40)); // [a, b]
    analyzer.analyze('a'.repeat(60)); // [b, a]
    analyzer.analyze('c'.repeat(30)); // evicts b -> [a, c]

    expect(analyzer.retainedTextLength).toBe(90);
    // "a" survived as the most recently used entry; "b" costs a scan again.
    analyzer.analyze('a'.repeat(60));
    expect(calls()).toBe(3);
    analyzer.analyze('b'.repeat(40));
    expect(calls()).toBe(4);
  });

  it('retains nothing from a source longer than the whole budget', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan, 50);
    const huge = 'x'.repeat(51);

    const first = analyzer.analyze(huge);

    expect(analyzer.size).toBe(0);
    expect(analyzer.retainedTextLength).toBe(0);
    expect(analyzer.analyze(huge)).not.toBe(first);
    expect(calls()).toBe(2);
  });

  it('still holds every diagram of a document of ordinary sources', () => {
    const { scan } = countingScan({});
    const analyzer = new SupportAnalyzer(SUPPORT_CACHE_LIMIT, scan, SUPPORT_CACHE_TEXT_BUDGET);

    // The capacity document: a thousand three-line diagrams.
    for (let index = 0; index < 1_000; index += 1) {
      analyzer.analyze(`flowchart TD\n  Diagram${index + 1}[Diagram ${index + 1}] --> End${index + 1}[End]`);
    }

    // The entry limit binds first; the text budget leaves room for far larger sources.
    expect(analyzer.size).toBe(SUPPORT_CACHE_LIMIT);
    expect(analyzer.retainedTextLength).toBeLessThan(SUPPORT_CACHE_TEXT_BUDGET / 10);
    expect(SUPPORT_CACHE_TEXT_BUDGET).toBeGreaterThanOrEqual(SUPPORT_CACHE_LIMIT * 1_024);
  });

  it('clear() drops every memoized entry', () => {
    const { scan, calls } = countingScan({});
    const analyzer = new SupportAnalyzer(10, scan);

    analyzer.analyze('one');
    analyzer.clear();

    expect(analyzer.size).toBe(0);
    expect(analyzer.retainedTextLength).toBe(0);
    analyzer.analyze('one');
    expect(calls()).toBe(2);
  });
});
