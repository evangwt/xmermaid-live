import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_THEME } from '@evangwt/xmermaid';

const constructors = vi.hoisted(() => vi.fn());
const renderToSVGElement = vi.hoisted(() => vi.fn((_source: string, _options: unknown) => Promise.resolve({
  svg: document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
  diagnostics: [],
})));
// A pending promise keeps the warm request inert in the happy-path tests;
// failure tests override the implementation per call.
const wasmFetch = vi.hoisted(() => vi.fn(() => new Promise<Response>(() => {})));

vi.mock('@evangwt/xmermaid', async importOriginal => {
  const actual = await importOriginal<typeof import('@evangwt/xmermaid')>();
  return {
    ...actual,
    XMermaid: class {
      constructor() {
        constructors();
      }

      renderToSVGElement = renderToSVGElement;
    },
  };
});

import { createRenderSource } from '../src/render-source';

const WASM_URL = () => new URL('xmermaid_wasm_bg.wasm', window.location.href);

beforeEach(() => {
  constructors.mockClear();
  renderToSVGElement.mockClear();
  wasmFetch.mockClear();
  wasmFetch.mockImplementation(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', wasmFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createRenderSource', () => {
  it('gives each mounted app its own renderer lifecycle', () => {
    const first = createRenderSource();
    const second = createRenderSource();

    expect(first).not.toBe(second);
    expect(constructors).toHaveBeenCalledTimes(2);
    expect(wasmFetch).toHaveBeenCalledTimes(2);
  });

  it('starts the WASM download when the renderer is created, not at first render', () => {
    createRenderSource();

    expect(wasmFetch).toHaveBeenCalledTimes(1);
    expect(wasmFetch).toHaveBeenCalledWith(WASM_URL());
  });

  it('hands the SDK fresh responses over the memoized bytes without refetching', async () => {
    const bytes = new Uint8Array([0, 97, 115, 109]).buffer;
    wasmFetch.mockImplementation(() => Promise.resolve(new Response(bytes, {
      headers: { 'content-type': 'application/wasm' },
    })));
    const render = createRenderSource();
    wasmFetch.mockClear();

    await render('flowchart LR\nA-->B', DARK_THEME);
    const options = renderToSVGElement.mock.calls[0]![1] as unknown as {
      wasm: { fetch: () => Promise<Response> };
    };
    const [first, second] = await Promise.all([options.wasm.fetch(), options.wasm.fetch()]);

    // Distinct Response objects — a body can be consumed once, and the SDK's
    // failed-init retry path must never see an already-consumed one.
    expect(first).not.toBe(second);
    expect(first.headers.get('content-type')).toBe('application/wasm');
    expect(new Uint8Array(await first.clone().arrayBuffer()))
      .toEqual(new Uint8Array(await second.clone().arrayBuffer()));
    expect(wasmFetch).not.toHaveBeenCalled();
  });

  it('surfaces download failures and clears the memo so the next attempt refetches', async () => {
    let failWarm!: () => void;
    wasmFetch.mockImplementationOnce(() => new Promise<Response>(resolve => {
      failWarm = () => resolve(new Response(null, { status: 503 }));
    }));
    const render = createRenderSource();
    await render('flowchart LR\nA-->B', DARK_THEME);
    const options = renderToSVGElement.mock.calls[0]![1] as unknown as {
      wasm: { fetch: () => Promise<Response> };
    };

    // A consumer attached to the in-flight warm download sees its failure.
    const attempt = options.wasm.fetch();
    failWarm();
    await expect(attempt).rejects.toThrow(/HTTP 503/);

    // The failure was not memoized: the next attempt must download again.
    const bytes = new Uint8Array([0, 97, 115, 109]).buffer;
    wasmFetch.mockImplementationOnce(() => Promise.resolve(new Response(bytes, {
      headers: { 'content-type': 'application/wasm' },
    })));
    const retry = await options.wasm.fetch();
    expect(retry.headers.get('content-type')).toBe('application/wasm');
    expect(wasmFetch).toHaveBeenCalledTimes(2);
  });

  it('forwards the complete theme with the explicit WASM loader options', async () => {
    const render = createRenderSource();
    await render('flowchart LR\nA-->B', DARK_THEME);

    expect(renderToSVGElement).toHaveBeenCalledWith('flowchart LR\nA-->B', {
      theme: DARK_THEME,
      wasm: {
        wasmUrl: WASM_URL(),
        fetch: expect.any(Function),
      },
    });
  });
});
