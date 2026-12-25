#!/usr/bin/env node
/* Typed bullets (Tana-style bullets job, 2026-11-10): the rules in src/bullets/logic.js.
 * No Obsidian. `node tests/test-bullets.js` */
'use strict';
const assert = require('assert');
const { fromSrc } = require('./lib/paths');
const L = fromSrc('bullets/logic');
const { parseDayWord } = fromSrc('core/quickadd');

// The rules below are checked against Person and Decision only (the first two starter types).
const types = L.starterTypes().slice(0, 2);
const person = types[0]; const decision = types[1];

// Criterion 1: starter types (at-menu-types criterion 8 adds the suggested ones); a saved list is cleaned, never holds "task", names unique.
assert.deepStrictEqual(L.starterTypes().map((t) => t.name), ['Person', 'Decision', 'Meeting', 'Journal', 'Project', 'Goal', 'Habit', 'Topic', 'Video', 'Source', 'Company', 'Place']);
assert.strictEqual(person.where, 'folder');
assert.deepStrictEqual(person.props, { type: 'person' });
const cleaned = L.cleanTypes([{ name: 'task' }, { name: '#Place', color: 'nope', aliases: ['beach', 'Place', 'task'], fields: [{ name: 'Town', kind: 'odd' }, { name: 'bad::name' }] }, { name: 'place' }, null, { name: '12' }]);
assert.deepStrictEqual(cleaned, [{ name: 'Place', color: 'blue', aliases: ['beach'], fields: [{ name: 'Town', kind: 'text' }], where: 'note' }]);
assert.deepStrictEqual(L.cleanTypes(undefined).map((t) => t.name), ['Person', 'Decision'], 'no saved list: the first two only, so a setup already on gets nothing new unasked');
assert.deepStrictEqual(L.cleanTypes([]), [], 'an empty saved list stays empty (the user removed both)');

// Criterion 10: the # menu. Prefix matches first, then other names, then did-you-mean, then Create.
const menu = (q) => L.menuFor(types, q).map((c) => (c.kind === 'create' ? `+${c.name}` : `${c.type === 'task' ? 'task' : c.type.name}${c.alias ? `(${c.alias})` : ''}${c.near ? '?' : ''}`));
assert.deepStrictEqual(menu(''), ['task', 'Person', 'Decision']);
assert.deepStrictEqual(menu('d'), ['Decision', '+d']);
assert.deepStrictEqual(menu('contact'), ['Person(contact)'], '#contact picks Person, no Create');
assert.deepStrictEqual(menu('Contact'), ['Person(contact)']);
assert.deepStrictEqual(menu('peple'), ['Person?', '+peple'], '#peple: did you mean Person');
assert.deepStrictEqual(menu('persons'), ['Person?', '+persons']);
assert.deepStrictEqual(menu('PERSON'), ['Person']);
assert.deepStrictEqual(menu('place'), ['+place']);
assert.deepStrictEqual(menu('tsak'), ['task?', '+tsak']);
assert.strictEqual(L.typeFor(types, 'people'), person);
assert.strictEqual(L.typeFor(types, 'TASK'), 'task');
assert.strictEqual(L.typeFor(types, 'nope'), null);

// Criterion 10.3: a folder another type already makes notes in.
const withFolder = L.cleanTypes([{ ...person, folder: 'Contacts/People/' }, decision]);
assert.strictEqual(L.folderOwner(withFolder, 'contacts/people').name, 'Person');
assert.strictEqual(L.folderOwner(withFolder, 'Contacts/People', 'Person'), null, 'not itself');
assert.strictEqual(L.folderOwner(withFolder, 'Places'), null);

// Lines: the tag at the end of a bullet, field lines, the fields under a bullet.
assert.deepStrictEqual(L.tagAtEnd('- Favourites page: take the heart off #Decision'), { tag: 'Decision', at: 38, end: 47, text: 'Favourites page: take the heart off', depth: 0, indent: '' });
assert.strictEqual(L.tagAtEnd('\t- [[Add a filter]] #task').tag, 'task');
assert.strictEqual(L.tagAtEnd('- #Decision in the middle of text'), null, 'only the last word');
assert.strictEqual(L.tagAtEnd('Not a list #Decision'), null);
assert.strictEqual(L.tagAtEnd('[[Call Mara]] #task').tag, 'task', 'a plain #task line (criterion 13) gets the task look');
assert.strictEqual(L.tagAtEnd('Plain words #task').text, 'Plain words');
assert.strictEqual(L.tagAtEnd('- Issue #123'), null, 'all digits is not a tag');
assert.strictEqual(L.tagAtEnd('- [ ] call #Decision').text, 'call');
const fl = L.fieldLine('\t- Decided by:: Mara');
assert.deepStrictEqual(fl, { name: 'Decided by', value: 'Mara', nameAt: 3, valueAt: 16, depth: 4 });
assert.strictEqual('\t- Decided by:: Mara'.slice(fl.nameAt, fl.nameAt + 10), 'Decided by');
assert.deepStrictEqual(L.fieldLine('    - Final:: '), { name: 'Final', value: '', nameAt: 6, valueAt: 14, depth: 4 });
assert.strictEqual(L.fieldLine('- see https://x.y'), null);
assert.strictEqual(L.fieldLine('- a:b:: c'), null, 'a field name has no colon');
const note = ['- Shop pages', '\t- Favourites #Decision', '\t\t- Decided by:: Mara', '\t\t- Note without field', '\t\t- Final:: not yet', '\t- Next sibling', '\t\t- Final:: other'];
assert.deepStrictEqual(L.fieldsUnder(note, 1).map((f) => [f.line, f.name, f.value]), [[2, 'Decided by', 'Mara'], [4, 'Final', 'not yet']]);
// Criterion 2: inserted field lines, existing ones not duplicated, defaults kept.
assert.deepStrictEqual(L.fieldLinesFor(decision, '\t', []), ['\t\t- Decided by:: ', '\t\t- Final:: ']);
assert.deepStrictEqual(L.fieldLinesFor(decision, '  ', ['final']), ['      - Decided by:: ']);
assert.deepStrictEqual(L.fieldLinesFor({ ...decision, fields: [{ name: 'Final', kind: 'choice', options: ['a'], default: 'a' }] }, '', []), ['\t- Final:: a']);

// Criterion 5: bullets in a note, the query, filters and sort.
const text = ['# Call', '- Fav #Decision', '\t- Decided by:: Mara', '\t- Final:: not yet', '```', '- Hidden #Decision', '```', '- Sale #decision', '\t- Final:: yes', '- Plain'].join('\n');
assert.deepStrictEqual(L.bulletsIn(text, decision), [
  { line: 1, raw: '- Fav #Decision', text: 'Fav', fields: { 'decided by': 'Mara', final: 'not yet' } },
  { line: 7, raw: '- Sale #decision', text: 'Sale', fields: { final: 'yes' } },
]);
const q = L.parseQuery('type: Decision\nwhere: Final is not yet\nproject: this one\nsort: Decided by desc', types);
assert.strictEqual(q.type, decision);
assert.deepStrictEqual(q.where, [{ field: 'Final', not: false, value: 'not yet' }]);
assert.strictEqual(q.project, true);
assert.deepStrictEqual(q.sort, { field: 'Decided by', desc: true });
assert.deepStrictEqual(L.parseQuery('type: Decison', types), { error: 'There is no type called Decison. Your types are task, Person and Decision.' });
assert.match(L.parseQuery('', types).error, /Say which type/);
assert.match(L.parseQuery('type: task', types).error, /own lists/);
const gone = L.parseQuery('type: Decision\nwhere: Colour is red\nwhere: Final is yes\nsort: Size desc', types);
assert.deepStrictEqual([gone.error, gone.where.map((w) => w.field), gone.sort, gone.dropped], [undefined, ['Final'], null, ['Colour', 'Size desc']], 'a field renamed or removed drops its own line, not the table');
assert.match(L.parseQuery('type: Decision\nwhere Final', types).error, /not understood/);
assert.match(L.parseQuery('type: Decision\nfoo: bar', types).error, /not something the list knows/);
assert.strictEqual(L.parseQuery('type: contact', types).type, person, 'other names work here too');
const rows = [{ text: 'A', note: 'n', fields: { final: 'not yet', 'decided by': '[[People/Mara|Mara]]' } }, { text: 'B', note: 'n', fields: { final: 'yes' } }, { text: 'C', note: 'n', fields: {} }];
assert.deepStrictEqual(rows.filter((r) => L.rowMatches(r, [{ field: 'Final', not: false, value: 'Not Yet' }])).map((r) => r.text), ['A']);
assert.deepStrictEqual(rows.filter((r) => L.rowMatches(r, [{ field: 'Final', not: true, value: 'empty' }])).map((r) => r.text), ['A', 'B']);
assert.deepStrictEqual(rows.filter((r) => L.rowMatches(r, [{ field: 'Decided by', not: false, value: 'mara' }])).map((r) => r.text), ['A']);
assert.deepStrictEqual(L.sortRows(rows, { field: 'Final', desc: false }).map((r) => r.text), ['A', 'B', 'C']);
assert.deepStrictEqual(L.sortRows(rows, { field: 'Final', desc: true }).map((r) => r.text), ['B', 'A', 'C'], 'empty last both ways');

