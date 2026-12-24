// Measure the real schema weight of ArtCraft MCP tools.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { APPS } = require('../lib/apps');
const { resolveCli } = require('../lib/resolve');

const REGISTRY = path.join(__dirname, '..', 'registry');
const ROOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'artcraft-mcp-probe-roots-'));

// Apps with sandboxed MCP servers now require read/write roots. Try the plain
// form first, then the two root flag spellings used across the suite.
const VARIANTS = [
  ['plain', ['mcp']],
  ['automation-roots', ['mcp', '--automation-read-root', ROOTS, '--automation-write-root', ROOTS]],
  ['read-write-roots', ['mcp', '--read-root', ROOTS, '--write-root', ROOTS]],
];

const TARGETS = APPS.map((app) => [app.label, resolveCli(app)]);

const INIT = JSON.stringify({
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'measure', version: '1.0' } },
});

function attempt(exe, args, timeoutMs = 25000) {
  return new Promise((resolve) => {
    const p = spawn(exe, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '', err = '', settled = false, timer = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { p.kill(); } catch (e) {}
      resolve(value);
    };
    timer = setTimeout(() => finish({ error: 'timeout' }), timeoutMs);
    p.stderr.on('data', (d) => { err += d.toString('utf8'); if (err.length > 4000) err = err.slice(-4000); });
    p.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        let m; try { m = JSON.parse(line); } catch (e) { continue; }
        if (m.id === 1) {
          if (m.error) {
            finish({ error: (JSON.stringify(m.error).slice(0, 240) + (err.trim() ? ' / ' + err.trim().slice(0, 240) : '')) });
            return;
          }
          if (m.result) {
            p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
            p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
          }
        } else if (m.id === 2) {
          if (m.error || !m.result || !Array.isArray(m.result.tools)) {
            finish({ error: JSON.stringify(m.error || m.result || {}).slice(0, 300) });
            return;
          }
          finish({ tools: m.result.tools });
        }
      }
    });
    p.stdin.on('error', () => {});
    p.on('error', (e) => finish({ error: 'spawn: ' + e.message }));
    p.on('exit', (code) => finish({
      error: 'exit ' + code + (err.trim() ? ': ' + err.trim().slice(0, 240) : ''),
    }));
    p.stdin.write(INIT + '\n');
  });
}

async function measure(label, exe) {
  const errors = [];
  for (const [via, args] of VARIANTS) {
    const r = await attempt(exe, args);
    if (r.tools) return { label, tools: r.tools, via };
    errors.push(`${via}: ${r.error}`);
  }
  return { label, error: errors.join(' | ') };
}

(async () => {
  let totalTools = 0, totalBytes = 0, measured = 0;
  for (const [label, exe] of TARGETS) {
    if (!exe) { console.log(`${label.padEnd(14)} NOT INSTALLED`); continue; }
    const r = await measure(label, exe);
    if (r.error) { console.log(`${label.padEnd(14)} FAILED ${r.error}`); continue; }
    const json = JSON.stringify(r.tools);
    const bytes = Buffer.byteLength(json, 'utf8');
    fs.mkdirSync(REGISTRY, { recursive: true });
    fs.writeFileSync(path.join(REGISTRY, `${label}.json`), json, 'utf8');
    totalTools += r.tools.length; totalBytes += bytes; measured++;
    console.log(
      `${label.padEnd(14)} tools=${String(r.tools.length).padStart(4)}  ` +
      `schema=${(bytes / 1024).toFixed(1).padStart(7)} KB  ` +
      `avg=${String(Math.round(bytes / r.tools.length)).padStart(5)} B/tool  via=${r.via}`
    );
  }
  console.log(`\nMEASURED       apps=${measured}  tools=${totalTools}  schema=${(totalBytes / 1024).toFixed(1)} KB`);
  console.log('token estimate (~4 bytes/token for JSON):');
  console.log(`  full tools/list as token text ~= ${Math.round(totalBytes / 4).toLocaleString()} tokens`);
  if (totalTools) {
    const perTool = totalBytes / totalTools;
    console.log(`  per-tool average = ${Math.round(perTool)} bytes = ~${Math.round(perTool / 4)} tokens`);
  }
  try { fs.rmSync(ROOTS, { recursive: true, force: true }); } catch (e) { /* ignore */ }
})();
