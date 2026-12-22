// Local MCP stdio-to-HTTP relay. It does not provide filesystem or editor access.
// The VS Code extension owns authorization and all tools.
const readline = require('node:readline');
const fs = require('node:fs/promises');
const path = require('node:path');
const discovery = require('./bridge-discovery.cjs');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const endpoint = process.env.DEVFORGE_MCP_URL || '';
const token = process.env.DEVFORGE_MCP_TOKEN || '';
const discoveryFile = process.env.DEVFORGE_DISCOVERY_FILE || '';
const discoveryDir = process.env.DEVFORGE_DISCOVERY_DIR || '';
const pairingKey = process.env.DEVFORGE_PAIRING_KEY || '';
const paired = !!discoveryFile && /^[0-9a-f]{64}$/.test(pairingKey);
const registered = !!discoveryDir && /^[0-9a-f]{64}$/.test(pairingKey);
if (!registered && !paired && (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/mcp$/.test(endpoint) || !/^[0-9a-f]{64}$/.test(token))) {
  process.stderr.write('DevForge: invalid local bridge configuration. Copy a fresh configuration from VS Code.\n');
  process.exit(1);
}

let protocolVersion;
let startup;
let retryAfter = 0;
async function registeredHost(directory) {
  try { return await discovery.select(directory, pairingKey, process.cwd()); }
  catch (error) {
    const noHost = error?.message === 'No running DevForge host matches this project.' || error?.code === 'ENOENT';
    const editor = process.env.DEVFORGE_EDITOR_EXECUTABLE;
    if (!noHost || !editor || !path.isAbsolute(editor)) throw error;
    if (!startup && Date.now() < retryAfter) throw new Error('DevForge could not start recently. Check the editor and try again shortly.');
    if (!startup) {
      startup = (async () => {
        // An editor must not inherit the assistant's credentials or the relay key.
        // Pass only ordinary OS/session variables needed to start a local GUI.
        const allowed = new Set(['PATH', 'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'PATHEXT', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN', 'OS', 'HOME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS']);
        const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
        await new Promise((resolve, reject) => {
          const child = spawn(editor, [process.cwd(), '--new-window'], { detached: true, stdio: 'ignore', env, windowsHide: false });
          child.once('error', reject); child.once('spawn', () => { child.unref(); resolve(); });
        });
        const deadline = Date.now() + 30000;
        do {
          await new Promise(resolve => setTimeout(resolve, 500));
          try { return await discovery.select(directory, pairingKey, process.cwd()); }
          catch (failure) { if (failure?.message !== 'No running DevForge host matches this project.' && failure?.code !== 'ENOENT') throw failure; }
        } while (Date.now() < deadline);
        throw new Error('DevForge opened, but its paired bridge did not become available. Check workspace trust and the editor status.');
      })();
    }
    try { const host = await startup; retryAfter = 0; return host; }
    catch (failure) { retryAfter = Date.now() + 5000; throw failure; }
    finally { startup = undefined; }
  }
}
async function forward(line) {
  let message;
  try { message = JSON.parse(line); }
  catch { return; }
  if (!message || typeof message !== 'object' || Array.isArray(message)) return;
  const id = message.id;
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const tool = message.method === 'tools/call' && typeof message.params?.name === 'string' ? message.params.name : undefined;
  const traceId = tool ? randomUUID() : undefined;
  const start = performance.now();
  let active;
  let diagnosticsAvailable = false;
  const report = (outcome, responseBytes) => {
    if (!tool || !traceId || !active || !diagnosticsAvailable) return;
    const elapsedMs = Math.max(0, Math.round(performance.now() - start));
    const payload = { version: 1, traceId, tool, outcome, elapsedMs, requestBytes: Buffer.byteLength(line, 'utf8'), ...(responseBytes === undefined ? {} : { responseBytes }) };
    // Internal, best-effort telemetry; never delays or changes the tool result.
    void fetch(active.url.replace(/\/mcp$/, '/internal/relay-metrics'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: active.headers.Authorization }, body: JSON.stringify(payload), signal: AbortSignal.timeout(3000) }).then(response => { if (!response.ok) process.stderr.write(`DevForge diagnostics: relay measurement rejected (HTTP ${response.status}).\n`); }).catch(() => { process.stderr.write('DevForge diagnostics: relay measurement could not reach the editor.\n'); });
  };
  try {
    if (Buffer.byteLength(line, 'utf8') > 65536) throw new Error('Request exceeds the size limit.');
    const siblingRegistry = paired ? path.join(path.dirname(discoveryFile), 'bridge-registry') : '';
    const migrated = siblingRegistry && await fs.stat(siblingRegistry).then(value => value.isDirectory()).catch(() => false);
    active = registered || migrated ? await registeredHost(discoveryDir || siblingRegistry) : paired ? await discovery.read(discoveryFile, pairingKey) : { url: endpoint, headers: { Authorization: `Bearer ${token}` } };
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: active.headers.Authorization };
    if (traceId) headers['X-DevForge-Trace-Id'] = traceId;
    if (protocolVersion) headers['MCP-Protocol-Version'] = protocolVersion;
    const response = await fetch(active.url, { method: 'POST', headers, body: line });
    diagnosticsAvailable = response.headers.get('x-devforge-diagnostics') === '1';
    if (response.status === 202 || response.status === 204) return;
    if (!response.ok) throw new Error(`Local bridge returned HTTP ${response.status}.`);
    const responseText = await response.text();
    const answer = JSON.parse(responseText);
    if (message.method === 'initialize' && typeof answer?.result?.protocolVersion === 'string') protocolVersion = answer.result.protocolVersion;
    if (hasId) process.stdout.write(`${JSON.stringify(answer)}\n`);
    report('http_response', Buffer.byteLength(responseText, 'utf8'));
  } catch (error) {
    if (hasId) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: error instanceof Error ? error.message : 'Local bridge unavailable.' } })}\n`);
    report('transport_error');
  }
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', line => { void forward(line); });
