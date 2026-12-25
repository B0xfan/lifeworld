// Typed bullets (Tana-style bullets job, 2026-11-10): the rules with no Obsidian in them, so the tests
// run them directly. A type labels one bullet ("- text #Decision"); its fields are child lines
// "Field:: value" (kept in the note) or the properties of a note of its own (Person). Plain Markdown,
// the same "Field:: value" form Dataview reads.
'use strict';

import { addDays, daysBetween, weekdayOf, partsOf } from '../core/dates';
import { parseDayWord } from '../core/quickadd';

/** @typedef {{ name: string, kind: 'text' | 'date' | 'number' | 'choice' | 'link', options?: string[], default?: string, to?: string }} BtField */
/** @typedef {{ name: string, color: string, aliases: string[], fields: BtField[], where: 'note' | 'folder', folder?: string, props?: Record<string, string> }} BtType */

// The theme's own colors (Obsidian's --color-* variables), so both the light and dark theme fit.
const COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
const KINDS = /** @type {const} */ (['text', 'date', 'number', 'choice', 'link']);
const KIND_NAMES = { text: 'Text', date: 'Date', number: 'Number', choice: 'Choice', link: 'Link to a note' };
// Built in: makes a real task note (criterion 2). Never saved, never removed.
const TASK = 'task';

// Turning typed bullets on for the first time saves these (at-menu-types job, criterion 8); a setup that
// had them on before with no saved list keeps the first two only (cleanTypes), so nothing appears unasked.
/** @returns {BtType[]} */
function starterTypes() {
  return [
    { name: 'Person', color: 'orange', aliases: ['contact', 'people'], where: 'folder', folder: '', props: { type: 'person' },
      fields: [{ name: 'Company', kind: 'link', to: 'Company' }, { name: 'Email', kind: 'text' }] },
    { name: 'Decision', color: 'purple', aliases: [], where: 'note',
      fields: [{ name: 'Decided by', kind: 'text' }, { name: 'Final', kind: 'choice', options: ['not yet', 'yes'] }] },
    ...suggestedTypes(),
  ];
}

// "Add the suggested types" (criteria 8, 20): own-note types get their folder found when added; Project's is
// filled in by the caller (the Projects folder LifeWorld already uses).
/** @returns {BtType[]} */
function suggestedTypes() {
  /** @param {string} name @param {string} color @param {string[]} [aliases] @returns {BtType} */
  const own = (name, color, aliases = []) => ({ name, color, aliases, fields: [], where: 'folder', folder: '', props: { type: name.toLowerCase() } });
  return [
    { name: 'Meeting', color: 'cyan', aliases: [], where: 'note',
      fields: [{ name: 'People', kind: 'link', to: 'Person' }, { name: 'Project', kind: 'link', to: 'Project' }] },
    { name: 'Journal', color: 'purple', aliases: [], where: 'note',
      fields: [{ name: 'People', kind: 'link', to: 'Person' }, { name: 'Kind', kind: 'choice', options: ['reflection', 'win', 'lesson', 'idea'] }] },
    own('Project', 'yellow'), own('Goal', 'red'), own('Habit', 'green'), own('Topic', 'blue'),
    own('Video', 'pink', ['movie']), own('Source', 'orange'), own('Company', 'blue'),
    // Owner, 2026-12-24: "Can we add a location too?"; Place, so notes with type: place give its folder.
    own('Place', 'green', ['location']),
  ];
}
// Suggested types that came after typed bullets first shipped: an existing setup gets each once, by itself (Bullets.addLater).
const LATER = ['Place'];
// The list with every suggested type it lacks added at the end; nothing already there changes (criterion 8).
/** @param {BtType[]} types */
function withSuggested(types) {
  const out = types.slice();
  // A type of yours called one of its other names (Location, Movie) counts as having it; one that only has it
  // as an other name of its own does not.
  for (const t of suggestedTypes()) if (!typeFor(out, t.name) && !out.some((x) => t.aliases.some((a) => low(a) === low(x.name)))) out.push(t);
  return out;
}

// A key of the object itself, not of Object.prototype (a type called "Constructor").
/** @param {object} o @param {string} k */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// A type's icon (Obsidian's Lucide names), from its name or other names.
// Each built-in choice has its own icon (Meeting is not Date's calendar); a type without one gets a bookmark, not Note's page.
const ICONS = /** @type {Record<string, string>} */ ({ task: 'check-square', person: 'user', meeting: 'users', journal: 'pen-line', project: 'folder', decision: 'scale',
  goal: 'target', habit: 'repeat', topic: 'hash', video: 'film', movie: 'film', source: 'book-open', company: 'building-2', note: 'file-text', file: 'paperclip',
  keyelement: 'gem', pricing: 'dollar-sign', price: 'dollar-sign', place: 'map-pin', location: 'map-pin' });
/** @param {BtType | 'task' | 'note' | 'file'} t */
function iconOf(t) {
  const names = typeof t === 'string' ? [t] : [t.name, ...t.aliases];
  for (const n of names) { const k = low(n).replace(/[-_]/g, ''); if (own(ICONS, k)) return ICONS[k]; }
  return 'bookmark';
}

/** @param {unknown} s */
const low = (s) => String(s || '').trim().toLowerCase();

// A saved list cleaned up: bad entries dropped, missing parts filled, names unique (first wins), never "task".
/** @typedef {{ name?: unknown, kind?: unknown, options?: unknown, default?: unknown, to?: unknown }} RawField */
/** @typedef {{ name?: unknown, color?: unknown, aliases?: unknown, fields?: unknown, where?: unknown, folder?: unknown, props?: unknown }} RawType */
/** @param {unknown} raw @returns {BtType[]} */
function cleanTypes(raw) {
  if (!Array.isArray(raw)) return starterTypes().slice(0, 2);
  /** @param {unknown} v @returns {unknown[]} */
  const arr = (v) => (Array.isArray(v) ? v : []);
  /** @type {Set<string>} */
  const seen = new Set([TASK]);
  /** @type {BtType[]} */
  const out = [];
  for (const t of /** @type {(RawType | null)[]} */ (raw)) {
    if (!t || typeof t !== 'object') continue;
    const name = tagName(String(t.name || ''));
    if (!name || seen.has(low(name))) continue;
    seen.add(low(name));
    const fields = /** @type {(RawField | null)[]} */ (arr(t.fields)).flatMap((f) => {
      const fname = f && typeof f.name === 'string' ? f.name.trim() : '';
      if (!f || !fname || /[:\n]/.test(fname)) return [];
      const kind = /** @type {BtField['kind']} */ (KINDS.find((k) => k === f.kind) || 'text');
      /** @type {BtField} */
      const c = { name: fname, kind };
      if (kind === 'choice') c.options = arr(f.options).map((o) => String(o).trim()).filter(Boolean);
      if (typeof f.default === 'string' && f.default.trim()) c.default = f.default.trim();
      if (kind === 'link' && tagName(f.to)) c.to = tagName(f.to);
      return [c];
    });
    /** @type {BtType} */
    const c = { name, color: COLORS.find((x) => x === t.color) || 'blue', aliases: arr(t.aliases).map((a) => tagName(String(a))).filter((a) => a && low(a) !== low(name) && low(a) !== TASK), fields, where: t.where === 'folder' ? 'folder' : 'note' };
    if (c.where === 'folder') {
      c.folder = typeof t.folder === 'string' ? t.folder.trim().replace(/^\/+|\/+$/g, '') : '';
      c.props = t.props && typeof t.props === 'object' ? Object.fromEntries(Object.entries(t.props).filter(([k, v]) => k.trim() && typeof v === 'string').map(([k, v]) => [k.trim(), String(v)])) : {};
    }
    out.push(c);
  }
  return out;
}

