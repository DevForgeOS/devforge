import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

// Assemble an isolated local evaluation build from an upstream Windows package
// and an already unpacked DevForge internal VSIX. Never replace an existing build.
const [editorArg, extensionArg, outputArg] = process.argv.slice(2);
if (!editorArg || !extensionArg || !outputArg || process.argv.length !== 5) {
  throw new Error('Usage: node assemble-windows.mjs <packaged-editor> <unpacked-internal-extension> <new-output-directory>');
}
const editor = resolve(editorArg), extension = resolve(extensionArg), output = resolve(outputArg);
if ([editor, extension].some(source => output === source || output.startsWith(source + sep) || source.startsWith(output + sep))) {
  throw new Error('The output must be separate from both inputs.');
}
await stat(join(editor, 'Code - OSS.exe'));
await stat(join(editor, 'resources', 'app', 'out', 'vs', 'code', 'electron-browser', 'workbench', 'workbench.html'));
const workbench = await readFile(join(editor, 'resources', 'app', 'out', 'vs', 'workbench', 'workbench.desktop.main.js'), 'utf8');
if (!['devforge.nativeSearch.capture', 'devforge.nativeSearch.guidance'].every(command => workbench.includes(command))) throw new Error('The packaged editor does not contain the current DevForge native-search and guidance integration.');
const manifest = JSON.parse(await readFile(join(extension, 'package.json'), 'utf8'));
if (manifest.publisher !== 'EonsofStupid' || manifest.name !== 'devforge-internal') throw new Error('Expected the DevForge internal extension.');
await stat(join(extension, 'dist', 'extension.cjs'));
await mkdir(output); // Deliberately fails if the destination already exists.
await cp(editor, output, { recursive: true, errorOnExist: true, force: false });
await cp(extension, join(output, 'resources', 'app', 'extensions', 'devforge-internal'), { recursive: true, errorOnExist: true, force: false });
await mkdir(join(output, 'data')); // Code - OSS portable mode uses its own profile.
await writeFile(join(output, 'DEVFORGE-LOCAL-BUILD.txt'), `DevForge internal evaluation build ${manifest.version}\r\n\r\nOpen Code - OSS.exe, then open a trusted local project.\r\nUse Ctrl+Shift+H, enter a search and replacement, then choose the native\r\nReplace All control to review proposed changes before applying them.\r\n\r\nThis unsigned local build is not a public release. Its data folder keeps\r\nits settings and extensions separate from an existing VS Code installation.\r\nLive assistant-chat integration and token savings are not yet established.\r\n`);
console.log(`Assembled local internal build: ${output}`);