// Criterion 10a: initials.
assert.strictEqual(L.initials('Mara'), 'MA');
assert.strictEqual(L.initials('Ada Lovelace'), 'AL');
assert.strictEqual(L.initials('Alexa Sanchez Gomez'), 'AG');
assert.strictEqual(L.initials('  '), '?');
assert.strictEqual(L.propKey('Decided by'), 'decided_by');
assert.strictEqual(L.plain('[[A/B|C]] and [[D/E]]'), 'C and E');

// Review r1: a grandchild's field line belongs to its own bullet, not the one above.
const nested = ['- Pick vendor #Decision', '\t- Option A #Decision', '\t\t- Final:: yes', '\t- Final:: not yet'];
assert.deepStrictEqual(L.fieldsUnder(nested, 0).map((f) => [f.line, f.value]), [[3, 'not yet']]);
assert.deepStrictEqual(L.fieldsUnder(nested, 1).map((f) => [f.line, f.value]), [[2, 'yes']]);
// Review r1: a ~~~ fence is not closed by a ``` line inside it.
const fenced = ['~~~', '```', '- Hidden #Decision', '~~~', '- Shown #Decision'].join('\n');
assert.deepStrictEqual(L.bulletsIn(fenced, L.starterTypes()[1]).map((b) => b.text), ['Shown']);
assert.strictEqual(L.fenceAfter('', '````js'), '````');
assert.strictEqual(L.fenceAfter('````', '```'), '````');
assert.strictEqual(L.fenceAfter('````', '`````'), '');
// Criterion 13: #task on any line.
assert.deepStrictEqual(L.anyLine('Call when [[Mara Lopez]] is free'), { indent: '', depth: 0, text: 'Call when [[Mara Lopez]] is free', textAt: 0 });
assert.strictEqual(L.anyLine('  plain words').textAt, 2);
assert.strictEqual(L.anyLine('- [ ] boxed').textAt, 6, 'a list line keeps its marker');
assert.strictEqual(L.plain('Call when [[People/Mara Lopez]] is free'), 'Call when Mara Lopez is free');
// Criterion 12: @ finds people by any word of the name or an alias, names starting with it first.
const people = [{ name: 'Mara Lopez', aliases: [] }, { name: 'Ada Lovelace', aliases: ['Countess'] }, { name: 'Lopez Bakery', aliases: [] }];
assert.deepStrictEqual(L.peopleFor(people, 'lo').map((p) => p.name), ['Lopez Bakery', 'Ada Lovelace', 'Mara Lopez']);
assert.deepStrictEqual(L.peopleFor(people, 'COUNT').map((p) => p.name), ['Ada Lovelace']);
assert.deepStrictEqual(L.peopleFor(people, 'zz'), []);
assert.strictEqual(L.peopleFor(people, '').length, 3);
assert.deepStrictEqual(L.peopleFor(people, 'mara lo').map((p) => p.name), ['Mara Lopez'], 'several words, from a word start');
assert.deepStrictEqual(L.peopleFor(people, 'lopez b').map((p) => p.name), ['Lopez Bakery']);
// Review r2: "```js" inside an open block does not close it.
assert.strictEqual(L.fenceAfter('```', '```js'), '```');
assert.strictEqual(L.fenceAfter('```', '  ```  '), '');
// Criterion 14: the Person folder is found on its own. A common layout: Contacts/People holds the people
// (type: person), Contacts/Companies the companies; "Contacts" matches an alias too but is not the answer.
const vault = [
  { path: 'Contacts/People/Mara Lopez.md', fm: { type: 'person' } }, { path: 'Contacts/People/Ana.md', fm: { type: 'Person' } },
  { path: 'Contacts/People/Old.md' }, { path: 'Contacts/Companies/Acme.md', fm: { type: 'company' } },
  { path: 'Contacts/Index.md' }, { path: 'Inbox/Bob.md', fm: { type: 'person' } }, { path: 'Top.md', fm: { type: 'person' } },
];
assert.strictEqual(L.guessFolder(person, vault), 'Contacts/People', 'most notes with type: person');
assert.strictEqual(L.guessFolder(person, vault.map((x) => ({ path: x.path }))), 'Contacts/People', 'no properties: the fuller matching name');
assert.strictEqual(L.guessFolder(person, [{ path: 'Work/Persons/A.md' }]), 'Work/Persons', 'plural of the name');
assert.strictEqual(L.guessFolder(person, [{ path: 'Notes/A.md', fm: { type: 'company' } }]), '', 'nothing found');
assert.strictEqual(L.guessFolder(decision, vault), '', 'Decision has no props and no matching folder');
assert.strictEqual(L.guessFolder(person, [{ path: 'C/People/Family/A.md', fm: { type: 'person' } }, { path: 'C/People/Family/B.md', fm: { type: 'person' } }, { path: 'C/People/Work/D.md', fm: { type: 'person' } }]), 'C/People', 'subfolders: the folder they share');
assert.strictEqual(L.guessFolder(person, [{ path: 'P/A.md', fm: { type: ['client', 'person'] } }]), 'P', 'a list property holding person');
assert.strictEqual(L.guessFolder({ ...person, props: { status: '' } }, [{ path: 'Journal/A.md' }, { path: 'Journal/B.md' }]), '', 'an empty starting value matches nothing');
// At-menu-types job (2026-12-22).
// Criteria 8, 20: suggested types are added only when missing; nothing already there changes.
const mine = L.cleanTypes([{ name: 'Goal', color: 'green', where: 'note' }, { name: 'Person', where: 'folder', folder: 'People', props: { type: 'person' } }]);
const grown = L.withSuggested(mine);
assert.deepStrictEqual(grown.slice(0, 2), mine, 'own types first and unchanged');
assert.deepStrictEqual(grown.slice(2).map((t) => t.name), ['Meeting', 'Journal', 'Project', 'Habit', 'Topic', 'Video', 'Source', 'Company', 'Place'], 'Goal already there: not added twice');
assert.deepStrictEqual(L.withSuggested(grown), grown, 'twice adds nothing');
const meeting = L.typeFor(grown, 'meeting');
assert.deepStrictEqual(meeting.fields, [{ name: 'People', kind: 'link', to: 'Person' }, { name: 'Project', kind: 'link', to: 'Project' }]);
assert.deepStrictEqual(L.cleanTypes([meeting])[0], meeting, 'a link field keeps its "Link to" when saved and read back');
assert.strictEqual(L.cleanTypes([{ name: 'X', fields: [{ name: 'A', kind: 'text', to: 'Person' }] }])[0].fields[0].to, undefined, 'only link fields keep "Link to"');
assert.deepStrictEqual(L.typeFor(grown, 'video').aliases, ['movie']);
// Place (owner, 2026-12-24): "@location/..." finds it too, and notes with type: place give its folder.
assert.strictEqual(L.typeFor(grown, 'location').name, 'Place');
assert.strictEqual(L.iconOf(L.typeFor(grown, 'place')), 'map-pin');
assert.strictEqual(L.guessFolder(L.typeFor(grown, 'place'), [{ path: 'Life/Guide/Cafe.md', fm: { type: 'place' } }, { path: 'Life/Guide/Beach.md', fm: { type: 'place' } }, { path: 'Places/x.md' }]), 'Life/Guide');
assert.strictEqual(L.withSuggested([...mine, { name: 'Location', color: 'green', aliases: [], fields: [], where: 'note' }]).some((t) => t.name === 'Place'), false, 'your own Location type counts as Place');
assert.strictEqual(L.withSuggested([...mine, { name: 'Trip', color: 'green', aliases: ['location'], fields: [], where: 'note' }]).some((t) => t.name === 'Place'), true, 'review: a type that is only also called location does not');
// Icons from the name or another name, a bookmark otherwise (not Note's page).
assert.deepStrictEqual([L.iconOf('task'), L.iconOf('note'), L.iconOf('file'), L.iconOf(L.typeFor(grown, 'company')), L.iconOf({ name: 'Key-Element', aliases: [] }), L.iconOf({ name: 'Beach', aliases: ['movie'] }), L.iconOf({ name: 'Beach', aliases: [] })],
  ['check-square', 'file-text', 'paperclip', 'building-2', 'gem', 'film', 'bookmark']);
