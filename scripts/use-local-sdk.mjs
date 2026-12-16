import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const liveRoot = fileURLToPath(new URL('../', import.meta.url));
const sdkRoot = resolve(liveRoot, '../xmermaid');
const name = '@evangwt/xmermaid';
const installed = join(liveRoot, 'node_modules', ...name.split('/'));
const src = join(sdkRoot, 'dist');
const dst = join(installed, 'dist');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function check() {
  const sdk = json(join(sdkRoot, 'package.json'));
  const live = json(join(liveRoot, 'package.json'));
  const current = json(join(installed, 'package.json'));
  if (live.name !== 'xmermaid-live' || sdk.name !== name || current.name !== name ||
      sdk.version !== live.dependencies[name] || current.version !== sdk.version) {
    throw Error('The local SDK, installed package, and Live registry pin must name the same package and version.');
  }
  if (lstatSync(installed).isSymbolicLink() || lstatSync(src).isSymbolicLink() ||
      (existsSync(dst) && lstatSync(dst).isSymbolicLink())) {
    throw Error('Refusing to replace a symlinked SDK package or build.');
  }
  for (const file of ['xmermaid.esm.js', 'xmermaid.cjs', 'xmermaid_wasm_bg.wasm']) {
    if (!lstatSync(join(src, file)).isFile()) throw Error('Build the sibling xmermaid project first.');
  }
  if (readFileSync(join(src, 'xmermaid_wasm_bg.wasm')).readUInt32BE(0) !== 0x0061736d) {
    throw Error('Local SDK binary is not WebAssembly.');
  }
  const treeHash = (dir) => {
    const h = createHash('sha256');
    const walk = (abs, rel = '') => {
      for (const entry of readdirSync(abs, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name, 'en'))) {
        const full = join(abs, entry.name);
        const key = rel + '/' + entry.name;
        if (entry.isDirectory()) walk(full, key);
        else if (entry.isFile()) h.update(key + '\0' + hash(full) + '\n');
        else throw Error('Non-file SDK build entry: ' + basename(full));
      }
    };
    walk(dir);
    return h.digest('hex');
  };
  const expected = treeHash(src);
  if (existsSync(dst) && expected === treeHash(dst)) {
    console.log('Local SDK already active (WASM ' + hash(join(dst, 'xmermaid_wasm_bg.wasm')) + ').');
    return;
  }

  // Publish the complete generated directory by same-filesystem changes.
  // The package manifest and npm lock intentionally remain registry-backed.
  const tmp = mkdtempSync(join(dirname(dst), '.xmermaid-local-'));
  const next = join(tmp, 'next');
  const backup = join(tmp, 'previous');
  let swapped = false, previous = false;
  try {
    cpSync(src, next, { recursive: true });
    if (treeHash(next) !== expected) throw Error('Local SDK build changed during copying.');
    if (existsSync(dst)) {
      renameSync(dst, backup);
      previous = true;
    }
    renameSync(next, dst);
    swapped = true;
    if (treeHash(dst) !== expected) throw Error('Local SDK readback fingerprint did not match.');
  } catch (error) {
    if (swapped) renameSync(dst, next);
    if (previous) renameSync(backup, dst);
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log('Local SDK active (WASM ' + hash(join(dst, 'xmermaid_wasm_bg.wasm')) + ').');
}

try {
  check();
} catch (error) {
  console.error('Could not enable the local SDK: ' + error.message);
  console.error('Install Live dependencies, and build the sibling xmermaid project first.');
  process.exitCode = 1;
}
