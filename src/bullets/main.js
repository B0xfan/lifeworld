// Typed bullets (Tana-style bullets job, 2026-11-10; approved mockup-tana-style-bullets.html): the # menu
// on a bullet, the field rows under it, the person pill, the live list block, the settings rows and the
// outline look. Runs inside LifeWorld itself (not one of the four parts), its settings in LifeWorld's
// own corner of the settings file under "bullets". Rules with no Obsidian in them: ./logic.js.
'use strict';

import { Notice, Modal, Setting, EditorSuggest, SuggestModal, TFile, TFolder, Menu, FuzzySuggestModal, MarkdownRenderChild, Keymap, Platform, setIcon, normalizePath, editorLivePreviewField, editorInfoField, moment } from 'obsidian';
import * as L from './logic';
import { PARTS } from '../core/parts';
import { understand, quickAddPlan } from '../core/quickadd';
import { vaultFolders, dailyNotes } from '../core/vault';
import { dayOf, partsOf } from '../core/dates';
import { momentFormat, scratchNameFor, writeDailyNote } from '../core/daily';
import { monthGrid, nextMonth, prevMonth } from '../today/extras';

/** @typedef {import('./logic').BtType} BtType */
/** @typedef {import('./logic').BtField} BtField */
/** @typedef {import('./logic').BtChoice} BtChoice */
/** @typedef {{ store: Record<string, Fm>, writeStore(): Promise<void>, app: import('obsidian').App } & import('obsidian').Plugin} Host */

const HOST = 'lifeworld';
const TASK_COLOR = 'var(--interactive-accent)';
// 'date' is the @ menu's Date row (date-shortcut job), drawn in the accent color like a task.
/** @param {BtType | 'task' | 'note' | 'date'} t */
const colorOf = (t) => (t === L.TASK || t === 'date' ? TASK_COLOR : t === 'note' ? 'var(--text-muted)' : `var(--color-${t.color})`);
/** @param {BtType | 'task'} t */
const nameOf = (t) => (t === L.TASK ? L.TASK : t.name);
// The name the menus and the typed line show: Task and Note capitalised.
/** @param {BtType | 'task' | 'note' | 'date'} t */
const shownName = (t) => (t === L.TASK ? 'Task' : t === 'note' ? 'Note' : t === 'date' ? 'Date' : t.name);
// The type's icon in a small tinted square (the @ and # menus, the typed line, link chips).
/** @param {HTMLElement} el @param {BtType | 'task' | 'note' | 'date'} t @param {string} [icon] */
function iconBox(el, t, icon) {
  const ic = el.createSpan({ cls: 'lw-bt-icon' });
  ic.style.setProperty('--lw-bt-c', colorOf(t));
  setIcon(ic, icon || (t === 'date' ? 'calendar' : L.iconOf(t)));
  return ic;
}
// A name typed for a new note, with the characters a file name cannot hold taken out.
/** @param {string} s */
const cleanName = (s) => s.replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
/** @param {string} s */
const low = (s) => String(s || '').toLowerCase();
// A note path's name: "a/b/Mara.md" -> "Mara".
/** @param {string} p */
const baseName = (p) => /** @type {string} */ (p.split('/').pop()).replace(/\.md$/i, '');
// The [[links]] in a line, with their place: [{ from, to, linkpath, alias }].
/** @param {string} text @param {number} [offset] */
function linksIn(text, offset = 0) {
  const out = [];
  const re = /\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\|([^\]]*))?\]\]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) if (m[1].trim()) out.push({ from: offset + m.index, to: offset + m.index + m[0].length, linkpath: m[1].trim(), alias: m[2] || '' });
  return out;
}

class Bullets {
  /** @param {Host} host */
  constructor(host) {
    this.host = host;
    this.app = host.app;
    /** @type {Set<import('@codemirror/view').EditorView>} */
    this.views = new Set();
    /** @type {import('@codemirror/state').StateEffectType<null> | null} */
    this.refreshEffect = null;
    /** @type {Set<LiveList>} */
    this.lists = new Set();
    /** @type {number | null} */
    this.timer = null;
    /** @type {{ raw: unknown, types: BtType[] } | null} */
    this.typesCache = null;
    /** Task notes just made, waiting for one redraw once Obsidian has read them. @type {Set<string>} */
    this.fresh = new Set();
  }

  /* ---- settings --------------------------------------------------------------------------------------- */
  saved() { const h = this.host.store[HOST] || {}; return /** @type {Fm} */ (h.bullets || {}); }
  // Never saved until the first change, so loading LifeWorld writes nothing (criterion 8).
  /** @returns {BtType[]} */
  types() {
    const raw = this.saved().types;
    // Cleaned once per saved list: a save or a Sync change puts a new list in the store.
    if (!this.typesCache || this.typesCache.raw !== raw) this.typesCache = { raw, types: L.cleanTypes(raw) };
    return this.typesCache.types;
  }
  // The whole feature's switch (owner request, 2026-11-11): off until turned on, so LifeWorld works as before.
  on() { return this.saved().on === true; }
  outlineOn() { return this.saved().outline !== false; }
  /** @param {Fm} patch */
  async save(patch) {
    const h = this.host.store[HOST] || {};
    this.host.store[HOST] = { ...h, bullets: { ...this.saved(), ...patch } };
    await this.host.writeStore();
    this.applyOutline();
    this.refreshSoon();
    // Reading view drew its pills once; turning the feature on or off draws open notes again.
    if ('on' in patch) for (const l of this.app.workspace.getLeavesOfType('markdown')) /** @type {{ previewMode?: { rerender: (full: boolean) => void } }} */ (/** @type {unknown} */ (l.view)).previewMode?.rerender(true);
  }
  /** @param {BtType[]} types */
  saveTypes(types) { return this.save({ types: L.cleanTypes(types) }); }
  applyOutline() { document.body.toggleClass('lw-outline', this.on() && this.outlineOn()); }

