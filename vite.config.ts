import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const xmermaidPackage = JSON.parse(
  readFileSync(new URL('./node_modules/@evangwt/xmermaid/package.json', import.meta.url), 'utf8'),
) as { version: string };

export const xmermaidVersion = xmermaidPackage.version;

export function replaceProductIdentityTokens(html: string): string {
  return html.replaceAll('__XMERMAID_VERSION__', xmermaidVersion);
}

function isSdkWasm(fileName: string): boolean {
  return fileName === 'node_modules/@evangwt/xmermaid/dist/xmermaid_wasm_bg.wasm';
}

export default defineConfig({
  base: './',
  define: {
    __XMERMAID_VERSION__: JSON.stringify(xmermaidVersion),
  },
  plugins: [
    {
      name: 'xmermaid-live-product-identity',
      transformIndexHtml(html) {
        return replaceProductIdentityTokens(html);
      },
    },
    {
      // The SDK's WASM loader falls back to `new URL('xmermaid_wasm_bg.wasm',
      // import.meta.url)`, which makes the bundler emit a hashed copy of the
      // 1.4 MB pipeline beside the chunks. This app never takes that path —
      // it hands the SDK its own loader (src/render-source.ts) and serves the
      // pipeline once, from the deployment root — so the copy is dropped here
      // instead of being uploaded with every deploy.
      name: 'xmermaid-live-single-wasm',
      generateBundle(_options, bundle) {
        for (const [fileName, output] of Object.entries(bundle)) {
          if (output.type === 'asset' && output.originalFileNames.some(isSdkWasm)) {
            delete bundle[fileName];
          }
        }
      },
    },
  ],
  optimizeDeps: {
    // wasm-bindgen exposes its imports dynamically; Vite's esbuild prebundle
    // removes those callable imports and prevents the runtime from starting.
    exclude: ['@evangwt/xmermaid'],
  },
  build: {
    // The vendor chunks (renderer SDK ~522 kB, editor stack ~509 kB) are
    // irreducible third-party code already split from the application chunk;
    // investigating past the default 500 kB limit has nothing left to find.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Split the heavyweight vendors out of the application chunk: the
        // renderer SDK and the editor stack dwarf the app code and change far
        // less often, so serving them as separately cacheable chunks keeps a
        // deploy's changed bytes proportional to what actually changed.
        codeSplitting: {
          groups: [
            { name: 'xmermaid', test: /node_modules[\\/]@evangwt[\\/]xmermaid/ },
            { name: 'editor', test: /node_modules[\\/](@codemirror|@lezer)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    css: true,
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
  },
});
