// Builds the static site and publishes it on the gh-pages branch, which GitHub
// Pages serves. Your working branch and files are not touched.

import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const index = path.join(os.tmpdir(), `blackgriffin-pages-${process.pid}`);
const git = (...args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, GIT_INDEX_FILE: index },
}).trim();

await import('./build.js');
try {
  // A separate index lets us commit dist/ without staging anything for real.
  git('--work-tree=dist', '-c', 'core.safecrlf=false', 'add', '--all', '--force', '.');
  const tree = git('write-tree');
  const previous = git('ls-remote', 'origin', 'refs/heads/gh-pages').split(/\s/)[0];
  if (previous) git('fetch', '--quiet', 'origin', 'gh-pages');
  const source = git('rev-parse', '--short', 'HEAD');
  const commit = git('commit-tree', tree, ...(previous ? ['-p', previous] : []), '-m', `Publish site from ${source}`);
  git('push', '--quiet', 'origin', `${commit}:refs/heads/gh-pages`);
  console.log('Published to the gh-pages branch. GitHub Pages updates in a minute or so.');
} finally {
  rmSync(index, { force: true });
}
