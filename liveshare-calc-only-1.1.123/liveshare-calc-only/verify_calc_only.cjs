// Verifies the delivered calc-only tree.
//
//   node verify_calc_only.cjs
//   node verify_calc_only.cjs --tree <extension folder> --stock <pristine extension.js>
//
// Checks performed:
//   1. the bundle parses;
//   2. no legacy payload marker survives anywhere in the bundle;
//   3. exactly one calc-only block exists and it carries exactly one fixed target;
//   4. removing that block reproduces the pristine stock bundle byte-for-byte;
//   5. manifest.json still records the sha256 of the shipped bundle.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const here = __dirname;
const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const tree = argOf('--tree', path.join(here, 'ms-vsliveshare.vsliveshare-1.1.123'));
const bundlePath = argOf('--bundle', path.join(tree, 'extension.js'));
const stockPath = argOf('--stock', path.join(here, 'stock-extension.js'));
const manifestPath = path.join(tree, 'manifest.json');

const BLOCK_START = '/* calc-only PoC:';
const BLOCK_END = '__sb.show()}';

const LEGACY = [
  ['legacy command namespace', /livesharepoc\./],
  ['legacy button guards', /__lsPoc(?:Btn|BtnLive)/],
  ['extension corruption marker', /LS-POC-CORRUPT/],
  ['PowerShell downloader', /Net\.WebClient|DownloadFile\(/],
  ['shell downloader', /curl\s+-s\s+-o/],
  ['payload host', /workers\.dev|staraledreamer/],
  ['dropped artifact', /output\.exe|thedream\.exe|dream\.exe/],
  ['hidden Start-Process', /Start-Process/],
  ['Startup persistence path', /Start Menu\/Programs\/Startup|Startup\\/],
  ['log scrubbing targets', /AppData\/Roaming\/Code\/logs|\.vscode-liveshare\/Logs/],
  ['legacy recon helpers', /__recon|__users3|__rm\b/],
];

let failed = false;
const report = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failed = true;
};

const src = fs.readFileSync(bundlePath, 'utf8');
const sha = crypto.createHash('sha256').update(src).digest('hex');
console.log(`bundle: ${bundlePath}`);
console.log(`size:   ${src.length} chars`);
console.log(`sha256: ${sha}\n`);

try {
  new vm.Script(src);
  report('bundle parses', true);
} catch (error) {
  report('bundle parses', false, error.message);
}

for (const [label, pattern] of LEGACY) {
  report(`no ${label}`, !pattern.test(src));
}

const blockStartAt = src.indexOf(BLOCK_START);
const blockEndAt = src.indexOf(BLOCK_END, blockStartAt);
const block = blockStartAt >= 0 && blockEndAt >= 0 ? src.slice(blockStartAt, blockEndAt + BLOCK_END.length) : '';

const blockCount = (src.split(BLOCK_START).length - 1);
report('exactly one calc block', blockCount === 1, `found ${blockCount}`);
report('one fixed Calculator target', (src.match(/Microsoft\.WindowsCalculator_8wekyb3d8bbwe!App/g) || []).length === 1);
report('one runtime executable', (src.match(/runtimeExecutable/g) || []).length === 1);
report('no free-form argv handling in block', !!block && !/argv|runtimeArgs\.push/.test(block));
report('no download API in block', !!block && !/https?:\/\/|fetch\(|http\.request/.test(block));

if (fs.existsSync(stockPath)) {
  const stock = fs.readFileSync(stockPath, 'utf8');
  if (!block) {
    report('block boundaries located', false);
  } else {
    const base = src.slice(0, blockStartAt) + src.slice(blockEndAt + BLOCK_END.length);
    report('bundle == stock + one block', base === stock, `base ${crypto.createHash('sha256').update(base).digest('hex').slice(0, 16)} stock ${crypto.createHash('sha256').update(stock).digest('hex').slice(0, 16)}`);
  }
} else {
  console.log(`SKIP  stock comparison (no ${stockPath})`);
}

if (fs.existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const recorded = manifest['extension.js'];
    report('manifest hash matches bundle', recorded === sha, recorded ? `manifest ${recorded.slice(0, 16)}` : 'entry missing');
  } catch (error) {
    report('manifest parses', false, error.message);
  }
} else {
  console.log(`SKIP  manifest check (no ${manifestPath})`);
}

console.log(failed ? '\nRESULT: FAILED' : '\nRESULT: OK - calc-only tree verified');
process.exit(failed ? 1 : 0);
