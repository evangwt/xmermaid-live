import { XMermaid } from '@evangwt/xmermaid';
import type { PreviewRenderer } from './preview-runtime';

export function createRenderSource(): PreviewRenderer {
  const renderer = new XMermaid({ container: document.createElement('div') });
  const wasmUrl = new URL('xmermaid_wasm_bg.wasm', window.location.href);

  // Begin the WASM pipeline download at workspace mount rather than after
  // document extraction and the render debounce — on a cold cache that pulls
  // the heaviest asset hundreds of milliseconds earlier. A <link
  // rel="preload"> would start it even sooner, but WebKit (and Chromium with
  // non-default fetch credentials) downloads the module twice instead of
  // matching the preload, so the warm fetch starts from JavaScript instead.
  //
  // The bytes are memoized, not the Response: the SDK's initWasm leaves
  // itself uninitialized after a failed attempt and retries on the next
  // render, and a Response body can be consumed only once — so every attempt
  // is handed a fresh Response over the same bytes, keeping retries working
  // with a single download. A failed download clears the memo so a transient
  // network error is retried rather than cached forever.
  let warmBytes: Promise<ArrayBuffer> | null = null;
  const warmWasmBytes = (): Promise<ArrayBuffer> => {
    warmBytes ??= fetch(wasmUrl)
      .then(response => {
        if (!response.ok) throw new Error(`Failed to load WASM pipeline from ${wasmUrl}: HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .catch(error => {
        warmBytes = null;
        throw error;
      });
    return warmBytes;
  };
  // Mark the warm request handled: if no render ever consumes it, its failure
  // must not surface as an unhandled rejection. A consumer still sees the
  // original error.
  warmWasmBytes().catch(() => {});

  return (source, theme) => renderer.renderToSVGElement(source, {
    theme,
    wasm: {
      wasmUrl,
      fetch: () => warmWasmBytes().then(bytes => new Response(bytes, {
        headers: { 'content-type': 'application/wasm' },
      })),
    },
  });
}
