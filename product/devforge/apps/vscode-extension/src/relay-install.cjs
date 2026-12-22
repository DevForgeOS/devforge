// Install immutable, content-addressed relay assets under extension global storage.
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

async function replace(file, data) {
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try { await fs.writeFile(temporary, data, { mode: 0o600, flag: 'wx' }); await fs.rename(temporary, file); }
  finally { await fs.unlink(temporary).catch(() => {}); }
}
async function install(source, target) {
  const [relay, discovery, launcher] = await Promise.all(['stdio-proxy.cjs', 'bridge-discovery.cjs', 'relay-launcher.cjs'].map(name => fs.readFile(path.join(source, name))));
  const digest = createHash('sha256').update(relay).update('\0').update(discovery).digest('hex');
  const release = path.join(target, 'releases', digest);
  await fs.mkdir(release, { recursive: true, mode: 0o700 });
  await replace(path.join(release, 'stdio-proxy.cjs'), relay);
  await replace(path.join(release, 'bridge-discovery.cjs'), discovery);
  await replace(path.join(target, 'relay-launcher.cjs'), launcher);
  await replace(path.join(target, 'current.json'), JSON.stringify({ version: 1, release: digest }));
  return path.join(target, 'relay-launcher.cjs');
}
module.exports = { install };