// What a tag may hold (Obsidian's own tag rules, less nesting): letters, digits, _ and -; not all digits.
/** @param {unknown} s */
function tagName(s) {
  const t = String(s || '').trim().replace(/^#/, '');
  return /^[\p{L}\p{N}_-]+$/u.test(t) && !/^\d+$/.test(t) ? t : '';
}

// The type a new table makes for its rows, from the table's title: "Content plan" -> ContentPlan, a name no type
// has yet and no bullet uses as a tag (ContentPlan2, ...); no usable title -> Table (Owner, 2026-12-24: "I shouldn't have to pick anything").
/** @param {string} title @param {BtType[]} types @param {string[]} [tags] tags in the vault, "#work" */
function tableTypeName(title, types, tags = []) {
  const base = tagName(String(title || '').split(/[^\p{L}\p{N}_-]+/u).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('')) || 'Table';
  const used = new Set(tags.map((t) => low(t.replace(/^#/, ''))));
  let name = base;
  for (let i = 2; typeFor(types, name) || used.has(low(name)); i++) name = `${base}${i}`;
  return name;
}

// The type a tag means: its name or one of its other names, any case. task -> 'task'.
/** @param {BtType[]} types @param {string} tag @returns {BtType | 'task' | null} */
function typeFor(types, tag) {
  const x = low(tag);
  if (x === TASK) return TASK;
  return types.find((t) => low(t.name) === x) || types.find((t) => t.aliases.some((a) => low(a) === x)) || null;
}

// Edit distance (a swap of two letters next to each other counts as one), stopping early above max.
/** @param {string} a @param {string} b @param {number} max */
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  /** @type {number[]} */
  let before = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
    }
    if (Math.min(...cur) > max) return max + 1;
    before = prev; prev = cur;
  }
  return prev[b.length];
}

// "Small spelling distance" (criterion 10.2): 1 for short names, 2 from 6 letters; a plural s counts as none.
/** @param {string} typed @param {string} name */
function near(typed, name) {
  const a = low(typed); const b = low(name);
  if (!a || a === b) return false;
  if (a.replace(/e?s$/, '') === b || b.replace(/e?s$/, '') === a) return true;
  return a.length >= 3 && distance(a, b, 2) <= (Math.max(a.length, b.length) >= 6 ? 2 : 1);
}

// The # menu (criterion 10), in order: types whose name or other name starts with what was typed, then
// "did you mean" for near spellings, then Create type. Nothing typed: every type. A whole match on a
// name or other name hides Create (it would make a duplicate).
/** @typedef {{ kind: 'type', type: BtType | 'task', alias?: string, near?: boolean } | { kind: 'create', name: string }} BtChoice */
/** @param {BtType[]} types @param {string} typed @returns {BtChoice[]} */
function menuFor(types, typed) {
  const q = low(typed);
  /** @type {BtChoice[]} */
  const out = [];
  /** @type {Set<unknown>} */
  const taken = new Set();
  const all = [/** @type {BtType | 'task'} */ (TASK), ...types];
  const nameOf = (/** @type {BtType | 'task'} */ t) => (t === TASK ? TASK : t.name);
  for (const t of all) if (low(nameOf(t)).startsWith(q)) { out.push({ kind: 'type', type: t }); taken.add(t); }
  if (q) for (const t of types) {
    if (taken.has(t)) continue;
    const a = t.aliases.find((x) => low(x).startsWith(q));
    if (a) { out.push({ kind: 'type', type: t, alias: a }); taken.add(t); }
  }
  if (q) for (const t of all) {
    if (taken.has(t)) continue;
    if ([nameOf(t), ...(t === TASK ? [] : t.aliases)].some((n) => near(q, n))) { out.push({ kind: 'type', type: t, near: true }); taken.add(t); }
  }
  const name = tagName(typed);
  if (name && !typeFor(types, name)) out.push({ kind: 'create', name });
  return out;
}

// Another type that already makes notes in this folder (criterion 10.3's warning), or null.
/** @param {BtType[]} types @param {string} folder @param {string} [except] */
function folderOwner(types, folder, except) {
  const f = low(String(folder).replace(/^\/+|\/+$/g, ''));
  return types.find((t) => t.where === 'folder' && t.folder && low(t.folder) === f && low(t.name) !== low(except)) || null;
}

// The folder an own-note type's notes already live in, for a type with no folder yet (criterion 14): the
// one holding the most notes with its starting properties, else the fullest folder named after the type or
// one of its other names (People, Contacts, Persons). '' when there is none.
/** @param {BtType} type @param {{ path: string, fm?: Record<string, unknown> | null }[]} notes */
function guessFolder(type, notes) {
  // up: a note also counts for the folders above it, so notes spread over subfolders give the folder they
  // share; on a tie the deeper folder wins (Contacts/People over Contacts).
  /** @param {(x: { path: string, fm?: Record<string, unknown> | null }, dir: string) => boolean} keep @param {boolean} up */
  const fullest = (keep, up) => {
    /** @type {Map<string, number>} */
    const n = new Map();
    for (const x of notes) {
      let dir = x.path.slice(0, Math.max(0, x.path.lastIndexOf('/')));
      if (!dir || !keep(x, dir)) continue;
      for (; dir; dir = up ? dir.slice(0, Math.max(0, dir.lastIndexOf('/'))) : '') n.set(dir, (n.get(dir) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1] || b[0].split('/').length - a[0].split('/').length)[0]?.[0] || '';
  };
  // An empty starting value says nothing about a note; a list value matches when it holds the value.
  const props = Object.entries(type.props || {}).filter(([, v]) => low(v));
  const has = (/** @type {unknown} */ x, /** @type {unknown} */ v) => (Array.isArray(x) ? x.some((y) => low(y) === low(v)) : low(x) === low(v));
  const names = [type.name, ...type.aliases].flatMap((w) => [low(w), `${low(w)}s`, `${low(w)}es`, low(w).replace(/y$/, 'ies')]);
  return (props.length && fullest((x) => props.every(([k, v]) => has(x.fm && x.fm[k], v)), true))
    || fullest((_, dir) => names.includes(low(dir.slice(dir.lastIndexOf('/') + 1))), false);
}

/* ---- lines -------------------------------------------------------------------------------------------- */

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(\[.\]\s+)?(.*)$/;
// A list line: its indent (tabs as 4), marker and text. null: not a list line.
/** @param {string} line */
function listLine(line) {
  const m = LIST_RE.exec(line);
  if (!m) return null;
  return { indent: m[1], depth: m[1].replace(/\t/g, '    ').length, text: m[4], textAt: line.length - m[4].length };
}

// The type tag at the end of a list line: "- Favourites page #Decision" -> { tag, at, text }. at is the
// tag's offset in the line (its #). The last word only, so a tag in the middle of the text stays plain.
/** @param {string} line */
function tagAtEnd(line) {
  // #task also on a plain line (criterion 13 makes those), so it gets the task look; other types stay bullet-only.
  const l = listLine(line) || (/(^|\s)#task\s*$/i.test(line) ? anyLine(line) : null);
  if (!l) return null;
  const m = /(^|\s)#([\p{L}\p{N}_-]+)\s*$/u.exec(l.text);
  if (!m || /^\d+$/.test(m[2])) return null;
  const at = l.textAt + m.index + m[1].length;
  return { tag: m[2], at, end: at + 1 + m[2].length, text: l.text.slice(0, m.index).trim(), depth: l.depth, indent: l.indent };
}

// Any line as a task source (criterion 13): a list line, else the whole line after its indent.
/** @param {string} line */
function anyLine(line) {
  const l = listLine(line);
  if (l) return l;
  const indent = /^\s*/.exec(line)[0];
  return { indent, depth: indent.replace(/\t/g, '    ').length, text: line.slice(indent.length), textAt: indent.length };
}

// Whether the # at index `at` may give the line a type (criterion 15): nothing after it, on a bullet or a plain
// line, empty ones too (the words are asked for then); a heading, quote or table row keeps its own form.
/** @param {string} line @param {number} at @param {number} end where the typed tag ends */
function typesFit(line, at, end) {
  const list = listLine(line);
  const l = list || anyLine(line);
  return !line.slice(end).trim() && (!!list || !/^[#>|]/.test(line.slice(l.textAt, at)));
}

// What follows an @ (at-menu-types criteria 1, 2, 5): "goal/bu" -> { type: 'goal', q: 'bu' }; "bu" -> { type: null, q: 'bu' }.
/** @param {string} query */
function atQuery(query) {
  const i = query.indexOf('/');
  return i < 0 ? { type: null, q: query } : { type: query.slice(0, i), q: query.slice(i + 1) };
}

// A word of `n` starts with `q` (lower case): "plan the" is in "Plan the garden".
/** @param {string} n @param {string} q */
const wordStarts = (n, q) => { const s = low(n); return s.startsWith(q) || [...s.matchAll(/[\s.-]+/g)].some((m) => s.startsWith(q, m.index + m[0].length)); };
// People for "@query" (criterion 12): name or alias has a word starting with it, names that start with it first.
/** @template {{ name: string, aliases: string[] }} P @param {P[]} people @param {string} typed @returns {P[]} */
function peopleFor(people, typed) {
  // Not trimmed: "mara " finds "Mara Lopez" but not "Mara", so a space after a whole name closes the @ menu.
  const q = String(typed || '').toLowerCase();
  const out = people.filter((p) => !q || [p.name, ...p.aliases].some((n) => wordStarts(n, q)));
  const rank = (/** @type {P} */ p) => (low(p.name).startsWith(q) ? 0 : 1);
  return out.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
}

// A link's target in lower case ("[[Ann Lee|Ann]]" -> "ann lee"); '' for text that is no link.
/** @param {string} s */
const linkKey = (s) => { const m = /^\[\[([^\]|#^]*)/.exec(String(s).trim()); return m ? low(m[1]) : ''; };
// Where a link to the same note as `link` (any alias) sits in a text, or null.
/** @param {string} text @param {string} link */
const findLink = (text, link) => [...String(text).matchAll(/\[\[[^\]]*\]\]/g)].find((m) => sameLink(m[0], link)) || null;
// [[People/Ann]] and [[Ann]] are one note: Obsidian writes the short name only while it is unique.
/** @param {string} a @param {string} b */
function sameLink(a, b) {
  const x = linkKey(a).replace(/\.md$/, ''); const y = linkKey(b).replace(/\.md$/, '');
  const base = (/** @type {string} */ k) => k.replace(/^.*\//, '');
  return !!x && (x === y || ((!x.includes('/') || !y.includes('/')) && base(x) === base(y)));
}
// A link picked for a link field joins the text there; picking one already there takes only that link off,
// the way to undo a wrong pick; words around it stay ("Bob and [[Ann]]"). null clears.
/** @param {string} value @param {string | null} link */
function addLink(value, link) {
  if (link === null) return '';
  const v = String(value || '').trim();
  const hit = findLink(v, link);
  if (!hit || hit.index === undefined) return v ? `${v}, ${link}` : link;
  return `${v.slice(0, hit.index)}${v.slice(hit.index + hit[0].length)}`.replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*,(\s*,)+\s*/g, ', ');
}
// The same for a property list: the pick is a new item, or comes off the items holding it.
/** @param {string[]} list @param {string | null} link @returns {string[]} */
function pickLinks(list, link) {
  if (link === null) return [];
  if (!list.some((x) => findLink(x, link))) return [...list, link];
  // Off every item holding it (a person listed twice goes in one pick); emptied items go.
  return list.map((x) => (findLink(x, link) ? addLink(x, link) : x)).filter(Boolean);
}
// A note property as a list of texts. An unquoted [[Lee, Ann]] reads back from YAML as a list in a list, so it
// is written as a link again; blank items are dropped.
/** @param {unknown} v @returns {string[]} */
function propLinks(v) {
  /** @param {unknown} x @returns {string} */
  const one = (x) => (Array.isArray(x) ? `[[${x.flat().join(', ')}]]` : x == null ? '' : String(x).trim());
  return (Array.isArray(v) ? v : [v]).map(one).filter(Boolean);
}
// A property of a note by field name, own keys only (a field called "Constructor").
/** @param {Record<string, unknown>} fm @param {string} name */
const prop = (fm, name) => (own(fm, propKey(name)) ? fm[propKey(name)] : undefined);
// Whether a note's path is inside a folder ('' = no folder known).
/** @param {string | undefined} path @param {string | undefined} folder */
const inFolder = (path, folder) => !!folder && !!path && path.startsWith(`${folder}/`);
// The link on a line that names its own note, when the line is given an own-note type (criterion 2): the first
// link into the type's folder; else the line's only link when it is all the words. null: the words name it.
/** @template {{ from: number, to: number, path: string }} K @param {string} body @param {K[]} links @param {string} folder @returns {K | null} */
function noteLinkFor(body, links, folder) {
  return links.find((l) => inFolder(l.path, folder)) || (links.length === 1 && body.slice(links[0].from, links[0].to) === body.trim() ? links[0] : null);
}

// A type with its old name kept as another name, so bullets and tables written with it still count.
/** @param {BtType} type @param {string} old @returns {BtType} */
const keepName = (type, old) => ([type.name, ...type.aliases].some((n) => low(n) === low(old)) ? type : { ...type, aliases: [...type.aliases, old] });

// A type renamed from `from` to `to`: every field set to "Link to" it follows the new name (criterion 18).
/** @param {BtType[]} types @param {string} from @param {string} to @returns {BtType[]} */
function renameLinks(types, from, to) {
  if (low(from) === low(to)) return types;
  return types.map((t) => ({ ...t, fields: t.fields.map((f) => (f.to && low(f.to) === low(from) ? { ...f, to } : f)) }));
}

const FIELD_RE = /^(\s*)([-*+])(\s+)([^:\n]*?[^:\s]):: ?(.*)$/;
// A field line "  - Decided by:: Mara" -> { name, value, nameAt, valueAt, depth }.
/** @param {string} line */
function fieldLine(line) {
  const m = FIELD_RE.exec(line);
  if (!m) return null;
  return { name: m[4].trim(), value: m[5].trim(), nameAt: m[1].length + m[2].length + m[3].length, valueAt: line.length - m[5].length, depth: m[1].replace(/\t/g, '    ').length };
}

// The last line of the bullet's own words on line i: its text may wrap onto indented lines that are neither
// bullets nor the start of a code, math or comment block (``` ~~~ $$ %%), whose lines are never fields.
/** @param {string[]} lines @param {number} i */
function textEnd(lines, i) {
  const head = listLine(lines[i]);
  let at = i;
  if (head) while (at + 1 < lines.length && lines[at + 1].trim() && !listLine(lines[at + 1]) && !/^\s*(```|~~~|\$\$|%%)/.test(lines[at + 1]) && depthOf(lines[at + 1]) > head.depth) at++;
  return at;
}

// The field lines straight under the tagged bullet on line i: its own children only (not grandchildren),
// stopping at the first line that is not deeper. -> [{ line, ...fieldLine }]
/** @param {string[]} lines @param {number} i */
function fieldsUnder(lines, i) {
  const head = listLine(lines[i]);
  if (!head) return [];
  const out = [];
  let child = -1;
  for (let j = textEnd(lines, i) + 1; j < lines.length; j++) {
    if (!lines[j].trim()) break;
    const l = listLine(lines[j]);
    if (!l || l.depth <= head.depth) break;
    if (child < 0) child = l.depth;
    const f = l.depth === child ? fieldLine(lines[j]) : null;
    if (f) out.push({ line: j, ...f });
  }
  return out;
}

// Whether the field lines under line i may fold into one row (criterion 17): there are some, and none has
// lines of its own under it (those would be left showing without their parent).
/** @param {string[]} lines @param {number} i */
function foldable(lines, i) {
  const fs = fieldsUnder(lines, i);
  return fs.length > 0 && fs.every((f) => {
    // The next line with words, past blank ones: under the field only when it is indented deeper.
    const next = lines.slice(f.line + 1).find((x) => x.trim());
    if (next === undefined) return true;
    const l = listLine(next);
    return (l ? l.depth : /^\s*/.exec(next)[0].replace(/\t/g, '    ').length) <= f.depth;
  });
}

// How deep a line is indented, a tab as 4.
/** @param {string} s */
const depthOf = (s) => /^\s*/.exec(s)[0].replace(/\t/g, '    ').length;

// Where a bullet's block (its line and the lines indented under it) ends, and the blank lines to add after it so
// words typed below do not join its last line: at the note's end, or right before a plain paragraph. move: the
// cursor goes to the line after the blank one.
/** @param {string[]} lines @param {number} i */
function gapAfter(lines, i) {
  const head = listLine(lines[i]);
  let end = i;
  if (head) while (end + 1 < lines.length && lines[end + 1].trim() && depthOf(lines[end + 1]) > head.depth) end++;
  const rest = lines.slice(end + 1);
  if (rest.every((x) => !x.trim())) return { end, text: '\n'.repeat(Math.max(0, 2 - rest.length)), move: true };
  // A plain paragraph only (not a heading, quote, table or code fence): a blank line, the cursor's, then another.
  const k = rest.findIndex((x) => x.trim());
  const para = !listLine(rest[k]) && !/^(\s|#{1,6}(\s|$)|>|\||```|~~~)/.test(rest[k]);
  return { end, text: para ? '\n'.repeat(Math.max(0, 3 - k)) : '', move: para };
}

// The child indent for a bullet's indent: one more tab, or four more spaces when it is indented with spaces.
/** @param {string} indent */
const childIndent = (indent) => (/ /.test(indent) ? `${indent}    ` : `${indent}\t`);

// The field lines to add under a bullet, skipping those already there (criterion 2: never duplicated).
// values: a field's starting value by its name in lower case (criterion 19), ahead of its default.
/** @param {BtType} type @param {string} indent @param {string[]} have field names already under it @param {Record<string, string>} [values] @param {string} [kid] the indent of the lines already under it */
function fieldLinesFor(type, indent, have, values = {}, kid = childIndent(indent)) {
  const h = new Set(have.map(low));
  return type.fields.filter((f) => !h.has(low(f.name))).map((f) => `${kid}- ${f.name}:: ${(own(values, low(f.name)) && values[low(f.name)]) || f.default || ''}`);
}

// The indent for a new line under the bullet on line i: that of the list line already under it, so both count as its fields.
/** @param {string[]} lines @param {number} i */
function kidIndent(lines, i) {
  const head = listLine(lines[i]);
  const kid = listLine(lines[textEnd(lines, i) + 1] || '');
  return kid && head && kid.depth > head.depth ? kid.indent : childIndent(head ? head.indent : '');
}
// A folder path after the folder `old` was renamed to `now`: the same, or moved with it.
/** @param {string} folder @param {string} old @param {string} now */
const movedFolder = (folder, old, now) => (folder === old ? now : folder.startsWith(`${old}/`) ? now + folder.slice(old.length) : folder);
// Why a new column cannot have this name, or '': taken by a field, by a starting property that tells the type's notes
// apart (a "Type" column would rewrite type: place), or by the built-in Bullet and Note keys.
/** @param {BtType} type @param {string} name */
function columnClash(type, name) {
  const k = propKey(name);
  if (type.fields.some((x) => propKey(x.name) === k)) return `${type.name} already has ${name}.`;
  if (Object.keys(type.props || {}).some((p) => propKey(p) === k)) return `${name} is the property that marks a ${type.name} note. Pick another name.`;
  if (['bullet', 'note'].includes(low(name))) return `${name} is a name LifeWorld uses itself. Pick another name.`;
  return '';
}

// The code fence open after this line ('' = none): a fence closes only on the same character, as long or longer.
/** @param {string} fence @param {string} line */
function fenceAfter(fence, line) {
  // A block may open on a bullet ("- ```js"); inside a block such a line is code.
  // A backtick opener holds no other backtick ("```npm i``` b" is inline code).
  const f = (fence ? /^\s*(`{3,}|~{3,})/ : /^\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}(?!.*`)|~{3,})/).exec(line);
  if (!f) return fence;
  if (!fence) return f[1];
  // Only a bare fence line closes ("```js" inside a block does not).
  return f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim() ? '' : fence;
}

// Every bullet of one type in a note's text: [{ line, raw, text, fields: { name -> value } }]. Code blocks skipped.
/** @param {string} text @param {BtType} type */
function bulletsIn(text, type) {
  const lines = text.split('\n');
  const out = [];
  let fence = '';
  // The field lines of a tagged bullet above: a value ending in a tag is no row of its own.
  const fieldOf = new Set();
  for (let i = 0; i < lines.length; i++) {
    const was = fence;
    fence = fenceAfter(fence, lines[i]);
    if (was || fence || fieldOf.has(i)) continue;
    const t = tagAtEnd(lines[i]);
    if (!t) continue;
    const under = fieldsUnder(lines, i);
    for (const fl of under) fieldOf.add(fl.line);
    const wanted = low(t.tag) === low(type.name) || type.aliases.some((a) => low(a) === low(t.tag));
    if (!wanted) continue;
    /** @type {Record<string, string>} */
    const fields = {};
    for (const fl of under) if (!own(fields, low(fl.name))) fields[low(fl.name)] = fl.value;
    out.push({ line: i, raw: lines[i], text: t.text, fields });
  }
  return out;
}

// A property name for a field of a type with its own note: "Decided by" -> "decided_by".
/** @param {string} name */
const propKey = (name) => low(name).replace(/\s+/g, '_');

/* ---- live list (criterion 5) --------------------------------------------------------------------------- */

/** @typedef {{ field: string, not: boolean, value: string }} BtWhere */
/** @typedef {{ field: string, desc: boolean }} BtSort */
/** @typedef {{ type: BtType, where: BtWhere[], project: boolean, note: boolean, title: string, sort: BtSort | null, dropped: string[], widths: Record<string, number> }} BtQuery */

// The block's lines -> the query, or { error } in plain words.
/** @param {string} src @param {BtType[]} types @returns {BtQuery | { error: string }} */
function parseQuery(src, types) {
  const names = () => { const n = [TASK, ...types.map((t) => t.name)]; return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0]; };
  /** @type {Partial<BtQuery> & { where: BtWhere[] }} */
  const q = { where: [], project: false, note: false, title: '' };
  let sortBy = '';
  let typeName = '';
  let widthsLine = '';
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const m = /^([a-z]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) return { error: `This line is not understood: "${line}". Each line starts with type:, title:, where:, project:, note:, sort: or widths:.` };
    const key = low(m[1]); const val = m[2].trim();
    if (key === 'type') typeName = val.replace(/^#/, '');
    else if (key === 'title') q.title = val;
    else if (key === 'where') {
      const w = /^(.+?)\s+is\s+(not\s+)?(.*)$/i.exec(val);
      if (!w) return { error: `"where: ${val}" is not understood. Write it like "where: Final is not yet" or "where: Email is not empty".` };
      q.where.push({ field: w[1].trim(), not: !!w[2], value: w[3].trim() });
    } else if (key === 'project') {
      if (!/^(this( one| project)?|yes)$/i.test(val)) return { error: `"project: ${val}" is not understood. Write "project: this one" for bullets in this project's notes.` };
      q.project = true;
    } else if (key === 'note') {
      if (!/^(this( one| note)?|yes)$/i.test(val)) return { error: `"note: ${val}" is not understood. Write "note: this one" for the bullets in this note only.` };
      q.note = true;
    } else if (key === 'sort') {
      sortBy = val;
    } else if (key === 'widths') widthsLine += `,${val}`;
    else return { error: `"${m[1]}:" is not something the list knows. Use type:, title:, where:, project:, note:, sort: or widths:.` };
  }
  if (!typeName) return { error: `Say which type to list, for example "type: Decision". Your types are ${names()}.` };
  if (low(typeName) === TASK) return { error: 'Tasks have their own lists in Today, the Planner and Projects. Pick another type here.' };
  const type = typeFor(types, typeName);
  if (!type || type === TASK) return { error: `There is no type called ${typeName}. Your types are ${names()}.` };
  const fieldNames = ['bullet', 'note', ...type.fields.map((f) => low(f.name))];
  // A field renamed or removed since takes its where or sort line with it, not the whole table; the table's top row says so.
  /** @type {string[]} */
  const dropped = [];
  const where = q.where.filter((w) => fieldNames.includes(low(w.field)) || !dropped.push(w.field));
  for (const w of where) {
    // "Final is not yet": a choice that itself starts with "not" is the value, not "is not" + "yet".
    const f = type.fields.find((x) => low(x.name) === low(w.field));
    if (w.not && f && (f.options || []).some((o) => low(o) === low(`not ${w.value}`))) { w.not = false; w.value = `not ${w.value}`; }
  }
  const sort = sortFrom(sortBy, fieldNames);
  if (sortBy && !sort) dropped.push(sortBy);
  const widths = parseWidths(widthsLine, ['title', ...type.fields.map((f) => low(colKey(f.name)))]);
  return { type, where, project: !!q.project, note: !!q.note, title: q.title || '', sort, dropped, widths };
}
// Column widths a person dragged: "widths: Title 240, From 120" (pixels), for the table's columns (names, lower case).
// A name may hold a comma ("Cost, USD 120"), so pieces are joined until they make a column's name; the rest is skipped.
/** @param {string} val @param {string[]} names @returns {Record<string, number>} */
function parseWidths(val, names) {
  /** @type {Record<string, number>} */
  const out = {};
  const parts = val.split(',');
  let start = 0;
  for (let j = 0; j < parts.length; j++) {
    for (let i = start; i <= j; i++) {
      const m = /^(.*\S)\s+(\d+)$/.exec(parts.slice(i, j + 1).join(',').trim());
      if (m && names.includes(low(m[1]))) { out[low(m[1])] = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Number(m[2]))); start = j + 1; break; }
    }
  }
  return out;
}
const MIN_WIDTH = 48; const MAX_WIDTH = 1200;
// A field's name in the widths line; a field called Title is "Title (field)" so it keeps its own width apart from the built-in Title column.
/** @param {string} name */
const colKey = (name) => (low(name) === 'title' ? `${name} (field)` : name);
// The widths line for these columns, in table order; a column with no width of its own is left out.
/** @param {string[]} names @param {Record<string, number>} widths */
const widthsText = (names, widths) => names.filter((n) => own(widths, low(n)) && widths[low(n)]).map((n) => `${n} ${widths[low(n)]}`).join(', ');

const DOWN = ['desc', 'descending', 'z to a', 'newest first'];
// "Publish desc" -> Publish, reversed. A field really called "Meta desc" is that field, not Meta reversed. null: no such field.
/** @param {string} val @param {string[]} names in lower case @returns {BtSort | null} */
function sortFrom(val, names) {
  if (names.includes(low(val))) return { field: val, desc: false };
  const m = /^(.+?)\s+(desc|descending|z to a|newest first)$/i.exec(val);
  return m && names.includes(low(m[1])) ? { field: m[1].trim(), desc: true } : null;
}
// The same written, with a direction word that sortFrom does not read as part of another field's name.
/** @param {BtSort | null} sort @param {string[]} names */
function sortText(sort, names) {
  if (!sort) return '';
  const taken = names.map(low);
  return sort.desc ? `${sort.field} ${DOWN.find((w) => !taken.includes(low(`${sort.field} ${w}`))) || DOWN[0]}` : sort.field;
}

// A row's value by name; a field the type really has wins over the built-in "bullet" and "note".
/** @param {{ text: string, note: string, fields: Record<string, string> }} row @param {string} k */
const rowValue = (row, k) => (own(row.fields, k) ? row.fields[k] : k === 'bullet' ? row.text : k === 'note' ? row.note : '');

// A row passes every where line. "is empty" / "is not empty" test for a value at all; otherwise the
// value is compared as text, any case, links shown as their name.
/** @param {{ text: string, note: string, fields: Record<string, string> }} row @param {BtWhere[]} where @param {BtField[]} [fields] a Number field is compared as a number (1,240 is 1240) */
function rowMatches(row, where, fields = []) {
  return where.every((w) => {
    const k = low(w.field);
    const raw = rowValue(row, k);
    const v = low(plain(raw));
    const n = fields.some((f) => f.kind === 'number' && low(f.name) === k) ? parseNumber(w.value) : null;
    // [[Tom Baker|Tom]] is Tom Baker too, so a filter by the note's name finds a link that shows an alias;
    // a field holding several links ("[[Ann]], [[Bob]]") is Ann when any one of them is.
    const links = String(raw || '').match(/\[\[[^\]]*\]\]/g) || [];
    // Only a value that is nothing but links: "Call [[Ann]] about rent" is not Ann.
    const onlyLinks = links.length > 1 && !String(raw).replace(/\[\[[^\]]*\]\]/g, '').replace(/[\s,;]+/g, '');
    const names = [v, low(plain(raw, true)), ...(onlyLinks ? links.flatMap((l) => [low(plain(l)), low(plain(l, true))]) : [])];
    const hit = low(w.value) === 'empty' ? v === '' : n !== null ? parseNumber(v) === n : names.includes(low(plain(w.value)));
    return w.not ? !hit : hit;
  });
}

// A value as shown: [[Note|Alias]] -> Alias, [[Folder/Note]] -> Note.
/** @param {string} v @param {boolean} [target] the note's name even when the link shows other words */
function plain(v, target) {
  return String(v || '').replace(/\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g, (_, /** @type {string} */ p, /** @type {string | undefined} */ a) => (!target && a) || String(p.replace(/\\$/, '').split('/').pop()));
}

// key: a value as it sorts (a number column gives numbers, a date column days). Numbers first, then text, empty values last either way.
/** @template {{ text: string, note: string, fields: Record<string, string> }} R @param {R[]} rows @param {BtSort | null} sort @param {(v: string) => string | number} [key] */
function sortRows(rows, sort, key = plain) {
  if (!sort) return rows;
  const k = low(sort.field);
  const rank = (/** @type {string | number} */ x) => (typeof x === 'number' ? 0 : x ? 1 : 2);
  return rows.map((r) => ({ r, v: key(rowValue(r, k)) })).sort((a, b) => {
    if (rank(a.v) !== rank(b.v)) return rank(a.v) - rank(b.v);
    const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v), undefined, { numeric: true, sensitivity: 'base' });
    return sort.desc ? -c : c;
  }).map((x) => x.r);
}

/* ---- the table (bullet-table job, approved mockup-bullet-table.html) --------------------------------------- */
// A typed number: "1240", "1,240", "-3.5". null: empty, or not a number ("about 500").
/** @param {unknown} v */
function parseNumber(v) {
  const s = String(v == null ? '' : v).trim();
  return /\d/.test(s) && /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(s) ? Number(s.replace(/,/g, '')) : null;
}
// Always 1,240.5, the form parseNumber reads back.
/** @param {number} n @param {number} [digits] */
const formatNumber = (n, digits = 10) => n.toLocaleString('en-US', { maximumFractionDigits: digits });
// Sum and Average of a column (criterion 8); empty and non-number cells are left out.
/** @param {string[]} values */
function totals(values) {
  const nums = values.map(parseNumber).filter((n) => n !== null);
  const sum = nums.reduce((a, b) => a + b, 0);
  return { sum: formatNumber(sum), average: nums.length ? formatNumber(sum / nums.length, 2) : '–' };
}
// The block's text with its `key:` line set to val, or taken out when val is ''. A new title goes on top, others last.
/** @param {string} src @param {string} key @param {string} val */
function setQueryLine(src, key, val) {
  const is = (/** @type {string} */ l) => low(l.split(':')[0]) === key && l.includes(':');
  const lines = src.trimEnd().split('\n');
  const at = lines.findIndex(is);
  const rest = lines.filter((l) => !is(l));
  if (val) rest.splice(at >= 0 ? at : key === 'title' ? 0 : rest.length, 0, `${key}: ${val}`);
  return rest.join('\n');
}
/** @param {string} title @param {string} type */
const tableBlock = (title, type) => `\`\`\`lifeworld-bullets\n${title ? `title: ${title}\n` : ''}type: ${type}\n\`\`\``;

// Each change below is one editor change ({ from, to, text }), so it is one Cmd+Z in an open note.
/** @typedef {{ line: number, ch: number }} Pos */
/** @typedef {{ from: Pos, to: Pos, text: string }} Change */
/** @param {string[]} lines @param {Change} c */
function applyChange(lines, c) {
  return [...lines.slice(0, c.from.line), lines[c.from.line].slice(0, c.from.ch) + c.text + lines[c.to.line].slice(c.to.ch), ...lines.slice(c.to.line + 1)].join('\n');
}
// The block holding `src` gets `next`; its lines may sit in a callout, quote or list ("> "), which is kept. Blocks alike:
// the one the section (lines from..to) starts with, or the only one in it. null: not found, or no telling which.
// next null takes the whole block out, fences too, and the blank line after it when one is also before it.
/** @param {string[]} lines @param {string} src @param {number} from @param {number} to @param {string | null} next @returns {Change | null} */
function blockChange(lines, src, from, to, next) {
  /** @type {{ start: number, end: number, pre: string }[]} */
  const hits = [];
  let fence = '';
  for (let i = 0; i < lines.length; i++) {
    const was = fence;
    fence = fenceAfter(fence, lines[i]);
    const m = was ? null : /^([\s>]*)[`~]{3,}\s*lifeworld-bullets\s*$/.exec(lines[i]);
    if (!m) continue;
    const pre = m[1]; const bare = pre.trimEnd();
    const inner = (/** @type {string} */ l) => (l.startsWith(pre) ? l.slice(pre.length) : bare && l.trimEnd() === bare ? '' : l.trim() ? null : '');
    let open = fenceAfter('', lines[i].slice(pre.length));
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = inner(lines[j]);
      if (l === null) break;
      open = fenceAfter(open, l);
      if (!open) break;
      body.push(l);
    }
    if (!open && body.length && body.join('\n').trimEnd() === src.trimEnd()) hits.push({ start: i, end: j, pre });
  }
  const near = hits.filter((h) => h.start >= from && h.start <= to);
  const hit = hits.length === 1 ? hits[0] : hits.find((h) => h.start === from) || (near.length === 1 ? near[0] : null);
  if (!hit) return null;
  if (next === null) {
    const blank = (/** @type {number} */ i) => i < 0 || i >= lines.length || !lines[i].trim();
    const last = hit.end + (blank(hit.start - 1) && hit.end + 1 < lines.length && blank(hit.end + 1) ? 1 : 0);
    if (last + 1 < lines.length) return { from: { line: hit.start, ch: 0 }, to: { line: last + 1, ch: 0 }, text: '' };
    return hit.start ? { from: { line: hit.start - 1, ch: lines[hit.start - 1].length }, to: { line: last, ch: lines[last].length }, text: '' } : { from: { line: 0, ch: 0 }, to: { line: last, ch: lines[last].length }, text: '' };
  }
  return { from: { line: hit.start + 1, ch: 0 }, to: { line: hit.end - 1, ch: lines[hit.end - 1].length }, text: next.split('\n').map((l) => hit.pre + l).join('\n') };
}
// Each bullet of the type with what tells it from others that read the same: the lines under it, and which of them it is.
/** @typedef {{ line: number, raw: string, under: string, nth: number, twins: number, alike: number }} RowPlace */
/** @param {string} text @param {BtType} type */
function rowsIn(text, type) {
  const lines = text.split('\n');
  const rows = bulletsIn(text, type);
  const full = rows.map((r) => {
    let end = r.line + 1;
    while (end < lines.length && lines[end].trim() && depthOf(lines[end]) > depthOf(r.raw)) end++;
    return { ...r, under: lines.slice(r.line + 1, end).join('\n') };
  });
  return full.map((r) => {
    const twins = full.filter((x) => x.raw === r.raw);
    return { ...r, nth: twins.indexOf(r), twins: twins.length, alike: twins.filter((x) => x.under === r.under).length };
  });
}
// Where a row's bullet is now, or null when it changed, is gone, or could be another that reads the same: then nothing is written.
/** @template {RowPlace} R @param {R[]} rows the note's rows now (rowsIn) @param {RowPlace} row @returns {R | null} */
function findRow(rows, row) {
  const same = rows.filter((x) => x.raw === row.raw);
  if (same.length !== row.twins) return null;
  if (same.length === 1 || same[row.nth].under === row.under) return same[row.nth];
  // The lines under it tell it apart only if they did so when it was drawn.
  const hits = row.alike === 1 ? same.filter((x) => x.under === row.under) : [];
  return hits.length === 1 ? hits[0] : null;
}
// Where each drawn row's bullet is after a change to its note, so a cell opened before the redraw still writes to its own bullet.
/** @template {RowPlace} R @param {R[]} rows of this note @param {string[]} lines before the change @param {Change} c @param {BtType} type */
function followRows(rows, lines, c, type) {
  const before = rowsIn(lines.join('\n'), type);
  const after = rowsIn(applyChange(lines, c), type);
  const grown = c.text.split('\n').length - 1 - (c.to.line - c.from.line);
  // A bullet whose line the change takes out whole (Delete row, and the rows nested in it) follows nowhere.
  const gone = (/** @type {number} */ i) => (i > c.from.line || (i === c.from.line && c.from.ch === 0 && c.to.line > i)) && (i < c.to.line || (i === c.to.line && c.to.ch > 0));
  return rows.flatMap((row) => {
    const was = findRow(before, row);
    const now = was && !gone(was.line) && after.find((x) => x.line === was.line + (was.line > c.from.line ? grown : 0));
    return now ? [{ row, now }] : [];
  });
}
// The bullet's words, between its marker and its #Type.
/** @param {string[]} lines @param {number} i @param {string} words @returns {Change | null} */
function titleChange(lines, i, words) {
  const l = listLine(lines[i]); const t = tagAtEnd(lines[i]);
  return l && t ? { from: { line: i, ch: l.textAt }, to: { line: i, ch: t.at }, text: words ? `${words} ` : '' } : null;
}
// The line after a row's last line: every line indented under its bullet, past blank lines while more indented lines
// follow (a code block or loose list under it), so nothing of it is left to hang under the bullet above.
/** @param {string[]} lines @param {number} i */
function rowEnd(lines, i) {
  let end = i + 1;
  for (let j = i + 1; j < lines.length; j++) {
    if (!lines[j].trim()) continue;
    if (depthOf(lines[j]) <= depthOf(lines[i])) break;
    end = j + 1;
  }
  return end;
}
// A row taken out (Delete row): its bullet and the lines rowEnd counts as its own.
/** @param {string[]} lines @param {number} i @returns {Change} */
function rowDelete(lines, i) {
  const end = rowEnd(lines, i);
  if (end < lines.length) return { from: { line: i, ch: 0 }, to: { line: end, ch: 0 }, text: '' };
  // The note's last lines: the line break before them goes too.
  const from = i > 0 ? { line: i - 1, ch: lines[i - 1].length } : { line: 0, ch: 0 };
  return { from, to: { line: end - 1, ch: lines[end - 1].length }, text: '' };
}
// A field's value on its own line under the bullet; a field with no line yet gets one after the others.
/** @param {string[]} lines @param {number} i @param {string} name @param {(old: string) => string} to @returns {Change} */
function fieldChange(lines, i, name, to) {
  const under = fieldsUnder(lines, i);
  const f = under.find((x) => low(x.name) === low(name));
  if (f) {
    const line = lines[f.line];
    return { from: { line: f.line, ch: f.valueAt }, to: { line: f.line, ch: line.length }, text: (line[f.valueAt - 1] === ' ' ? '' : ' ') + to(f.value) };
  }
  const last = under[under.length - 1];
  let at = last ? last.line : textEnd(lines, i);
  if (last) while (at + 1 < lines.length && lines[at + 1].trim() && depthOf(lines[at + 1]) > last.depth) at++;
  const head = /** @type {NonNullable<ReturnType<typeof listLine>>} */ (listLine(lines[i]));
  // The same indent as the lines already under the bullet, or it would not count as one of its fields.
  const kid = listLine(lines[last ? last.line : at + 1] || '');
  const pos = { line: at, ch: lines[at].length };
  return { from: pos, to: pos, text: `\n${kid && kid.depth > head.depth ? kid.indent : childIndent(head.indent)}- ${name}:: ${to('')}` };
}
// A new row (criterion 5): "- #Type" and its field lines after the note's last words, blank lines under it as gapAfter leaves.
// A code block left open at the end swallows all below it, so the row goes above that.
/** @param {string[]} lines @param {BtType} type @param {Record<string, string>} values @returns {{ line: number, change: Change }} */
function rowChange(lines, type, values) {
  let fence = ''; let open = lines.length;
  lines.forEach((l, i) => { const was = fence; fence = fenceAfter(fence, l); if (!was && fence) open = i; });
  const end = fence ? open : lines.length;
  const blank = fence ? 1 : 2;
  const row = [`- #${type.name}`, ...(type.where === 'note' ? fieldLinesFor(type, '', [], values) : [])].join('\n');
  let last = end - 1;
  while (last >= 0 && !lines[last].trim()) last--;
  if (last < 0) return { line: 0, change: { from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 }, text: `${row}\n\n` } };
  const gap = listLine(lines[last]) ? '\n' : '\n\n';
  const pos = { line: last, ch: lines[last].length };
  return { line: last + gap.length, change: { from: pos, to: pos, text: gap + row + '\n'.repeat(Math.max(0, blank + 1 - (end - last))) } };
}
// What a new row starts with, so it passes the table's own "where: Status is Draft" lines; a link field gets a link.
/** @param {BtWhere[]} where @param {BtField[]} fields @returns {Record<string, string>} */
const whereValues = (where, fields) => Object.fromEntries(where.filter((w) => !w.not && low(w.value) !== 'empty').map((w) => {
  const link = fields.some((f) => f.kind === 'link' && low(f.name) === low(w.field)) && !/[[\],|]/.test(w.value);
  return [low(w.field), link ? `[[${w.value}]]` : w.value];
}));

/* ---- dates in a line (date-shortcut job, approved mockup-date-shortcut.html) ------------------------------ */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// A month link's month: "2027-02" (month-chip job); null for anything else.
/** @param {string} s */
const monthOf = (s) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : null);
// "Wed, Dec 23"; another year than today's adds it ("Fri, Jan 1, 2027"); short leaves the weekday off.
// A month ("2027-02") is "February 2027", short "Feb 2027".
/** @param {string} day @param {string} today @param {boolean} [short] */
function dayText(day, today, short) {
  if (monthOf(day)) { const mo = MONTHS[Number(day.slice(5)) - 1]; return `${short ? mo.slice(0, 3) : mo} ${day.slice(0, 4)}`; }
  const { y, m, d } = partsOf(day);
  const s = `${MONTHS[m - 1].slice(0, 3)} ${d}${y === partsOf(today).y ? '' : `, ${y}`}`;
  return short ? s : `${DAY_NAMES[weekdayOf(day)].slice(0, 3)}, ${s}`;
}
// A date chip's words (criterion 6): Today, Tomorrow and Yesterday by name.
/** @param {string} day @param {string} today */
function chipText(day, today) {
  if (monthOf(day)) return dayText(day, today);
  const n = daysBetween(today, day);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : dayText(day, today);
}
/** @typedef {{ name: string, day: string, right: string }} DateRow */
// "@Date/" (criterion 2): Today, Tomorrow, then the next six days by weekday name.
/** @param {string} today @returns {DateRow[]} */
function dateMenu(today) {
  return Array.from({ length: 8 }, (_, i) => {
    const day = addDays(today, i);
    return { name: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_NAMES[weekdayOf(day)], day, right: dayText(day, today, i > 1) };
  });
}
// The dates a typed "@..." can mean (criterion 3): tod, tom, yes, fri, next fri, dec 30, 30 dec, 2026-12-30.
// A weekday is the next one after today; a month and day with no year is the next one to come.
/** @param {string} typed @param {string} today @returns {DateRow[]} */
function datesFor(typed, today) {
  const s = low(typed).replace(/\s+/g, ' ');
  /** @type {DateRow[]} */
  const out = [];
  /** @param {string} name @param {string | null} day */
  const add = (name, day, right = day && dayText(day, today)) => { if (day && right && !out.some((o) => o.day === day)) out.push({ name, day, right }); };
  if (s.length < 2) return out;
  for (const [w, n] of /** @type {[string, number][]} */ ([['today', 0], ['tomorrow', 1], ['yesterday', -1]])) if (w.startsWith(s)) add(w[0].toUpperCase() + w.slice(1), addDays(today, n));
  const wd = /^(next )?([a-z]{2,})$/.exec(s);
  if (wd) {
    DAY_NAMES.forEach((name, i) => {
      if (!low(name).startsWith(wd[2])) return;
      const ahead = ((i - weekdayOf(today) + 6) % 7) + 1;
      if (!wd[1]) add(name, addDays(today, ahead));
      add(`Next ${name}`, parseDayWord(`next ${low(name)}`, today)); // as quick add reads it: on a Thursday, next Thursday is a week away
    });
  }
  // Anything else LifeWorld's quick add reads as a day (dec 30, 30 dec, 2026-12-30, 12/30, in 3 days, this friday),
  // except a word that only starts like a month: quick add alone reads "Marketing 2" as Mar 2.
  const words = s.match(/[a-z]+/g) || [];
  const fakeMonth = words.some((w) => MONTHS.some((mo) => w.length > 3 && w.startsWith(low(mo).slice(0, 3)) && !low(mo).startsWith(w)));
  if (out.length || fakeMonth) return out;
  // A month alone ("feb", "feb 2027"): the month (month-chip job). This month counts; a past one is next year's.
  const mo = /^([a-z]{3,})(?: (\d{4}))?$/.exec(s);
  const mi = mo ? MONTHS.findIndex((x) => low(x).startsWith(mo[1])) : -1;
  if (mo && mi >= 0) {
    const y = mo[2] ? Number(mo[2]) : Number(today.slice(0, 4)) + (mi + 1 < Number(today.slice(5, 7)) ? 1 : 0);
    const month = `${y}-${String(mi + 1).padStart(2, '0')}`;
    add(MONTHS[mi], month, String(y));
    return out;
  }
  // With a year: "feb 1 2027", "1 feb, 27", "2/1/2027" (read as if that year were just starting).
  const y = /^(\d{1,2}\/\d{1,2}|[a-z]+ \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? [a-z]+)(?:, ?| |\/)(\d{4}|\d{2})$/.exec(s);
  const day = (y && parseDayWord(y[1], `${y[2].length === 2 ? `20${y[2]}` : y[2]}-01-01`)) || parseDayWord(s, today);
  if (day) add(dayText(day, today), day);
  return out;
}

// Text after a plain @ that reads like a new name still being typed: a capitalized first word, then up to three more,
// each capitalized or a small joining word ("St. Elm", "Casa de Campo"). Not "noon today", "8 AM" or "Feb 1 2"
// (no words that start with a digit), no date word anywhere ("Friday Tom", "Mara Friday", "Next Friday Lunch"),
// no sentence break ("Mara Lopez.", "Home. Call Mara"; "St." and "J." are fine), no space at the end or two in a row.
const DATE_WORDS = new Set(['today', 'tonight', 'tomorrow', 'yesterday', 'next', 'this', 'tues', 'thur', 'thurs', 'sept', ...[...DAY_NAMES, ...MONTHS].flatMap((d) => [low(d), low(d).slice(0, 3)])]);
const JOINERS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'of', 'the', 'and', 'on', 'van', 'von', 'da', 'di', 'du', 'le']);
/** @param {string} q */
const nameLike = (q) => {
  if (/\s$|\s\s|[.,;:!?]$/.test(q)) return false;
  const words = q.trim().split(' ');
  return words.length <= 4 && /^\p{Lu}/u.test(words[0])
    && words.every((w) => (/^\p{Lu}/u.test(w) || JOINERS.has(w)) && !DATE_WORDS.has(low(w).replace(/[.,]$/, '')) && !/[,;:!?]/.test(w) && !(w.endsWith('.') && w.length > 3));
};
// A note's other names (aliases), none twice and none that is only its name again.
/** @param {string} name @param {string[]} aliases */
const otherNames = (name, aliases) => [...new Set(aliases.filter((a) => a && low(a) !== low(name)))];
// Which of a note's other names match what follows the @: each gets a row of its own (owner, 2026-12-24).
/** @param {string} name @param {string[]} aliases @param {string} q */
const aliasesTyped = (name, aliases, q) => { const t = low(q.trim()); return t ? otherNames(name, aliases).filter((a) => wordStarts(a, t)) : []; };
// The @ menu's rows: each note, then a row for each other name typed, which links the note showing that name.
// Other names only take the places left under `limit`, so they never push a matching note out of the menu.
// rowed: the other names that got a row, which the note's own row then leaves out of its hint.
/** @template {{ name: string, aliases: string[] }} P @param {P[]} rows @param {string} q @param {number} [limit] @returns {(P & { alias?: string, rowed?: string[] })[]} */
const withAliasRows = (rows, q, limit = Infinity) => {
  let room = limit - rows.length;
  return rows.flatMap((r) => { const more = aliasesTyped(r.name, r.aliases, q).slice(0, Math.max(room, 0)); room -= more.length; return [{ ...r, rowed: more }, ...more.map((alias) => ({ ...r, alias }))]; });
};
// The note's row tells its other names that have no row of their own: "also called Tom, Tommy", at most three.
/** @param {string} name @param {string[]} aliases @param {string[]} [rowed] */
function aliasHint(name, aliases, rowed = []) {
  const list = otherNames(name, aliases).filter((a) => !rowed.includes(a)).slice(0, 3);
  return list.length ? `also called ${list.join(', ')}` : '';
}