// Every built-in type and choice in the menus has its own icon (Meeting was Date's calendar).
const builtIn = [...grown.map((t) => L.iconOf(t)), L.iconOf('task'), L.iconOf('note'), L.iconOf('file'), 'calendar'];
assert.strictEqual(new Set(builtIn).size, builtIn.length, `no two built-in choices share an icon: ${builtIn}`);
assert.strictEqual(L.iconOf({ name: 'Pricing', aliases: [] }), 'dollar-sign');
// A link that needs its folder (a company and a project both called Acme) still shows the name; in a table its | is escaped.
assert.deepStrictEqual([L.wikiLink('Acme', 'Acme'), L.wikiLink('Contacts/Companies/Acme', 'Acme'), L.wikiLink('Mara Lopez', 'Mara Lopez', 'Mara'), L.wikiLink('Mara Lopez', 'Mara Lopez', 'mara lopez'),
  L.wikiLink('Brief.pdf', 'Brief.pdf'), L.wikiLink('Contacts/Companies/Acme', 'Acme', '', true)],
['[[Acme]]', '[[Contacts/Companies/Acme|Acme]]', '[[Mara Lopez|Mara]]', '[[Mara Lopez]]', '[[Brief.pdf]]', '[[Contacts/Companies/Acme\\|Acme]]']);
// Criteria 2, 5: what follows the @.
assert.deepStrictEqual([L.atQuery(''), L.atQuery('pa'), L.atQuery('goal/'), L.atQuery('Goal/bu'), L.atQuery('a/b/c')],
  [{ type: null, q: '' }, { type: null, q: 'pa' }, { type: 'goal', q: '' }, { type: 'Goal', q: 'bu' }, { type: 'a', q: 'b/c' }]);
// Criterion 6: folders named after the type, -ies plurals and other names.
const company = L.typeFor(grown, 'company');
assert.strictEqual(L.guessFolder({ ...company, props: {} }, [{ path: 'My Life/Companies/Acme.md' }]), 'My Life/Companies', 'Company finds Companies');
assert.strictEqual(L.guessFolder({ ...L.typeFor(grown, 'video'), props: {} }, [{ path: 'Media/Movies/Heat.md' }]), 'Media/Movies', 'Video finds Movies');
assert.strictEqual(L.guessFolder(L.typeFor(L.suggestedTypes(), 'goal'), [{ path: 'Life/G/A.md', fm: { type: 'goal' } }, { path: 'Goals/x.md' }]), 'Life/G', 'notes with type: goal beat the folder name');
// Criterion 19: starting values go ahead of defaults; fields already there are skipped.
assert.deepStrictEqual(L.fieldLinesFor(meeting, '', ['project'], { people: '[[Paul Vance]]' }), ['\t- People:: [[Paul Vance]]']);
assert.deepStrictEqual(L.fieldLinesFor(L.typeFor(grown, 'journal'), '  ', [], {}), ['      - People:: ', '      - Kind:: ']);
// Review: which lines the # type menu fits (bullet or plain line, empty ones too, nothing after; not a heading, quote or table).
assert.deepStrictEqual(['- Sync with Mara #', 'Sync with Mara #', '## Notes #', '> a quote #', '| a | b #', '- #', '- a # b', '- ## heading bullet #', '#', '  #']
  .map((x) => L.typesFit(x, x.lastIndexOf('#'), x.lastIndexOf('#') + 1)), [true, true, false, false, false, true, false, true, true, true]);
// # on an empty line or empty bullet asks for the words; the marker's space must not read as words.
assert.deepStrictEqual(['#', '- #', '\t- #', '1. #', '- [ ] #', '- Call Ann #'].map((x) => !L.anyLine(x.slice(0, x.lastIndexOf('#'))).text.trim()), [true, true, true, true, true, false]);
// Blank lines after a new type's block: at the note's end and before a paragraph, so typed words stay out of its last field.
assert.deepStrictEqual(L.gapAfter(['- Q'], 0), { end: 0, text: '\n\n', move: true });
assert.deepStrictEqual(L.gapAfter(['- Q', '\t- Decided by:: Mara'], 0), { end: 1, text: '\n\n', move: true }, 'fields already there: the gap goes after them');
assert.deepStrictEqual(L.gapAfter(['- Q', ''], 0), { end: 0, text: '\n', move: true });
assert.deepStrictEqual(L.gapAfter(['- Q', '', ''], 0), { end: 0, text: '', move: true });
assert.deepStrictEqual(L.gapAfter(['- Q', 'A paragraph'], 0), { end: 0, text: '\n\n\n', move: true });
assert.deepStrictEqual(L.gapAfter(['- Q', '', 'A paragraph'], 0), { end: 0, text: '\n\n', move: true }, 'one blank line before a paragraph is not enough');
assert.deepStrictEqual(L.gapAfter(['- Q', '#idea call Ann'], 0), { end: 0, text: '\n\n\n', move: true }, 'a paragraph starting with a tag is a paragraph');
assert.deepStrictEqual(L.gapAfter(['- Q', '## Next'], 0), { end: 0, text: '', move: false }, 'a heading below: nothing added');
assert.deepStrictEqual(L.gapAfter(['- Q', '- R'], 0), { end: 0, text: '', move: false }, 'another bullet below: nothing added');
assert.deepStrictEqual(L.gapAfter(['- Q', '\t- child', '- R'], 0), { end: 1, text: '', move: false });
console.log('test-bullets: all passed');

