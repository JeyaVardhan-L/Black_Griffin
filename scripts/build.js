// Builds dist/: the site as plain files, with the simulation running in the
// visitor's browser. For GitHub Pages and any other static host.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR, loadWorld } from '../server/assets.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist');
const from = (...parts) => path.join(root, ...parts);
const to = (...parts) => path.join(dist, ...parts);

rmSync(dist, { recursive: true, force: true });
cpSync(from('public'), dist, { recursive: true });
cpSync(from('browser', 'connection.js'), to('connection.js'));
cpSync(from('realism.js'), to('realism.js'));
cpSync(from('LICENSE'), to('LICENSE'));
for (const file of ['config.js', 'messages.js', 'random.js', 'simulator.js', 'visitor.js']) {
  cpSync(from('server', file), to('sim', file));
}
writeFileSync(to('world.json'), JSON.stringify(loadWorld()));
writeFileSync(to('.nojekyll'), ''); // tells GitHub Pages to serve files as they are

// Copy only the package files the pages mention.
const pages = readdirSync(dist).filter((name) => /\.(html|css)$/.test(name)).map((name) => readFileSync(to(name), 'utf8')).join('\n');
const wanted = new Set(pages.match(/vendor\/[\w./-]+\w/g));
for (const address of wanted) {
  const folder = Object.keys(VENDOR).find((prefix) => address.startsWith(`${prefix}/`));
  const source = path.join(VENDOR[folder], address.slice(folder.length + 1));
  if (!existsSync(source)) throw new Error(`Missing ${address}`);
  mkdirSync(path.dirname(to(address)), { recursive: true });
  cpSync(source, to(address));
}
// Their licences ask to travel with them.
for (const [address, folder] of Object.entries(VENDOR)) cpSync(path.join(folder, '..', 'LICENSE'), to(address, 'LICENSE'));
console.log(`Built dist/ with ${wanted.size} package files.`);
