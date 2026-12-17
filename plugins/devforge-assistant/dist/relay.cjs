"use strict";
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};

// apps/vscode-extension/src/bridge-discovery.cjs
var require_bridge_discovery = __commonJS({
  "apps/vscode-extension/src/bridge-discovery.cjs"(exports2, module2) {
    "use strict";
    var crypto = require("node:crypto");
    var fs2 = require("node:fs/promises");
    var path2 = require("node:path");
    var urlPattern = /^http:\/\/127\.0\.0\.1:\d{1,5}\/mcp$/;
    function keyBytes(key) {
      if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)) throw new Error("Invalid pairing key.");
      return Buffer.from(key, "hex");
    }
    async function publish(file, key, config) {
      if (!urlPattern.test(config.url) || !/^Bearer [a-f0-9]{64}$/.test(config.headers?.Authorization || "")) throw new Error("Invalid local endpoint.");
      const nonce = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", keyBytes(key), nonce);
      const body = Buffer.concat([cipher.update(JSON.stringify(config), "utf8"), cipher.final()]);
      const envelope = JSON.stringify({ version: 1, nonce: nonce.toString("base64"), body: body.toString("base64"), tag: cipher.getAuthTag().toString("base64") });
      await fs2.mkdir(path2.dirname(file), { recursive: true, mode: 448 });
      const temp = `${file}.${crypto.randomBytes(8).toString("hex")}.tmp`;
      try {
        await fs2.writeFile(temp, envelope, { mode: 384, flag: "wx" });
        await fs2.rename(temp, file);
      } finally {
        await fs2.unlink(temp).catch(() => {
        });
      }
    }
    async function read(file, key) {
      const raw = await fs2.readFile(file, "utf8");
      if (raw.length > 4096) throw new Error("Invalid bridge announcement.");
      const envelope = JSON.parse(raw);
      if (envelope.version !== 1 || typeof envelope.nonce !== "string" || typeof envelope.body !== "string" || typeof envelope.tag !== "string") throw new Error("Invalid bridge announcement.");
      const nonce = Buffer.from(envelope.nonce, "base64"), tag = Buffer.from(envelope.tag, "base64");
      if (nonce.length !== 12 || tag.length !== 16) throw new Error("Invalid bridge announcement.");
      const decipher = crypto.createDecipheriv("aes-256-gcm", keyBytes(key), nonce);
      decipher.setAuthTag(tag);
      const config = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.body, "base64")), decipher.final()]).toString("utf8"));
      if (!urlPattern.test(config.url) || !/^Bearer [a-f0-9]{64}$/.test(config.headers?.Authorization || "")) throw new Error("Invalid local endpoint.");
      return config;
    }
    async function select(directory, key, workingDirectory) {
      const normalize = (value) => process.platform === "win32" ? value.toLowerCase() : value;
      const cwd = normalize(await fs2.realpath(workingDirectory));
      const names = (await fs2.readdir(directory)).filter((name) => /^[a-f0-9-]{36}\.json$/.test(name));
      if (names.length > 256) throw new Error("Too many bridge announcements; clean up the registry.");
      const candidates = [];
      async function candidate(name) {
        try {
          const config = await read(path2.join(directory, name), key);
          if (typeof config.workspace !== "string" || !path2.isAbsolute(config.workspace)) return;
          const root = normalize(await fs2.realpath(config.workspace));
          const relative = path2.relative(root, cwd);
          if (relative === ".." || relative.startsWith(`..${path2.sep}`) || path2.isAbsolute(relative)) return;
          const response = await fetch(config.url, { method: "GET", headers: config.headers, signal: AbortSignal.timeout(750) });
          if (response.status === 405) candidates.push({ root, config });
        } catch {
        }
      }
      for (let i = 0; i < names.length; i += 16) await Promise.all(names.slice(i, i + 16).map(candidate));
      candidates.sort((a, b) => b.root.length - a.root.length);
      if (!candidates.length) throw new Error("No running DevForge host matches this project.");
      if (candidates.length > 1 && candidates[0].root.length === candidates[1].root.length) throw new Error("More than one DevForge window matches this project. Close one or choose a single host.");
      return candidates[0].config;
    }
    module2.exports = { publish, read, select };
  }
});