// Code-review fixes (at-menu-types job).
assert.deepStrictEqual(L.peopleFor(people, 'mara lopez ').map((p) => p.name), [], 'a space after the whole name: no match, so the @ menu closes');
assert.deepStrictEqual(L.peopleFor(people, 'mara ').map((p) => p.name), ['Mara Lopez'], 'a space after a first name still finds the full name');
assert.deepStrictEqual(L.peopleFor(people, ' '), [], '"@ " matches nothing');
assert.strictEqual(L.addLink('[[Ann]], [[Bob]]', '[[Cara]]'), '[[Ann]], [[Bob]], [[Cara]]', 'a pick joins the links there');
assert.strictEqual(L.addLink('', '[[Cara]]'), '[[Cara]]');
assert.strictEqual(L.addLink('[[Ann]]', '[[Ann]]'), '', 'picking one already there takes it off');
assert.strictEqual(L.addLink('[[Ann]], [[Bob|B, Jr]]', '[[Ann]]'), '[[Bob|B, Jr]]', 'an alias with a comma stays whole');
assert.deepStrictEqual(L.pickLinks(['[[A]]', '[[B]]'], '[[C]]'), ['[[A]]', '[[B]]', '[[C]]'], 'a property list keeps its links');
assert.deepStrictEqual(L.pickLinks(['[[A]]'], null), []);
assert.strictEqual(L.addLink('[[Ann]]', null), '', 'null clears');
const renamed = L.renameLinks(L.starterTypes(), 'Person', 'Contacts');
assert.deepStrictEqual(renamed.find((t) => t.name === 'Meeting').fields.map((f) => f.to), ['Contacts', 'Project'], 'Link to follows a renamed type');
assert.strictEqual(L.renameLinks(renamed, 'Contacts', 'contacts'), renamed, 'a change of case only changes nothing');
const fold = (s) => L.foldable(s.split('\n'), 0);
assert.strictEqual(fold('- Launch #Decision\n\t- Decided by:: Mara\n\t- Final:: yes'), true);
assert.strictEqual(fold('- Launch #Decision\n\t- Decided by:: Mara\n\t\t- after the budget call\n\t- Final:: yes'), false, 'a field with lines under it stays unfolded');
assert.strictEqual(fold('- Launch #Decision\n\t- Final:: yes\n- Next'), true);
assert.strictEqual(fold('- Launch #Decision\n\t- a note'), false, 'no fields: nothing to fold');
assert.strictEqual(fold('- Launch #Decision\n\t- Final:: yes\n## Next'), true, 'a heading right after the fields is not under them');
assert.strictEqual(fold('- Launch #Decision\n\t- Final:: yes\nPlain words'), true, 'nor is plain text');
assert.strictEqual(fold('- Launch #Decision\n\t- Decided by:: Mara\n\n\t\t- after the budget call'), false, 'a deeper line after a blank one is still under the field');
assert.deepStrictEqual(L.fieldLinesFor({ name: 'X', aliases: [], fields: [{ name: 'Constructor', kind: 'text' }] }, '', []), ['\t- Constructor:: '], 'no built-in value for a field called Constructor');
assert.strictEqual(L.iconOf({ name: 'Constructor', aliases: [] }), L.iconOf({ name: 'Beach', aliases: [] }), 'nor a built-in icon');
assert.strictEqual(L.addLink('[[Ann Lee|Ann]]', '[[Ann Lee]]'), '', 'an aliased link comes off too');
assert.strictEqual(L.addLink('Bob and [[Ann]]', '[[Ann]]'), 'Bob and', 'words stay, the link comes off');
assert.strictEqual(L.addLink('[[Ann]], Bob', '[[Cara]]'), '[[Ann]], Bob, [[Cara]]');
assert.strictEqual(L.addLink('[[A]], [[B]], [[C]]', '[[B]]'), '[[A]], [[C]]');
assert.deepStrictEqual(L.pickLinks(['[[Ann Lee|Ann]]'], '[[Ann Lee]]'), []);
assert.deepStrictEqual(L.propLinks([['Beta']]), ['[[Beta]]'], 'an unquoted [[Beta]] in YAML');
assert.deepStrictEqual(L.propLinks(['[[A]]', null, '']), ['[[A]]'], 'blank list items dropped');
assert.deepStrictEqual(L.propLinks('Bob and [[Ann]]'), ['Bob and [[Ann]]'], 'text is never split, so no words are lost');
assert.deepStrictEqual(L.propLinks([['Lee', 'Ann']]), ['[[Lee, Ann]]'], 'a comma in an unquoted link name');
assert.deepStrictEqual(L.pickLinks(['Bob and [[Ann]]'], '[[Cara]]'), ['Bob and [[Ann]]', '[[Cara]]']);
assert.deepStrictEqual(L.pickLinks(['Bob and [[Ann]]'], '[[Ann]]'), ['Bob and'], 'only the link comes off');
assert.deepStrictEqual(L.pickLinks(['[[Ann]] (lead)', '[[Bob]]'], '[[Ann]]'), ['(lead)', '[[Bob]]']);
assert.deepStrictEqual(L.pickLinks(['[[Ann]], [[Bob]]'], '[[Ann]]'), ['[[Bob]]']);
assert.deepStrictEqual(L.propLinks(undefined), []);
assert.strictEqual(L.prop({}, 'Constructor'), undefined);
assert.strictEqual(L.prop({ decided_by: 'Mara' }, 'Decided by'), 'Mara');
assert.deepStrictEqual(L.bulletsIn('- Launch #Decision\n\t- Constructor:: Bob', { name: 'Decision', aliases: [] })[0].fields, { constructor: 'Bob' });
const lk = (body, paths) => { const out = []; let i = 0; for (const p of paths) { const at = body.indexOf('[[', i); const to = body.indexOf(']]', at) + 2; out.push({ from: at, to, path: p }); i = to; } return out; };
let body = 'Talk to [[Ann Lee]] tomorrow';
assert.strictEqual(L.noteLinkFor(body, lk(body, ['People/Ann Lee.md']), 'People').path, 'People/Ann Lee.md', 'a person already in the folder is linked');
body = 'Met about [[Launch]] with [[Ann Lee]]';
assert.strictEqual(L.noteLinkFor(body, lk(body, ['Projects/Launch.md', 'People/Ann Lee.md']), 'People').path, 'People/Ann Lee.md', 'not only the first link');
body = 'Plan the launch with [[Ann]]';
assert.strictEqual(L.noteLinkFor(body, lk(body, ['People/Ann.md']), 'Projects'), null, 'a link to another type: the words name the note');
body = '[[Ann]]';
assert.strictEqual(L.noteLinkFor(body, lk(body, ['']), '').from, 0, 'a line that is one link names the note');
assert.deepStrictEqual(L.pickLinks(['[[Ann]]', '[[Ann|A]]', '[[Bob]]'], '[[Ann]]'), ['[[Bob]]'], 'a person listed twice goes in one pick');

// Date shortcut (date-shortcut job). Today is Tuesday 2026-12-22, as in the approved mockup.
const T = '2026-12-22';
assert.deepStrictEqual(L.dateMenu(T).map((r) => `${r.name}|${r.day}|${r.right}`), ['Today|2026-12-22|Tue, Dec 22', 'Tomorrow|2026-12-23|Wed, Dec 23', 'Thursday|2026-12-24|Dec 24', 'Friday|2026-12-25|Dec 25',
  'Saturday|2026-12-26|Dec 26', 'Sunday|2026-12-27|Dec 27', 'Monday|2026-12-28|Dec 28', 'Tuesday|2026-12-29|Dec 29'], 'criterion 2: Today, Tomorrow, the next six days by name');
