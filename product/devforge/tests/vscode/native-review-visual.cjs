const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const root = process.env.DEVFORGE_VSCODE_DEV_ROOT;
if (!root) throw new Error('Set DEVFORGE_VSCODE_DEV_ROOT to the built, patched Code - OSS checkout');
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const singleMatch = process.env.DEVFORGE_TEST_SINGLE_MATCH === '1';
const needle = singleMatch ? 'old wording' : 'DevForge';
const replacement = singleMatch ? 'reviewed wording' : 'DevForge_Review_Test';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const availablePort = requested => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(requested || 0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(error => error ? reject(error) : resolve(port));
  });
});
(async () => {
  fs.mkdirSync('work', { recursive: true });
  const testRoot = fs.mkdtempSync(path.resolve('work/native-review-visual-'));
  const workspace = path.join(testRoot, 'project');
  const packaged = process.env.DEVFORGE_TEST_PACKAGED === '1';
  const portable = path.join(testRoot, 'portable');
  const profile = packaged ? path.join(portable, 'user-data') : path.join(testRoot, 'profile');
  fs.mkdirSync(workspace);
  if (singleMatch) {
    fs.writeFileSync(path.join(workspace, 'README.md'), 'DevForge guided review example.\r\nThe old wording is ready for review.\r\n');
  } else {
    const archive = path.join(testRoot, 'project.tar');
    execFileSync('git', ['archive', 'HEAD', '-o', archive]);
    execFileSync('tar', ['-xf', archive, '-C', workspace]);
  }
  fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
  fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({ 'window.dialogStyle': 'custom', ...(process.env.DEVFORGE_TEST_ASSIST_OFF === '1' ? { 'devforge.assist.visualGuidance': false } : {}), ...(process.env.DEVFORGE_TEST_THEME ? { 'workbench.colorTheme': process.env.DEVFORGE_TEST_THEME } : {}) }));
  const readmePath = path.join(workspace, 'README.md');
  const beforeReadme = fs.readFileSync(readmePath, 'utf8');
  const port = await availablePort(process.env.DEVFORGE_UI_TEST_PORT ? Number(process.env.DEVFORGE_UI_TEST_PORT) : 0);
  const executable = process.env.DEVFORGE_VSCODE_EXECUTABLE || path.join(root, '.build/electron/Code - OSS.exe');
  const env = { ...process.env };
  if (packaged) { delete env.VSCODE_DEV; delete env.NODE_ENV; env.VSCODE_PORTABLE = portable; }
  else { env.VSCODE_DEV = '1'; env.NODE_ENV = 'development'; }
  const editorLog = fs.openSync(path.join(testRoot, 'editor.log'), 'w');
  const extension = process.env.DEVFORGE_TEST_EXTENSION || path.resolve('apps/vscode-extension');
  const proc = spawn(executable, [...(packaged ? [] : [root]), workspace, '--new-window', '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', `--remote-debugging-port=${port}`, '--user-data-dir=' + profile, '--extensions-dir=' + path.join(testRoot, 'extensions'), ...(packaged ? [] : ['--extensionDevelopmentPath=' + extension])], { env, stdio: ['ignore', editorLog, editorLog], windowsHide: true });
  let exited;
  proc.on('exit', (code, signal) => { exited = { code, signal }; });
  let browser;
  try {
    for (let i = 0; i < 100 && !browser && !exited; i++) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await wait(500); } }
    if (!browser) throw new Error(`Editor did not start (${JSON.stringify(exited)}); see ${path.join(testRoot, 'editor.log')}`);
    await wait(15000);
    const pages = browser.contexts().flatMap(context => context.pages());
    const page = pages.find(item => item.url().includes(packaged ? 'workbench.html' : 'workbench-dev.html'));
    if (!page) throw new Error('Editor workbench did not appear');
    if (process.env.DEVFORGE_TEST_GUIDE_CANCEL === '1') {
      await page.keyboard.press('Control+Shift+H');
      try { await page.locator('.devforge-assist-frame').waitFor({ state: 'visible', timeout: 30000 }); } catch (error) { await page.screenshot({ path: path.join(testRoot, 'guide-start-failed.png') }); console.error((await page.locator('body').innerText()).slice(-3000)); throw error; }
      await page.locator('.spotlight-callout').waitFor({ state: 'visible', timeout: 30000 });
      let guide;
      for (let attempt = 0; attempt < 120 && !guide; attempt++) {
        for (const item of browser.contexts().flatMap(context => context.pages())) {
          if (item.url() !== 'about:blank') continue;
          for (const frame of item.frames()) {
            if (await frame.getByRole('heading', { name: 'Find and replace, guided' }).count().catch(() => 0)) { guide = frame; break; }
          }
          if (guide) break;
        }
        if (!guide) await wait(500);
      }
      if (!guide) {
        for (const [index, item] of browser.contexts().flatMap(context => context.pages()).entries()) {
          console.error('Guide investigation page', index, item.url(), 'frames', item.frames().map(frame => frame.url()));
          await item.screenshot({ path: path.join(testRoot, `guide-missing-${index}.png`) }).catch(() => {});
        }
        throw new Error('Guidance did not open in a separate window');
      }
      await guide.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.locator('.devforge-assist-frame').waitFor({ state: 'detached', timeout: 30000 });
      if (await page.locator('.spotlight-overlay').count()) throw new Error('Native spotlight remained after cancellation');
      if (await page.locator('.devforge-guidance-message, .search-view.devforge-guidance-inputs, .search-view.devforge-guidance-results').count()) throw new Error('Search guidance remained after cancellation');
      if (fs.readFileSync(readmePath, 'utf8') !== beforeReadme) throw new Error('Guidance cancellation changed the file');
      console.log('PASS guide cancellation removes Assist cues and preserves files');
      return;
    }
    if (process.env.DEVFORGE_TEST_GUIDED_COMMAND === '1') {
      await page.keyboard.press('Control+Shift+P'); await wait(500);
      const input = page.locator('.quick-input-widget input');
      await input.fill('>DevForge: Guided Find and Replace');
      await page.getByText('DevForge: Guided Find and Replace', { exact: true }).first().waitFor({ timeout: 60000 });
      await input.press('Enter'); await wait(500);
      await input.fill('DevForge'); await input.press('Enter'); await wait(500);
      await input.fill('DevForge_Review_Test'); await input.press('Enter'); await wait(500);
      await input.fill(''); await input.press('Enter');
    } else {
      await page.keyboard.press('Control+Shift+H'); await wait(1500);
      if (process.env.DEVFORGE_TEST_NATIVE_GATE === '1' && process.env.DEVFORGE_TEST_ASSIST_OFF !== '1') await page.locator('.search-view.devforge-guidance-inputs').waitFor({ state: 'visible', timeout: 30000 });
      if (process.env.DEVFORGE_TEST_ASSIST_OFF === '1' && await page.locator('.devforge-assist-frame, .devforge-guidance-message').count()) throw new Error('Visual assist appeared while disabled');
      await page.getByPlaceholder('Search', { exact: true }).fill(needle);
      await page.getByPlaceholder('Replace', { exact: true }).fill(replacement);
      await page.getByPlaceholder('Search', { exact: true }).press('Enter');
      await wait(5000);
      if (process.env.DEVFORGE_TEST_NATIVE_GATE === '1') {
        await page.getByRole('button', { name: /replace all/i }).first().click();
      } else {
        await page.keyboard.press('Control+Shift+P'); await wait(500);
        await page.keyboard.type('DevForge: Review Current VS Code Search'); await wait(1000); await page.keyboard.press('Enter');
      }
    }
    let reviewPage, reviewFrame;
    for (let attempt = 0; attempt < 120 && !reviewFrame; attempt++) {
      for (const item of browser.contexts().flatMap(context => context.pages())) {
        if (item.url() !== 'about:blank') continue;
        for (const frame of item.frames()) {
          if (await frame.getByRole('heading', { name: 'Review your changes' }).count().catch(() => 0)) { reviewPage = item; reviewFrame = frame; break; }
        }
        if (reviewFrame) break;
      }
      if (!reviewFrame) await wait(500);
    }
    if (!reviewPage || !reviewFrame) throw new Error('Review content did not open in a separate window');
    await reviewFrame.getByRole('heading', { name: 'Review your changes' }).waitFor({ timeout: 60000 });
    if (process.env.DEVFORGE_TEST_GUIDED_COMMAND === '1') {
      if (await page.getByPlaceholder('Search', { exact: true }).inputValue() !== 'DevForge' || await page.getByPlaceholder('Replace', { exact: true }).inputValue() !== 'DevForge_Review_Test') throw new Error('Guided input was not mirrored into VS Code search');
    }
    if (process.env.DEVFORGE_EXPECT_GUIDANCE === '1') {
      await page.locator('.search-view.devforge-guidance-results').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('.devforge-assist-frame').waitFor({ state: 'visible', timeout: 30000 });
      await page.getByText('DevForge Assist enabled', { exact: true }).waitFor({ state: 'visible', timeout: 30000 });
      if (!await page.getByRole('button', { name: 'Dismiss guidance' }).count()) throw new Error('Native search guidance is not dismissible');
      await page.screenshot({ path: path.join(testRoot, 'native-guidance.png') });
    }
    if (process.env.DEVFORGE_TEST_ASSIST_OFF === '1' && await page.locator('.devforge-assist-frame, .devforge-guidance-message').count()) throw new Error('Visual assist appeared during review while disabled');
    const allMode = process.env.DEVFORGE_CHECK_ALL === '1';
    const names = await reviewFrame.locator('nav.files button').allTextContents();
    if (!names.length) throw new Error('No native search results were presented');
    const contents = new Map(names.map(name => { const nameOnly = name.replace(/ · \d+$/, ''); return [nameOnly, fs.readFileSync(path.join(workspace, nameOnly), 'utf8')]; }));
    await reviewPage.screenshot({ path: path.join(testRoot, 'preview.png') });
    if (allMode) await reviewFrame.getByRole('button', { name: 'Replace all reviewed files…' }).click();
    else { await reviewFrame.getByRole('button', { name: /^README\.md ·/ }).click(); await reviewFrame.getByRole('button', { name: 'Replace in this file…' }).click(); }
    await wait(2000);
    if (fs.readFileSync(readmePath, 'utf8') !== beforeReadme) throw new Error('File changed before confirmation');
    let confirmation;
    for (let attempt = 0; attempt < 120 && !confirmation; attempt++) {
      if (await reviewFrame.getByText('The search or files changed', { exact: false }).count()) break;
      for (const item of browser.contexts().flatMap(context => context.pages())) {
        const candidate = item.locator('.monaco-dialog-box').getByRole('button', { name: process.env.DEVFORGE_CHECK_CANCEL === '1' ? /cancel/i : /replace/i });
        if (await candidate.count().catch(() => 0)) { confirmation = candidate.first(); break; }
      }
      if (!confirmation) await wait(500);
    }
    if (!confirmation) {
      await reviewPage.screenshot({ path: path.join(testRoot, 'confirmation-missing.png') }).catch(() => {});
      throw new Error(`VS Code confirmation was not visible. Review: ${(await reviewFrame.locator('body').innerText()).slice(-1500)}`);
    }
    await confirmation.click();
    if (process.env.DEVFORGE_CHECK_CANCEL === '1') {
      await reviewFrame.getByRole('button', { name: 'Replace all reviewed files…' }).waitFor({ state: 'visible', timeout: 30000 });
      for (const [name, content] of contents) if (fs.readFileSync(path.join(workspace, name), 'utf8') !== content) throw new Error(`Cancellation changed ${name}`);
      console.log('PASS normal-editor cancellation left all reviewed files unchanged');
      return;
    }
    try {
      const outcome = await Promise.race([
        reviewFrame.getByText('VS Code completed the replacement. Check the editor for save state.').waitFor({ timeout: 90000 }).then(() => 'applied'),
        reviewFrame.getByText('VS Code could not verify the completed changes', { exact: false }).waitFor({ timeout: 90000 }).then(() => 'failed'),
      ]);
      if (outcome !== 'applied') throw new Error('Verification failed');
    }
    catch { throw new Error(`Replacement did not complete: ${(await reviewFrame.locator('body').innerText()).slice(-1000)}`); }
    const afterReadme = fs.readFileSync(readmePath, 'utf8');
    if (afterReadme === beforeReadme || !afterReadme.includes(replacement)) throw new Error('Approved file did not contain the expected replacement');
    const expectedPattern = () => new RegExp(needle, process.env.DEVFORGE_TEST_GUIDED_COMMAND === '1' ? 'g' : 'gi');
    if (allMode) for (const [name, content] of contents) {
      const actual = fs.readFileSync(path.join(workspace, name), 'utf8');
      if (actual !== content.replace(expectedPattern(), replacement)) throw new Error(`Unexpected replacement result: ${name}`);
    }
    if (!allMode) for (const [name, content] of contents) {
      const actual = fs.readFileSync(path.join(workspace, name), 'utf8');
      const expected = name === 'README.md' ? content.replace(expectedPattern(), replacement) : content;
      if (actual !== expected) throw new Error(`Unexpected selected-file result: ${name}`);
    }
    if (process.env.DEVFORGE_TEST_DIAGNOSTICS === '1') {
      await reviewPage.keyboard.press('Control+Shift+P');
      const input = reviewPage.locator('.quick-input-widget input');
      await input.fill('>DevForge Internal: Open Workflow Diagnostics');
      await reviewPage.getByText('DevForge Internal: Open Workflow Diagnostics', { exact: true }).first().waitFor({ timeout: 30000 });
      await input.press('Enter');
      let dashboardPage, dashboardFrame;
      for (let attempt = 0; attempt < 120 && !dashboardFrame; attempt++) {
        for (const item of browser.contexts().flatMap(context => context.pages())) {
          if (item.url() !== 'about:blank') continue;
          for (const frame of item.frames()) if (await frame.getByRole('heading', { name: 'Developer dashboard' }).count().catch(() => 0)) { dashboardPage = item; dashboardFrame = frame; break; }
          if (dashboardFrame) break;
        }
        if (!dashboardFrame) await wait(500);
      }
      if (!dashboardFrame) throw new Error('Internal diagnostics window did not open');
      await dashboardFrame.getByText('1 file, 1 match', { exact: false }).first().waitFor({ timeout: 30000 });
      await dashboardFrame.getByText('one file applied', { exact: false }).first().waitFor({ timeout: 30000 });
      await dashboardFrame.getByRole('button', { name: 'Pause recording' }).click();
      await dashboardFrame.getByText('Recording paused; earlier events remain in local history').waitFor({ timeout: 30000 });
      await dashboardFrame.getByRole('button', { name: 'Resume recording' }).click();
      await dashboardFrame.getByText('Recording local diagnostics').waitFor({ timeout: 30000 });
      await dashboardPage.screenshot({ path: path.join(testRoot, 'diagnostics-live.png') });
      console.log('PASS internal diagnostics: real search timeline and recording controls');
    }
    console.log(`PASS normal-editor confirmation and ${allMode ? `all ${contents.size} reviewed files` : 'selected-file'} replacement`);
    await reviewPage.screenshot({ path: path.join(testRoot, 'review.png') }).catch(() => {});
  } finally { await browser?.close(); proc.kill(); fs.closeSync(editorLog); }
})().catch(error => { console.error(error); process.exitCode = 1; });
