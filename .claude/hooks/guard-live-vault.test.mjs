// Self-check for guard-live-vault.mjs: node .claude/hooks/guard-live-vault.test.mjs
import { spawnSync } from 'node:child_process';
import assert from 'node:assert';

const hook = new URL('./guard-live-vault.mjs', import.meta.url).pathname;
const repo = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const live = `${process.env.HOME}/Vault/.obsidian/plugins/lifeworld`;
const run = (tool_name, tool_input) => spawnSync('node', [hook], {
  input: JSON.stringify({ tool_name, tool_input, cwd: repo }), env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
}).status;
const bash = (command) => run('Bash', { command });
const CASES = [ // [exit code, call]
  [2, () => run('Write', { file_path: `${live}/data.json` })],
  [2, () => run('Edit', { file_path: '~/Vault/.obsidian/plugins/lifeworld/main.js' })],
  [0, () => run('Edit', { file_path: `${repo}/src/core/calendars.js` })],
  [0, () => run('Write', { file_path: `${repo}/tests/fixtures/vault/.obsidian/plugins/lifeworld/data.json` })],
  [0, () => run('Write', { file_path: '/private/tmp/sbx/.obsidian/plugins/lifeworld/main.js' })],
  [2, () => bash(`cp main.js ${live}/`)],
  [2, () => bash('cp main.js "$HOME/Vault/.obsidian/plugins/lifeworld/"')],
  [2, () => bash('cp main.js "$VAULT/.obsidian/plugins/lifeworld/"')],
  [2, () => bash(`echo x > ${live}/data.json`)],
  [2, () => bash(`echo x | tee ${live}/data.json`)],
  [2, () => bash(`rm -f ${live}/main.js`)],
  [2, () => bash(`sed -i '' s/a/b/ ${live}/data.json`)],
  [0, () => bash(`cat ${live}/data.json`)],
  [0, () => bash(`cp -R ${live} /tmp/sbx/.obsidian/plugins/`)],
  [0, () => bash(`LIFEWORLD_PLUGIN_DIR=${live} scripts/deploy-to-vault.sh`)],
  [0, () => bash(`cat > /tmp/probe.sh <<'X'\necho ${live}\nX`)],
  [0, () => bash(`cp a ${process.env.HOME}/Vault/.obsidian/plugins/lifeworld-capture/x`)],
];
CASES.forEach(([want, call], i) => assert.strictEqual(call(), want, `case ${i + 1}`));
console.log(`guard self-check: OK (${CASES.length} cases)`);