// apps/vscode-extension/src/stdio-proxy.cjs
var require_stdio_proxy = __commonJS({
  "apps/vscode-extension/src/stdio-proxy.cjs"() {
    "use strict";
    var readline = require("node:readline");
    var fs2 = require("node:fs/promises");
    var path2 = require("node:path");
    var discovery = require_bridge_discovery();
    var { spawn } = require("node:child_process");
    var { randomUUID } = require("node:crypto");
    var { performance } = require("node:perf_hooks");
    var endpoint = process.env.DEVFORGE_MCP_URL || "";
    var token = process.env.DEVFORGE_MCP_TOKEN || "";
    var discoveryFile = process.env.DEVFORGE_DISCOVERY_FILE || "";
    var discoveryDir = process.env.DEVFORGE_DISCOVERY_DIR || "";
    var pairingKey = process.env.DEVFORGE_PAIRING_KEY || "";
    var paired = !!discoveryFile && /^[0-9a-f]{64}$/.test(pairingKey);
    var registered = !!discoveryDir && /^[0-9a-f]{64}$/.test(pairingKey);
    if (!registered && !paired && (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/mcp$/.test(endpoint) || !/^[0-9a-f]{64}$/.test(token))) {
      process.stderr.write("DevForge: invalid local bridge configuration. Copy a fresh configuration from VS Code.\n");
      process.exit(1);
    }
    var protocolVersion;
    var startup;
    var retryAfter = 0;
    async function registeredHost(directory) {
      try {
        return await discovery.select(directory, pairingKey, process.cwd());
      } catch (error) {
        const noHost = error?.message === "No running DevForge host matches this project." || error?.code === "ENOENT";
        const editor = process.env.DEVFORGE_EDITOR_EXECUTABLE;
        if (!noHost || !editor || !path2.isAbsolute(editor)) throw error;
        if (!startup && Date.now() < retryAfter) throw new Error("DevForge could not start recently. Check the editor and try again shortly.");
        if (!startup) {
          startup = (async () => {
            const allowed = /* @__PURE__ */ new Set(["PATH", "SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMDATA", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "HOMEDRIVE", "HOMEPATH", "USERNAME", "USERDOMAIN", "OS", "HOME", "SHELL", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]);
            const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.has(name.toUpperCase())));
            await new Promise((resolve, reject) => {
              const child = spawn(editor, [process.cwd(), "--new-window"], { detached: true, stdio: "ignore", env, windowsHide: false });
              child.once("error", reject);
              child.once("spawn", () => {
                child.unref();
                resolve();
              });
            });
            const deadline = Date.now() + 3e4;
            do {
              await new Promise((resolve) => setTimeout(resolve, 500));
              try {
                return await discovery.select(directory, pairingKey, process.cwd());
              } catch (failure) {
                if (failure?.message !== "No running DevForge host matches this project." && failure?.code !== "ENOENT") throw failure;
              }
            } while (Date.now() < deadline);
            throw new Error("DevForge opened, but its paired bridge did not become available. Check workspace trust and the editor status.");
          })();
        }
        try {
          const host = await startup;
          retryAfter = 0;
          return host;
        } catch (failure) {
          retryAfter = Date.now() + 5e3;
          throw failure;
        } finally {
          startup = void 0;
        }
      }
    }
    async function forward(line) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (!message || typeof message !== "object" || Array.isArray(message)) return;
      const id = message.id;
      const hasId = Object.prototype.hasOwnProperty.call(message, "id");
      const tool = message.method === "tools/call" && typeof message.params?.name === "string" ? message.params.name : void 0;
      const traceId = tool ? randomUUID() : void 0;
      const start = performance.now();
      let active;
      let diagnosticsAvailable = false;
      const report = (outcome, responseBytes) => {
        if (!tool || !traceId || !active || !diagnosticsAvailable) return;
        const elapsedMs = Math.max(0, Math.round(performance.now() - start));
        const payload = { version: 1, traceId, tool, outcome, elapsedMs, requestBytes: Buffer.byteLength(line, "utf8"), ...responseBytes === void 0 ? {} : { responseBytes } };
        void fetch(active.url.replace(/\/mcp$/, "/internal/relay-metrics"), { method: "POST", headers: { "Content-Type": "application/json", Authorization: active.headers.Authorization }, body: JSON.stringify(payload), signal: AbortSignal.timeout(3e3) }).then((response) => {
          if (!response.ok) process.stderr.write(`DevForge diagnostics: relay measurement rejected (HTTP ${response.status}).
`);
        }).catch(() => {
          process.stderr.write("DevForge diagnostics: relay measurement could not reach the editor.\n");
        });
      };
      try {
        if (Buffer.byteLength(line, "utf8") > 65536) throw new Error("Request exceeds the size limit.");
        const siblingRegistry = paired ? path2.join(path2.dirname(discoveryFile), "bridge-registry") : "";
        const migrated = siblingRegistry && await fs2.stat(siblingRegistry).then((value) => value.isDirectory()).catch(() => false);
        active = registered || migrated ? await registeredHost(discoveryDir || siblingRegistry) : paired ? await discovery.read(discoveryFile, pairingKey) : { url: endpoint, headers: { Authorization: `Bearer ${token}` } };
        const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: active.headers.Authorization };
        if (traceId) headers["X-DevForge-Trace-Id"] = traceId;
        if (protocolVersion) headers["MCP-Protocol-Version"] = protocolVersion;
        const response = await fetch(active.url, { method: "POST", headers, body: line });
        diagnosticsAvailable = response.headers.get("x-devforge-diagnostics") === "1";
        if (response.status === 202 || response.status === 204) return;
        if (!response.ok) throw new Error(`Local bridge returned HTTP ${response.status}.`);
        const responseText = await response.text();
        const answer = JSON.parse(responseText);
        if (message.method === "initialize" && typeof answer?.result?.protocolVersion === "string") protocolVersion = answer.result.protocolVersion;
        if (hasId) process.stdout.write(`${JSON.stringify(answer)}
`);
        report("http_response", Buffer.byteLength(responseText, "utf8"));
      } catch (error) {
        if (hasId) process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32e3, message: error instanceof Error ? error.message : "Local bridge unavailable." } })}
