import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_THEME, XMermaidError, type RenderTheme } from '@evangwt/xmermaid';
import { decodeShareState, type ExportRequest } from '@evangwt/xmermaid/editor';
import { mountApp, type MountedApp } from '../src/app';
import { XMERMAID_VERSION } from '../src/product';
import type { PreviewRenderResult, PreviewRenderer } from '../src/preview-runtime';
import '../src/styles.css';

const DOCUMENT = `\`\`\`mermaid
flowchart TD
  A --> B
\`\`\`

\`\`\`mermaid
flowchart LR
  C --> D
\`\`\``;

let mounted: MountedApp | null = null;

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

afterEach(() => {
  mounted?.destroy();
  mounted = null;
  document.body.innerHTML = '';
  window.history.replaceState(null, '', window.location.pathname);
  vi.useRealTimers();
});

function root(): HTMLElement {
  document.body.innerHTML = '<main id="app"></main>';
  return document.querySelector<HTMLElement>('#app')!;
}

function renderer(source: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.dataset.source = source;
  return Promise.resolve({ svg, diagnostics: [] });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(resolvePromise => { resolve = resolvePromise; });
  return { promise, resolve };
}

function previewResult(label: string): PreviewRenderResult {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.dataset.source = label;
  return { svg, diagnostics: [] };
}

