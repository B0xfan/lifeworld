// Stop: run npm test when the code changed since the last passing run, and keep Claude working if it fails.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
// cwd first: a session in a job worktree tests that worktree, not the main repo
let dir = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
const git = (a) => execSync(`git ${a}`, { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20 });
const CODE = '-- src tests scripts esbuild.config.mjs eslint.config.mjs stylelint.config.mjs package.json package-lock.json manifest.json versions.json';

let stamp, fails, now, dirty;
try {
  dir = git('rev-parse --show-toplevel').trim();
  const gitDir = git('rev-parse --absolute-git-dir').trim();
  stamp = join(gitDir, 'claude-tests-passed');
  fails = join(gitDir, 'claude-tests-failed');
  const untracked = git(`ls-files --others --exclude-standard ${CODE}`);
  const diff = git(`diff HEAD ${CODE}`);
  dirty = Boolean(diff || untracked);
  // the code files' contents, not the commit id: a docs-only commit does not rerun the tests
  now = createHash('sha1').update(git(`ls-tree -r HEAD ${CODE.slice(3)}`) + diff + untracked).digest('hex');
} catch { process.exit(0); } // not a git checkout: nothing to check

const read = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return ''; } };
const last = read(stamp);
if (!last && !dirty) { writeFileSync(stamp, now); process.exit(0); } // first run on a clean checkout: committed code is the baseline (GitHub tests it on push)
if (last === now) { writeFileSync(fails, '0'); process.exit(0); } // back to a tested state: start the 3 tries afresh

const run = spawnSync('npm', ['test'], { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20 });
if (run.status === 0) { writeFileSync(stamp, now); writeFileSync(fails, '0'); process.exit(0); }

const n = (Number(read(fails)) || 0) + 1;
writeFileSync(fails, String(n));
const tail = (run.stdout + run.stderr).split('\n').slice(-40).join('\n');
if (n > 3) { // stop looping after 3 failed rounds; the owner must hear it
  writeFileSync(fails, '0');
  console.log(JSON.stringify({ systemMessage: 'LifeWorld tests still fail after 3 fix attempts. Report this as not done.' }));
  process.exit(0);
}
process.stderr.write(`LifeWorld tests fail (npm test, attempt ${n} of 3). Fix the cause before saying the work is done:\n${tail}\n`);
process.exit(2);