  // The type whose own notes live in this note's folder and carry its starting properties (criterion 10a), or null.
  /** @param {TFile | null} f */
  ownType(f) {
    if (!(f instanceof TFile) || f.extension !== 'md') return null;
    const fm = /** @type {Fm} */ ((this.app.metadataCache.getFileCache(f) || {}).frontmatter || {});
    return this.types().find((t) => t.where === 'folder' && t.folder && f.path.startsWith(`${t.folder}/`)
      && Object.entries(t.props || {}).every(([k, v]) => low(String(fm[k] == null ? '' : fm[k])) === low(v))) || null;
  }
  /** @param {TFile | null} f */
  // The Person type when f is one of its notes (its color draws the pill), else null.
  isPerson(f) { const t = this.ownType(f); return t && low(t.name) === 'person' ? t : null; }
  // The own-note type whose folder holds f (any properties), for a link chip's icon; null for other notes.
  /** @param {TFile | null} f */
  folderTypeOf(f) { return f ? this.types().find((t) => t.where === 'folder' && t.folder && f.path.startsWith(`${t.folder}/`)) || null : null; }
  // A type's notes as menu rows (its folder and below); [] while it has no folder.
  /** @param {BtType} t @returns {NoteRow[]} */
  notesIn(t) {
    if (!t.folder) return [];
    return this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${t.folder}/`)).map((f) => ({ kind: 'note', name: f.basename, aliases: this.aliasesOf(f), f, type: t }));
  }
  // Whether this line is inside the note's properties block at the top (the # menu stays out of it).
  /** @param {import('obsidian').Editor} editor @param {number} line */
  inProperties(editor, line) {
    if (editor.getLine(0) !== '---') return false;
    for (let i = 1; i < line; i++) if (editor.getLine(i) === '---') return false;
    return true;
  }
  projects() { return PARTS['a4-projects'] || null; }
  /** @param {TFile | null} f */
  isTaskNote(f) { const pj = this.projects(); return !!pj && f instanceof TFile && !!pj.engine && pj.engine.isTaskFile(f); }

  /* ---- dates in a line (date-shortcut job) --------------------------------------------------------------- */
  // A day's link: its daily note's name in the Daily notes format (criterion 4).
  /** @param {string} day */
  dayLink(day) { const { y, m, d } = partsOf(day); return `[[${scratchNameFor(new Date(y, m - 1, d), dailyNotes(this.app), momentFormat())}]]`; }
  // The day a link names when it is a real date in the Daily notes format, its whole name or the name's
  // last part for a format with folders (criterion 10), when that part holds a whole date; null otherwise.
  /** @param {string} linkpath */
  dayOfLink(linkpath) {
    if (!moment || !/\d/.test(linkpath)) return null;
    const fmt = dailyNotes(this.app).format;
    const last = /** @type {string} */ (fmt.split('/').pop());
    // "YYYY/MM/DD" ends in "DD" alone: that would read a note called "15" as a date of this month.
    for (const f of new Set([fmt, ...(/Y/.test(last) && /M/.test(last) && /D/.test(last) ? [last] : [])])) {
      const m = /** @type {MomentFn} */ (/** @type {unknown} */ (moment))(linkpath, f, true);
      if (m.isValid()) return m.format('YYYY-MM-DD');
    }
    return null;
  }
  // Opens the day's note: the one the link finds, else its daily note made as Daily notes would (criteria 7, 9, 13).
  /** @param {string} day @param {string} linkpath @param {string} from @param {import('obsidian').PaneType | boolean} newTab */
  async openDay(day, linkpath, from, newTab) {
    try {
      const { y, m, d } = partsOf(day);
      let f = this.app.metadataCache.getFirstLinkpathDest(linkpath, from);
      if (!f) {
        const path = await writeDailyNote(this.app, new Date(y, m - 1, d), (t) => t);
        const made = this.app.vault.getAbstractFileByPath(path);
        f = made instanceof TFile ? made : null;
      }
      if (!f) throw new Error('not found');
      await this.app.workspace.getLeaf(newTab).openFile(f);
    } catch (e) {
      console.error('[LifeWorld] date chip', e);
      new Notice(`Could not open the note for ${L.dayText(day, dayOf(new Date()))}. ${e instanceof Error ? e.message : ''}`.trim());
    }
  }
  // A date chip: calendar icon and "Wed, Dec 23", accent from today on, faint once passed (criteria 6, 8).
  /** @param {HTMLElement} el @param {string} day */
  fillDateChip(el, day) {
    const today = dayOf(new Date());
    el.empty();
    el.addClass('lw-date-chip');
    el.toggleClass('is-past', day < today);
    setIcon(el.createSpan({ cls: 'lw-date-icon' }), 'calendar');
    el.appendText(L.chipText(day, today));
    return el;
  }

  /* ---- start / stop ------------------------------------------------------------------------------------ */
  start() {
    const p = this.host;
    this.applyOutline();
    p.register(() => document.body.removeClass('lw-outline'));
    const menu = new TagSuggest(this);
    p.registerEditorSuggest(menu);
    p.registerEditorSuggest(new AtSuggest(this));
    // Obsidian's own tag box answers # first; the # menu goes ahead of it on a bullet's end (it answers nothing elsewhere).
    const list = this.app.workspace.editorSuggest && this.app.workspace.editorSuggest.suggests;
    if (Array.isArray(list) && list.includes(menu)) { list.splice(list.indexOf(menu), 1); list.unshift(menu); }
    p.registerMarkdownPostProcessor((el, ctx) => this.postProcess(el, ctx));
    p.registerMarkdownCodeBlockProcessor('lifeworld-bullets', (src, el, ctx) => { ctx.addChild(new LiveList(this, src, el, ctx.sourcePath)); });
    /** @type {import('@codemirror/state').Extension[]} */
    const ext = [];
    p.registerEditorExtension(ext);
    // As the task links do: CodeMirror loads here, so a missing module turns off only the Live Preview look.
    Promise.all([import('@codemirror/state'), import('@codemirror/view')])
      .then((ms) => { ext.push(this.editorExtension(/** @type {CM} */ (Object.assign({}, ...ms)))); this.app.workspace.updateOptions(); })
      .catch((e) => console.warn('[LifeWorld] typed bullets in Live Preview unavailable', e));
    p.registerEvent(this.app.metadataCache.on('changed', (f) => this.changed(f)));
    p.registerEvent(this.app.vault.on('rename', () => this.refreshSoon()));
    p.registerEvent(this.app.vault.on('delete', () => this.refreshSoon()));
    p.register(() => { if (this.timer) window.clearTimeout(this.timer); });
    // At midnight the chips' Today, Tomorrow and Yesterday move on: Live Preview and every reading view (pop-outs too) redraw.
    let shownDay = dayOf(new Date());
    p.registerInterval(window.setInterval(() => {
      const d = dayOf(new Date());
      if (d === shownDay) return;
      shownDay = d;
      this.refreshSoon();
      for (const l of this.app.workspace.getLeavesOfType('markdown')) /** @type {{ previewMode?: { rerender: (full: boolean) => void } }} */ (/** @type {unknown} */ (l.view)).previewMode?.rerender(true);
    }, 60000));
  }
  // A note changed: rows that read its properties, and live lists that may hold it, draw again.
  /** @param {TFile} f */
  changed(f) {
    for (const l of this.lists) l.noteChanged(f);
    const watched = Array.from(document.querySelectorAll('.lw-bt-rows[data-path], .lw-bt-person[data-path]')).some((el) => /** @type {HTMLElement} */ (el).dataset.path === f.path);
    // A task note #task just made: the line drawn before Obsidian read it gets its task look now.
    const fresh = this.fresh.delete(f.path); // once: after Obsidian reads it, normal refreshes take over
    if (watched || this.ownType(f) || fresh) this.refreshSoon();
  }
  refreshSoon() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      for (const v of Array.from(this.views)) { try { if (this.refreshEffect) v.dispatch({ effects: this.refreshEffect.of(null) }); } catch { this.views.delete(v); } }
      for (const el of /** @type {HTMLElement[]} */ (Array.from(document.querySelectorAll('.lw-bt-rows[data-path]')))) if (!el.dataset.cm) this.fillRows(el);
      for (const l of this.lists) l.drawSoon();
    }, 150);
  }

  /* ---- the # menu: what picking a choice does (criterion 2, 10) ---------------------------------------- */
  /** @param {import('obsidian').Editor} editor @param {TFile} file @param {number} line @param {number} at where the # is @param {number} end @param {BtChoice} choice */
  async pick(editor, file, line, at, end, choice) {
    const original = editor.getLine(line);
    const rest = original.slice(end);
    if (choice.kind === 'create') {
      editor.transaction({ changes: [{ from: { line, ch: at }, to: { line, ch: end }, text: `#${choice.name}` }] });
      new TypeModal(this, { name: choice.name, onDone: (t, other) => this.afterCreate(editor, file, line, other || t) }).open();
      return;
    }
    const type = choice.type;
    // The tag comes out of the line; a #task in the middle leaves one space, not two.
    const text = (original.slice(0, at).replace(/\s+$/, '') + (rest.trim() ? ` ${rest.trimStart()}` : '')).replace(/\s+$/, '');
    // A plain line given a type becomes a bullet (criterion 15); task keeps working on plain lines as it was.
    const list = L.listLine(text);
    const bullet = !list && type !== L.TASK ? '- ' : '';
    const l = list || L.anyLine(text);
    // Empty is judged before trimming: "- " trimmed to "-" no longer reads as a bullet.
    if (!L.anyLine(original.slice(0, at) + rest).text.trim()) {
      // # typed on an empty line: the words are asked for, then it goes on as if they were typed before the #.
      const tn = type === L.TASK ? 'task' : type.name;
      new TextModal(this.app, `New ${tn}`, '', (v) => {
        const words = v.trim();
        if (!words) return;
        if (line >= editor.lineCount() || editor.getLine(line) !== original) { new Notice('The line changed meanwhile, so nothing was added.'); return; }
        const head = original.slice(0, at);
        const at2 = head.length + words.length + 1;
        editor.transaction({ changes: [{ from: { line, ch: 0 }, to: { line, ch: original.length }, text: `${head}${words} ${original.slice(at)}` }] });
        this.pick(editor, file, line, at2, at2 + end - at, choice).catch((e) => { console.error('[LifeWorld] # menu', e); new Notice(`That did not work. ${e instanceof Error ? e.message : ''}`.trim()); });
      }, undefined, low(tn) === 'person' ? 'Full name' : '').open();
      return;
    }
    const body = l.text.trim();
    // Where the words start, from the line as it is (a #task at the very start leaves no marker to keep).
    if (type === L.TASK) return this.makeTask(editor, file, line, original, L.anyLine(original).textAt, body);
    if (type.where === 'folder') return this.linkOwnNote(editor, file, line, original, l.textAt, body, type, bullet);
    const lines = this.docLines(editor);
    const have = L.fieldsUnder(lines, line).map((f) => f.name);
    const add = L.fieldLinesFor(type, l.indent, have, this.startValues(type, body, file));
    const head = bullet ? `${l.indent}${bullet}${body}` : text;
    // At the note's end or before a paragraph, blank lines go under the block too, or every click and word below lands in its last field.
    const gap = add.length ? L.gapAfter(lines, line) : { end: line, text: '', move: false };
    const tagged = `${head}${head.endsWith(' ') ? '' : ' '}#${type.name}${add.length ? `\n${add.join('\n')}` : ''}`;
    // One transaction, so one Cmd+Z takes the tag, the field lines and the blank lines back.
    /** @type {import('obsidian').EditorChange[]} */
    const changes = [{ from: { line, ch: 0 }, to: { line, ch: original.length }, text: gap.end === line ? tagged + gap.text : tagged }];
    if (gap.end !== line && gap.text) changes.push({ from: { line: gap.end, ch: lines[gap.end].length }, text: gap.text });
    editor.transaction({ changes });
    // The cursor goes past the fields, so they fold into their row and writing goes on below.
    if (gap.move) editor.setCursor({ line: gap.end + add.length + 2, ch: 0 });
  }
  // Link fields that fill themselves when a type is given (criterion 19): a field set to link to a type gets
  // the line's links to that type's notes; one linking to Project, with none on the line, gets the note's project.
  /** @param {BtType} type @param {string} body @param {TFile} file @returns {Record<string, string>} */
  startValues(type, body, file) {
    /** @type {Record<string, string>} */
    const out = {};
    const mc = this.app.metadataCache;
    for (const fd of type.fields) {
      const to = fd.kind === 'link' && fd.to ? L.typeFor(this.types(), fd.to) : null;
      if (!to || to === L.TASK || to.where !== 'folder' || !to.folder) continue;
      const folder = to.folder;
      const links = linksIn(body).filter((m) => mc.getFirstLinkpathDest(m.linkpath, file.path)?.path.startsWith(`${folder}/`));
      const text = links.map((m) => body.slice(m.from, m.to)).join(', ');
      const project = !text && low(to.name) === 'project' ? this.projectOf(file) : null;
      const pf = project ? this.app.vault.getAbstractFileByPath(project) : null;
      out[low(fd.name)] = text || (pf instanceof TFile ? `[[${mc.fileToLinktext(pf, file.path, true)}]]` : '');
    }
    return out;
  }
  // Whether this line sits inside a code block (the menus stay out of code).
  /** @param {import('obsidian').Editor} editor @param {number} line */
  inFence(editor, line) { let f = ''; for (let i = 0; i < line; i++) f = L.fenceAfter(f, editor.getLine(i)); return !!f; }
  /** @param {import('obsidian').Editor} editor */
  docLines(editor) { const out = []; for (let i = 0; i < editor.lineCount(); i++) out.push(editor.getLine(i)); return out; }

  // A new type was saved from the box (or "Use Person instead"): the bullet's tag is put right and the type's work done.
  /** @param {import('obsidian').Editor} editor @param {TFile} file @param {number} line0 @param {BtType} type */
  // The same line if it still ends in a tag (a plain line too, criterion 15), else nothing.
  async afterCreate(editor, file, line0, type) {
    const m = line0 < editor.lineCount() ? /(^|\s)#([\p{L}\p{N}_-]+)\s*$/u.exec(editor.getLine(line0)) : null;
    if (!m) return;
    const at = m.index + m[1].length;
    await this.pick(editor, file, line0, at, at + 1 + m[2].length, { kind: 'type', type });
  }

  // #task (criterion 2): a real task note through the same code as quick add, then the bullet becomes its link.
  /** @param {import('obsidian').Editor} editor @param {TFile} file @param {number} line @param {string} original @param {number} textAt @param {string} body */
  async makeTask(editor, file, line, original, textAt, body) {
    const pj = this.projects();
    if (!pj || !pj.engine) { new Notice('Turn on the Today page, Planner or Projects in Settings › LifeWorld to make tasks.'); return; }
    if (!body || linksIn(body).some((m) => this.isTaskNote(this.app.metadataCache.getFirstLinkpathDest(m.linkpath, file.path)))) {
      new Notice(body ? 'This bullet already links to a task.' : 'Write the task first, then add #task.');
      return;
    }
    const today = pj.engine.today();
    // A day link in any Daily notes format reads as its day (quick add knows YYYY-MM-DD, not MM-DD-YYYY).
    const r = understand(L.plain(body.replace(/\[\[([^\]|#^]+)\]\]/g, (/** @type {string} */ w, /** @type {string} */ lp) => this.dayOfLink(lp.trim()) || w)), today);
    if (!r.title) { new Notice('Write the task first, then add #task.'); return; }
    const { input } = quickAddPlan(r, today);
    if (input.customFrontmatter && !Object.keys(input.customFrontmatter).length) delete input.customFrontmatter;
    const project = this.projectOf(file);
    if (project) input.projects = [`[[${project.replace(/\.md$/i, '')}]]`];
    input.details = `${body === L.plain(body) ? '' : `${body}\n\n`}From [[${this.app.metadataCache.fileToLinktext(file, pj.engine.cfg().tasksFolder + '/x.md', true)}]]`;
    let made;
    try { made = await pj.createTask(input); } catch (e) { console.error('[LifeWorld] #task', e); new Notice(`Could not make the task. ${e instanceof Error ? e.message : ''}`.trim()); return; }
    const tf = made && made.result && made.result.path ? this.app.vault.getAbstractFileByPath(made.result.path) : null;
    if (!(tf instanceof TFile)) { new Notice('The task was made, but its note was not found to link it.'); return; }
    // Checkbox tasks live in the daily note, not a note of their own: nothing to link the bullet to.
    // (Asked of the setting, not the note: a note this new is not read by Obsidian yet.)
    if (pj.ext && pj.ext.id === 'checkbox') { new Notice(`Task added to ${tf.basename}: ${r.title}.`); return; }
    this.fresh.add(tf.path);
    const link = this.app.metadataCache.fileToLinktext(tf, file.path, true);
    const shown = link.split('/').pop() === r.title ? '' : `|${r.title}`;
    if (this.replaceLine(editor, line, original, textAt, `[[${link}${shown}]] #task`)) new Notice(`Task made: ${r.title}${project ? ` (in ${baseName(project)})` : ''}. Cmd+Z takes the link off the bullet; the task note stays.`);
    else new Notice(`Task made: ${r.title}. The bullet changed meanwhile, so it was not linked.`);
  }
  // The note's project (criterion 2): the note itself when it is a project, else the first project its own
  // projects / project property links to, else none.
  /** @param {TFile} file @returns {string | null} */
  projectOf(file) {
    const pj = this.projects();
    if (!pj || typeof pj.textTaskProjectFacts !== 'function') return null;
    const { facts } = pj.textTaskProjectFacts(file);
    return facts.self || facts.fmPaths[0] || null;
  }
  // The note a typed line's rows show: a task's first link; an own-note type's first link into its folder
  // (the first link when no folder is saved), the same note linkOwnNote links.
  /** @param {string} text @param {BtType | 'task'} type @param {string} from */
  ownDest(text, type, from) {
    const dests = linksIn(text).map((m) => this.app.metadataCache.getFirstLinkpathDest(m.linkpath, from));
    return type === L.TASK ? dests[0] || null : this.pickDest(dests, type);
  }
  /** @param {(TFile | null)[]} dests @param {BtType} type */
  pickDest(dests, type) { return dests.find((d) => d && L.inFolder(d.path, type.folder)) || (!type.folder && dests[0]) || null; }
  // The bullet's text from textAt to the end becomes `text`, in one change (one undo). The line is found
  // again if it moved; false when it was changed meanwhile.
  /** @param {import('obsidian').Editor} editor @param {number} line @param {string} original @param {number} textAt @param {string} text */
  replaceLine(editor, line, original, textAt, text) {
    let at = line < editor.lineCount() && editor.getLine(line) === original ? line : -1;
    if (at < 0) { const lines = this.docLines(editor); const hits = lines.flatMap((x, i) => (x === original ? [i] : [])); if (hits.length === 1) at = hits[0]; }
    if (at < 0) return false;
    editor.transaction({ changes: [{ from: { line: at, ch: textAt }, to: { line: at, ch: original.length }, text }] });
    return true;
  }

  // An own-note type (criterion 2): the bullet's text names the note; an existing one in the folder is
  // linked, else it is made there with the type's starting properties.
  /** @param {import('obsidian').Editor} editor @param {TFile} file @param {number} line @param {string} original @param {number} textAt @param {string} body @param {BtType} type0 @param {string} [bullet] '- ' when a plain line becomes a bullet */
  async linkOwnNote(editor, file, line, original, textAt, body, type0, bullet = '') {
    const mc = this.app.metadataCache;
    // The folder first (found or asked, as ownNote would), so a link to a Person already in People names the note.
    let type = type0;
    // Nothing to name the note with: say so before asking for or saving any folder.
    if (!L.plain(body).replace(/[\\/:*?"<>|#^[\]]/g, '').trim()) { new Notice(`Write the name first, then add #${type.name}.`); return; }
    if (!type.folder) {
      const folder = matchingFolder(this.app, type, this.types()) || await askFolder(this.app, type, `Where do ${type.name} notes go?`, this.types());
      if (!folder) return;
      type = await this.setFolder(type, folder);
    }
    const links = linksIn(body).map((m) => { const d = mc.getFirstLinkpathDest(m.linkpath, file.path); return { ...m, d, path: d ? d.path : '' }; });
    const existing = L.noteLinkFor(body, links, type.folder || '');
    const dest = existing && existing.d;
    const name = (existing ? dest?.basename || String(existing.linkpath.split('/').pop()) : L.plain(body)).replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
    if (!name) { new Notice(`Write the name first, then add #${type.name}.`); return; }
    // A link already into the folder is that note (two notes can share a name in subfolders).
    const own = dest && L.inFolder(dest.path, type.folder) ? { f: dest, made: false, folder: type.folder || '' } : await this.ownNote(type, name);
    if (!own) return;
    const { f, made, folder } = own;
    const link = this.app.metadataCache.fileToLinktext(f, file.path, true);
    // Found by an alias ("Mara" for Mara Lopez): the link shows the words typed.
    const shown = low(f.basename) === low(name) ? '' : `|${name}`;
    // A bullet that already links the note keeps all its words; otherwise its text was the name.
    const ok = this.replaceLine(editor, line, original, textAt, bullet + (existing && mc.getFirstLinkpathDest(existing.linkpath, file.path) === f ? `${body} #${type.name}` : `[[${link}${shown}]] #${type.name}`));
    if (made) new Notice(ok ? `Made ${f.basename} in ${folder}. Cmd+Z takes the link off the bullet; the note stays.` : `Made ${f.basename} in ${folder}. The bullet changed meanwhile, so it was not linked.`);
    else if (!ok) new Notice('The bullet changed meanwhile, so it was not linked.');
  }
  // A note linked from a folder found by itself makes that the type's folder (owner's call, 2026-12-22), as the
  // people menu did, so the person look and link fields know those notes.
  /** @param {BtType | 'note'} t */
  keepFolder(t) {
    if (t === 'note' || !t.folder) return;
    const saved = this.types().find((x) => x.name === t.name);
    if (saved && !saved.folder) this.setFolder(saved, t.folder).catch((e) => console.error('[LifeWorld] folder', e));
  }
  // Saves the folder a type's notes go in, chosen or found (criterion 14), and says so once.
  /** @param {BtType} type @param {string} folder @returns {Promise<BtType>} */
  async setFolder(type, folder) {
    const t = { ...type, folder };
    await this.saveTypes(this.types().map((x) => (x.name === t.name ? t : x)));
    new Notice(`${t.name} notes come from ${folder} now. Change it in LifeWorld settings.`);
    return t;
  }
  // The type's note by this name: found in its folder, else made there with its starting properties. The
  // folder is asked for the first time. null when that was cancelled or the note could not be made.
  /** @param {BtType} type0 @param {string} name @returns {Promise<{ f: TFile, made: boolean, folder: string } | null>} */
  async ownNote(type0, name) {
    let type = type0;
    if (!type.folder) {
      const folder = matchingFolder(this.app, type, this.types()) || await askFolder(this.app, type, `Where do ${type.name} notes go?`, this.types());
      if (!folder) return null;
      type = await this.setFolder(type, folder);
    }
    const folder = /** @type {string} */ (type.folder);
    const found = this.findOwnNote(folder, name);
    if (found) return { f: found, made: false, folder };
    try {
      if (!(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) await this.app.vault.createFolder(folder);
      const f = await this.app.vault.create(normalizePath(`${folder}/${name}.md`), '');
      const props = type.props || {};
      if (Object.keys(props).length) await this.app.fileManager.processFrontMatter(f, (fm) => { for (const [k, v] of Object.entries(props)) if (fm[k] == null) fm[k] = v; });
      return { f, made: true, folder };
    } catch (e) { console.error('[LifeWorld] own note', e); new Notice(`Could not make the note for ${name}. ${e instanceof Error ? e.message : ''}`.trim()); return null; }
  }
  // A note in the folder (or below it) by name or one of its aliases, any case.
  /** @param {string} folder @param {string} name */
  findOwnNote(folder, name) {
    const n = low(name);
    const all = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${folder}/`));
    return all.find((f) => low(f.basename) === n) || all.find((f) => this.aliasesOf(f).some((x) => low(x.trim()) === n)) || null;
  }
  /** @param {TFile} f @returns {string[]} */
  aliasesOf(f) {
    const fm = /** @type {Fm} */ ((this.app.metadataCache.getFileCache(f) || {}).frontmatter || {});
    const a = fm.aliases == null ? fm.alias : fm.aliases;
    return (Array.isArray(a) ? a : a == null ? [] : [a]).map(String);
  }

  /* ---- field rows read from a note's properties (own-note types and tasks) ------------------------------- */
  // The rows under a bullet that links to a note of its own: el.dataset.path, .type ('task' or the type's name).
  /** @param {string} path @param {BtType | 'task'} type @param {boolean} [cm] */
  rowsEl(path, type, cm) {
    const el = createDiv({ cls: 'lw-bt-rows' });
    el.dataset.path = path;
    el.dataset.type = nameOf(type);
    if (cm) el.dataset.cm = '1';
    this.fillRows(el);
    return el;
  }
  /** @param {HTMLElement} el */
  fillRows(el) {
    el.empty();
    const f = this.app.vault.getAbstractFileByPath(/** @type {string} */ (el.dataset.path));
    if (!(f instanceof TFile)) return;
    const fm = /** @type {Fm} */ ((this.app.metadataCache.getFileCache(f) || {}).frontmatter || {});
    if (el.dataset.type === L.TASK) return this.taskRows(el, f, fm);
    const type = L.typeFor(this.types(), /** @type {string} */ (el.dataset.type));
    if (!type || type === L.TASK) return;
    for (const fd of type.fields) {
      const v = L.prop(fm, fd.name);
      const text = v == null ? '' : Array.isArray(v) ? v.map(String).join(', ') : String(v);
      this.row(el, fd.name, L.plain(text), fd.kind === 'text' ? null : (e) => this.pickValue(e, fd, (val) => this.app.fileManager.processFrontMatter(f, (m) => { this.writeProp(m, fd, val); })),
        fd.kind === 'text' ? () => this.askText(fd.name, text, (val) => this.app.fileManager.processFrontMatter(f, (m) => { m[L.propKey(fd.name)] = val || null; })) : null);
    }
  }
  // A picked value into a note's property: a link joins the links there (a list once there are two), or comes off.
  /** @param {Fm} m @param {BtField} fd @param {string | null} val */
  writeProp(m, fd, val) {
    const k = L.propKey(fd.name);
    const v = fd.kind === 'link' ? L.pickLinks(L.propLinks(L.prop(m, fd.name)), val) : val;
    if (v === null || (Array.isArray(v) && !v.length)) delete m[k];
    else m[k] = Array.isArray(v) && v.length === 1 && !Array.isArray(m[k]) ? v[0] : v;
  }
  // A task's Status, Due and Project rows (criterion 2), written through the task engine like every other task change.
  /** @param {HTMLElement} el @param {TFile} f @param {Fm} fm */
  taskRows(el, f, fm) {
    const pj = this.projects();
    if (!pj || !pj.engine) return;
    const eng = pj.engine;
    const cfg = eng.cfg();
    const status = String(fm[cfg.F.status] == null ? cfg.defaultStatus : fm[cfg.F.status]);
    const st = cfg.statuses.find((s) => s.value === status);
    const run = (/** @type {() => Promise<unknown>} */ fn) => fn().catch((e) => { console.error('[LifeWorld] task row', e); new Notice(`Could not change the task. ${e instanceof Error ? e.message : ''}`.trim()); });
    this.row(el, 'Status', st ? st.label : status, (e) => {
      const m = new Menu();
      for (const s of cfg.statuses) m.addItem((it) => it.setTitle(s.label).setChecked(s.value === status).onClick(() => run(() => eng.setStatus(f.path, s.value))));
      m.showAtMouseEvent(e);
    });
    const due = fm[cfg.F.due] == null ? '' : String(fm[cfg.F.due]);
    this.row(el, 'Due', due ? due.replace('T', ' ') : '', (e) => this.pickValue(e, { name: 'Due', kind: 'date' }, (v) => run(() => eng.setDue(f.path, v || null))));
    const proj = fm[cfg.F.projects];
    const list = (Array.isArray(proj) ? proj : proj == null ? [] : [proj]).map((x) => L.plain(String(x)));
    this.row(el, 'Project', list.join(', '), null);
  }
  // One row: the name small and muted, the value (or a faint Empty), a ▾ when it has a picker.
  /** @param {HTMLElement} el @param {string} name @param {string} value @param {((e: MouseEvent) => unknown) | null} onPick @param {(() => unknown) | null} [onEdit] */
  row(el, name, value, onPick, onEdit) {
    const r = el.createDiv({ cls: 'lw-bt-row' });
    r.createSpan({ cls: 'lw-bt-name', text: name });
    const v = r.createSpan({ cls: value ? 'lw-bt-value' : 'lw-bt-value is-empty', text: value || 'Add…' });
    const act = onPick || onEdit;
    if (!act) return;
    v.addClass('is-button');
    v.setAttr('role', 'button');
    v.setAttr('tabindex', '0');
    if (onPick) setIcon(r.createSpan({ cls: 'lw-bt-caret' }), 'chevron-down');
    /** @param {Event} e */
    const go = (e) => { e.preventDefault(); e.stopPropagation(); act(/** @type {MouseEvent} */ (e)); };
    r.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); });
    r.addEventListener('click', go);
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  }
  // The picker for a field (criterion 4): Choice a menu, Date a date box, Link the note finder. val null = clear.
  /** @param {MouseEvent} e @param {BtField} fd @param {(val: string | null) => unknown} done */
  pickValue(e, fd, done) {
    if (fd.kind === 'choice') {
      const m = new Menu();
      for (const o of fd.options || []) m.addItem((it) => it.setTitle(o).onClick(() => done(o)));
      m.addItem((it) => it.setTitle('Clear').setIcon('x').onClick(() => done(null)));
      if (e && typeof e.clientX === 'number' && (e.clientX || e.clientY)) m.showAtMouseEvent(e); else m.showAtPosition({ x: 100, y: 100 });
    } else if (fd.kind === 'date') new DateModal(this.app, fd.name, done).open();
    else if (fd.kind === 'link') {
      /** @param {TFile} f */
      const put = (f) => done(`[[${this.app.metadataCache.fileToLinktext(f, '', true)}]]`);
      // "Link to: <type>" (criterion 18): only that type's notes, with "Add ... as a new <type>".
      const to = fd.to ? L.typeFor(this.types(), fd.to) : null;
      if (to && to !== L.TASK && to.where === 'folder') new TypePickModal(this, to, put).open();
      else new NotePickModal(this.app, put).open();
    }
  }
  /** @param {string} name @param {string} value @param {(v: string) => unknown} done */
  askText(name, value, done) { new TextModal(this.app, name, value, done).open(); }

  /* ---- reading view ------------------------------------------------------------------------------------ */
  /** @param {HTMLElement} el @param {import('obsidian').MarkdownPostProcessorContext} ctx */
  postProcess(el, ctx) {
    if (!this.on()) return;
    const types = this.types();
    const src = ctx.sourcePath;
    for (const a of /** @type {HTMLElement[]} */ (Array.from(el.querySelectorAll('a.tag')))) {
      const type = L.typeFor(types, (a.textContent || '').replace(/^#/, ''));
      // shortcut: a plain #task line is its paragraph; only a paragraph's last line counts, as with a bullet's.
      const li = /** @type {HTMLElement | null} */ (a.closest('li') || (type === L.TASK ? a.closest('p') : null));
      if (!li || !type || !this.lastInLine(a, li)) continue;
      // The type's name small and grey at the line's right, its icon at the left (criterion 16); the note keeps #Type.
      a.addClass('lw-bt-type');
      // Shown by CSS: Obsidian searches for the link's own text when it is clicked, so "#movie" must stay.
      a.dataset.lwType = shownName(type);
      li.addClass('lw-bt-li');
      li.style.setProperty('--lw-bt-c', colorOf(type));
      if (li.tagName === 'LI') {
        const first = Array.from(li.childNodes).find((n) => !(n instanceof HTMLElement && (n.matches('.list-collapse-indicator, .list-bullet, input'))));
        li.insertBefore(iconBox(createSpan(), type), first || null);
      }
      if (type === L.TASK || type.where === 'folder') {
        const own = Array.from(li.querySelectorAll('a.internal-link')).filter((x) => (x.closest('li') || x.closest('p')) === li);
        // A paragraph can hold several lines: its link is the last one before the tag.
        const mine = li.tagName === 'P' ? own.filter((x) => x.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) : own;
        const dests = mine.map((x) => this.app.metadataCache.getFirstLinkpathDest((x.getAttribute('data-href') || '').split('#')[0], src));
        const dest = type === L.TASK ? (li.tagName === 'P' ? dests[dests.length - 1] : dests[0]) || null : this.pickDest(dests, type);
        if (dest && (type === L.TASK ? this.isTaskNote(dest) : true)) { const sub = li.querySelector(':scope > ul, :scope > ol'); const rows = this.rowsEl(dest.path, type); if (sub) sub.before(rows); else li.append(rows); }
      } else this.fieldItems(li, type, el, ctx);
    }
    for (const a of /** @type {HTMLElement[]} */ (Array.from(el.querySelectorAll('a.internal-link')))) {
      if (a.hasClass('lw-bt-person') || a.hasClass('lw-date-chip') || a.closest('.a4pj-tl')) continue;
      const raw = a.getAttribute('data-href') || '';
      const href = raw.split('#')[0];
      // Only a plain day link: one with its own words or a #heading stays a normal link.
      const day = raw === href && a.textContent === raw ? this.dayOfLink(href) : null;
      if (day) {
        // Reading view cannot edit: a click opens the day's note (criterion 9); a Projects page opens it in a new tab like its other links.
        this.fillDateChip(a, day);
        a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); void this.openDay(day, href, src, Keymap.isModEvent(e) || (a.closest('.a4pj-md') ? 'tab' : false)); });
        continue;
      }
      const f = this.app.metadataCache.getFirstLinkpathDest(href, src);
      const pt = f ? this.isPerson(f) : null;
      if (f && pt && !a.hasClass('a4pj-tl-hidden')) { this.personPill(a, f); a.style.setProperty('--lw-bt-c', colorOf(pt)); }
    }
  }
  // Whether a is the last thing on the bullet's own line (nothing but spaces after it before a sub-list).
  /** @param {HTMLElement} a @param {HTMLElement} li */
  lastInLine(a, li) {
    for (let n = /** @type {Node | null} */ (a); n && n !== li; n = n.parentNode) {
      for (let s = n.nextSibling; s; s = s.nextSibling) {
        if (s.nodeType === 1 && /^(UL|OL|DIV)$/.test(/** @type {Element} */ (s).tagName)) return true;
        if ((s.textContent || '').trim()) return false;
      }
    }
    return true;
  }
  // Field lines under a kept-in-note bullet, drawn as rows; the ▾ writes the value into the note's line.
  /** @param {HTMLElement} li @param {BtType} type @param {HTMLElement} el @param {import('obsidian').MarkdownPostProcessorContext} ctx */
  fieldItems(li, type, el, ctx) {
    const sub = li.querySelector(':scope > ul');
    if (!sub) return;
    for (const item of /** @type {HTMLElement[]} */ (Array.from(sub.children))) {
      const first = Array.from(item.childNodes).find((n) => n.nodeType === 3 && (n.textContent || '').trim());
      const m = first ? /^\s*([^:\n]*?[^:\s]):: ?/.exec(first.textContent || '') : null;
      if (!m || !first) continue;
      const fd = type.fields.find((x) => low(x.name) === low(m[1]));
      item.addClass('lw-bt-fieldli');
      first.textContent = (first.textContent || '').slice(m[0].length);
      const label = createSpan({ cls: 'lw-bt-name', text: m[1].trim() });
      item.insertBefore(label, first);
      const hasValue = Array.from(item.childNodes).some((n) => n !== label && !(n.nodeType === 1 && /^(UL|OL)$/.test(/** @type {Element} */ (n).tagName)) && (n.textContent || '').trim());
      if (!hasValue) label.after(createSpan({ cls: 'lw-bt-value is-empty', text: 'Add…' }));
      if (!fd || fd.kind === 'text') continue;
      const caret = createSpan({ cls: 'lw-bt-caret is-button', attr: { role: 'button', tabindex: '0', 'aria-label': `Pick ${fd.name}` } });
      setIcon(caret, 'chevron-down');
      const sub2 = item.querySelector(':scope > ul');
      if (sub2) sub2.before(caret); else item.append(caret);
      caret.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const info = ctx.getSectionInfo(el);
        const rel = Number(item.getAttribute('data-line'));
        const line = info && Number.isFinite(rel) ? info.lineStart + rel : -1;
        this.pickValue(e, fd, (val) => this.writeField(ctx.sourcePath, line, fd.name, val, fd.kind === 'link'));
      });
    }
  }
  // Reading view: the value of the field line `line` (found by its name, near that line if it moved) is set.
  /** @param {string} path @param {number} line @param {string} name @param {string | null} val @param {boolean} [link] a link joins those already there */
  async writeField(path, line, name, val, link) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) return;
    let done = false;
    await this.app.vault.process(f, (text) => {
      const lines = text.split('\n');
      const ok = (/** @type {number} */ i) => { const fl = i >= 0 && i < lines.length ? L.fieldLine(lines[i]) : null; return fl && low(fl.name) === low(name) ? fl : null; };
      const at = ok(line) ? line : -1;
      if (at < 0) return text;
      const fl = /** @type {NonNullable<ReturnType<typeof L.fieldLine>>} */ (ok(at));
      lines[at] = `${lines[at].slice(0, fl.valueAt).replace(/:: ?$/, ':: ')}${link ? L.addLink(fl.value, val) : val || ''}`;
      done = true;
      return lines.join('\n');
    });
    if (!done) new Notice(`Could not find the ${name} line to change. Switch to editing and change it there.`);
  }
  /** @param {HTMLElement} a @param {TFile} f */
  personPill(a, f) {
    a.addClass('lw-bt-person');
    a.dataset.path = f.path;
    a.prepend(createSpan({ cls: 'lw-bt-badge', text: L.initials(a.textContent || f.basename) }));
  }
  // A link field's value as chips (criterion 17): each [[link]] with its type's icon (a person's initials), other text as it is.
  /** @param {HTMLElement} el @param {string} value @param {string} path */
  linkChips(el, value, path) {
    let at = 0;
    for (const m of linksIn(value)) {
      const before = value.slice(at, m.from).replace(/^[\s,]+|[\s,]+$/g, '');
      if (before) el.createSpan({ cls: 'lw-bt-value', text: before });
      at = m.to;
      const f = this.app.metadataCache.getFirstLinkpathDest(m.linkpath, path);
      const chip = el.createSpan({ cls: 'lw-bt-chip' });
      const t = this.folderTypeOf(f);
      const shown = m.alias || (f ? f.basename : baseName(m.linkpath));
      if (t && low(t.name) === 'person') { chip.addClass('lw-bt-person'); chip.style.setProperty('--lw-bt-c', colorOf(t)); chip.createSpan({ cls: 'lw-bt-badge', text: L.initials(shown) }); } else iconBox(chip, t || 'note');
      chip.appendText(shown);
    }
    const rest = value.slice(at).replace(/^[\s,]+|[\s,]+$/g, '');
    if (rest) el.createSpan({ cls: 'lw-bt-value', text: L.plain(rest) });
  }

  /* ---- live preview ------------------------------------------------------------------------------------ */
  /** @param {CM} cm */
  editorExtension({ RangeSetBuilder, StateEffect, ViewPlugin, Decoration, WidgetType, Prec }) {
    const rowsEl = this.rowsEl.bind(this);
    const pickValue = this.pickValue.bind(this);
    const views = this.views;
    const refresh = StateEffect.define();
    this.refreshEffect = refresh;
    class Rows extends WidgetType {
      /** @param {string} path @param {BtType | 'task'} type @param {string} key */
      constructor(path, type, key) { super(); this.path = path; this.type = type; this.k = key; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof Rows && o.k === this.k; }
      toDOM() { return rowsEl(this.path, this.type, true); }
      ignoreEvent() { return true; }
    }
    class Badge extends WidgetType {
      /** @param {string} text @param {string} style */
      constructor(text, style) { super(); this.text = text; this.style = style; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof Badge && o.text === this.text && o.style === this.style; }
      toDOM() { return createSpan({ cls: 'lw-bt-badge', text: this.text, attr: { style: this.style } }); }
    }
    class Label extends WidgetType {
      /** @param {string} name @param {number} pos */
      constructor(name, pos) { super(); this.name = name; this.pos = pos; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof Label && o.name === this.name && o.pos === this.pos; }
      /** @param {import('@codemirror/view').EditorView} view */
      toDOM(view) {
        const el = createSpan({ cls: 'lw-bt-name', text: this.name });
        // Clicking the name shows the raw line (criterion 4).
        el.addEventListener('mousedown', (e) => { e.preventDefault(); view.dispatch({ selection: { anchor: this.pos } }); view.focus(); });
        return el;
      }
    }
    // The type tag as its name, small and grey at the line's right (criterion 16); clicking it shows the raw #tag.
    class TypeName extends WidgetType {
      /** @param {string} text @param {number} pos */
      constructor(text, pos) { super(); this.text = text; this.pos = pos; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof TypeName && o.text === this.text && o.pos === this.pos; }
      /** @param {import('@codemirror/view').EditorView} view */
      toDOM(view) {
        const el = createSpan({ cls: 'lw-bt-type', text: this.text });
        el.addEventListener('mousedown', (e) => { e.preventDefault(); view.dispatch({ selection: { anchor: this.pos } }); view.focus(); });
        return el;
      }
    }
    // The type's icon at the start of the typed line's words (criterion 16).
    class Icon extends WidgetType {
      /** @param {BtType | 'task'} type */
      constructor(type) { super(); this.type = type; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof Icon && L.iconOf(o.type) === L.iconOf(this.type) && colorOf(o.type) === colorOf(this.type); }
      toDOM() { return iconBox(createSpan(), this.type); }
    }
    // A kept-in-note type's field lines as one compact grey row (criterion 17). Clicking a field opens its
    // picker, or for a text field shows the raw lines to type in.
    const linkChips = this.linkChips.bind(this);
    class FieldRow extends WidgetType {
      /** @param {BtType} type @param {{ name: string, value: string, line: number }[]} rows @param {string} path */
      constructor(type, rows, path) { super(); this.type = type; this.rows = rows; this.path = path; this.k = JSON.stringify([type, rows, path]); }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof FieldRow && o.k === this.k; }
      /** @param {import('@codemirror/view').EditorView} view */
      toDOM(view) {
        const el = createDiv({ cls: 'lw-bt-fields' });
        for (const r of this.rows) {
          const fd = this.type.fields.find((x) => low(x.name) === low(r.name)) || { name: r.name, kind: /** @type {const} */ ('text') };
          const f = el.createSpan({ cls: 'lw-bt-field is-button', attr: { role: 'button', tabindex: '0', 'aria-label': `Change ${r.name}` } });
          f.createSpan({ cls: 'lw-bt-fname', text: r.name });
          if (!r.value) f.createSpan({ cls: 'lw-bt-value is-empty', text: 'Add…' });
          else if (fd.kind === 'link') linkChips(f, r.value, this.path);
          else f.createSpan({ cls: 'lw-bt-value', text: L.plain(r.value) });
          const lineNo = r.line;
          /** @param {Event} e */
          const go = (e) => {
            e.preventDefault(); e.stopPropagation();
            if (lineNo > view.state.doc.lines) return;
            const ln = view.state.doc.line(lineNo);
            const fl = L.fieldLine(ln.text);
            if (!fl || low(fl.name) !== low(r.name)) return;
            if (fd.kind === 'text') { view.dispatch({ selection: { anchor: ln.from + fl.valueAt } }); view.focus(); return; }
            pickValue(/** @type {MouseEvent} */ (e), fd, (val) => {
              const now = lineNo <= view.state.doc.lines ? view.state.doc.line(lineNo) : null;
              const fl2 = now ? L.fieldLine(now.text) : null;
              if (now && fl2 && low(fl2.name) === low(r.name)) view.dispatch({ changes: { from: now.from + fl2.valueAt, to: now.to, insert: fd.kind === 'link' ? L.addLink(fl2.value, val) : val || '' } });
            });
          };
          f.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
          f.addEventListener('click', go);
          f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
        }
        return el;
      }
      ignoreEvent() { return true; }
    }
    class Caret extends WidgetType {
      /** @param {BtField} fd @param {number} line @param {boolean} empty */
      constructor(fd, line, empty) { super(); this.fd = fd; this.line = line; this.empty = empty; }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof Caret && o.fd.name === this.fd.name && o.fd.kind === this.fd.kind && String(o.fd.options) === String(this.fd.options) && o.line === this.line && o.empty === this.empty; }
      /** @param {import('@codemirror/view').EditorView} view */
      toDOM(view) {
        // The whole tail ("Add…" and the arrow) is the button: a text field puts the cursor in its value to type.
        const el = createSpan({ cls: 'lw-bt-tail is-button', attr: { role: 'button', tabindex: '0', 'aria-label': `${this.fd.kind === 'text' ? 'Type' : 'Pick'} ${this.fd.name}` } });
        if (this.empty) el.createSpan({ cls: 'lw-bt-value is-empty', text: 'Add…' });
        if (this.fd.kind !== 'text') setIcon(el.createSpan({ cls: 'lw-bt-caret' }), 'chevron-down');
        el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
        /** @param {MouseEvent | KeyboardEvent} e */
        const go = (e) => {
          e.preventDefault(); e.stopPropagation();
          const lineNo = this.line;
          if (this.fd.kind === 'text') {
            if (lineNo > view.state.doc.lines) return;
            const ln = view.state.doc.line(lineNo);
            const fl = L.fieldLine(ln.text);
            if (fl) { view.dispatch({ selection: { anchor: ln.from + fl.valueAt + fl.value.length } }); view.focus(); }
            return;
          }
          pickValue(/** @type {MouseEvent} */ (e), this.fd, (val) => {
            if (lineNo > view.state.doc.lines) return;
            const ln = view.state.doc.line(lineNo);
            const fl = L.fieldLine(ln.text);
            if (!fl || low(fl.name) !== low(this.fd.name)) return;
            // Through the editor, so it is one Cmd+Z (criterion 4).
            view.dispatch({ changes: { from: ln.from + fl.valueAt, to: ln.to, insert: this.fd.kind === 'link' ? L.addLink(fl.value, val) : val || '' } });
          });
        };
        el.addEventListener('click', go);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
        return el;
      }
      ignoreEvent() { return true; }
    }
    // A date link away from the cursor (criteria 6 to 8): click changes or clears it, Cmd+click opens the day.
    const app = this.app;
    const fillDateChip = this.fillDateChip.bind(this);
    const openDay = this.openDay.bind(this);
    const dayLink = this.dayLink.bind(this);
    class DateChip extends WidgetType {
      /** @param {string} day @param {string} raw the link as written */
      constructor(day, raw) { super(); this.day = day; this.raw = raw; this.today = dayOf(new Date()); }
      /** @param {WidgetType} o */
      eq(o) { return o instanceof DateChip && o.day === this.day && o.raw === this.raw && o.today === this.today; }
      /** @param {import('@codemirror/view').EditorView} view */
      toDOM(view) {
        const el = fillDateChip(createSpan({ attr: { role: 'button', 'aria-label': `${L.dayText(this.day, this.today)}. Click to change, ${Platform.isMacOS ? 'Cmd' : 'Ctrl'}+click to open the day` } }), this.day);
        el.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
        el.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const raw = this.raw;
          const at = view.posAtDOM(el);
          const file = fileOf(view.state);
          /** @param {string} day */
          const open = (day) => void openDay(day, day === this.day ? (linksIn(raw)[0] || { linkpath: raw }).linkpath : dayLink(day).slice(2, -2), file ? file.path : '', false);
          if (Keymap.isModEvent(e)) { open(this.day); return; }
          // Only if the link is still where it was drawn.
          /** @param {number} from @param {number} to @param {string} insert */
          const change = (from, to, insert) => {
            if (view.state.doc.sliceString(at, at + raw.length) !== raw) { new Notice('The date was not changed: the line changed meanwhile.'); return; }
            view.dispatch({ changes: { from, to, insert } });
          };
          new DatePickModal(app, this.day, (day) => change(at, at + raw.length, dayLink(day)), () => {
            // Clear (criterion 7): the link and one space next to it go, the one after first; never the
            // space of a "- ", "- [ ] ", "> " or "## " marker, or the line would lose its bullet, quote or heading.
            const doc = view.state.doc;
            if (at > doc.length) { change(at, at, ''); return; } // the note got shorter: change() says so
            const ln = doc.lineAt(at);
            const after = doc.sliceString(at + raw.length, at + raw.length + 1) === ' ';
            const before = !after && at > ln.from && doc.sliceString(at - 1, at) === ' ' && !/^[\s>]*([-*+]( \[.\])?|\d+[.)]( \[.\])?|#{1,6}|\[!\w+\])? $/.test(doc.sliceString(ln.from, at));
            change(before ? at - 1 : at, at + raw.length + (after ? 1 : 0), '');
          }, open).open();
        });
        return el;
      }
      ignoreEvent() { return true; }
    }
    /** @param {import('@codemirror/state').EditorState} s */
    const isLive = (s) => { try { return !!s.field(editorLivePreviewField, false); } catch { return false; } };
    /** @param {import('@codemirror/state').EditorState} s */
    const fileOf = (s) => { try { const i = s.field(editorInfoField, false); return i && i.file ? i.file : null; } catch { return null; } };
    /** @param {import('@codemirror/view').EditorView} view */
    const build = (view) => { if (!this.on()) return Decoration.none; try { return buildRaw(view); } catch (e) { console.error('[LifeWorld] typed bullets: drawing failed', e); return Decoration.none; } };
    /** @param {import('@codemirror/view').EditorView} view */
    const buildRaw = (view) => {
      const state = view.state;
      const file = fileOf(state);
      if (!isLive(state) || !file) return Decoration.none;
      const types = this.types();
      const doc = state.doc;
      const sel = state.selection.ranges;
      /** @param {number} a @param {number} b */
      const touched = (a, b) => sel.some((r) => r.from <= b && r.to >= a);
      /** @type {{ from: number, to: number, d: import('@codemirror/view').Decoration, line?: boolean }[]} */
      const out = [];
      const first = doc.lineAt(view.viewport.from).number; const last = doc.lineAt(view.viewport.to).number;
      let fence = '';
      for (let n = 1; n < first; n++) fence = L.fenceAfter(fence, doc.line(n).text); // shortcut: scans from the top for code fences; fine for notes of a few thousand lines
      for (let n = first; n <= last; n++) {
        const ln = doc.line(n);
        const was = fence;
        fence = L.fenceAfter(fence, ln.text);
        if (was || fence) continue;
        for (const m of linksIn(ln.text, ln.from)) {
          if (touched(m.from, m.to)) continue;
          // A plain day link only: not one with its own words or a #heading, not an embed, not inside `code`.
          const pre = ln.text.slice(0, m.from - ln.from);
          const plainDay = doc.sliceString(m.from, m.to) === `[[${m.linkpath}]]` && !pre.endsWith('!') && (pre.match(/`/g) || []).length % 2 === 0;
          const day = plainDay ? this.dayOfLink(m.linkpath) : null;
          if (day) { out.push({ from: m.from, to: m.to, d: Decoration.replace({ widget: new DateChip(day, doc.sliceString(m.from, m.to)) }) }); continue; }
          const f = this.app.metadataCache.getFirstLinkpathDest(m.linkpath, file.path);
          const pt = f && !this.isTaskNote(f) ? this.isPerson(f) : null;
          if (f && pt) {
            const style = `--lw-bt-c: ${colorOf(pt)}`;
            out.push({ from: m.from, to: m.from, d: Decoration.widget({ widget: new Badge(L.initials(m.alias || f.basename), style), side: -1 }) });
            out.push({ from: m.from, to: m.to, d: Decoration.mark({ class: 'lw-bt-person', attributes: { 'data-path': f.path, style } }) });
          }
        }
        const t = L.tagAtEnd(ln.text);
        const type = t ? L.typeFor(types, t.tag) : null;
        if (!t || !type) continue;
        const style = `--lw-bt-c: ${colorOf(type)}`;
        out.push({ from: ln.from, to: ln.from, d: Decoration.line({ class: 'lw-bt-line', attributes: { style } }), line: true });
        const tf = ln.from + t.at, tt = ln.from + t.end;
        const words = (L.listLine(ln.text) || L.anyLine(ln.text)).textAt;
        out.push({ from: ln.from + words, to: ln.from + words, d: Decoration.widget({ widget: new Icon(type), side: -1 }) });
        if (!touched(tf, tt)) out.push({ from: tf, to: tt, d: Decoration.replace({ widget: new TypeName(shownName(type), tt) }) });
        if (type === L.TASK || type.where === 'folder') {
          const f = this.ownDest(ln.text, type, file.path);
          if (f && (type === L.TASK ? this.isTaskNote(f) : true)) {
            const fm = (this.app.metadataCache.getFileCache(f) || {}).frontmatter || {};
            out.push({ from: ln.to, to: ln.to, d: Decoration.widget({ widget: new Rows(f.path, type, JSON.stringify([f.path, nameOf(type), fm, type === L.TASK ? null : type])), side: 1 }) });
          }
          continue;
        }
        const lines = [];
        for (let k = n; k <= Math.min(doc.lines, n + 60); k++) lines.push(doc.line(k).text);
        const under = L.fieldsUnder(lines, 0);
        // Away from the cursor, the field lines fold into one row at the end of the typed line (criterion 17);
        // on the line or its fields, they show as raw lines to type in.
        if (under.length && L.foldable(lines, 0) && !touched(ln.from, doc.line(n + under[under.length - 1].line).to)) {
          out.push({ from: ln.to, to: ln.to, d: Decoration.widget({ widget: new FieldRow(type, under.map((fl) => ({ name: fl.name, value: fl.value, line: n + fl.line })), file.path), side: 2 }) });
          for (const fl of under) out.push({ from: doc.line(n + fl.line).from, to: doc.line(n + fl.line).from, d: Decoration.line({ class: 'lw-bt-folded' }), line: true });
          continue;
        }
        for (const fl of under) {
          const fd = type.fields.find((x) => low(x.name) === low(fl.name));
          const row = doc.line(n + fl.line);
          out.push({ from: row.from, to: row.from, d: Decoration.line({ class: 'lw-bt-fieldline' }), line: true });
          if (touched(row.from, row.to)) continue;
          out.push({ from: row.from + fl.nameAt, to: row.from + fl.valueAt, d: Decoration.replace({ widget: new Label(fl.name, row.from + fl.valueAt) }) });
          // A filled text field has nothing to click: no button, so the keyboard does not stop on an empty one.
          if (fd && (!fl.value || fd.kind !== 'text')) out.push({ from: row.to, to: row.to, d: Decoration.widget({ widget: new Caret(fd, n + fl.line, !fl.value), side: 1 }) });
          else if (!fl.value) out.push({ from: row.to, to: row.to, d: Decoration.widget({ widget: new Caret({ name: fl.name, kind: 'text' }, n + fl.line, true), side: 1 }) });
        }
      }
      // RangeSetBuilder needs them in order: by place, line decorations first, then the rest as added.
      const rank = (/** @type {{ line?: boolean }} */ x) => (x.line ? 0 : 1);
      out.sort((a, b) => a.from - b.from || rank(a) - rank(b) || a.d.startSide - b.d.startSide);
      /** @type {import('@codemirror/state').RangeSetBuilder<import('@codemirror/view').Decoration>} */
      const b = new RangeSetBuilder();
      let lastLine = -1;
      for (const x of out) {
        if (x.line) { if (x.from === lastLine) continue; lastLine = x.from; }
        b.add(x.from, x.to, x.d);
      }
      return b.finish();
    };
    return Prec.high(ViewPlugin.fromClass(class {
      /** @param {import('@codemirror/view').EditorView} view */
      constructor(view) { this.view = view; views.add(view); this.decorations = build(view); }
      /** @param {import('@codemirror/view').ViewUpdate} u */
      update(u) {
        const poked = u.transactions.some((tr) => tr.effects.some((e) => e.is(refresh)));
        const mode = isLive(u.startState) !== isLive(u.state) || fileOf(u.startState) !== fileOf(u.state);
        if (u.docChanged || u.viewportChanged || u.selectionSet || poked || mode) this.decorations = build(u.view);
      }
      destroy() { views.delete(this.view); }
    }, { decorations: (v) => v.decorations }));
  }

  // "Add the suggested types" (criteria 8, 20): the missing ones go at the end, each own-note type with the
  // folder found for it (Project: the Projects folder LifeWorld uses). Returns the names added, '' for none.
  async addSuggested() {
    const have = this.types();
    /** @type {BtType[]} */
    const add = [];
    // Checked against those added so far too, so two new types never get the same folder (as firstTypes).
    for (const t of L.withSuggested(have).slice(have.length)) add.push(t.where !== 'folder' ? t : { ...t, folder: low(t.name) === 'project' ? vaultFolders.projects : matchingFolder(this.app, t, [...have, ...add]) });
    if (add.length) await this.saveTypes([...have, ...add]);
    return add.map((t) => t.name).join(', ');
  }

  // The first time typed bullets are turned on (criterion 8): every starter type, each own-note one with the
  // folder found for it (Project: the Projects folder LifeWorld uses), so link fields fill in from the start.
  /** @returns {BtType[]} */
  firstTypes() {
    /** @type {BtType[]} */
    const out = [];
    for (const t of L.starterTypes()) out.push(t.where !== 'folder' ? t : { ...t, folder: low(t.name) === 'project' ? vaultFolders.projects : matchingFolder(this.app, t, out) });
    return out;
  }

  /* ---- settings rows (criterion 1, 6) ------------------------------------------------------------------- */
  /** @param {() => void} redraw @returns {Group} */
  settingsGroup(redraw) {
    const types = this.types();
    /** @param {BtType} t */
    const summary = (t) => {
      const where = t.where === 'folder' ? `Own note in ${t.folder || 'a folder you pick the first time'}` : 'Kept in the note';
      const also = t.aliases.length ? ` · also called ${t.aliases.join(', ')}` : '';
      const fields = t.fields.length ? ` · ${t.fields.map((f) => `${f.name} (${f.kind === 'link' && f.to ? `Link to ${f.to}` : L.KIND_NAMES[f.kind]}${f.kind === 'choice' && f.options && f.options.length ? `: ${f.options.join(', ')}` : ''})`).join(', ')}` : ' · no fields yet';
      return `${where}${also}${fields}`;
    };
    /** @type {Row[]} */
    const items = [
      { name: L.TASK, desc: 'Built in. Makes a task note in your Tasks folder with the project of the note it is typed in. Days and times in the bullet ("friday", "due friday 3pm") are read the same as quick add.' },
      ...types.map((t) => /** @type {Row} */ ({ name: t.name, desc: summary(t), render: (s) => s
        .addButton((b) => b.setButtonText('Edit').onClick(() => new TypeModal(this, { edit: t, onDone: () => redraw() }).open()))
        .addExtraButton((b) => b.setIcon('trash').setTooltip(`Remove ${t.name}`).onClick(async () => {
          await this.saveTypes(this.types().filter((x) => x.name !== t.name));
          new Notice(`Removed ${t.name}. Notes keep their #${t.name} text.`);
          redraw();
        })) })),
      { name: 'Add a type', render: (s) => s.addButton((b) => b.setButtonText('Add a type').onClick(() => new TypeModal(this, { onDone: () => redraw() }).open())) },
      { name: 'Suggested types', desc: 'Adds Meeting and Journal (fields in the note), and Project, Goal, Habit, Topic, Video, Source and Company, each with its own folder. Types you already have stay as they are.',
        render: (s) => s.addButton((b) => b.setButtonText('Add the suggested types').onClick(() => {
          this.addSuggested().then((names) => { new Notice(names ? `Added ${names}.` : 'You already have every suggested type.'); redraw(); }, (e) => console.error('[LifeWorld] suggested types', e));
        })) },
      { name: 'Tana-style outline look', desc: "Round dots, a ring on folded bullets, and thin lines down to each bullet's children, in every note.",
        render: (s) => s.addToggle((t) => t.setValue(this.outlineOn()).onChange((v) => { this.save({ outline: v }).catch((e) => console.error('[LifeWorld] outline switch', e)); })) },
    ];
    const sw = /** @type {Row} */ ({ name: 'Typed bullets', desc: 'Give lines a type with # (task, Person, Meeting and your own), link notes with @, and show live lists. Off: LifeWorld leaves your bullets as they are.',
      render: (s) => s.addToggle((t) => t.setValue(this.on()).onChange((v) => { this.save(v && this.saved().on === undefined && !Array.isArray(this.saved().types) ? { on: v, types: L.cleanTypes(this.firstTypes()) } : { on: v }).then(() => redraw(), (e) => console.error('[LifeWorld] typed bullets switch', e)); })) });
    return { type: 'group', heading: 'Bullet types', items: this.on() ? [
      sw,
      { name: 'Bullet types', searchable: false, desc: 'Type # at the end of a line to give it one of these types. Its fields appear under it. Types kept in their own folder are also in the @ menu.' },
      ...items,
    ] : [sw] };
  }
}

/* ---- the # suggest --------------------------------------------------------------------------------------- */
/** @extends {EditorSuggest<BtChoice>} */
class TagSuggest extends EditorSuggest {
  /** @param {Bullets} b */
  constructor(b) {
    super(b.app); this.b = b; this.limit = 20; this.taskOnly = false; this.plain = false;
    this.setInstructions([{ command: '↑↓', purpose: 'choose' }, { command: '↵', purpose: 'turn into it' }, { command: 'esc', purpose: 'keep the text' }]);
  }
  /** @param {import('obsidian').EditorPosition} cursor @param {import('obsidian').Editor} editor @param {TFile | null} file */
  onTrigger(cursor, editor, file) {
    if (!file || !this.b.on()) return null;
    const line = editor.getLine(cursor.line);
    const m = /(^|\s)#([\p{L}\p{N}_-]*)$/u.exec(line.slice(0, cursor.ch));
    if (!m || this.b.inFence(editor, cursor.line) || this.b.inProperties(editor, cursor.line)) return null;
    // Types go at the end of a bullet or plain line (criterion 15); elsewhere only task (criterion 13), from
    // "#tas" on, so other tags, headings and quotes keep Obsidian's own behaviour.
    this.taskOnly = !L.typesFit(line, cursor.ch - m[2].length - 1, cursor.ch);
    this.plain = !L.listLine(line);
    if (this.taskOnly && (m[2].length < 3 || !L.TASK.startsWith(m[2].toLowerCase()))) return null;
    // A tag already in the vault that is no type stays with Obsidian's own tag box (#new, #real-estate).
    if (m[2] && !L.menuFor(this.b.types(), m[2]).some((c) => c.kind === 'type' && !c.near)) {
      const q = `#${m[2].toLowerCase()}`;
      const tags = this.app.metadataCache.getTags ? Object.keys(this.app.metadataCache.getTags()) : [];
      if (tags.some((t) => t.toLowerCase().startsWith(q))) return null;
    }
    // Nothing to offer (a new tag on a plain line): Obsidian's own tag box stays.
    if (!this.taskOnly && this.plain && !L.menuFor(this.b.types(), m[2]).some((c) => c.kind !== 'create')) return null;
    return { start: { line: cursor.line, ch: cursor.ch - m[2].length - 1 }, end: cursor, query: m[2] };
  }
  /** @param {import('obsidian').EditorSuggestContext} ctx */
  // A plain line offers no Create row, so a new ordinary tag at a paragraph's end is left to Obsidian.
  getSuggestions(ctx) { return this.taskOnly ? [{ kind: 'type', type: L.TASK }] : L.menuFor(this.b.types(), ctx.query).filter((c) => !this.plain || c.kind !== 'create'); }
  /** @param {BtChoice} c @param {HTMLElement} el */
  renderSuggestion(c, el) {
    el.addClass('lw-bt-suggest');
    if (c.kind === 'create') { el.createSpan({ cls: 'lw-bt-create', text: `Create type "${c.name}"` }); return; }
    const t = c.type;
    iconBox(el, t);
    el.createSpan({ cls: 'lw-bt-sname', text: shownName(t) });
    const hint = c.alias ? `also called ${c.alias}` : c.near ? 'did you mean?' : '';
    if (hint) el.createSpan({ cls: 'lw-bt-hint', text: hint });
  }
  /** @param {BtChoice} c */
  selectSuggestion(c) {
    const ctx = this.context;
    if (!ctx || !ctx.file) return;
    const { editor, file, start, end } = ctx;
    this.close();
    this.b.pick(editor, file, start.line, start.ch, end.ch, c).catch((e) => { console.error('[LifeWorld] # menu', e); new Notice(`That did not work. ${e instanceof Error ? e.message : ''}`.trim()); });
  }
}

/* ---- the @ menu: every own-note type, then Note (at-menu-types criteria 1-11) ----------------------------- */
/** @typedef {{ kind: 'note', name: string, aliases: string[], f: TFile, type: BtType | 'note' }} NoteRow */
/** @typedef {{ kind: 'type', type: BtType | 'note' | 'date' } | NoteRow | { kind: 'new', name: string, type: BtType } | { kind: 'setup', type: BtType } | { kind: 'day', row: import('./logic').DateRow } | { kind: 'pickdate' }} AtChoice */
/** @extends {EditorSuggest<AtChoice>} */
class AtSuggest extends EditorSuggest {
  /** @param {Bullets} b */
  constructor(b) {
    super(b.app); this.b = b; this.limit = 30;
    /** Folders found for types with none set, for this one @; saved once a note from one is linked. @type {Map<string, string>} */
    this.found = new Map();
    this.at = '';
    this.setInstructions([{ command: '↑↓', purpose: 'choose' }, { command: '↵', purpose: 'link or create' }, { command: 'tab', purpose: 'complete' }, { command: 'esc', purpose: 'keep the @' }]);
    // Tab picks the row like Enter; → opens a type (criterion 2) and elsewhere moves the cursor as usual.
    /** @param {KeyboardEvent} e @param {boolean} any */
    const use = (e, any) => {
      const s = this.suggestions;
      const c = s && s.values[s.selectedItem];
      if (!s || !c || (!any && c.kind !== 'type')) return true;
      s.useSelectedItem(e);
      return false;
    };
    this.scope.register([], 'Tab', (e) => use(e, true));
    this.scope.register([], 'ArrowRight', (e) => use(e, false));
  }
  // The types the menu lists (criterion 1): own-note types in settings order, then Date (date-shortcut job), then Note.
  /** @returns {(BtType | 'note' | 'date')[]} */
  listed() { return [...this.b.types().filter((t) => t.where === 'folder'), /** @type {'date'} */ ('date'), /** @type {'note'} */ ('note')]; }
  /** @param {import('obsidian').EditorPosition} cursor @param {import('obsidian').Editor} editor @param {TFile | null} file */
  onTrigger(cursor, editor, file) {
    if (!file || !this.b.on()) return null;
    // After a space or at the line's start only, so an email address opens nothing; "@ " is plain text.
    // Spaces are allowed: note names have them; a search that stops matching closes the menu (getSuggestions).
    const m = /(^|\s)@(?!\s)([\p{L}\p{N}_.' -]*(?:\/[^\n[\]|#^@]*)?)$/u.exec(editor.getLine(cursor.line).slice(0, cursor.ch));
    return m && !this.b.inFence(editor, cursor.line) ? { start: { line: cursor.line, ch: cursor.ch - m[2].length - 1 }, end: cursor, query: m[2] } : null;
  }
  // The type with its folder: the saved one, else one found by name for this @ (criterion 6); null when none.
  /** @param {BtType} t @param {import('obsidian').EditorSuggestContext} ctx @returns {BtType | null} */
  withFolder(t, ctx) {
    if (t.folder) return t;
    const at = `${ctx.file && ctx.file.path}:${ctx.start.line}:${ctx.start.ch}`;
    if (this.at !== at) { this.at = at; this.found = new Map(); }
    if (!this.found.has(t.name)) this.found.set(t.name, matchingFolder(this.app, t, this.b.types()));
    const folder = this.found.get(t.name);
    return folder ? { ...t, folder } : null;
  }
  /** @param {import('obsidian').EditorSuggestContext} ctx @returns {AtChoice[]} */
  getSuggestions(ctx) {
    const { type: picked, q } = L.atQuery(ctx.query);
    const listed = this.listed();
    const name = cleanName(q);
    const today = dayOf(new Date());
    if (picked !== null) {
      // "@goal/bu": that type's notes (criterion 2, 3), "Add bu as a new Goal" when none is called that (criterion 4).
      const t = listed.find((x) => (typeof x === 'string' ? low(picked) === x : [x.name, ...x.aliases].some((n) => low(n) === low(picked))));
      if (!t) return [];
      if (t === 'date') {
        // "@Date/": the coming days and Pick a date… (date-shortcut criterion 2); "@Date/fri" the dates it can mean.
        const rows = q.trim() ? L.datesFor(q, today) : L.dateMenu(today);
        if (!rows.length && (q.match(/\s/g) || []).length >= 2) return [];
        return [...rows.map((row) => /** @type {AtChoice} */ ({ kind: 'day', row })), { kind: 'pickdate' }];
      }
      // shortcut: Note reads every note's aliases on each key; fine for vaults of a few thousand notes.
      if (t === 'note') return L.peopleFor(this.app.vault.getMarkdownFiles().map((f) => /** @type {NoteRow} */ ({ kind: 'note', name: f.basename, aliases: this.b.aliasesOf(f), f, type: 'note' })), q.trim()).slice(0, this.limit);
      const ft = this.withFolder(t, ctx);
      if (!ft) return [{ kind: 'setup', type: t }];
      // Trimmed: a stray space after a whole name must not hide it and offer it as new.
      const hits = L.peopleFor(this.b.notesIn(ft), q.trim()).slice(0, this.limit - 1);
      // Three spaces in and nothing found: the @ was text after all ("@goal/ and then a sentence"), so it closes.
      if (!hits.length && (q.match(/\s/g) || []).length >= 3) return [];
      return name && !hits.some((h) => [h.name, ...h.aliases].some((n) => low(n) === low(name))) ? [...hits, { kind: 'new', name, type: ft }] : hits;
    }
    // "@": the type list. "@pa": types starting with it, then the notes of every listed type (criterion 5).
    /** @type {AtChoice[]} */
    const types = listed.filter((x) => low(shownName(x)).startsWith(low(q))).map((type) => ({ kind: 'type', type }));
    if (!q) return types;
    const own = /** @type {BtType[]} */ (listed.filter((x) => typeof x !== 'string'));
    const hits = L.peopleFor(own.flatMap((x) => { const ft = this.withFolder(x, ctx); return ft ? this.b.notesIn(ft) : []; }), q);
    /** @type {AtChoice[]} */
    // A space after the word ends it, as for notes: "call @Tom " is text, so no dates either.
    const dates = /\s$/.test(q) ? [] : L.datesFor(q, today).map((row) => /** @type {AtChoice} */ ({ kind: 'day', row }));
    // After a space with nothing found, the @ was just text ("@noon today"): the menu closes.
    if (!hits.length && !dates.length && /\s/.test(q)) return [];
    // "@Tom" still offers "Add Tom as a new Person" after Tomorrow; a whole date ("@tomorrow", "@dec 30") does not.
    const whole = dates.length > 0 && /\s/.test(q.trim()) || dates.some((d) => d.kind === 'day' && low(d.row.name) === low(q.trim()));
    const add = hits.length || types.length || whole || !name ? [] : own.map((x) => ({ kind: 'new', name, type: this.withFolder(x, ctx) || x }));
    // Dates before notes (date-shortcut criterion 3), except a note called exactly what was typed ("@Tom").
    const exact = hits.filter((h) => [h.name, ...h.aliases].some((n) => low(n) === low(q.trim())));
    return [...types, ...exact, ...dates, ...hits.filter((h) => !exact.includes(h)), ...add].slice(0, this.limit);
  }
  /** @param {AtChoice} c @param {HTMLElement} el */
  renderSuggestion(c, el) {
    el.addClass('lw-bt-suggest');
    if (c.kind === 'setup') { iconBox(el, c.type, 'folder-search'); el.createSpan({ cls: 'lw-bt-sname lw-bt-create', text: `Choose where ${c.type.name} notes are` }); return; }
    if (c.kind === 'new') { iconBox(el, c.type, 'plus'); el.createSpan({ cls: 'lw-bt-sname lw-bt-create', text: `Add ${c.name} as a new ${c.type.name}` }); return; }
    if (c.kind === 'type') { iconBox(el, c.type); el.createSpan({ cls: 'lw-bt-sname', text: shownName(c.type) }); el.createSpan({ cls: 'lw-bt-more', text: '›' }); return; }
    if (c.kind === 'day') { iconBox(el, 'date'); el.createSpan({ cls: 'lw-bt-sname', text: c.row.name }); if (c.row.right !== c.row.name) el.createSpan({ cls: 'lw-bt-hint', text: c.row.right }); return; }
    if (c.kind === 'pickdate') { iconBox(el, 'date', 'calendar-plus'); el.createSpan({ cls: 'lw-bt-sname lw-bt-create', text: 'Pick a date…' }); return; }
    // People keep their round initials badge (criterion 11); other notes show their type's icon.
    if (c.type !== 'note' && low(c.type.name) === 'person') {
      const pill = el.createSpan({ cls: 'lw-bt-person lw-bt-sname' });
      pill.style.setProperty('--lw-bt-c', colorOf(c.type));
      pill.createSpan({ cls: 'lw-bt-badge', text: L.initials(c.name) });
      pill.appendText(c.name);
    } else { iconBox(el, c.type); el.createSpan({ cls: 'lw-bt-sname', text: c.name }); }
    const { type: picked, q } = L.atQuery(this.context ? this.context.query : '');
    const alias = q && !low(c.name).includes(low(q)) ? c.aliases.find((a) => low(a).includes(low(q))) : '';
    if (alias) el.createSpan({ cls: 'lw-bt-hint', text: `also called ${alias}` });
    if (picked === null) el.createSpan({ cls: 'lw-bt-label', text: shownName(c.type) });
  }
  /** @param {AtChoice} c */
  selectSuggestion(c) {
    const ctx = this.context;
    if (!ctx || !ctx.file) return;
    const { editor, file, start, end } = ctx;
    if (c.kind === 'type') {
      // "@Goal/" and the menu shows that type's notes (criterion 2).
      const text = `@${shownName(c.type)}/`;
      editor.transaction({ changes: [{ from: start, to: end, text }], selection: { from: { line: start.line, ch: start.ch + text.length } } });
      window.setTimeout(() => { if (this.trigger) this.trigger(editor, file, true); }, 0);
      return;
    }
    this.close();
    /** @param {string} text @param {string} what */
    const putText = (text, what) => {
      // Only if the @word is still there (a box may have been open meanwhile).
      if (editor.getRange(start, end) !== `@${ctx.query}`) { new Notice(`${what} was not linked: the line changed meanwhile.`); return; }
      editor.transaction({ changes: [{ from: start, to: end, text }], selection: { from: { line: start.line, ch: start.ch + text.length } } });
    };
    const put = (/** @type {TFile} */ f) => putText(`[[${this.app.metadataCache.fileToLinktext(f, file.path, true)}]]`, f.basename);
    // A date: the link to its daily note (date-shortcut criteria 4, 5); Esc in the box leaves the @ text.
    if (c.kind === 'day') { putText(this.b.dayLink(c.row.day), 'The date'); return; }
    if (c.kind === 'pickdate') { new DatePickModal(this.app, dayOf(new Date()), (day) => putText(this.b.dayLink(day), 'The date')).open(); return; }
    if (c.kind === 'note') { put(c.f); this.b.keepFolder(c.type); return; }
    const t = c.type;
    if (c.kind === 'setup') {
      askFolder(this.app, t, `Where are ${t.name} notes?`, this.b.types()).then((folder) => folder && this.b.setFolder(t, folder)).catch((e) => console.error('[LifeWorld] @ menu', e));
      return;
    }
    // A box first, so Enter after "@noon" never makes a note by itself, and the full name can be typed.
    new TextModal(this.app, `Add a new ${t.name}`, c.name, (v) => {
      const name = cleanName(v);
      if (!name) return;
      this.b.ownNote(t, name).then((own) => {
        if (!own) return;
        put(own.f);
        this.b.keepFolder(t);
        if (own.made) new Notice(`Made ${own.f.basename} in ${own.folder}.`);
      }).catch((e) => { console.error('[LifeWorld] @ menu', e); new Notice(`That did not work. ${e instanceof Error ? e.message : ''}`.trim()); });
    }, undefined, low(t.name) === 'person' ? 'Full name' : 'Name').open();
  }
}

/* ---- the type box: settings Edit / Add, and "Create type" on the spot (criterion 1, 10) ----------------- */
class TypeModal extends Modal {
  /** @param {Bullets} b @param {{ edit?: BtType, name?: string, onDone: (t: BtType, useInstead?: BtType) => unknown }} o */
  constructor(b, o) {
    super(b.app);
    this.b = b; this.o = o;
    const e = o.edit;
    /** @type {BtType} */
    this.t = e ? structuredClone(e) : { name: o.name || '', color: L.COLORS[b.types().length % L.COLORS.length], aliases: [], fields: [], where: 'note' };
  }
  onOpen() { this.draw(); }
  draw() {
    const el = this.contentEl;
    el.empty();
    el.addClass('lw-bt-modal');
    const t = this.t;
    const spot = !this.o.edit && !!this.o.name;
    this.setTitle(this.o.edit ? `Edit ${this.o.edit.name}` : spot ? `New type: ${t.name}` : 'New type');
    if (!spot) new Setting(el).setName('Name').addText((x) => x.setValue(t.name).setPlaceholder('Decision').onChange((v) => { t.name = v.trim().replace(/^#/, ''); }));
    new Setting(el).setName('Color').addDropdown((d) => { for (const c of L.COLORS) d.addOption(c, c[0].toUpperCase() + c.slice(1)); d.setValue(t.color).onChange((v) => { t.color = v; }); });
    new Setting(el).setName('Other names').setDesc('Tags that mean this type, comma between them.').addText((x) => x.setValue(t.aliases.join(', ')).setPlaceholder('Beach, spot').onChange((v) => { t.aliases = v.split(',').map((a) => a.trim().replace(/^#/, '')).filter(Boolean); }));
    new Setting(el).setName('Where it lives').addDropdown((d) => d.addOption('note', 'Kept in the note').addOption('folder', 'Make a note in a folder').setValue(t.where).onChange((v) => {
      t.where = v === 'folder' ? 'folder' : 'note';
      if (t.where === 'folder' && !t.folder) t.folder = matchingFolder(this.app, t, this.b.types()) || '';
      if (t.where === 'folder' && !t.props) t.props = { type: low(t.name) };
      this.draw();
    }));
    if (t.where === 'folder') {
      new Setting(el).setName('Folder').setDesc(t.folder && !(this.app.vault.getAbstractFileByPath(t.folder) instanceof TFolder) ? 'New folder: made the first time it is used.' : '')
        .addText((x) => x.setValue(t.folder || '').setPlaceholder('Contacts/people').onChange((v) => { t.folder = v.trim().replace(/^\/+|\/+$/g, ''); }))
        .addButton((b) => b.setButtonText('Pick').onClick(() => new FolderPick(this.app, (p) => { t.folder = p; this.draw(); }).open()));
      new Setting(el).setName('Every new note gets').setDesc('Properties, one per line, like "type: person".').addTextArea((x) => x
        .setValue(Object.entries(t.props || {}).map(([k, v]) => `${k}: ${v}`).join('\n'))
        .onChange((v) => { t.props = Object.fromEntries(v.split('\n').map((l) => /^([^:]+):\s*(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [/** @type {RegExpExecArray} */ (m)[1].trim(), /** @type {RegExpExecArray} */ (m)[2].trim()])); }));
      const owner = t.folder ? L.folderOwner(this.b.types(), t.folder, this.o.edit ? this.o.edit.name : t.name) : null;
      if (owner) {
        const w = el.createDiv({ cls: 'lw-bt-warn', text: `${owner.name} already makes notes in ${owner.folder}. ${spot ? `Use ${owner.name} instead?` : ''}` });
        if (spot) w.createEl('button', { cls: 'mod-cta', text: `Use ${owner.name}` }).addEventListener('click', () => { this.close(); this.o.onDone(owner, owner); });
      }
    }
    el.createEl('h4', { text: 'Fields' });
    if (!t.fields.length) el.createDiv({ cls: 'setting-item-description', text: 'No fields yet. You can add them now or later in Settings › LifeWorld › Bullet types.' });
    t.fields.forEach((f, i) => {
      const s = new Setting(el).addText((x) => x.setValue(f.name).setPlaceholder('Field name').onChange((v) => { f.name = v; }))
        .addDropdown((d) => { for (const k of L.KINDS) d.addOption(k, L.KIND_NAMES[k]); d.setValue(f.kind).onChange((v) => { f.kind = /** @type {BtField['kind']} */ (v); this.draw(); }); });
      if (f.kind === 'choice') s.addText((x) => x.setValue((f.options || []).join(', ')).setPlaceholder('Options, comma between').onChange((v) => { f.options = v.split(',').map((o) => o.trim()).filter(Boolean); }));
      // "Link to: <type>" (criterion 18): its picker lists only that type's notes.
      if (f.kind === 'link') s.addDropdown((d) => {
        d.addOption('', 'Any note');
        for (const x of this.b.types()) if (x.where === 'folder') d.addOption(x.name, `Link to: ${x.name}`);
        d.setValue(f.to || '').onChange((v) => { if (v) f.to = v; else delete f.to; });
      });
      s.addExtraButton((b) => b.setIcon('trash').setTooltip('Remove field').onClick(() => { t.fields.splice(i, 1); this.draw(); }));
    });
    new Setting(el).addButton((b) => b.setButtonText('Add a field').onClick(() => { t.fields.push({ name: '', kind: 'text' }); this.draw(); }));
    const msg = el.createDiv({ cls: 'lw-bt-warn' });
    new Setting(el)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((b) => b.setButtonText(this.o.edit ? 'Save' : 'Make the type').setCta().onClick(async () => {
        const name = L.tagName(t.name);
        const others = this.b.types().filter((x) => !this.o.edit || x.name !== this.o.edit.name);
        const clash = name ? L.typeFor(others, name) : null;
        if (!name) { msg.setText('The name can hold letters, numbers, - and _ only.'); return; }
        if (clash) { msg.setText(`${clash === L.TASK ? 'task' : clash.name} already uses that name.`); return; }
        if (t.where === 'folder' && !t.folder) { msg.setText('Pick the folder its notes go in.'); return; }
        const clean = L.cleanTypes([{ ...t, name }])[0];
        const old = this.o.edit ? this.o.edit.name : '';
        const list = old ? L.renameLinks(this.b.types().map((x) => (x.name === old ? clean : x)), old, name) : [...this.b.types(), clean];
        await this.b.saveTypes(list);
        this.close();
        this.o.onDone(clean);
      }));
  }
  onClose() { this.contentEl.empty(); }
}

// A folder whose name matches the type or one of its other names (Places for place), for the box's first guess.
/** @param {import('obsidian').App} app @param {BtType} t */
// Not a folder another type already owns (criterion 10.3).
/** @param {import('obsidian').App} app @param {BtType} t @param {BtType[]} types */
function matchingFolder(app, t, types) {
  const f = L.guessFolder(t, app.vault.getMarkdownFiles().map((x) => ({ path: x.path, fm: app.metadataCache.getFileCache(x)?.frontmatter })));
  return f && !L.folderOwner(types, f, t.name) ? f : '';
}
// The first use of an own-note type with no folder yet: asks once (criterion 1), suggesting a matching folder.
/** @param {import('obsidian').App} app @param {BtType} type @param {string} title @param {BtType[]} types @returns {Promise<string>} */
function askFolder(app, type, title, types) {
  return new Promise((res) => new TextModal(app, title, matchingFolder(app, type, types), (v) => res(v.trim().replace(/^\/+|\/+$/g, '')), () => res(''), 'Folder, for example Contacts/People').open());
}

/** @extends {FuzzySuggestModal<TFolder>} */
class FolderPick extends FuzzySuggestModal {
  /** @param {import('obsidian').App} app @param {(path: string) => unknown} done */
  constructor(app, done) { super(app); this.done = done; this.setPlaceholder('Pick a folder'); }
  getItems() { return /** @type {TFolder[]} */ (this.app.vault.getAllLoadedFiles().filter((f) => f instanceof TFolder && f.path !== '/' && !f.path.startsWith('.'))); }
  /** @param {TFolder} f */
  getItemText(f) { return f.path; }
  /** @param {TFolder} f */
  onChooseItem(f) { this.done(f.path); }
}
/** @extends {FuzzySuggestModal<TFile>} */
class NotePickModal extends FuzzySuggestModal {
  /** @param {import('obsidian').App} app @param {(f: TFile) => unknown} done */
  constructor(app, done) { super(app); this.done = done; this.setPlaceholder('Pick a note'); }
  getItems() { return this.app.vault.getMarkdownFiles(); }
  /** @param {TFile} f */
  getItemText(f) { return f.path.replace(/\.md$/i, ''); }
  /** @param {TFile} f */
  onChooseItem(f) { this.done(f); }
}
// A link field set to "Link to: <type>" (criterion 18): only that type's notes, and "Add <name> as a new <type>".
/** @extends {SuggestModal<NoteRow | { kind: 'new', name: string }>} */
class TypePickModal extends SuggestModal {
  /** @param {Bullets} b @param {BtType} type @param {(f: TFile) => unknown} done */
  constructor(b, type, done) {
    super(b.app); this.b = b; this.done = done;
    // Found once for this box when none is saved; making a note still asks if none was found.
    this.type = type.folder ? type : { ...type, folder: matchingFolder(b.app, type, b.types()) };
    this.setPlaceholder(`Add a ${type.name}`);
  }
  /** @param {string} q @returns {(NoteRow | { kind: 'new', name: string })[]} */
  getSuggestions(q) {
    const hits = L.peopleFor(this.b.notesIn(this.type), q.trim()).slice(0, 50);
    const name = cleanName(q);
    return name && !hits.some((h) => [h.name, ...h.aliases].some((n) => low(n) === low(name))) ? [...hits, { kind: 'new', name }] : hits;
  }
  /** @param {NoteRow | { kind: 'new', name: string }} c @param {HTMLElement} el */
  renderSuggestion(c, el) {
    el.addClass('lw-bt-suggest');
    if (c.kind === 'new') { iconBox(el, this.type, 'plus'); el.createSpan({ cls: 'lw-bt-sname lw-bt-create', text: `Add ${c.name} as a new ${this.type.name}` }); return; }
    iconBox(el, this.type);
    el.createSpan({ cls: 'lw-bt-sname', text: c.name });
    el.createSpan({ cls: 'lw-bt-label', text: this.type.name });
  }
  /** @param {NoteRow | { kind: 'new', name: string }} c */
  onChooseSuggestion(c) {
    if (c.kind === 'note') { this.done(c.f); this.b.keepFolder(this.type); return; }
    this.b.ownNote(this.type, c.name).then((own) => {
      if (!own) return;
      this.done(own.f);
      this.b.keepFolder(this.type);
      if (own.made) new Notice(`Made ${own.f.basename} in ${own.folder}.`);
    }).catch((e) => { console.error('[LifeWorld] link field', e); new Notice(`That did not work. ${e instanceof Error ? e.message : ''}`.trim()); });
  }
}
class DateModal extends Modal {
  /** @param {import('obsidian').App} app @param {string} name @param {(v: string | null) => unknown} done */
  constructor(app, name, done) { super(app); this.name = name; this.done = done; }
  onOpen() {
    this.setTitle(this.name);
    const input = this.contentEl.createEl('input', { type: 'date', cls: 'lw-bt-date' });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Clear').onClick(() => { this.close(); this.done(null); }))
      .addButton((b) => b.setButtonText('Set').setCta().onClick(() => { if (!input.value) return; this.close(); this.done(input.value); }));
    input.focus();
  }
  onClose() { this.contentEl.empty(); }
}
// The date box (criteria 5, 7): a month of days, Monday first like LifeWorld's other calendars, today
// outlined, the chosen day filled. Today and Tomorrow set at once; arrows move the day, Enter sets it.
class DatePickModal extends Modal {
  /** @param {import('obsidian').App} app @param {string} day @param {(day: string) => unknown} done @param {() => unknown} [clear] @param {(day: string) => unknown} [openDay] */
  constructor(app, day, done, clear, openDay) { super(app); this.day = day; this.month = day.slice(0, 7); this.done = done; this.clear = clear; this.openDay = openDay; }
  onOpen() {
    this.setTitle(this.clear ? 'Change the date' : 'Pick a date');
    this.modalEl.addClass('lw-date-modal');
    /** @param {number} n */
    const move = (n) => { const { y, m, d } = partsOf(this.day); this.day = dayOf(new Date(y, m - 1, d + n)); this.month = this.day.slice(0, 7); this.draw(); return false; };
    this.scope.register([], 'ArrowLeft', () => move(-1));
    this.scope.register([], 'ArrowRight', () => move(1));
    this.scope.register([], 'ArrowUp', () => move(-7));
    this.scope.register([], 'ArrowDown', () => move(7));
    this.scope.register([], 'Enter', () => {
      // A day the Tab key reached is the one set; another button keeps its own Enter.
      // The box's own window: in a pop-out, document is the main window's.
      const a = this.modalEl.doc.activeElement;
      if (a && a.instanceOf(HTMLElement) && a.dataset.day) { this.set(a.dataset.day); return false; }
      if (a && a.instanceOf(HTMLButtonElement)) return true;
      this.set(this.day);
      return false;
    });
    this.draw();
    // Obsidian moves focus to the first button once the box is open; the chosen day takes it back, so Enter sets it.
    window.setTimeout(() => { const c = this.contentEl.querySelector('.is-chosen'); if (c && c.instanceOf(HTMLElement)) c.focus(); }, 0);
  }
  /** @param {string} day */
  set(day) { this.close(); this.done(day); }
  draw() {
    const el = this.contentEl;
    el.empty();
    const today = dayOf(new Date());
    const { y, m } = partsOf(`${this.month}-01`);
    const head = el.createDiv({ cls: 'lw-date-head' });
    const title = `${L.MONTHS[m - 1]} ${y}`;
    head.createSpan({ cls: 'lw-date-month', text: title });
    /** @param {string} icon @param {string} label @param {string} ym */
    const nav = (icon, label, ym) => {
      const b = head.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } });
      setIcon(b, icon);
      // The redraw removes this button: focus goes to the new one, so a second Enter moves on again.
      b.addEventListener('click', () => { this.month = ym; this.draw(); const again = this.contentEl.querySelector(`.lw-date-head button[aria-label="${label}"]`); if (again && again.instanceOf(HTMLElement)) again.focus(); });
    };
    nav('chevron-left', 'Month before', prevMonth(this.month));
    nav('chevron-right', 'Month after', nextMonth(this.month));
    const grid = el.createDiv({ cls: 'lw-date-grid', attr: { 'aria-label': title } });
    for (const n of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) grid.createSpan({ cls: 'lw-date-wd', text: n.slice(0, 2), attr: { 'aria-hidden': 'true' } });
    for (const c of monthGrid(this.month)) {
      const b = grid.createEl('button', { cls: 'lw-date-day', text: String(partsOf(c.day).d), attr: { 'aria-label': L.dayText(c.day, today), 'aria-pressed': String(c.day === this.day), 'data-day': c.day } });
      b.toggleClass('is-out', c.out);
      b.toggleClass('is-today', c.day === today);
      b.toggleClass('is-chosen', c.day === this.day);
      b.addEventListener('click', () => { this.day = c.day; this.draw(); });
      b.addEventListener('dblclick', () => this.set(c.day));
    }
    const s = new Setting(el).setClass('lw-date-buttons')
      .addButton((b) => b.setButtonText('Today').onClick(() => this.set(today)))
      .addButton((b) => b.setButtonText('Tomorrow').onClick(() => { const { y: ty, m: tm, d: td } = partsOf(today); this.set(dayOf(new Date(ty, tm - 1, td + 1))); }));
    if (this.clear) s.addButton((b) => b.setButtonText('Clear').onClick(() => { this.close(); if (this.clear) this.clear(); }));
    // A phone has no Cmd+click: the box opens the day too.
    if (this.openDay) s.addButton((b) => b.setButtonText('Open day').onClick(() => { this.close(); if (this.openDay) this.openDay(this.day); }));
    s.addButton((b) => b.setButtonText('Set').setCta().onClick(() => this.set(this.day)));
    const chosen = /** @type {HTMLElement | null} */ (grid.querySelector('.is-chosen'));
    if (chosen) chosen.focus();
  }
  onClose() { this.contentEl.empty(); }
}
class TextModal extends Modal {
  /** @param {import('obsidian').App} app @param {string} title @param {string} value @param {(v: string) => unknown} done @param {() => unknown} [cancel] @param {string} [placeholder] */
  constructor(app, title, value, done, cancel, placeholder) { super(app); this.title = title; this.value = value; this.done = done; this.cancel = cancel; this.placeholder = placeholder || ''; this.ok = false; }
  onOpen() {
    this.setTitle(this.title);
    /** @type {import('obsidian').TextComponent | null} */
    let box = null;
    const s = new Setting(this.contentEl).addText((x) => { box = x; x.setValue(this.value).setPlaceholder(this.placeholder); x.inputEl.addClass('lw-bt-wide'); x.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.finish(x.getValue()); } }); });
    if (this.placeholder.startsWith('Folder')) s.addButton((b) => b.setButtonText('Pick').onClick(() => new FolderPick(this.app, (p) => { if (box) box.setValue(p); }).open()));
    new Setting(this.contentEl).addButton((b) => b.setButtonText('OK').setCta().onClick(() => { if (box) this.finish(box.getValue()); }));
    if (box) /** @type {import('obsidian').TextComponent} */ (box).inputEl.focus();
  }
  /** @param {string} v */
  finish(v) { this.ok = true; this.close(); this.done(v); }
  onClose() { this.contentEl.empty(); if (!this.ok && this.cancel) this.cancel(); }
}

/* ---- the live list block (criterion 5) ----------------------------------------------------------------------- */
class LiveList extends MarkdownRenderChild {
  /** @param {Bullets} b @param {string} src @param {HTMLElement} el @param {string} sourcePath */
  constructor(b, src, el, sourcePath) {
    super(el);
    this.b = b; this.src = src; this.sourcePath = sourcePath;
    /** @type {Set<string>} */
    this.paths = new Set();
    /** @type {number | null} */
    this.timer = null;
    this.run = 0;
  }
  onload() { this.b.lists.add(this); this.drawSafe(); }
  drawSafe() { this.draw().catch((e) => { console.error('[LifeWorld] live list', e); this.containerEl.empty(); this.containerEl.createDiv({ cls: 'lw-bt-error', text: 'This list could not be drawn. Details are in the developer console.' }); }); }
  onunload() { this.b.lists.delete(this); if (this.timer) window.clearTimeout(this.timer); }
  /** @param {TFile} f */
  noteChanged(f) {
    if (this.paths.has(f.path) || f.path === this.sourcePath) { this.drawSoon(); return; }
    const q = L.parseQuery(this.src, this.b.types());
    if ('error' in q) return;
    const tags = ((this.b.app.metadataCache.getFileCache(f) || {}).tags || []).map((t) => low(t.tag.slice(1)));
    if ([q.type.name, ...q.type.aliases].some((n) => tags.includes(low(n))) || (q.type.where === 'folder' && f.path.startsWith(`${q.type.folder}/`))) this.drawSoon();
  }
  drawSoon() { if (this.timer) window.clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.timer = null; this.drawSafe(); }, 1500); }
  async draw() {
    const run = ++this.run;
    const app = this.b.app;
    const q = L.parseQuery(this.src, this.b.types());
    const el = this.containerEl;
    if (!this.b.on()) { el.empty(); el.createDiv({ cls: 'lw-bt-error', text: 'Typed bullets are off. Turn them on in LifeWorld settings to see this list.' }); return; }
    if ('error' in q) { el.empty(); el.createDiv({ cls: 'lw-bt-error', text: q.error }); return; }
    const mc = app.metadataCache;
    const names = [q.type.name, ...q.type.aliases].map(low);
    /** @type {{ text: string, note: string, path: string, line: number, fields: Record<string, string> }[]} */
    let rows = [];
    const files = app.vault.getMarkdownFiles().filter((f) => ((mc.getFileCache(f) || {}).tags || []).some((t) => names.includes(low(t.tag.slice(1)))) && (!q.project || this.inProject(f)));
    const texts = await Promise.all(files.map((f) => app.vault.cachedRead(f)));
    /** @type {Set<string>} */
    const paths = new Set(files.map((f) => f.path));
    for (const [i, f] of files.entries()) {
      const text = texts[i];
      for (const r of L.bulletsIn(text, q.type)) {
        let fields = r.fields;
        let shown = r.text;
        if (q.type.where === 'folder') {
          const dest = this.b.ownDest(r.text, q.type, f.path);
          const fm = /** @type {Fm} */ (dest ? (mc.getFileCache(dest) || {}).frontmatter || {} : {});
          fields = Object.fromEntries(q.type.fields.map((fd) => { const v = L.prop(fm, fd.name); return [low(fd.name), v == null ? '' : Array.isArray(v) ? v.join(', ') : String(v)]; }));
          if (dest) paths.add(dest.path);
        }
        shown = L.plain(shown);
        rows.push({ text: shown, note: f.basename, path: f.path, line: r.line, fields });
      }
    }
    if (run !== this.run) return; // a newer draw started meanwhile
    this.paths = paths;
    rows = L.sortRows(rows.filter((r) => L.rowMatches(r, q.where)), q.sort);
    el.empty();
    const box = el.createDiv({ cls: 'lw-bt-list' });
    const head = box.createDiv({ cls: 'lw-bt-list-head' });
    const pill = head.createSpan({ cls: 'lw-bt-tag', text: q.type.name });
    pill.style.setProperty('--lw-bt-c', colorOf(q.type));
    const bits = [...q.where.map((w) => `${w.field} is ${w.not ? 'not ' : ''}${w.value}`), ...(q.project ? ['this project'] : [])];
    if (bits.length) head.createSpan({ cls: 'lw-bt-hint', text: bits.join(' · ') });
    head.createSpan({ cls: 'lw-bt-count', text: `${rows.length} bullet${rows.length === 1 ? '' : 's'}` });
    if (!rows.length) { box.createDiv({ cls: 'lw-bt-hint lw-bt-none', text: 'No bullets match yet.' }); return; }
    const wrap = box.createDiv({ cls: 'lw-bt-scroll' });
    const table = wrap.createEl('table');
    const hr = table.createEl('thead').createEl('tr');
    for (const h of ['Bullet', ...q.type.fields.map((f) => f.name), 'Note']) hr.createEl('th', { text: h });
    const body = table.createEl('tbody');
    for (const r of rows) {
      const tr = body.createEl('tr', { cls: 'lw-bt-list-row' });
      tr.createEl('td', { text: r.text });
      for (const fd of q.type.fields) { const v = L.plain(r.fields[low(fd.name)] || ''); tr.createEl('td', { cls: v ? '' : 'is-empty', text: v || 'Empty' }); }
      tr.createEl('td', { cls: 'lw-bt-note', text: r.note });
      tr.addEventListener('click', (e) => {
        const f = app.vault.getAbstractFileByPath(r.path);
        if (f instanceof TFile) app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(f, { eState: { line: r.line } }).catch((err) => console.error('[LifeWorld] open bullet', err));
      });
    }
  }
  // "project: this one": the note is this one, or names it in its project / projects property.
  /** @param {TFile} f */
  inProject(f) {
    if (f.path === this.sourcePath) return true;
    const pj = this.b.projects();
    return !!pj && typeof pj.textTaskProjectFacts === 'function' && pj.textTaskProjectFacts(f).facts.fmPaths.includes(this.sourcePath);
  }
}

/** @typedef {typeof import('@codemirror/state') & typeof import('@codemirror/view')} CM */
export { Bullets };