`);
        report("transport_error");
      }
    }
    var input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
    input.on("line", (line) => {
      void forward(line);
    });
  }
});

// plugins/devforge-assistant/src/relay.cjs
var fs = require("node:fs");
var os = require("node:os");
var path = require("node:path");
try {
  const cache = path.resolve(__dirname, "..", "..", "..", "..");
  const installedHome = path.basename(cache).toLowerCase() === "cache" && path.basename(path.dirname(cache)).toLowerCase() === "plugins" ? path.dirname(path.dirname(cache)) : void 0;
  const codexHome = process.env.CODEX_HOME || installedHome || path.join(os.homedir(), ".codex");
  const directory = path.join(codexHome, "devforge");
  const file = path.join(directory, "connection.json");
  const directoryInfo = fs.lstatSync(directory);
  const fileInfo = fs.lstatSync(file);
  if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink() || !fileInfo.isFile() || fileInfo.isSymbolicLink() || fileInfo.size > 8192) throw new Error("Invalid local connection.");
  if (process.platform !== "win32" && (fileInfo.mode & 63) !== 0) throw new Error("Local connection permissions are too broad.");
  const connection = JSON.parse(fs.readFileSync(file, "utf8"));
  if (connection.version !== 1 || !/^[a-f0-9]{64}$/.test(connection.key) || !path.isAbsolute(connection.file) || !path.isAbsolute(connection.directory) || !path.isAbsolute(connection.workspace)) throw new Error("Invalid local connection.");
  process.chdir(fs.realpathSync(connection.workspace));
  process.env.DEVFORGE_DISCOVERY_FILE = connection.file;
  process.env.DEVFORGE_DISCOVERY_DIR = connection.directory;
  process.env.DEVFORGE_PAIRING_KEY = connection.key;
  if (connection.editor !== void 0 && (typeof connection.editor !== "string" || !path.isAbsolute(connection.editor))) throw new Error("Invalid editor path.");
  if (connection.editor) process.env.DEVFORGE_EDITOR_EXECUTABLE = connection.editor;
  else delete process.env.DEVFORGE_EDITOR_EXECUTABLE;
  require_stdio_proxy();
} catch {
  process.stderr.write("DevForge: local pairing is unavailable. Open a trusted project in DevForge and run DevForge: Pair Assistant Plugin.\n");
  process.exitCode = 1;
}