// Up to two initials for the person pill: "Mara" -> "MA", "Ada Lovelace" -> "AL".
/** @param {string} name */
function initials(name) {
  const w = String(name || '').trim().split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
  if (!w.length) return '?';
  if (w.length === 1) return Array.from(w[0].replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 2).join('').toUpperCase();
  return (Array.from(w[0])[0] + Array.from(w[w.length - 1])[0]).toUpperCase();
}

// A [[link]] showing the note's name `own` (or the words `name`), so one that needs its folder ("Companies/Acme") still
// shows "Acme"; in a Markdown table the | is written \| so it does not split the cell.
/** @param {string} lt the link text Obsidian made @param {string} own @param {string} [name] @param {boolean} [inTable] */
function wikiLink(lt, own, name, inTable) {
  const words = String(name || '').replace(/\s*[|[\]\r\n]+\s*/g, ' ').trim();
  const shown = words && low(words) !== low(own) ? words : own;
  return `[[${lt}${lt === shown ? '' : `${inTable ? '\\|' : '|'}${shown}`}]]`;
}

export { kidIndent, movedFolder, columnClash, LATER, tableTypeName, wikiLink, MIN_WIDTH, parseWidths, widthsText, colKey, own, COLORS, KINDS, KIND_NAMES, TASK, fenceAfter, starterTypes, suggestedTypes, withSuggested, iconOf, atQuery, cleanTypes, tagName, typeFor, distance, near, menuFor, folderOwner, guessFolder, listLine, anyLine, typesFit, peopleFor, pickLinks, addLink, propLinks, prop, inFolder, noteLinkFor, renameLinks, foldable, tagAtEnd, fieldLine, fieldsUnder, textEnd, gapAfter, childIndent, fieldLinesFor, bulletsIn, propKey, parseQuery, rowMatches, plain, sortRows, parseNumber, formatNumber, totals, setQueryLine, tableBlock, applyChange, blockChange, sortText, rowsIn, keepName, findRow, followRows, titleChange, fieldChange, rowChange, rowEnd, rowDelete, whereValues, initials, aliasHint, withAliasRows, nameLike, MONTHS, monthOf, dayText, chipText, dateMenu, datesFor };