const dt = (q) => L.datesFor(q, T).map((r) => `${r.name}|${r.day}`);
assert.deepStrictEqual(dt('tod'), ['Today|2026-12-22']);
assert.deepStrictEqual(dt('TOM'), ['Tomorrow|2026-12-23']);
assert.deepStrictEqual(dt('yes'), ['Yesterday|2026-12-21']);
assert.deepStrictEqual(dt('to'), ['Today|2026-12-22', 'Tomorrow|2026-12-23']);
assert.deepStrictEqual(dt('t'), [], 'one letter: no dates (it is still a name being typed)');
assert.deepStrictEqual(dt('fri'), ['Friday|2026-12-25', 'Next Friday|2027-01-01'], 'mockup step 3');
assert.deepStrictEqual(dt('next fri'), ['Next Friday|2027-01-01']);
assert.deepStrictEqual(dt('tue'), ['Tuesday|2026-12-29'], 'a weekday named today is next week, never today; "next" adds no second week (as quick add)');
assert.deepStrictEqual(dt('next tue'), ['Next Tuesday|2026-12-29']);
assert.deepStrictEqual(dt('wed'), ['Wednesday|2026-12-23', 'Next Wednesday|2026-12-30'], 'tomorrow by its weekday name');
assert.deepStrictEqual(dt('dec 30'), ['Wed, Dec 30|2026-12-30']);
assert.deepStrictEqual(dt('30 dec'), ['Wed, Dec 30|2026-12-30']);
assert.deepStrictEqual(dt('december 22'), ['Tue, Dec 22|2026-12-22'], 'today is still to come');
assert.deepStrictEqual(dt('dec 21'), ['Tue, Dec 21, 2027|2027-12-21'], 'a day passed this year: next year, with the year shown');
assert.deepStrictEqual(dt('feb 29'), [], '2027 has no Feb 29');
assert.deepStrictEqual(dt('feb 30'), []);
assert.deepStrictEqual(dt('2026-12-30'), ['Wed, Dec 30|2026-12-30']);
assert.deepStrictEqual(dt('2025-03-04'), ['Tue, Mar 4, 2025|2025-03-04'], 'a full date can be in the past');
assert.deepStrictEqual(dt('2026-13-01'), []);
assert.deepStrictEqual(dt('12/30'), ['Wed, Dec 30|2026-12-30'], 'the quick add day words work here too');
assert.deepStrictEqual(dt('ann lee'), []);
assert.deepStrictEqual(dt('decision'), [], 'a word that only starts like a month is no date');
assert.deepStrictEqual(dt('marketing 2'), [], 'a name that starts like a month is no date (review r1)');
assert.deepStrictEqual(dt('decision 5'), []);
assert.deepStrictEqual(dt('december 30th'), ['Wed, Dec 30|2026-12-30']);
assert.deepStrictEqual(dt('in 3 days'), ['Fri, Dec 25|2026-12-25']);
assert.deepStrictEqual(dt('next week'), ['Mon, Dec 28|2026-12-28']);
assert.deepStrictEqual(dt('mayor 3'), [], 'review r2: only a word that starts like a month and is not one is refused');
assert.deepStrictEqual(dt('this friday').map((r) => r.split('|')[1]), ['2026-12-25'], 'review r2: quick add words other than months still work');
assert.deepStrictEqual(dt('sept 3').map((r) => r.split('|')[1]), ['2027-09-03']);
// Typed dates (owner, 2026-12-23): a month alone offers its 1st; a date may carry its year.
// Month chip (owner, 2026-12-24): a month alone is that month, saved as YYYY-MM; this month counts, a past one is next year's.
assert.deepStrictEqual(L.datesFor('february', T).map((r) => `${r.name}|${r.day}|${r.right}`), ['February|2027-02|2027'], 'a month alone: the month, its year beside it');
assert.deepStrictEqual(dt('feb'), ['February|2027-02']);
assert.deepStrictEqual(dt('febr'), ['February|2027-02']);
assert.deepStrictEqual(dt('ma'), [], 'two letters: still a name being typed');
assert.deepStrictEqual(dt('dec'), ['December|2026-12'], 'this month counts');
assert.deepStrictEqual(dt('ju'), [], 'two letters');
assert.deepStrictEqual(dt('jun'), ['June|2027-06']);
assert.deepStrictEqual(dt('feb 2027'), ['February|2027-02'], 'a month with its year');
assert.deepStrictEqual(dt('november 2026'), ['November|2026-11'], 'a year given is kept, even for a month just past');
assert.deepStrictEqual(dt('mayor'), [], 'a word that only starts like a month is no month');
assert.deepStrictEqual(['2027-02', '2026-12'].map((m) => L.chipText(m, T)), ['February 2027', 'December 2026'], 'a month chip says the month and year');
assert.strictEqual(L.dayText('2027-02', T, true), 'Feb 2027', 'a table cell shows a month short');
assert.deepStrictEqual(['2027-02', '2026-1', '2026-13', '2026-12-01', 'Feb 2027'].map(L.monthOf), ['2027-02', null, null, null, null], 'only a YYYY-MM link is a month');
// Review finding (date-shortcut): "next thursday" on a Thursday is the same day as quick add reads it, a week away.
const thu = '2026-12-24';
assert.deepStrictEqual(L.datesFor('next thu', thu).map((r) => r.day), [parseDayWord('next thursday', thu)], 'next thursday agrees with quick add');
assert.deepStrictEqual(L.datesFor('next thu', thu).map((r) => r.day), ['2026-12-31']);
assert.deepStrictEqual(['feb 1 2027', 'feb 1, 2027', '1 feb 2027', '2/1/27', '2/1/2027', 'february 1st 2027'].map((q) => dt(q).map((r) => r.split('|')[1])), Array(6).fill(['2027-02-01']), 'a date with its year');
assert.deepStrictEqual(dt('dec 21 2026'), ['Mon, Dec 21|2026-12-21'], 'a year given is kept, even for a day just past');
assert.deepStrictEqual(dt('feb 29 2028'), ['Tue, Feb 29, 2028|2028-02-29']);
assert.deepStrictEqual(dt('feb 29 2027'), [], 'no such day');
assert.deepStrictEqual(dt('marketing 2026'), [], 'a name that starts like a month is still no date');
assert.deepStrictEqual(dt('dec 202').map((r) => r.split('|')[1]), [], 'review: half a year is no 2002 date');
// Review: a link with its folder and the short link are one note.
assert.strictEqual(L.addLink('[[People/Ann]], [[Bob]]', '[[Ann]]'), '[[Bob]]', 'picking Ann again takes her off');
assert.strictEqual(L.addLink('[[People/Ann.md|Ann]]', '[[Ann]]'), '');
assert.strictEqual(L.addLink('[[A/Ann]]', '[[B/Ann]]'), '[[A/Ann]], [[B/Ann]]', 'two notes called Ann in different folders stay two');
assert.deepStrictEqual(L.pickLinks(['[[People/Ann]]', '[[Bob]]'], '[[Ann]]'), ['[[Bob]]']);
assert.deepStrictEqual(['2026-12-22', '2026-12-23', '2026-12-21', '2026-12-30', '2027-03-04'].map((d) => L.chipText(d, T)), ['Today', 'Tomorrow', 'Yesterday', 'Wed, Dec 30', 'Thu, Mar 4, 2027'], 'criterion 6');
// An other name that matches what was typed gets its own row, which links the same note showing that name.
const tom = { name: 'Tom Baker', aliases: ['Tom', 'Tommy', 'tom baker'] };
assert.deepStrictEqual(L.withAliasRows([tom], 'tom').map((r) => r.alias || r.name), ['Tom Baker', 'Tom', 'Tommy'], 'the full name and each alias typed can be picked');
assert.deepStrictEqual(L.withAliasRows([tom], 'bak').map((r) => r.alias || r.name), ['Tom Baker'], 'an alias not typed gets no row');
assert.deepStrictEqual(L.withAliasRows([tom], '').map((r) => r.alias || r.name), ['Tom Baker'], 'nothing typed: no alias rows');
assert.strictEqual(L.withAliasRows([tom], 'tommy')[1].name, 'Tom Baker', 'the alias row is the same note');
assert.strictEqual(L.aliasHint('Tom Baker', ['Tom'], L.withAliasRows([tom], 'tom')[0].rowed), '', 'an alias with its own row is not repeated as a hint');
// "@St. Elm" (owner, 2026-12-24): a capitalized name keeps the menu open to add it; "@noon today" does not.
assert.deepStrictEqual(['St. Elm', 'Blue Fern Cafe', 'St. Elm ', 'noon today', 'St. elm', 'A B C D E'].map(L.nameLike), [true, true, false, false, false, false]);
// Review: digits are not names ("8 AM", "Feb 1 2"), joining words are ("Casa de Campo", also while typing "Casa de"),
// and two spaces in a row close it, so no "St.  Elm" note twice.
assert.deepStrictEqual(['8 AM', '10 30', 'Feb 1 2', 'Casa de Campo', 'Casa de', 'de Campo', 'St.  Elm', 'Tom Monday'].map(L.nameLike), [false, false, false, true, true, false, false, false]);
// Review 2: a date word first or a sentence's end is text, not a new name.
assert.deepStrictEqual(['Friday Tom', 'Tomorrow Call', 'Dec 30', 'Mara Lopez.', 'Mara Lopez,', 'Sapo Cafe'].map(L.nameLike), [false, false, false, false, false, true]);
// Review 3: a date word anywhere, the menu's other date spellings, and a sentence break inside are text too.
assert.deepStrictEqual(['Mara Friday', 'Noon Today', 'Tues Lunch', 'Sept Review', 'Next Friday Lunch', 'Home. Call Mara', 'Dr. Elm', 'J. Elm Park', 'Mara, Tom'].map(L.nameLike), [false, false, false, false, false, false, true, true, false]);
// Review: alias rows only take places left under the limit, so no matching note drops out.
const toms = 'ABCDEFGHIJKLMNOPQRST'.split('').map((c) => ({ name: `Tom ${c}`, aliases: ['Tommy', 'Tomas'] }));
const capped = L.withAliasRows(toms, 'tom', 29);
assert.strictEqual(capped.filter((r) => !r.alias).length, 20, 'all 20 people stay');
assert.strictEqual(capped.length, 29, 'alias rows fill only the 9 places left');
assert.deepStrictEqual(L.withAliasRows(toms, 'tom', 20)[19].rowed, [], 'review 2: a full menu gives no alias row');
assert.strictEqual(L.aliasHint('Tom T', ['Tommy', 'Tomas'], L.withAliasRows(toms, 'tom', 20)[19].rowed), 'also called Tommy, Tomas', 'so the note still tells its aliases');
// Review: an alias with | or brackets does not break the link or a table cell; an alias link is found by the note's name.
assert.strictEqual(L.wikiLink('Ann', 'Ann', 'A|B', true), '[[Ann\\|A B]]');
assert.strictEqual(L.wikiLink('Ann', 'Ann', 'Boss [x]'), '[[Ann|Boss x]]');
assert.ok(L.rowMatches({ text: '', note: '', fields: { 'decided by': '[[People/Tom Baker|Tom]]' } }, [{ field: 'Decided by', value: 'Tom Baker' }]), 'a filter by the note name finds an alias link');
assert.ok(L.rowMatches({ text: '', note: '', fields: { 'decided by': '[[People/Tom Baker|Tom]]' } }, [{ field: 'Decided by', value: 'Tom' }]), 'and by the words shown');
assert.ok(L.rowMatches({ text: '', note: '', fields: { 'decided by': '[[People/Tom Baker\\|Tom]]' } }, [{ field: 'Decided by', value: 'Tom Baker' }]), 'in a table cell too');
assert.strictEqual(L.aliasHint('Tom Baker', ['Tom'], L.withAliasRows([tom], 'bak')[0].rowed), 'also called Tom', 'an alias without a row still shows as a hint');
assert.strictEqual(L.aliasHint('Ann Lee', ['Annie', 'A', 'Boss', 'Fourth']), 'also called Annie, A, Boss', 'at most three');
assert.strictEqual(L.aliasHint('Ann', ['ann', ''], ''), '', 'no alias that is only the name again');
console.log('date shortcut self-check: OK');

