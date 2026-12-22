import { randomBytes, randomUUID } from 'node:crypto';
import { realpath, unlink } from 'node:fs/promises';
import * as vscode from 'vscode';
import discovery from './bridge-discovery.cjs';
import relayInstaller from './relay-install.cjs';
import { McpBridge } from './mcp-bridge.js';

/** Owns pairing state and endpoint announcements for the local VS Code host. */
export class BridgePairing {
  private pairing?: Promise<{ file: string; key: string }>;
  private readonly instance = randomUUID();
  private announcement?: string;
  private starting?: Promise<void>;

  constructor(private readonly context: vscode.ExtensionContext, private readonly bridge: McpBridge) {}

  private async credentials(): Promise<{ file: string; key: string }> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before starting the DevForge bridge.');
    if (!this.pairing) this.pairing = (async () => {
      let key = await this.context.secrets.get('devforge.localPairingKey');
      if (!key || !/^[0-9a-f]{64}$/.test(key)) {
        key = randomBytes(32).toString('hex');
        await this.context.secrets.store('devforge.localPairingKey', key);
      }
      return { file: vscode.Uri.joinPath(this.context.globalStorageUri, 'bridge-v1.json').fsPath, key };
    })();
    try { return await this.pairing; }
    catch (error) { this.pairing = undefined; throw error; }
  }

  async start(): Promise<void> {
    if (this.starting) return this.starting;
    this.starting = this.startOnce();
    try { await this.starting; } finally { this.starting = undefined; }
  }
  private async startOnce(): Promise<void> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length !== 1 || folders[0].uri.scheme !== 'file') throw new Error('Open one trusted local project to start the DevForge bridge.');
    const pairing = await this.credentials();
    const workspace = await realpath(folders[0].uri.fsPath);
    await this.installRelay();
    await this.bridge.start();
    const file = vscode.Uri.joinPath(this.context.globalStorageUri, 'bridge-registry', `${this.instance}.json`).fsPath;
    try {
      await discovery.publish(file, pairing.key, { ...this.bridge.config, workspace });
      this.announcement = file;
      // Preserve the old announcement for configurations copied before this release.
      await discovery.publish(pairing.file, pairing.key, this.bridge.config);
      await this.context.globalState.update('devforge.autoStartPairedBridge', true);
    } catch (error) { await unlink(file).catch(() => {}); this.announcement = undefined; this.bridge.dispose(); throw error; }
  }

  async restore(): Promise<boolean> {
    if (!vscode.workspace.isTrusted || this.context.globalState.get<boolean>('devforge.autoStartPairedBridge') === false) return false;
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length !== 1 || folders[0].uri.scheme !== 'file') return false;
    const key = await this.context.secrets.get('devforge.localPairingKey');
    if (!key || !/^[0-9a-f]{64}$/.test(key)) return false;
    await this.start(); return true;
  }

  async stop(disableRestore = false): Promise<void> {
    if (this.starting) await this.starting.catch(() => {});
    if (disableRestore) await this.context.globalState.update('devforge.autoStartPairedBridge', false);
    const file = this.announcement; this.announcement = undefined;
    if (file) await unlink(file).catch(() => {});
    this.bridge.dispose();
  }

  async relayConfig(): Promise<{ command: string; args: string[]; env: Record<string, string> }> {
    const pairing = await this.credentials();
    await this.start();
    return {
      command: process.execPath,
      args: [vscode.Uri.joinPath(this.context.globalStorageUri, 'relay', 'relay-launcher.cjs').fsPath],
      env: { ELECTRON_RUN_AS_NODE: '1', DEVFORGE_DISCOVERY_FILE: pairing.file, DEVFORGE_DISCOVERY_DIR: vscode.Uri.joinPath(this.context.globalStorageUri, 'bridge-registry').fsPath, DEVFORGE_PAIRING_KEY: pairing.key }
    };
  }

  private async installRelay(): Promise<void> {
    const source = vscode.Uri.joinPath(this.context.extensionUri, 'dist').fsPath;
    const target = vscode.Uri.joinPath(this.context.globalStorageUri, 'relay').fsPath;
    await relayInstaller.install(source, target);
  }
}
