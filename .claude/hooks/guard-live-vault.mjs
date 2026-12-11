// PreToolUse: no direct writes into a vault's LifeWorld plugin folder.
// The only way in is scripts/deploy-to-vault.sh, which backs up the live copy first.
// Temp folders (sandbox vault copies) and this repo (test fixtures) stay open.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const tool = input.tool_name;
const args = input.tool_input || {};
const repo = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const PLUGIN = /\.obsidian\/plugins\/lifeworld(\/|$|["'\s])/;
const SAFE = [/^\/(private\/)?tmp\//, /^\/var\/folders\//, /^\/private\/var\/folders\//];

function isLive(p) {
  const abs = resolve(input.cwd || repo, p.replace(/^~(?=\/)/, process.env.HOME));
  return PLUGIN.test(abs) && !abs.startsWith(repo + '/') && !SAFE.some((r) => r.test(abs));
}

function deny(why) {
  process.stderr.write(`Blocked: ${why} Install a test build with LIFEWORLD_PLUGIN_DIR=<plugin folder> scripts/deploy-to-vault.sh (it backs up the live copy first). Do not touch data.json: it holds the owner's real settings.\n`);
  process.exit(2);
}

if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
  const p = args.file_path || args.notebook_path || '';
  if (p && isLive(p)) deny(`direct write to the live LifeWorld plugin folder (${p}).`);
} else if (tool === 'Bash') {
  const cmd = args.command || '';
  if (PLUGIN.test(cmd) && !/deploy-to-vault\.sh/.test(cmd)) {
    // shortcut: a rough shell split, not a parser; checks only where a command writes (destinations, redirects).
    const unq = (t) => t.replace(/^["']|["']$/g, '').replace(/^(\$HOME|\$\{HOME\})(?=\/)/, process.env.HOME);
    const live = (t) => { const p = unq(t); return PLUGIN.test(p + ' ') && (/^\$/.test(p) || isLive(p)); }; // an unknown $VAR could be the vault
    const targets = [...cmd.matchAll(/>{1,2}\s*("[^"]*"|'[^']*'|[^\s;|&]+)/g)].map((m) => m[1]);
    for (const seg of cmd.split(/&&|\|\||[;|\n]/)) {
      const words = (seg.match(/"[^"]*"|'[^']*'|\S+/g) || []).filter((w) => !/^\w+=/.test(w));
      const [bin, ...rest] = words;
      const files = rest.filter((w) => !w.startsWith('-'));
      if (/^(cp|mv|rsync|ln|install|ditto)$/.test(bin)) targets.push(files.at(-1) || '');
      else if (/^(rm|touch|truncate|tee|unzip|tar|mkdir|rmdir|chmod)$/.test(bin) || (bin === 'sed' && rest.some((w) => /^-i/.test(w)))) targets.push(...files);
    }
    if (targets.some(live)) deny('a shell command that changes the live LifeWorld plugin folder.');
  }
}
process.exit(0);