// The table (bullet-table job): rows are bullets, columns are the type's fields. Sample rows as in the approved mockup.
const post = L.cleanTypes([{ name: 'Post', where: 'note', fields: [{ name: 'Status', kind: 'choice', options: ['Draft', 'Published'] }, { name: 'Publish', kind: 'date' }, { name: 'Impressions', kind: 'number' }] }])[0];
assert.strictEqual(post.fields[2].kind, 'number', 'criterion 7: Number is a saved kind');
// Criterion 8: numbers, Sum and Average.
assert.deepStrictEqual(['1240', '1,240', ' 860 ', '-3.5', '.5', '0', '', undefined, 'about 500', '1,24', '12 000', '$5', '1.2.3', '-', '1e3', 'NaN'].map(L.parseNumber), [1240, 1240, 860, -3.5, 0.5, 0, null, null, null, null, null, null, null, null, null, null]);
assert.deepStrictEqual(L.totals(['1240', '', '860', 'about 500']), { sum: '2,100', average: '1,050' }, 'the mockup: empty and "about 500" left out');
assert.deepStrictEqual(L.totals(['', 'about 500']), { sum: '0', average: '–' }, 'no numbers: never "Not a number"');
assert.deepStrictEqual(L.totals([]), { sum: '0', average: '–' });
assert.deepStrictEqual(L.totals(['0.1', '0.2', '0']), { sum: '0.3', average: '0.1' }, 'a 0 counts; no 0.30000000000000004');
assert.strictEqual(L.parseNumber(L.formatNumber(-1234567.25)), -1234567.25, 'what is shown reads back');
// Criterion 9: numbers sort by size, empty cells last both ways.
const nrows = ['860', '', '1,240', 'about 500', '-2'].map((v) => ({ text: v, note: 'n', fields: { impressions: v } }));
const byNum = (desc) => L.sortRows(nrows, { field: 'Impressions', desc }, (v) => L.parseNumber(v) ?? v).map((r) => r.text);
assert.deepStrictEqual(byNum(false), ['-2', '860', '1,240', 'about 500', '']);
assert.deepStrictEqual(byNum(true), ['1,240', '860', '-2', 'about 500', '']);
assert.deepStrictEqual(L.sortRows([{ text: 'b', note: 'z', fields: { note: '1' } }, { text: 'a', note: 'y', fields: { note: '2' } }], { field: 'Note', desc: false }).map((r) => r.text), ['b', 'a'], 'a field called Note wins over the note name');
// Criteria 2, 9, 10: the block's own lines.
const src = 'title: Content plan\ntype: Post\nsort: Publish';
const q1 = L.parseQuery(`${src}\nnote: this one`, [post]);
assert.deepStrictEqual([q1.title, q1.note, q1.sort], ['Content plan', true, { field: 'Publish', desc: false }]);
assert.deepStrictEqual([L.parseQuery('type: Post', [post]).title, L.parseQuery('type: Post', [post]).note], ['', false], 'criterion 13: an old block has no title');
assert.ok(L.parseQuery('type: Post\nnote: that one', [post]).error);
assert.strictEqual(L.setQueryLine(src, 'sort', 'Publish desc'), 'title: Content plan\ntype: Post\nsort: Publish desc');
assert.strictEqual(L.setQueryLine(src, 'sort', ''), 'title: Content plan\ntype: Post');
assert.strictEqual(L.setQueryLine('type: Post\n', 'title', 'Plan: 2027'), 'title: Plan: 2027\ntype: Post');
assert.strictEqual(L.parseQuery('title: Plan: 2027\ntype: Post', [post]).title, 'Plan: 2027');
assert.strictEqual(L.setQueryLine('Sort: A\ntype: Post\nsort: B', 'sort', 'C'), 'sort: C\ntype: Post', 'one line of each kind is left');
const apply = (s, c) => L.applyChange(s.split('\n'), c);
const two = `${L.tableBlock('', 'Post')}\nwords\n${L.tableBlock('', 'Post')}`;
assert.strictEqual(apply(two, L.blockChange(two.split('\n'), 'type: Post', 4, 6, 'type: Post\nnote: this one')), `${L.tableBlock('', 'Post')}\nwords\n\`\`\`lifeworld-bullets\ntype: Post\nnote: this one\n\`\`\``, 'the block at that line, of two alike');
assert.strictEqual(L.blockChange(two.split('\n'), 'type: Other', 0, 2, 'x'), null, 'changed meanwhile: nothing written');
// Criterion 6: a cell writes its own field line and nothing else.
const doc = '# Plan\n- Launch post #Post\n\t- Status:: Published\n\t\t- by Mara\n\t- Impressions::\n\t- a remark\n- Other #Post';
const put = (s, i, name, v) => apply(s, L.fieldChange(s.split('\n'), i, name, () => v));
assert.strictEqual(put(doc, 1, 'status', 'Draft'), doc.replace('Published', 'Draft'));
assert.strictEqual(put(doc, 1, 'Impressions', '1240'), doc.replace('Impressions::', 'Impressions:: 1240'));
assert.strictEqual(put(doc, 1, 'Status', ''), doc.replace('Published', ''));
assert.strictEqual(put(doc, 1, 'Clicks', '5'), doc.replace('\t- Impressions::', '\t- Impressions::\n\t- Clicks:: 5'), 'a new column: its line goes after the other fields');
assert.strictEqual(put('- A #Post\n\t- Status:: Draft\n\t\t- by Mara', 0, 'Clicks', '5'), '- A #Post\n\t- Status:: Draft\n\t\t- by Mara\n\t- Clicks:: 5', "not between a field and that field's own lines");
assert.strictEqual(put(doc, 6, 'Clicks', '5'), `${doc}\n\t- Clicks:: 5`);
// Release review: the bullet's text wrapped onto an indented line does not hide its fields or end up under a new one.
const wrapped = '- A long launch post #Post\n  that wraps here\n\t- Status:: Draft';
assert.deepStrictEqual(L.fieldsUnder(wrapped.split('\n'), 0).map((f) => [f.line, f.value]), [[2, 'Draft']]);
assert.strictEqual(put(wrapped, 0, 'Status', 'Live'), wrapped.replace('Draft', 'Live'), 'the field under the wrapped text is found');
assert.strictEqual(put(wrapped, 0, 'Clicks', '5'), `${wrapped}\n\t- Clicks:: 5`, 'a new field goes after the others');
assert.strictEqual(put('- A #Post\n  wraps here', 0, 'Clicks', '5'), '- A #Post\n  wraps here\n\t- Clicks:: 5', 'with no fields yet: after the wrapped text');
// A code block under the bullet is not its wrapped text: its lines are never fields and a new field never goes inside it.
const coded = '- A #Post\n  ```\n  - Status:: from code\n  ```\n\t- Status:: Draft';
assert.deepStrictEqual(L.fieldsUnder(coded.split('\n'), 0), [], 'the code block ends the bullet');
assert.strictEqual(L.textEnd(coded.split('\n'), 0), 0);
assert.strictEqual(put('- A #Post\n  ```\n  x\n  ```', 0, 'Clicks', '5'), '- A #Post\n\t- Clicks:: 5\n  ```\n  x\n  ```', 'a new field goes above the code block');
assert.strictEqual(L.textEnd(wrapped.split('\n'), 0), 1, 'the wrapped line is the bullet\'s own text');
assert.strictEqual(L.textEnd('- A #Post\n  $$\n  x = a\n  $$'.split('\n'), 0), 0, 'a math block is not wrapped text');
assert.strictEqual(L.textEnd('- A #Post\n  %%\n  note\n  %%'.split('\n'), 0), 0, 'nor a comment block');
assert.strictEqual(put('- A #Post\n  wraps\n  - a remark', 0, 'Clicks', '5'), '- A #Post\n  wraps\n  - Clicks:: 5\n  - a remark', 'indented like the line under the wrapped text');
const spaced = put('- A #Post\n  - a remark', 0, 'Clicks', '5');
assert.strictEqual(spaced, '- A #Post\n  - Clicks:: 5\n  - a remark', 'indented like the lines there');
assert.deepStrictEqual(L.bulletsIn(spaced, post)[0].fields, { clicks: '5' }, 'and read back');
const t2 = (s, w) => apply(s, L.titleChange(s.split('\n'), 0, w));
assert.deepStrictEqual([t2('- [ ] Old words #post', 'New'), t2('- #Post', 'New'), t2('- Old #Post', ''), t2('  1. Old #Post', 'See [[A]] #x')], ['- [ ] New #post', '- New #Post', '- #Post', '  1. See [[A]] #x #Post']);
// Criterion 5: a row at the note's end.
for (const [before, after, line] of [
  ['```x\n```', '```x\n```\n\n- #Post\n\t- Status:: \n\t- Publish:: \n\t- Impressions:: \n\n', 3],
  ['- A #Post\n\t- Status:: Draft\n\n', '- A #Post\n\t- Status:: Draft\n- #Post\n\t- Status:: \n\t- Publish:: \n\t- Impressions:: \n\n', 2],
]) {
  const r = L.rowChange(before.split('\n'), post, {});
  assert.strictEqual(apply(before, r.change), after);
  assert.strictEqual(r.line, line);
  assert.strictEqual(after.split('\n')[line], '- #Post');
}
assert.ok(L.rowChange(['x'], post, L.whereValues([{ field: 'Status', not: false, value: 'Draft' }, { field: 'Publish', not: true, value: 'empty' }], post.fields)).change.text.includes('Status:: Draft'), 'a new row passes the where line');
assert.strictEqual(L.rowChange(['- x'], { ...post, where: 'folder' }, {}).change.text, '\n- #Post\n\n', 'a type with its own notes: no field lines');
assert.strictEqual(L.rowChange(['- ```js', '  foo()', '  ```'], { ...post, where: 'folder' }, {}).change.from.line, 2, 'review r2: a closed code block on a bullet is not open; the row goes after it');
// 1.8.0 release review: a code block opened on a bullet closes at its own fence, so what follows is found again.
{
  const bulletFence = '- ```sh\n  npm i\n  ```\n';
  assert.strictEqual(L.bulletsIn(`${bulletFence}- a #Post`, post).length, 1, 'a row below a bullet code block is found');
  assert.strictEqual(L.bulletsIn(`${bulletFence}\`\`\`\n- demo #Post\n\`\`\``, post).length, 0, 'a sample in a later code block is not a row');
  const doc = `${bulletFence}${L.tableBlock('', 'Post')}`;
  assert.ok(L.blockChange(doc.split('\n'), 'type: Post', 3, 3, 'type: Post\nsort: Status'), 'a table below a bullet code block is found');
  assert.strictEqual(L.fenceAfter('```', '- ```'), '```', 'inside a block, a bulleted fence line is code, not a close');
  // A text cell ending in the table's own tag is a value, not a second row.
  assert.deepStrictEqual(L.bulletsIn('- a #Post\n\t- Status:: see #Post', post).map((x) => x.line), [0], 'a field value ending in the tag is no row');
  // Review r3: a row whose words hold "::" is still a row; inline code with triple backticks opens no block.
  assert.deepStrictEqual(L.bulletsIn('- Use std::vector here #Post', post).map((x) => x.line), [0], 'a row with :: in its words is a row');
  assert.strictEqual(L.fenceAfter('', '- ```npm i``` installs it'), '', 'inline triple backticks open no block');
  assert.strictEqual(L.bulletsIn('- ```npm i``` installs it\n- b #Post', post).length, 1, 'and the row below is found');
  // A field line is added with the indent of the lines already under the bullet, so both are its fields.
  const two = ['- Pick host', '  - Publish:: 2027-01-01'];
  assert.strictEqual(L.kidIndent(two, 0), '  ', 'the indent already under it');
  assert.strictEqual(L.kidIndent(['- Pick host'], 0), '\t', 'none under it: one tab more');
  const added = [two[0], ...L.fieldLinesFor(post, '', ['Publish'], {}, L.kidIndent(two, 0)), two[1]];
  assert.deepStrictEqual(L.fieldsUnder(added, 0).map((f) => f.name), ['Status', 'Impressions', 'Publish'], 'all three are its fields');
  // A column called "constructor" reads no width from Object itself.
  assert.ok(!L.own(L.parseWidths('Title 200', ['title', 'constructor']), 'constructor'), 'no width for constructor');
  assert.strictEqual(L.widthsText(['Title', 'constructor'], { title: 200 }), 'Title 200', 'constructor not written');
  // A renamed folder carries the types inside it along.
  assert.deepStrictEqual(['People', 'People/Old', 'Peoples', ''].map((f) => L.movedFolder(f, 'People', 'Contacts')), ['Contacts', 'Contacts/Old', 'Peoples', '']);
  // A new column may not take a field's name, a starting property's (type: place), or Bullet and Note.
  const place = { ...post, name: 'Place', props: { type: 'place' } };
  assert.ok(L.columnClash(place, 'Type'), 'Type marks a Place note');
  assert.ok(L.columnClash(place, 'status'), 'already a field');
  assert.ok(L.columnClash(place, 'Bullet') && L.columnClash(place, 'note'), 'built-in keys');
  assert.strictEqual(L.columnClash(place, 'Clicks'), '', 'a new name is fine');
}
// Review fixes. 8: a row is found again by its words and the lines under it; in doubt, nothing is written.
const blanks = '- #Post\n\t- Status:: \n- #Post\n\t- Status:: ';
const rowsOf = (s) => L.rowsIn(s, post);
const lineOf = (s, row) => { const x = L.findRow(rowsOf(s), row); return x && x.line; };
assert.deepStrictEqual(rowsOf(blanks).map((x) => lineOf(blanks, x)), [0, 2], 'two alike: each is itself');
assert.deepStrictEqual(rowsOf(blanks).map((x) => lineOf(`words\n${blanks}`, x)), [1, 3], 'moved down: still told apart');
assert.strictEqual(lineOf('- #Post\n\t- Status:: ', rowsOf(blanks)[0]), null, 'one of two is gone: no telling which');
assert.strictEqual(lineOf(blanks.replace('Status:: ', 'Status:: Draft'), rowsOf(blanks)[0]), null, 'the first changed meanwhile: not the second one instead');
const twins = '- A #Post\n\t- Status:: Draft\n- A #Post\n\t- Status:: Published';
assert.deepStrictEqual(rowsOf(twins).map((x) => lineOf('- A #Post\n\t- Status:: Published\n- A #Post\n\t- Status:: Draft', x)), [2, 0], 'swapped: told apart by their fields');
assert.strictEqual(lineOf('- B #Post', rowsOf('- A #Post')[0]), null);
assert.strictEqual(lineOf('```\n- A #Post\n```\n- A #Post', rowsOf('- A #Post')[0]), 3, 'not the same words in a code block');
// 1: Title, then another cell of the same row before the table is drawn again.
const drawn = rowsOf(blanks);
const step = (s, change) => { for (const { row, now } of L.followRows(drawn, s.split('\n'), change, post)) Object.assign(row, now); return apply(s, change); };
let live = step(blanks, L.titleChange(blanks.split('\n'), 0, 'First'));
live = step(live, L.fieldChange(live.split('\n'), lineOf(live, drawn[0]), 'Impressions', () => '5'));
assert.strictEqual(live, '- First #Post\n\t- Status:: \n\t- Impressions:: 5\n- #Post\n\t- Status:: ', 'the value lands on the row just named');
live = step(live, L.fieldChange(live.split('\n'), lineOf(live, drawn[1]), 'Status', () => 'Draft'));
assert.ok(live.endsWith('- #Post\n\t- Status:: Draft'), 'and the row under it, pushed down a line, is still itself');
// 3: a renamed type keeps its old name.
assert.deepStrictEqual([L.keepName({ ...post, name: 'Article' }, 'Post').aliases, L.keepName(post, 'post').aliases], [['Post'], []]);
assert.strictEqual(L.parseQuery('type: Post', [L.keepName({ ...post, name: 'Article' }, 'Post')]).type.name, 'Article');
// 5: a field whose name ends in a direction word.
const metaType = { ...post, fields: [{ name: 'Meta desc', kind: 'text' }, { name: 'Meta', kind: 'text' }] };
const sorted = (v) => L.parseQuery(`type: Post\nsort: ${v}`, [metaType]).sort;
assert.deepStrictEqual([sorted('Meta desc'), sorted('Meta desc desc'), sorted('Meta descending'), sorted('Meta')], [{ field: 'Meta desc', desc: false }, { field: 'Meta desc', desc: true }, { field: 'Meta', desc: true }, { field: 'Meta', desc: false }]);
for (const field of ['Meta', 'Meta desc']) for (const desc of [false, true]) assert.deepStrictEqual(sorted(L.sortText({ field, desc }, ['Meta desc', 'Meta'])), { field, desc }, 'what a header click writes reads back the same');
assert.strictEqual(L.sortText(null, []), '');
// 6: a link field starts with a link, and still passes its where line.
const acme = [{ field: 'Company', not: false, value: 'Acme' }];
assert.deepStrictEqual(L.whereValues(acme, person.fields), { company: '[[Acme]]' });
assert.ok(L.rowMatches({ text: '', note: '', fields: L.whereValues(acme, person.fields) }, acme));
assert.deepStrictEqual(L.whereValues([{ field: 'Company', not: false, value: '[[Acme]]' }], person.fields), { company: '[[Acme]]' });
// 9: a table in a callout or a list keeps its "> " or indent.
const quoted = '> [!note] Plan\n> ```lifeworld-bullets\n> type: Post\n>\n> ```\n> after';
assert.strictEqual(apply(quoted, L.blockChange(quoted.split('\n'), 'type: Post\n', -1, -1, 'type: Post\nsort: Status')), '> [!note] Plan\n> ```lifeworld-bullets\n> type: Post\n> sort: Status\n> ```\n> after');
const listed = '- item\n  ```lifeworld-bullets\n  type: Post\n  ```';
assert.strictEqual(apply(listed, L.blockChange(listed.split('\n'), 'type: Post', 1, 3, 'title: X\ntype: Post')), '- item\n  ```lifeworld-bullets\n  title: X\n  type: Post\n  ```');
assert.strictEqual(L.blockChange(two.split('\n'), 'type: Post', -1, -1, 'x'), null, 'two alike and no telling which: nothing written');
// Column widths: read from the block, and written back in table order (dragged edges).
assert.deepStrictEqual(L.parseQuery('type: Post\nwidths: Title 240, Publish 20, Bad, Impressions 5000', [post]).widths, { title: 240, publish: L.MIN_WIDTH, impressions: 1200 }, 'too narrow or too wide is held in; a bad entry is skipped');
assert.deepStrictEqual(L.parseQuery('type: Post', [post]).widths, {}, 'no widths line: every column its usual width');
assert.deepStrictEqual(L.parseWidths('Cost, USD 120, Nope 90, Title 200', ['title', 'cost, usd']), { 'cost, usd': 120, title: 200 }, 'a name with a comma keeps its width; an unknown column is skipped');
assert.strictEqual(L.widthsText(['Title', 'Status', 'Publish'], { publish: 120, title: 200, status: 0 }), 'Title 200, Publish 120', 'table order; a column given back its usual width is left out');
assert.deepStrictEqual(L.parseWidths(L.widthsText(['Title', L.colKey('Title')], { title: 200, 'title (field)': 90 }), ['title', L.colKey('title')]), { title: 200, 'title (field)': 90 }, 'a field called Title keeps its own width apart from the Title column');
{ const ts = L.cleanTypes([{ name: 'ContentPlan', color: 'blue', aliases: [], fields: [], where: 'note' }, { name: 'Meeting', color: 'cyan', aliases: ['call'], fields: [], where: 'note' }]);
  assert.strictEqual(L.tableTypeName('Content plan', ts), 'ContentPlan2', 'a table title makes a new type, never one already there');
  assert.strictEqual(L.tableTypeName('Reading list 2027', ts), 'ReadingList2027', 'words join into one name');
  assert.strictEqual(L.tableTypeName('call', ts), 'Call2', 'another type\'s other name is taken too');
  assert.strictEqual(L.tableTypeName('', ts), 'Table', 'no title: Table');
  assert.strictEqual(L.tableTypeName('task', ts), 'Task2', 'not the built-in task');
  assert.strictEqual(L.tableTypeName('2027', ts), 'Table', 'a number alone is no name');
  assert.strictEqual(L.tableTypeName('Work', ts, ['#work', '#home']), 'Work2', 'a tag bullets already use is taken'); }
{ const row = { text: 'Kickoff', note: 'Kickoff', fields: { people: '[[Ann Lee|Ann]], [[Bob]]' } };
  assert.ok(L.rowMatches(row, [{ field: 'People', value: 'Ann', not: false }]), 'a field with several links matches any one of them (alias)');
  assert.ok(L.rowMatches(row, [{ field: 'People', value: 'Ann Lee', not: false }]), 'any one of them (note name)');
  assert.ok(L.rowMatches(row, [{ field: 'People', value: 'Bob', not: false }]), 'the second link');
  assert.ok(!L.rowMatches(row, [{ field: 'People', value: 'Ann', not: true }]), '"is not Ann" leaves it out');
  assert.ok(!L.rowMatches(row, [{ field: 'People', value: 'Cy', not: false }]), 'another name does not match'); }
{ const row = { text: 'Call [[Ann]] about [[Rent]]', note: 'X', fields: {} };
  assert.ok(!L.rowMatches(row, [{ field: 'bullet', value: 'Ann', not: false }]), 'words with links in them are not one of the links'); }
