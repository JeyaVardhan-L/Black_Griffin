// Runs before `npm start`, so a fresh copy needs only that one command.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const needed = ['express', 'ws', 'leaflet', 'world-atlas', 'topojson-client', 
  '@fontsource-variable/cormorant-garamond', '@fontsource-variable/inter', '@fontsource/ibm-plex-mono'];

if (needed.some((name) => !existsSync(`${root}/node_modules/${name}`))) {
  console.log('Installing dependencies (first run only)...');
  execSync('npm install --no-fund --no-audit', { cwd: root, stdio: 'inherit' });
}