describe('mountApp', () => {
  it('renders English accessible names when an English locale is supplied', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, initialLocale: 'en', renderer });

    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector<HTMLSelectElement>('[data-locale-select]')?.value).toBe('en');
    expect(document.querySelector('[data-preview-canvas]')?.getAttribute('aria-label')).toBe('Diagram canvas');
    expect(document.querySelector<HTMLTextAreaElement>('[data-document-input]')?.getAttribute('aria-label')).toBe('Full document');
    expect(document.querySelector('[data-preview-fullscreen]')?.getAttribute('aria-label')).toBe('Fullscreen preview');
  });

  it('switches UI copy and persists the selection without changing workspace content', () => {
    const persistLocale = vi.fn();
    mounted = mountApp(root(), { initialText: DOCUMENT, initialLocale: 'en', persistLocale, renderer });
    const documentInput = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    const secondDiagram = document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1]!;
    const localeSelect = document.querySelector<HTMLSelectElement>('[data-locale-select]')!;

    secondDiagram.click();
    localeSelect.value = 'zh-CN';
    localeSelect.dispatchEvent(new Event('change', { bubbles: true }));

    expect(persistLocale).toHaveBeenCalledWith('zh-CN');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(documentInput.value).toBe(DOCUMENT);
    expect(document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1]?.getAttribute('aria-current')).toBe('true');
    expect(document.querySelector('[data-preview-canvas]')?.getAttribute('aria-label')).toBe('图表画布');
    expect(documentInput.getAttribute('aria-label')).toBe('完整文本');
  });

  it('keeps a visible native language selector and applies Arabic RTL without losing workspace state', () => {
    const persistLocale = vi.fn();
    mounted = mountApp(root(), { initialText: DOCUMENT, initialLocale: 'en', persistLocale, renderer });
    const localeSelect = document.querySelector<HTMLSelectElement>('[data-locale-select]')!;
    const documentInput = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;

    expect(localeSelect.tagName).toBe('SELECT');
    expect([...localeSelect.options].map(option => [option.value, option.textContent])).toContainEqual(['ar', 'العربية']);
    expect(localeSelect.options).toHaveLength(12);
    expect(getComputedStyle(localeSelect).minWidth).toBe('148px');

    localeSelect.value = 'ar';
    localeSelect.dispatchEvent(new Event('change', { bubbles: true }));

    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(getComputedStyle(document.querySelector<HTMLElement>('.cm-content')!).direction).toBe('ltr');
    expect(getComputedStyle(document.querySelector<HTMLElement>('[data-preview]')!).direction).toBe('ltr');
    expect(documentInput.value).toBe(DOCUMENT);
    expect(persistLocale).toHaveBeenCalledWith('ar');

    mounted.destroy();
    mounted = null;
    expect(document.documentElement.hasAttribute('dir')).toBe(false);
  });

  it('presents the workspace as a focused diagram studio', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });

    expect(document.querySelector('.brand')?.textContent).toContain('DIAGRAM STUDIO');
    expect(document.querySelector('[data-preview-canvas]')?.getAttribute('aria-label')).toBe('Diagram canvas');
    expect(document.querySelector('.preview-actions')?.getAttribute('aria-label')).toBe('Canvas view controls');
  });

  it('groups low-frequency product links under More while preserving share and export actions', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });

    expect(document.querySelector('[data-share]')).not.toBeNull();
    expect(document.querySelector('.export-menu')).not.toBeNull();
    expect(document.querySelector('[data-project-menu="desktop"] [data-product-version]')?.textContent).toBe(`xmermaid v${XMERMAID_VERSION}`);
    const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-project-menu="desktop"] a')];
    expect(links.map(link => link.href)).toEqual([
      'https://github.com/evangwt/xmermaid',
      'https://github.com/evangwt/xmermaid-live',
    ]);
    expect(links.every(link => link.target === '_blank' && link.rel === 'noopener noreferrer')).toBe(true);
  });

  it('marks the canvas-led Aurora hierarchy without changing accessible controls', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });

    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    expect(shell.dataset.studioLayout).toBe('aurora');
    expect(document.querySelector<HTMLElement>('[data-preview-canvas]')?.dataset.previewPriority).toBe('primary');
    expect(document.querySelector('[data-preview-fit]')?.getAttribute('aria-label')).toBe('Fit preview');
  });

  it('extracts a pasted document into a switchable diagram list', async () => {
    vi.useFakeTimers();
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer, renderDelayMs: 10 });

    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(2);
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    await vi.runAllTimersAsync();

    expect(document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')?.value).toContain('C --> D');
    expect(document.querySelector<SVGSVGElement>('[data-preview] svg')?.dataset.source).toContain('C --> D');
  });

  it('re-extracts all diagrams when complete text is pasted', () => {
    mounted = mountApp(root(), { initialText: 'flowchart TD\nA-->B', renderer });
    const input = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    input.value = DOCUMENT;
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(2);
  });

  it('defers re-extraction of a very large document until typing pauses', () => {
    vi.useFakeTimers();
    mounted = mountApp(root(), { initialText: 'plain notes', renderer });
    const input = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    const large = `flowchart TD\n  A --> B\n${'prose '.repeat(20_000)}`;
    expect(large.length).toBeGreaterThanOrEqual(100_000);

    input.value = large;
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // The keystroke must not pay for the full scan.
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(0);

    vi.advanceTimersByTime(200);

    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(1);
  });

  it('defers re-extraction when the current diagram is edited in a very large document', () => {
    vi.useFakeTimers();
    const large = `flowchart TD\n  A --> B\n${'prose '.repeat(20_000)}`;
    expect(large.length).toBeGreaterThanOrEqual(100_000);
    mounted = mountApp(root(), { initialText: large, renderer });
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(1);

    const diagramInput = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    diagramInput.value = 'flowchart TD\n  A --> B\nsequenceDiagram\n  A->>B: hi';
    diagramInput.dispatchEvent(new Event('input', { bubbles: true }));

    // The keystroke must not re-scan the document: the list is unchanged.
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(1);

    vi.advanceTimersByTime(200);

    // After the pause the spliced text is re-extracted into two diagrams.
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(2);
  });

  it('keeps the document intact when several diagram keystrokes land inside the debounce window', () => {
    vi.useFakeTimers();
    const large = `Intro.\n\`\`\`mermaid\nflowchart TD\n  A --> B\n\`\`\`\n${'prose '.repeat(20_000)}\nOutro.`;
    expect(large.length).toBeGreaterThanOrEqual(100_000);
    const persisted: string[] = [];
    mounted = mountApp(root(), {
      initialText: large,
      renderer,
      persistDocumentText: value => persisted.push(value),
    });

    const diagramInput = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    // Two keystrokes before the debounce fires: the second must not reuse the
    // first one's stale range and duplicate its tail back into the document.
    diagramInput.value = 'flowchart TD\n  A --> B\n  C --> D';
    diagramInput.dispatchEvent(new Event('input', { bubbles: true }));
    diagramInput.value = 'flowchart TD\n  A --> B\n  C --> D\n  E --> F';
    diagramInput.dispatchEvent(new Event('input', { bubbles: true }));

    const expected = large.replace('flowchart TD\n  A --> B', 'flowchart TD\n  A --> B\n  C --> D\n  E --> F');
    expect(persisted.at(-1)).toBe(expected);
    expect(persisted.at(-1)).toContain('Outro.');
  });

  it('shows an unfenced diagram pasted between prose lines', () => {
    mounted = mountApp(root(), { initialText: 'plain notes', renderer });
    const input = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    input.value = 'Here is the diagram:\nflowchart TD\n  A --> B\nHope it helps.';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(1);
    expect(document.querySelector('[data-diagram-item]')!.textContent).toContain('flowchart');
  });

  it('keeps partial diagrams visible with a capability recovery action', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    mounted = mountApp(root(), {
      initialText: '```mermaid\nsequenceDiagram\n  A->>B: Hello\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('sequence');
    expect(item.dataset.diagramStatus).toBe('partial');
    expect(item.textContent).toContain('Partially supported');
    expect(document.querySelector('[data-capability-recovery]')).not.toBeNull();
    document.querySelector<HTMLButtonElement>('[data-copy-repro]')!.click();
    expect(writeText).toHaveBeenCalledWith('sequenceDiagram\n  A->>B: Hello');
  });

  it('falls back to legacy copy when the Clipboard API is unavailable', async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const execCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');
    const copy = vi.fn(() => true);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: copy });

    try {
      mounted = mountApp(root(), {
        initialText: '```mermaid\nsequenceDiagram\n  A->>B: Hello\n```',
        renderer,
      });
      document.querySelector<HTMLButtonElement>('[data-copy-repro]')!.click();
      await Promise.resolve();

      expect(copy).toHaveBeenCalledWith('copy');
      expect(document.querySelector('[data-action-status]')?.textContent).toContain('copied');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (execCommand) Object.defineProperty(document, 'execCommand', execCommand);
      else Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('marks the native XY chart subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\nxychart-beta\n  x-axis [Q1, Q2]\n  y-axis 0 --> 100\n  bar [20, 40]\n  line [30, 50]\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('xychart');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('marks the native Sankey CSV subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\nsankey\nA,B,8\nB,C,8\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('sankey');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('marks the native Quadrant Chart subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\nquadrantChart\n  Campaign A: [0.25, 0.75]\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('quadrant');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('marks the native Architecture Diagram subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\narchitecture-beta\n  service db(database)[Database]\n  service api(server)[API]\n  db:R --> L:api\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('architecture');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('marks the native Block Diagram grid subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\nblock-beta\n  columns 3\n  A B C\n  Wide:2 D\n  A --> B\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('block');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('marks the native Kanban board subset as partial instead of planned', () => {
    mounted = mountApp(root(), {
      initialText: '```mermaid\nkanban\n  todo[To do]\n    write[Write documentation]\n  done[Done]\n```',
      renderer,
    });

    const item = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    expect(item.dataset.diagramType).toBe('kanban');
    expect(item.dataset.diagramStatus).toBe('partial');
  });

  it('keeps the last valid SVG while a partial diagram reports its recovery state', async () => {
    vi.useFakeTimers();
    const stagedRenderer: PreviewRenderer = async source => {
      if (source.startsWith('sequenceDiagram')) throw new Error('Unsupported diagram type: sequence');
      return previewResult(source);
    };
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: stagedRenderer, renderDelayMs: 0 });
    await vi.runAllTimersAsync();
    const firstSvg = document.querySelector<SVGSVGElement>('[data-preview] svg')!;
    document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!.value = 'sequenceDiagram\n  A->>B: Hello';
    document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.runAllTimersAsync();

    expect(firstSvg).not.toBeNull();
    expect(document.querySelector('[data-preview] svg')).toBe(firstSvg);
    expect(document.querySelector<HTMLButtonElement>('[data-export-svg]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('[data-export-png]')?.disabled).toBe(true);
    expect(document.querySelector('[data-capability-recovery]')?.textContent).toContain('Partially supported');
  });

  it('never reuses a preview across document replacement on failure', async () => {
    vi.useFakeTimers();
    const stagedRenderer: PreviewRenderer = async source => {
      if (source.startsWith('sequenceDiagram')) throw new Error('Unsupported diagram type: sequence');
      return previewResult(source);
    };
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: stagedRenderer, renderDelayMs: 0 });
    await vi.runAllTimersAsync();
    const firstSvg = document.querySelector<SVGSVGElement>('[data-preview] svg')!;
    document.querySelector<HTMLTextAreaElement>('[data-document-input]')!.value = '```mermaid\nsequenceDiagram\n  A->>B: Hello\n```';
    document.querySelector<HTMLTextAreaElement>('[data-document-input]')!.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.runAllTimersAsync();

    expect(firstSvg).not.toBeNull();
    expect(document.querySelector('[data-preview] svg')).toBeNull();
    expect(document.querySelector<HTMLButtonElement>('[data-export-svg]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('[data-export-png]')?.disabled).toBe(true);
    expect(document.querySelector('[data-capability-recovery]')?.textContent).toContain('Partially supported');
  });

  it('keeps a broken focused fence editable and never exports its stale frame', async () => {
    vi.useFakeTimers();
    const staged: PreviewRenderer = async source => {
      if (source === 'not a diagram') throw new Error('Unsupported diagram');
      return previewResult(source);
    };
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: staged, renderDelayMs: 0 });
    await vi.runAllTimersAsync();
    const first = document.querySelector('[data-preview] svg');
    expect(first).not.toBeNull();
    const input = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    input.value = 'not a diagram';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.runAllTimersAsync();
    expect(input.disabled).toBe(false);
    expect(input.value).toBe('not a diagram');
    expect(document.querySelector('[data-preview] svg')).toBe(first);
    expect(document.querySelector<HTMLButtonElement>('[data-export-svg]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('[data-export-png]')?.disabled).toBe(true);
    const raw = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    expect(raw.value).toBe(DOCUMENT.replace('flowchart TD\n  A --> B', input.value));
    input.value = 'flowchart LR\n  B --> E';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.runAllTimersAsync();
    expect(document.querySelector('[data-preview] svg')).not.toBe(first);
    expect(document.querySelector<HTMLButtonElement>('[data-export-svg]')?.disabled).toBe(false);
    expect(raw.value).toBe(DOCUMENT.replace('flowchart TD\n  A --> B', input.value));
  });

  it('writes focused source edits back into the complete document', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    const input = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    input.value = 'flowchart LR\n  Browser --> WASM';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelector<HTMLTextAreaElement>('[data-document-input]')?.value).toContain('Browser --> WASM');
    expect(document.querySelector<HTMLTextAreaElement>('[data-document-input]')?.value).toContain('A --> B');
  });

  it('keeps unchanged diagram list nodes while focused source text changes', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const firstItem = document.querySelector<HTMLButtonElement>('[data-diagram-item]')!;
    const input = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    input.value = 'flowchart TD\n  Renamed --> B';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelector('[data-diagram-item]')).toBe(firstItem);
  });

  it('does not reuse list nodes when user tokens collide with signature separators', () => {
    const twoDiagrams = '```mermaid\nfoo\n```\n\n```mermaid\nbar\n```';
    const oneDiagram = 'one\ntwo\nthree\nfour\n```mermaid\nfoo:2|bar\n```';
    mounted = mountApp(root(), { initialText: twoDiagrams, renderer });
    const review = document.querySelector<HTMLButtonElement>('[data-import-review]')!;
    const accept = document.querySelector<HTMLButtonElement>('[data-import-accept]')!;
    const confirmUnknown = () => {
      expect(review.dataset.reason).toBe('review');
      review.click();
      expect(accept.disabled).toBe(false);
      accept.click();
    };
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(0);
    confirmUnknown();
    confirmUnknown();
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(2);
    const prior = document.querySelector('[data-diagram-item]');
    const input = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    input.value = oneDiagram;
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(0);
    confirmUnknown();
    expect(document.querySelector('[data-diagram-item]')).not.toBe(prior);
    expect(document.querySelector('[data-diagram-count]')?.textContent).toBe('1');
    expect(document.querySelectorAll('[data-diagram-item]')).toHaveLength(1);
    expect(document.querySelector('[data-diagram-item]')?.textContent).toContain('foo:2|bar');
  });

  it('shows the empty extraction guidance without calling the renderer', () => {
    const render = vi.fn(renderer);
    mounted = mountApp(root(), { initialText: 'plain text', renderer: render });

    expect(document.querySelector('[data-empty-list]')?.textContent).toContain('```mermaid');
    expect(render).not.toHaveBeenCalled();
  });

  it('shows warning diagnostics from a successful current preview', async () => {
    vi.useFakeTimers();
    const warningRenderer = async (source: string) => {
      const result = await renderer(source);
      return {
        ...result,
        diagnostics: [{
          code: 'unsupported_syntax' as const,
          message: 'This syntax is only partially supported.',
          severity: 'warning' as const,
          range: {
            startOffset: 13,
            endOffset: 20,
            startLine: 2,
            startColumn: 3,
            endLine: 2,
            endColumn: 10,
          },
        }],
      };
    };
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: warningRenderer, renderDelayMs: 10 });
    await vi.runAllTimersAsync();

    expect(document.querySelector('[data-preview-status]')?.textContent).toBe('Updated');
    expect(document.querySelector('[data-diagnostics]')?.textContent).toContain('unsupported_syntax');
    expect(document.querySelector('[data-diagnostics]')?.textContent).toContain('Line 2 in diagram');
    expect(document.querySelector('[data-preview] svg')).not.toBeNull();
  });

  it('identifies the selected diagram, its local line, and its document line for diagnostics', async () => {
    vi.useFakeTimers();
    const warningRenderer = async (source: string) => ({
      ...await renderer(source),
      diagnostics: [{
        code: 'parse_error' as const,
        message: 'bad source',
        severity: 'error' as const,
        range: {
          startOffset: 0,
          endOffset: 1,
          startLine: 2,
          startColumn: 1,
          endLine: 2,
          endColumn: 2,
        },
      }],
    });
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: warningRenderer, renderDelayMs: 10 });
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1]!.click();
    await vi.runAllTimersAsync();

    const diagnostics = document.querySelector('[data-diagnostics]')?.textContent;
    expect(diagnostics).toContain('Diagram 2');
    expect(diagnostics).toContain('Line 2 in diagram');
    expect(diagnostics).toContain('Document line 8');
  });

  it('does not duplicate a structured render failure with a generic diagnostic', async () => {
    vi.useFakeTimers();
    const failure = new (await import('@evangwt/xmermaid')).XMermaidError('PARSE_ERROR', 'bad source', undefined, [{
      code: 'parse_error',
      message: 'bad source',
      severity: 'error',
      range: null,
    }]);
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer: async () => { throw failure; },
      renderDelayMs: 10,
    });
    await vi.runAllTimersAsync();

    expect(document.querySelectorAll('[data-diagnostics] .diagnostic')).toHaveLength(1);
    expect(document.querySelector('[data-diagnostics]')?.textContent).toContain('parse_error');
  });

  it('writes the complete document and selected id to the share hash', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    document.querySelector<HTMLButtonElement>('[data-share]')?.click();

    expect(decodeShareState(window.location.hash)).toEqual({
      documentText: DOCUMENT,
      selectedDiagramId: 'diagram-2',
    });
  });

  it('refuses to claim success when the encoded share link is too large', () => {
    const oversized = `flowchart TD\n  A[${'x'.repeat(60_000)}] --> B`;
    mounted = mountApp(root(), { initialText: oversized, renderer });
    document.querySelector<HTMLButtonElement>('[data-share]')?.click();

    expect(window.location.hash).toBe('');
    expect(document.querySelector('[data-action-status]')?.textContent).toContain('too long');
  });

  it('exports SVG only while the current preview matches the current source', async () => {
    vi.useFakeTimers();
    const blob = new Blob(['svg'], { type: 'image/svg+xml' });
    const exporter = vi.fn(async (_request: ExportRequest) => blob);
    const saveBlob = vi.fn();
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer,
      exporter,
      saveBlob,
      renderDelayMs: 10,
    });

    const svgButton = document.querySelector<HTMLButtonElement>('[data-export-svg]')!;
    const pngButton = document.querySelector<HTMLButtonElement>('[data-export-png]')!;
    expect(svgButton.disabled).toBe(true);
    expect(pngButton.disabled).toBe(true);

    await vi.runAllTimersAsync();

    const currentSvg = document.querySelector<SVGSVGElement>('[data-preview] svg')!;
    expect(svgButton.disabled).toBe(false);
    expect(pngButton.disabled).toBe(false);
    svgButton.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(exporter).toHaveBeenCalledWith({
      diagramId: 'diagram-1',
      source: 'flowchart TD\n  A --> B',
      svg: currentSvg,
      format: 'svg',
      fileName: 'diagram-1.svg',
    });
    expect(saveBlob).toHaveBeenCalledWith(blob, 'diagram-1.svg');

    const source = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    source.value = 'flowchart TD\n  changed --> pending';
    source.dispatchEvent(new Event('input', { bubbles: true }));

    expect(svgButton.disabled).toBe(true);
    expect(pngButton.disabled).toBe(true);
    svgButton.click();
    expect(exporter).toHaveBeenCalledTimes(1);
  });

  it('keeps safe Flowchart class styles in the preview SVG', async () => {
    vi.useFakeTimers();
    const classStyledSource = [
      'flowchart TD',
      '  A[Start] --> B[Finish]',
      '  classDef emphasis fill:#ff0000,stroke:#990000,color:#ffffff',
      '  class A emphasis',
    ].join('\n');
    const classStyleRenderer: PreviewRenderer = async source => {
      expect(source).toBe(classStyledSource);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      node.id = 'node-A';
      node.setAttribute('fill', '#ff0000');
      node.setAttribute('stroke', '#990000');
      node.setAttribute('color', '#ffffff');
      svg.append(node);
      return { svg, diagnostics: [] };
    };

    mounted = mountApp(root(), { initialText: classStyledSource, renderer: classStyleRenderer, renderDelayMs: 10 });
    await vi.runAllTimersAsync();

    const node = document.querySelector<SVGGElement>('[data-preview] #node-A')!;
    expect(node.getAttribute('fill')).toBe('#ff0000');
    expect(node.getAttribute('stroke')).toBe('#990000');
    expect(node.getAttribute('color')).toBe('#ffffff');
  });

  it('shows malformed Flowchart class styles as diagnostics and disables export', async () => {
    vi.useFakeTimers();
    const malformedSource = 'flowchart TD\n  A[Start]\n  classDef emphasis fill:red\n  class A emphasis';
    const classStyleRenderer: PreviewRenderer = async () => {
      throw new XMermaidError('RENDER_ERROR', 'Unsupported Flowchart class style.', undefined, [{
        code: 'unsupported_syntax',
        message: 'Flowchart classDef statements only support named fill, stroke, and color properties with three- or six-digit hexadecimal values.',
        severity: 'error',
        range: null,
      }]);
    };

    mounted = mountApp(root(), { initialText: malformedSource, renderer: classStyleRenderer, renderDelayMs: 10 });
    await vi.runAllTimersAsync();

    expect(document.querySelector('[data-diagnostics]')?.textContent).toContain('classDef statements only support');
    expect(document.querySelector<HTMLButtonElement>('[data-export-svg]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('[data-export-png]')?.disabled).toBe(true);
  });

  it('shows export failures as text without creating user-provided markup', async () => {
    vi.useFakeTimers();
    const exporter = vi.fn(async (_request: ExportRequest) => {
      throw new Error('<img src=x onerror=alert(1)>');
    });
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer,
      exporter,
      saveBlob: vi.fn(),
      renderDelayMs: 10,
    });
    await vi.runAllTimersAsync();

    document.querySelector<HTMLButtonElement>('[data-export-svg]')!.click();
    await Promise.resolve();
    await Promise.resolve();

    const status = document.querySelector<HTMLElement>('[data-action-status]')!;
    expect(status.textContent).toBe('Export failed: <img src=x onerror=alert(1)>');
    expect(status.querySelector('img')).toBeNull();
  });

  it('discards an export that finishes after the selected source changes', async () => {
    vi.useFakeTimers();
    let finishExport!: (blob: Blob) => void;
    const exporter = vi.fn(() => new Promise<Blob>(resolve => { finishExport = resolve; }));
    const saveBlob = vi.fn();
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer,
      exporter,
      saveBlob,
      renderDelayMs: 10,
    });
    await vi.runAllTimersAsync();

    document.querySelector<HTMLButtonElement>('[data-export-svg]')!.click();
    const source = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    source.value = 'flowchart TD\n  changed --> pending';
    source.dispatchEvent(new Event('input', { bubbles: true }));
    finishExport(new Blob(['stale'], { type: 'image/svg+xml' }));
    await Promise.resolve();
    await Promise.resolve();

    expect(saveBlob).not.toHaveBeenCalled();
    expect(document.querySelector('[data-action-status]')?.textContent).not.toContain('已下载');
  });

  it('switches editor tabs with the standard arrow-key interaction', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const documentTab = document.querySelector<HTMLButtonElement>('[data-editor-tab="document"]')!;
    const diagramTab = document.querySelector<HTMLButtonElement>('[data-editor-tab="diagram"]')!;
    documentTab.focus();
    documentTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(document.activeElement).toBe(diagramTab);
    expect(diagramTab.getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector<HTMLElement>('[data-editor-surface="diagram"]')?.hidden).toBe(false);
    expect(diagramTab.getAttribute('aria-controls')).toBe('diagram-editor-panel');
  });

  it('renders the mixed document preview from the third editor tab', async () => {
    const mixed = '# Title\n\nIntro prose.\n\n```mermaid\nflowchart TD\n  A --> B\n```\n\nOutro prose.';
    mounted = mountApp(root(), { initialText: mixed, renderer });
    const previewTab = document.querySelector<HTMLButtonElement>('[data-editor-tab="preview"]')!;

    previewTab.click();

    expect(previewTab.getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector<HTMLElement>('[data-editor-surface="preview"]')?.hidden).toBe(false);
    expect(document.querySelector('.document-preview .doc-prose')?.textContent).toContain('Intro prose.');
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.document-preview .doc-diagram-svg')).toHaveLength(1);
    });
    expect(document.querySelectorAll('.document-preview .doc-diagram')).toHaveLength(1);
  });

  it('exposes keyboard-operable mobile panel controls', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const previewButton = document.querySelector<HTMLButtonElement>('[data-mobile-target="preview"]')!;
    previewButton.click();

    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.mobilePanel).toBe('preview');
    expect(previewButton.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector<HTMLTextAreaElement>('[data-document-input]')?.getAttribute('aria-label')).toBe('Full document');
  });

  it('renders two keyboard-operable desktop dividers and persists only layout changes', () => {
    const persistLayout = vi.fn();
    const render = vi.fn(renderer);
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer: render,
      initialLayoutPreferences: { version: 1, listCollapsed: false, listFraction: .18, editorFraction: .38 },
      persistLayoutPreferences: persistLayout,
    });
    const divider = document.querySelector<HTMLElement>('[data-workspace-divider="list"]')!;
    const callsBefore = render.mock.calls.length;
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

    expect(document.querySelectorAll('[data-workspace-divider]')).toHaveLength(2);
    expect(persistLayout).toHaveBeenCalledWith(expect.objectContaining({ listFraction: expect.any(Number) }));
    expect(render).toHaveBeenCalledTimes(callsBefore);
  });

  it('collapses and restores the diagram list without replacing the selected diagram', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    const collapse = document.querySelector<HTMLButtonElement>('[data-list-collapse]')!;
    collapse.click();
    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.listCollapsed).toBe('true');
    const restore = document.querySelector<HTMLButtonElement>('[data-list-restore]')!;
    expect(restore.getAttribute('aria-label')).toBe('Expand diagram list');
    restore.click();
    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.listCollapsed).toBe('false');
    expect(document.querySelector('[data-diagram-item][aria-current="true"]')?.textContent).toContain('Diagram 2');
  });

  it('changes only the preview viewport when zoom and fit controls are used', async () => {
    vi.useFakeTimers();
    const render = vi.fn(renderer);
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: render, renderDelayMs: 0 });
    await vi.runAllTimersAsync();
    const initialCalls = render.mock.calls.length;

    document.querySelector<HTMLButtonElement>('[data-preview-zoom="in"]')!.click();
    expect(document.querySelector<HTMLElement>('[data-preview-stage]')?.style.transform).toContain('scale(');
    expect(render).toHaveBeenCalledTimes(initialCalls);

    document.querySelector<HTMLButtonElement>('[data-preview-fit]')!.click();
    expect(document.querySelector<HTMLElement>('[data-preview-stage]')?.dataset.viewportMode).toBe('fit');

    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    await vi.runAllTimersAsync();
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[0].click();
    await vi.runAllTimersAsync();
    expect(document.querySelector<HTMLElement>('[data-preview-stage]')?.dataset.viewportMode).toBe('fit');
  });

  it('navigates adjacent diagrams from preview without moving editor focus', async () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer, renderDelayMs: 0 });
    const editor = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    editor.focus();

    const previous = document.querySelector<HTMLButtonElement>('[data-preview-previous]')!;
    const next = document.querySelector<HTMLButtonElement>('[data-preview-next]')!;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    next.click();
    await Promise.resolve();

    expect(document.querySelector('[data-preview-position]')?.textContent).toBe('2 / 2');
    expect(document.activeElement).toBe(editor);
    expect(next.disabled).toBe(true);
  });

  it('exposes the active viewport scale in the preview canvas', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const zoomValue = document.querySelector<HTMLElement>('[data-preview-zoom-value]')!;
    expect(zoomValue.textContent).toMatch(/%$/);

    document.querySelector<HTMLButtonElement>('[data-preview-zoom="in"]')!.click();
    expect(zoomValue.textContent).toMatch(/%$/);
    expect(zoomValue.textContent).not.toBe('100%');
  });

  it('labels the rendered SVG and expands its viewBox when renderer content overflows it', async () => {
    vi.useFakeTimers();
    const overflowingRenderer: PreviewRenderer = async source => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.dataset.source = source;
      svg.setAttribute('viewBox', '0 0 920 560');
      Object.defineProperty(svg, 'getBBox', {
        configurable: true,
        value: () => ({ x: -90, y: 0, width: 1_040, height: 560 }),
      });
      return { svg, diagnostics: [] };
    };
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer: overflowingRenderer, renderDelayMs: 0 });
    await vi.runAllTimersAsync();

    const svg = document.querySelector<SVGSVGElement>('[data-preview] svg')!;
    expect(svg.getAttribute('viewBox')).toBe('-94 -4 1048 568');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Diagram 1: flowchart');
  });

  it('zooms the preview with an unmodified mouse wheel and keeps the minimap in sync', async () => {
    vi.useFakeTimers();
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer, renderDelayMs: 0 });
    await vi.runAllTimersAsync();
    const canvas = document.querySelector<HTMLElement>('[data-preview-canvas]')!;
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: 20, clientY: 20 });
    canvas.dispatchEvent(wheel);

    expect(wheel.defaultPrevented).toBe(true);
    expect(document.querySelector<HTMLElement>('[data-preview-stage]')?.dataset.viewportMode).toBe('manual');
    expect(document.querySelector('[data-preview-minimap] svg')).not.toBeNull();
    expect(document.querySelector('[data-preview-minimap-viewport]')).not.toBeNull();
  });

  it('suppresses document selection only while preview panning is active', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const canvas = document.querySelector<HTMLElement>('[data-preview-canvas]')!;
    Object.defineProperties(canvas, {
      setPointerCapture: { configurable: true, value: vi.fn() },
      hasPointerCapture: { configurable: true, value: vi.fn(() => true) },
      releasePointerCapture: { configurable: true, value: vi.fn() },
    });
    const start = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.defineProperty(start, 'pointerId', { configurable: true, value: 1 });
    canvas.dispatchEvent(start);

    expect(document.body.classList.contains('canvas-panning')).toBe(true);

    const end = new MouseEvent('pointerup', { bubbles: true, button: 0 });
    Object.defineProperty(end, 'pointerId', { configurable: true, value: 1 });
    canvas.dispatchEvent(end);

    expect(document.body.classList.contains('canvas-panning')).toBe(false);
  });

  it('uses a separate in-app maximize control when browser fullscreen rejects', async () => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error('denied')),
    });
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const fullscreen = document.querySelector<HTMLButtonElement>('[data-preview-fullscreen]')!;
    const maximize = document.querySelector<HTMLButtonElement>('[data-preview-maximize]')!;
    expect(fullscreen.querySelector('svg')?.innerHTML).not.toBe(maximize.querySelector('svg')?.innerHTML);
    fullscreen.click();
    await Promise.resolve();

    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.previewMaximized).toBe('true');
    expect(document.querySelector('[data-action-status]')?.textContent).toContain('in-app maximized preview');
    expect(fullscreen.getAttribute('aria-label')).toBe('Fullscreen preview');
    expect(maximize.getAttribute('aria-label')).toBe('Exit maximized preview');
    maximize.click();
    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.previewMaximized).toBeUndefined();
  });

  it('persists complete and focused source edits through the document cache callback', () => {
    const persistDocumentText = vi.fn();
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer, persistDocumentText });
    const complete = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    complete.value = 'flowchart TD\n  Start --> End';
    complete.dispatchEvent(new Event('input', { bubbles: true }));
    expect(persistDocumentText).toHaveBeenLastCalledWith(complete.value);

    const focused = document.querySelector<HTMLTextAreaElement>('[data-diagram-input]')!;
    focused.value = 'flowchart TD\n  Start --> Cached';
    focused.dispatchEvent(new Event('input', { bubbles: true }));
    expect(persistDocumentText).toHaveBeenLastCalledWith(expect.stringContaining('Cached'));
  });

  it('emits the complete workspace state for V2 local persistence', () => {
    const persistWorkspaceState = vi.fn();
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer, persistWorkspaceState });
    document.querySelectorAll<HTMLButtonElement>('[data-diagram-item]')[1].click();
    document.querySelector<HTMLButtonElement>('[data-theme-option="light"]')!.click();

    expect(persistWorkspaceState).toHaveBeenLastCalledWith(expect.objectContaining({
      documentText: DOCUMENT,
      selectedDiagramId: 'diagram-2',
      themePreferences: expect.objectContaining({ workspace: 'light' }),
      layoutPreferences: expect.any(Object),
      viewports: expect.any(Object),
    }));
  });

  it('starts dark, switches paired themes, preserves overrides, and resets them', async () => {
    vi.useFakeTimers();
    const persist = vi.fn();
    const renderedThemes: RenderTheme[] = [];
    const themeRenderer: PreviewRenderer = async (source, theme) => {
      renderedThemes.push(theme);
      return previewResult(source);
    };
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer: themeRenderer,
      renderDelayMs: 0,
      persistThemePreferences: persist,
    });
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    expect(shell.dataset.workspaceTheme).toBe('dark');

    document.querySelector<HTMLButtonElement>('[data-theme-option="light"]')!.click();
    expect(shell.dataset.workspaceTheme).toBe('light');

    document.querySelector<HTMLButtonElement>('[data-style-open]')!.click();
    const arrowSize = document.querySelector<HTMLInputElement>('[data-style-number="arrowSize"]')!;
    arrowSize.value = '18';
    arrowSize.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector<HTMLButtonElement>('[data-theme-option="dark"]')!.click();
    await vi.runAllTimersAsync();
    expect(renderedThemes.at(-1)?.arrowSize).toBe(18);

    document.querySelector<HTMLButtonElement>('[data-style-reset]')!.click();
    await vi.runAllTimersAsync();
    expect(renderedThemes.at(-1)?.arrowSize).toBe(DARK_THEME.arrowSize);
    expect(persist).toHaveBeenCalled();
  });

  it('disables export until source and effective theme match the latest snapshot', async () => {
    vi.useFakeTimers();
    const first = deferred<PreviewRenderResult>();
    const second = deferred<PreviewRenderResult>();
    const themeRenderer = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mounted = mountApp(root(), {
      initialText: DOCUMENT,
      renderer: themeRenderer,
      renderDelayMs: 0,
    });
    const exportButton = document.querySelector<HTMLButtonElement>('[data-export-svg]')!;
    await vi.advanceTimersByTimeAsync(0);
    first.resolve(previewResult('dark'));
    await Promise.resolve();
    expect(exportButton.disabled).toBe(false);

    document.querySelector<HTMLButtonElement>('[data-style-open]')!.click();
    const arrowSize = document.querySelector<HTMLInputElement>('[data-style-number="arrowSize"]')!;
    arrowSize.value = '18';
    arrowSize.dispatchEvent(new Event('input', { bubbles: true }));
    expect(exportButton.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    second.resolve(previewResult('custom'));
    await Promise.resolve();
    expect(exportButton.disabled).toBe(false);
  });

  it('opens a non-modal desktop inspector without blocking editor focus', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const editor = document.querySelector<HTMLTextAreaElement>('[data-document-input]')!;
    const dialog = document.querySelector<HTMLDialogElement>('[data-style-dialog]')!;
    document.querySelector<HTMLButtonElement>('[data-style-open]')!.click();

    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.inspectorOpen).toBe('true');
    expect(dialog.open).toBe(false);
    editor.focus();
    expect(document.activeElement).toBe(editor);
  });

  it('closes an open desktop style inspector when Escape is pressed from its opener', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const opener = document.querySelector<HTMLButtonElement>('[data-style-open]')!;
    opener.click();

    opener.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.querySelector<HTMLElement>('.app-shell')?.dataset.inspectorOpen).not.toBe('true');
    expect(document.activeElement).toBe(opener);
  });

  it('keeps the style dialog modal on compact layouts and returns focus to its opener', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const opener = document.querySelector<HTMLButtonElement>('[data-style-open]')!;
    opener.click();
    expect(document.querySelector<HTMLDialogElement>('[data-style-dialog]')?.open).toBe(true);
    document.querySelector<HTMLButtonElement>('[data-style-close]')!.click();
    expect(document.activeElement).toBe(opener);
  });

  it('uses labelled bottom navigation and puts sharing in the more menu on compact layouts', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const navigation = document.querySelector<HTMLElement>('[data-mobile-navigation]')!;

    expect(navigation.querySelectorAll('button')).toHaveLength(3);
    expect(document.querySelector('[data-mobile-more]')).not.toBeNull();
    expect(document.querySelector('[data-mobile-share]')).not.toBeNull();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-project-menu="mobile"] a')];
    expect(links.map(link => link.href)).toEqual([
      'https://github.com/evangwt/xmermaid',
      'https://github.com/evangwt/xmermaid-live',
    ]);
  });

  it('uses a distinct adjustment glyph for compact chart styling', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });

    expect(document.querySelector('[data-style-open] svg')?.innerHTML).toContain('M4 7h16');
    expect(document.querySelector('[data-mobile-theme] svg')?.innerHTML).not.toContain('M4 7h16');
  });

  it('provides accessible names for every style control', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const dialog = document.querySelector<HTMLDialogElement>('[data-style-dialog]')!;
    const content = document.querySelector<HTMLElement>('[data-style-content]')!;
    expect(dialog.getAttribute('aria-labelledby')).toBe('style-title');
    expect(content.querySelector<HTMLButtonElement>('[data-style-close]')?.getAttribute('aria-label')).toBe('Close diagram style');
    expect(content.querySelectorAll<HTMLInputElement>('[data-style-color]')).toHaveLength(9);
    expect(content.querySelectorAll<HTMLInputElement>('[data-style-number]')).toHaveLength(4);
    expect(content.querySelectorAll<HTMLButtonElement>('[data-style-option]')).toHaveLength(3);

    for (const control of content.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')) {
      const label = control.labels?.[0] ?? control.closest('label');
      expect(label?.textContent?.trim(), control.outerHTML).not.toBe('');
    }
  });

  it('applies distinct semantic workbench themes without changing panel geometry', () => {
    mounted = mountApp(root(), { initialText: DOCUMENT, renderer });
    const shell = document.querySelector<HTMLElement>('.app-shell')!;
    expect(getComputedStyle(shell).getPropertyValue('--surface-canvas').trim()).toBe('#0a0c12');

    document.querySelector<HTMLButtonElement>('[data-theme-option="light"]')!.click();
    expect(getComputedStyle(shell).getPropertyValue('--surface-canvas').trim()).toBe('#edf0f5');
    expect(getComputedStyle(document.querySelector<HTMLElement>('.workspace')!).getPropertyValue('--list-width').trim()).toBe('168px');
  });
});