assert.strictEqual(L.setQueryLine('type: Post\nwidths: Title 200', 'widths', ''), 'type: Post', 'every width given back: the line goes');
// Delete table: the block goes, fences and all; the bullets and the rest of the note stay.
const del = (s, src = 'type: Post', f = -1, t = -1) => apply(s, L.blockChange(s.split('\n'), src, f, t, null));
assert.strictEqual(del('Ideas\n```lifeworld-bullets\ntype: Post\n```\n\n- Launch #Post\n'), 'Ideas\n\n- Launch #Post\n', 'just under a line of words');
assert.strictEqual(del('Ideas\n\n```lifeworld-bullets\ntype: Post\n```\n\n- Launch #Post'), 'Ideas\n\n- Launch #Post', 'no double blank line left');
assert.strictEqual(del('Ideas\n\n```lifeworld-bullets\ntype: Post\n```'), 'Ideas\n', 'at the end of the note');
assert.strictEqual(del('```lifeworld-bullets\ntype: Post\n```'), '', 'the whole note');
assert.strictEqual(del(quoted, 'type: Post\n'), '> [!note] Plan\n> after', 'in a callout');
assert.strictEqual(del(two, 'type: Post', 4, 6), `${L.tableBlock('', 'Post')}\nwords`, 'the one asked for, of two alike');
assert.strictEqual(L.blockChange(two.split('\n'), 'type: Post', -1, -1, null), null, 'two alike and no telling which: nothing deleted');
// 10: a code block left open at the end does not swallow the new row.
const leftOpen = 'words\n```js\nlet a;';
const above = L.rowChange(leftOpen.split('\n'), post, {});
assert.strictEqual(apply(leftOpen, above.change), 'words\n\n- #Post\n\t- Status:: \n\t- Publish:: \n\t- Impressions:: \n\n```js\nlet a;');
assert.deepStrictEqual(rowsOf(apply(leftOpen, above.change)).map((x) => x.line), [above.line]);
const onlyOpen = L.rowChange(['```js', 'x'], post, {});
assert.deepStrictEqual(rowsOf(apply('```js\nx', onlyOpen.change)).map((x) => x.line), [onlyOpen.line]);
// 11: where on a Number field compares numbers.
const num = (cellValue, value, not = false) => L.rowMatches({ text: '', note: '', fields: { impressions: cellValue } }, [{ field: 'Impressions', not, value }], post.fields);
assert.deepStrictEqual([num('1240', '1,240'), num('1,240.0', '1240'), num('', '0'), num('about 500', '500'), num('5', '6', true), num('', 'empty'), num('about 500', 'about 500')], [true, true, false, false, true, true, true]);
// Delete row: the bullet and every line under it go; in the middle, at the end, and as the only lines.
const delRow = (s, i) => apply(s, L.rowDelete(s.split('\n'), i));
assert.strictEqual(delRow('a\n- Cart #Gear\n\t- Price:: 4\n\t\t- note\n- Kayak #Gear\nend', 1), 'a\n- Kayak #Gear\nend');
assert.strictEqual(delRow('a\n- Cart #Gear\n\t- Price:: 4', 1), 'a');
assert.strictEqual(delRow('- Cart #Gear\n\t- Price:: 4', 0), '');
assert.strictEqual(delRow('- Cart #Gear\n\n- Kayak #Gear', 0), '\n- Kayak #Gear');
// Past a blank line inside it (a code block under the bullet), never into the next row.
assert.strictEqual(delRow('- Cart #Gear\n\t```\n\ta\n\n\tb\n\t```\n\n- Kayak #Gear', 0), '\n- Kayak #Gear');
assert.strictEqual(delRow('- Cart #Gear\n\t- note\n\n\t- more\n- Kayak #Gear', 0), '- Kayak #Gear');
// A deleted row, and a row nested in it, follow onto no other bullet; the rows around it still follow.
for (const [s, i] of [['- A #Post\n\t- B #Post\n- C #Post\n- D #Post', 0], ['- X #Post\n- A #Post\n\t- B #Post', 1]]) {
  const moved = L.followRows(rowsOf(s), s.split('\n'), L.rowDelete(s.split('\n'), i), post).map(({ row, now }) => `${L.plain(row.text)}>${now.line}`);
  assert.deepStrictEqual(moved, i ? ['X>0'] : ['C>0', 'D>1'], s);
}
console.log('bullet table self-check: OK');
