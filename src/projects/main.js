/* Projects: Projects overview, project pages, the Inbox and the task card,
 * plus its own built-in task engine.
 *
 * Third-party code: the task engine's write plans and recurrence logic are
 * ported from TaskNotes (https://github.com/callumalpass/tasknotes) and
 * @tasknotes/model, Copyright 2025 Callum Alpass, MIT License. Full notice:
 * THIRD_PARTY_NOTICES.md.
 *
 * Built 2026-10-04 from an approved mockup.
 * Hand-written CommonJS; esbuild bundles it into the repo-root main.js (npm run build).
 * Will later merge with Today and Planner into the one public
 * "Lifeworld" plugin; the engine below is written to be lifted as is.
 *
 * Data (never a parallel model, GL-013 rule 1; fields: GL-002 ruling
 * "Built-in task engine and Projects", 2026-10-04):
 *  - Task notes in the tasks folder (and the finished tasks folder for the
 *    Done lists; both in Settings › Your vault), read and written EXACTLY as TaskNotes 4.12.5 writes them: same
 *    fields, values, key order and timestamp format. The write plans below
 *    are ports of TaskNotes' own code (TaskService.updateProperty,
 *    taskRecurringPlanning.buildRecurringTaskCompletePlan, TaskCreationService,
 *    AutoArchiveService), checked byte for byte against TaskNotes in a test
 *    Obsidian. Field names, statuses and folders come from TaskNotes'
 *    settings (a copy is kept so the engine still works once TaskNotes goes).
 *  - Task names (1.2.4 / Planner 1.0.3 / Projects 0.1.2, 2026-10-05): a task
 *    shows its stored `title` when it has one, else its file name
 *    (taskTitleOf, shared). Text only, never HTML.
 *  - 0.1.3 (2026-10-05): "Start or due?" key removed from project pages; the
 *    task card keeps the page's scroll when it redraws; the Blocked by /
 *    Blocks picker lists every open task (this project, then Other
 *    projects) in a list that scrolls.
 *  - Project notes (LifeWorld 0.1.4, 2026-10-17, mockup Option B): the project
 *    page's "Add a task" label is a Task / Note menu; a note is a dated ###
 *    entry added at the end of the project note's "## Notes" section
 *    (vault.process, add-only), and a Notes timeline sits under Progress.
 *  - 0.1.4 (2026-10-05, task times: mockup v3 + review, approved):
 *    Starts and Due take an optional clock time, written as TaskNotes writes
 *    it ('YYYY-MM-DDTHH:MM', wall-clock time, no zone). A date-and-time
 *    picker (hour and minutes wheels, AM/PM buttons, keyboard), typing boxes
 *    that read plain words with a live preview, quick add puts a typed time
 *    on Due. A due time sets planned_half (before 1 PM is Morning) and the
 *    When row then reads it out. A repeating task's time is its start time
 *    (DTSTART + scheduled). Moves keep the time within its half; into the
 *    other half it comes off, with Undo. Reminders: 0.2.0 below.
 *  - 0.1.5 (2026-10-05): public projectPathFor(ref) and
 *    openProjectPage(ref, { newTab }) so Today and Planner open a
 *    project's page from a project chip or task label (matched by name, as
 *    the page collects its tasks). openProjects/openProject take { newTab }.
 *  - 0.1.8 (2026-10-05): the quick add parser and its "Adds:" line are one
 *    SHARED quick add block (quickAddChips, quickAddPlan), copied verbatim
 *    into Planner 1.0.6 and the menu bar capture add-on 1.0.6 so all three read
 *    and save the same words the same way. No change in what Projects does.
 *  - 0.2.0 (2026-10-05, reminder setup mockup approved): a Reminder
 *    row in the date-and-time picker (None, At the time, 5/15/30 min, 1 hour,
 *    1 day, Other), a bell button next to Due on the task card ("4:15 PM ·
 *    15 min before", a dashed "No reminder", or "add a time to set a
 *    reminder"), and "At the time" for a new task with a time. Stored in
 *    TaskNotes' own `reminders` field and format (GL-002 "Task reminders").
 *    Apple Reminders rings (a separate sync); no
 *    plugin fires its own notification.
 *  - 0.3.0 (2026-10-06, Someday mockup approved; GL-002 task status
 *    `someday`): a "Someday" line in the Schedule box (a task with a due
 *    date asks first: the due date comes off too). Someday tasks leave the
 *    Inbox, Overdue and the project page's open list; a "Show someday tasks"
 *    tick box brings them back on the page. Giving one a day (Schedule, the
 *    When / Due / Starts boxes) makes it open again. A repeating task only
 *    changes status, so its repeat is untouched.
 *  - 0.6.0 (2026-10-08, "restore the circle"): links to a
 *    task note show TaskNotes' old inline task look again (status circle that
 *    ticks, priority dot, title, dates). See "Task links" below.
 *  - Start date = TaskNotes' `scheduled` (one-off tasks) or the rule's
 *    DTSTART (repeating tasks). Steps = top-level Markdown checkboxes in the
 *    note body. No new fields.
 *  - Project notes (type: project) in the projects folder (Settings › Your vault):
 *    sphere, status, goal, client, end_date, parent_area.
 *  - Areas (LifeWorld 0.1.5, 2026-10-18, mockup approved, GL-002 "Areas"): `type: area` notes in
 *    the same folder, ongoing, no status. A project sits in one through `parent_area`; a task's
 *    project link may point at an area (a loose task). Readers keyed on `type: project` leave areas out.
 *
 * Writes go through app.fileManager.processFrontMatter; only step
 * checkboxes (body lines) use vault.process, one checked line at a time.
 * Placing a task on a day uses applyPlacement, as Today and Planner do (the
 * SHARED block is a verbatim copy; tests/test-projects.js fails
 * if it ever differs).
 *
 * Where your tasks live (Settings, launch sections 5 and 5b, mockup v6): LifeWorld tasks (default,
 * the built-in engine), TaskNotes, checkbox lines in any note, ClickUp, Todoist, or Things 3 on a
 * Mac. One at a time (decision B). The last four are sources in src/core/sources.js (this.ext);
 * Today and the Planner read and write through it. Projects pages show checkbox tasks; with ClickUp,
 * Todoist or Things they keep LifeWorld's own task notes (not at launch, decided 2026-10-19).
 */
'use strict';

import { makeSource, isExtPath, thingsOffered, keyOf, setKey, cleanTag, errField } from '../core/sources'; // where tasks live (launch sections 5, 5b)
import { Plugin, ItemView, MarkdownView, TFile, TFolder, Notice, setIcon, PluginSettingTab, Setting, Platform, SuggestModal, Modal, Component, getFrontMatterInfo, Keymap, MarkdownRenderer, Menu, parseYaml, stringifyYaml, editorInfoField, editorLivePreviewField } from 'obsidian';

/* ========================================================================== *
 * Constants
 * ========================================================================== */

const VIEW_TYPE = 'a4-projects';
const PLANNER_COMMAND = 'a4-planner:open'; // the old daily planner fallback was dropped 2026-10-05
const TODAY_COMMAND = 'a4-today:open';
const UNDO_MS = 5000;
const NARROW_WIDTH = 760;
const DONE_PREVIEW = 30;
const CLOSED_STATUSES = ['done', 'failed', 'dropped'];
const PROJECT_STATUSES = ['active', 'paused', 'waiting', 'blocked', 'backlog', 'done', 'failed', 'dropped', 'idea', 'cold-storage'];
// Shelved: not open and not closed; they live on the board's Ideas and Cold Storage tabs.
const SHELVED_STATUSES = ['idea', 'cold-storage'];
/** @type {Record<string, number>} */
const OPEN_ORDER = { active: 0, paused: 1, waiting: 2, blocked: 3, backlog: 4 };
// The projects board's columns, in order (spec 5). Moves only go to these.
const BOARD_COLUMNS = ['backlog', 'active', 'waiting', 'paused', 'blocked', 'done'];
/** @type {Record<string, string>} */
const COLUMN_LABEL = { backlog: 'Backlog', active: 'Active', waiting: 'Waiting', paused: 'Paused', blocked: 'Blocked', done: 'Done' };
/** @type {Record<string, string>} */
const COLUMN_SUB = { backlog: 'Ready to start', active: 'Actively moving', waiting: 'Needs a response', paused: 'Active, but not for now', blocked: 'Waiting on something', done: 'Finished work' };
// Page title per board tab (mockup).
/** @type {Record<string, string>} */
const BOARD_TITLE = { projects: 'What needs attention', ideas: 'Ideas worth keeping', cold: 'Projects paused for later', activity: 'What changed', ai: 'Where the AI time goes' };
// The "Needs my OK" column (mockup approved 2026-10-15) reads the progress reports in the
// vault's work folders. It shows only with a name set in Settings and that folder present.
const WIP_FOLDER = '03 WiP';
// Owner-only by design: the AI use tab reads a nightly count file the owner's own scripts write. No file, no tab.
const AI_USE_FILE = 'Scripts/data/ai-use-by-project.json';
/** @type {Record<string, string>} */
const AI_UNTIED_LABEL = { main_sessions: 'main conversations and scheduled runs', no_folder: 'team jobs that name no work folder',
  folder_without_project: 'work folders with no project yet', several_projects: 'team jobs spanning several projects' };
// "By goal" (mockup approved 2026-10-15): groups follow their liveliest project.
/** @type {Record<string, number>} */
const GOAL_RANK = { active: 0, waiting: 1, blocked: 2, backlog: 3, paused: 4, done: 5 };
/** @type {Record<string, string>} */
const GOAL_STATUS_LABEL = { achieved: 'achieved', 'not-achieved': 'not achieved', 'on-hold': 'on hold' };
// The tasks board (spec 14): the task statuses the vault already has, plus the planner's Someday. No new status.
const TASK_COLUMNS = ['open', 'in-progress', 'blocked', 'someday', 'done', 'closed'];
/** @type {Record<string, string>} */
const TASK_COLUMN_LABEL = { open: 'Open', 'in-progress': 'In progress', blocked: 'Blocked', someday: 'Someday', done: 'Done', closed: 'Canceled' }; // `closed` is shown as Canceled
/** @type {Record<string, string>} */
const TASK_COLUMN_SUB = { open: 'Ready to do', 'in-progress': 'Being worked on', blocked: 'Stuck on something', someday: 'No day, kept for later', done: 'Finished', closed: 'Finished without doing it' };
/** @type {Record<string, string>} */
const TASK_BOARD_TITLE = { projects: 'What needs doing', activity: 'What changed' };

/* Activity (spec 17): the board's history, in plugin data only, never in a
 * note. settings.activity = [{ at: ms, text: 'You moved X to Waiting.' }],
 * newest first, at most ACTIVITY_CAP; the Activity tab reads it as is. */
const ACTIVITY_CAP = 200;
/** @typedef {{ at: number, text: string }} ActivityEntry */
/** @param {unknown} list @param {string} text @param {number} at @returns {ActivityEntry[]} */
function addActivity(list, text, at) { return [{ at, text }, ...(Array.isArray(list) ? /** @type {ActivityEntry[]} */ (list) : [])].slice(0, ACTIVITY_CAP); }

/* ========================================================================== *
 * SHARED with a4-today and a4-planner (verbatim copies; do not edit here
 * without editing both the same way; the tests compare them character for
 * character)
 * ========================================================================== */

// The shared core (src/core/): one copy of the dates, list, reminder, quick add and task helpers.
import { pad2, dayOf, isDayStr, toDayStr, addDays, daysBetween, weekdayOf, partsOf, parseRRule, occursOn, MONTHS_SHORT, WEEKDAYS_SHORT, halfOfTime, timeText } from '../core/dates';
import { asList } from '../core/lists';
import { confirmAction } from '../core/confirm';
import { REMINDER_CHOICES, ringField, offsetMinutes, offsetIso, reminderOf, reminderShort, reminderWords } from '../core/reminders';
import { parseDayWord, repeatRule, understand, parseClock, whenValue, firstOccurrence, repeatWords, shortDay, halfWord, quickAddChips, quickAddPlan } from '../core/quickadd';
import { DEFAULT_COMPLETED_STATUSES, wikilinkTarget, wikilinkLabel, taskTitleOf, timeOf, ruleTimeOf, onDay, movedDate, untimedSlot, taskFromFrontmatter, isTaskDone, isOverdue, lastMissedDay, isLate, taskOnDay, isSomeday, applySomeday, sortByOrder, orderForInsert, applyMove, applyPlacement, applyUnschedule, blockerLinks, blockerHolds, openBlockersOf } from '../core/tasks';
import { partOf, ADDON } from '../core/parts'; // the other parts, and what an add-on handed LifeWorld (phase 2)
import { vaultFolders, planning, inTaskFolders, readable, writable, toNote, isRenamed } from '../core/vault'; // Settings › Your vault (phase 2 section 4)
import { drawRows, blockRow } from '../core/settings';

/* ========================================================================== *
 * TaskNotes-compatible engine: configuration
 * Everything TaskNotes reads from its settings, with the owner's values (checked
 * in .obsidian/plugins/tasknotes/data.json on 2026-10-04) as the fallback.
 * ========================================================================== */

/** @type {Record<string, string>} */
const DEFAULT_FIELDS = {
  title: 'title', status: 'status', priority: 'priority', due: 'due', scheduled: 'scheduled', contexts: 'contexts', projects: 'projects',
  timeEstimate: 'timeEstimate', completedDate: 'completedDate', dateCreated: 'dateCreated', dateModified: 'dateModified',
  recurrence: 'recurrence', recurrenceAnchor: 'recurrence_anchor', archiveTag: 'archived', completeInstances: 'complete_instances',
  skippedInstances: 'skipped_instances', googleCalendarExceptionOriginalScheduled: 'googleCalendarExceptionOriginalScheduled',
  googleCalendarMovedOriginalDates: 'googleCalendarMovedOriginalDates',
  blockedBy: 'blockedBy', // the shared readers (taskFromFrontmatter) read this name as is
  reminders: 'reminders', // likewise (reminderOf)
};
const DEFAULT_STATUS_LIST = [
  { value: 'none', label: 'None', isCompleted: false, autoArchive: false, autoArchiveDelay: 5 },
  { value: 'open', label: 'Open', isCompleted: false, autoArchive: false, autoArchiveDelay: 5 },
  { value: 'in-progress', label: 'In progress', isCompleted: false, autoArchive: false, autoArchiveDelay: 5 },
  { value: 'blocked', label: 'Blocked', isCompleted: false, autoArchive: false, autoArchiveDelay: 5 },
  { value: 'done', label: 'Done', isCompleted: true, autoArchive: true, autoArchiveDelay: 5 },
  { value: 'closed', label: 'Closed', isCompleted: true, autoArchive: false, autoArchiveDelay: 5 },
];
const DEFAULT_PRIORITY_LIST = [
  { value: 'none', label: 'None', weight: 0 }, { value: 'low', label: 'Low', weight: 1 },
  { value: 'normal', label: 'Normal', weight: 2 }, { value: 'high', label: 'High', weight: 3 },
];

// The fields Settings › Your vault › Property names covers (core/vault.js PROPS).
const TRANSLATED_FIELDS = ['title', 'status', 'priority', 'due', 'scheduled', 'projects', 'reminders', 'recurrence', 'completedDate', 'dateCreated', 'dateModified', 'completeInstances', 'skippedInstances', 'blockedBy'];
// TaskNotes settings (live object or saved copy) -> the engine's config.
/** @param {unknown} tn @returns {EngineCfg} */
function engineConfig(tn) {
  const s = /** @type {Fm} */ (tn && typeof tn === 'object' ? tn : {});
  const fm = /** @type {Fm} */ (s.fieldMapping && typeof s.fieldMapping === 'object' ? s.fieldMapping : {});
  /** @type {Record<string, string>} */
  const F = {};
  for (const k of Object.keys(DEFAULT_FIELDS)) { const v = fm[k]; F[k] = typeof v === 'string' && v.trim() ? v : DEFAULT_FIELDS[k]; }
  // Property names changed in Settings › Your vault: the engine reads and writes task notes through
  // LifeWorld's own names (core/vault.js puts them back under the note's names), so those win.
  if (isRenamed()) for (const k of TRANSLATED_FIELDS) F[k] = DEFAULT_FIELDS[k];
  const statuses = Array.isArray(s.customStatuses) && s.customStatuses.length
    ? /** @type {Fm[]} */ (s.customStatuses).filter((x) => x && x.value != null).map((x) => ({ value: String(x.value), label: String(x.label || x.value), isCompleted: !!x.isCompleted, autoArchive: !!x.autoArchive, autoArchiveDelay: Number(x.autoArchiveDelay) || 0, order: Number(x.order) || 0 }))
    : DEFAULT_STATUS_LIST.map((x) => ({ ...x }));
  const priorities = Array.isArray(s.customPriorities) && s.customPriorities.length
    ? /** @type {Fm[]} */ (s.customPriorities).filter((x) => x && x.value != null).map((x) => ({ value: String(x.value), label: String(x.label || x.value), weight: Number(x.weight) || 0 }))
    : DEFAULT_PRIORITY_LIST.map((x) => ({ ...x }));
  const defaults = /** @type {Fm} */ (s.taskCreationDefaults && typeof s.taskCreationDefaults === 'object' ? s.taskCreationDefaults : {});
  return {
    F, statuses, priorities,
    // Settings › Your vault, the folders every part reads (TaskNotes' own folder settings are not used).
    tasksFolder: vaultFolders.tasks,
    archiveFolder: vaultFolders.archive,
    moveArchivedTasks: s.moveArchivedTasks !== false,
    taskTag: typeof s.taskTag === 'string' && s.taskTag ? s.taskTag : 'task',
    defaultStatus: typeof s.defaultTaskStatus === 'string' && s.defaultTaskStatus ? s.defaultTaskStatus : 'open',
    defaultPriority: typeof s.defaultTaskPriority === 'string' && s.defaultTaskPriority ? s.defaultTaskPriority : 'normal',
    storeTitleInFilename: s.storeTitleInFilename !== false,
    maintainDueOffset: s.maintainDueDateOffsetInRecurring === true,
    defaultTags: typeof defaults.defaultTags === 'string' ? defaults.defaultTags : '',
    defaultProjects: typeof defaults.defaultProjects === 'string' ? defaults.defaultProjects : '',
    defaultContexts: typeof defaults.defaultContexts === 'string' ? defaults.defaultContexts : '',
  };
}
// The parts of TaskNotes' settings worth keeping a copy of (no secrets).
/** @param {Fm | null | undefined} s */
function snapshotTaskNotes(s) {
  if (!s || typeof s !== 'object') return null;
  /** @type {Fm} */
  const out = {};
  for (const k of ['fieldMapping', 'customStatuses', 'customPriorities', 'tasksFolder', 'archiveFolder', 'moveArchivedTasks', 'taskTag', 'defaultTaskStatus',
    'defaultTaskPriority', 'storeTitleInFilename', 'maintainDueDateOffsetInRecurring', 'taskIdentificationMethod', 'taskFilenameFormat']) if (s[k] !== undefined) out[k] = /** @type {unknown} */ (JSON.parse(JSON.stringify(s[k])));
  const tcd = /** @type {Fm | undefined} */ (s.taskCreationDefaults);
  if (tcd) out.taskCreationDefaults = { defaultTags: tcd.defaultTags || '', defaultProjects: tcd.defaultProjects || '', defaultContexts: tcd.defaultContexts || '' };
  return out;
}
/** @param {EngineCfg} cfg @param {unknown} status */
function isCompletedIn(cfg, status) { const s = cfg.statuses.find((x) => x.value === String(status)); return !!(s && s.isCompleted); }
/** @param {EngineCfg} cfg */
function completedStatusesOf(cfg) { const l = cfg.statuses.filter((x) => x.isCompleted).map((x) => x.value); return l.length ? l : DEFAULT_COMPLETED_STATUSES; }
/** @param {EngineCfg} cfg */
function firstCompletedStatus(cfg) { return completedStatusesOf(cfg)[0] || 'done'; }
/** @param {EngineCfg} cfg @param {unknown} status */
function statusConfigOf(cfg, status) { return cfg.statuses.find((x) => x.value === String(status)) || null; }

/* ========================================================================== *
 * TaskNotes-compatible engine: dates (dateUtils.ts / @tasknotes/model date)
 * ========================================================================== */

// getCurrentTimestamp(): local wall time with milliseconds and the offset.
/** @param {Date} now */
function tnTimestamp(now) {
  const off = -now.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  /** @param {number} n */
  const p = (n) => String(Math.abs(n)).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}.${String(now.getMilliseconds()).padStart(3, '0')}${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}
// getDatePart(): the calendar-day part of a stored date or date-time.
/** @param {unknown} v */
function tnDatePart(v) {
  if (v == null || v === '') return '';
  const t = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const i = t.indexOf('T');
  if (i > -1) return t.slice(0, i);
  const sp = t.indexOf(' ');
  if (sp > -1 && /^\d{4}-\d{2}-\d{2}$/.test(t.slice(0, sp))) return t.slice(0, sp);
  return toDayStr(t) || '';
}
/** @param {unknown} v @returns {string[]} */
function strList(v) { return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }
/** @param {unknown} v */
function nonEmpty(v) { return v == null || v === '' ? undefined : (typeof v === 'string' ? v : (v instanceof Date ? dayOf(v) : String(v))); }

/* ========================================================================== *
 * TaskNotes-compatible engine: recurrence (ports of @tasknotes/model
 * recurrence.js and taskRecurringPlanning.ts; the rule itself is read by the
 * shared parseRRule/occursOn, cross-checked against the rrule package)
 * Days are 'YYYY-MM-DD' strings standing for TaskNotes' UTC-midnight dates.
 * Ported from TaskNotes / @tasknotes/model, Copyright 2025 Callum Alpass,
 * MIT License; see THIRD_PARTY_NOTICES.md.
 * ========================================================================== */

// The recurring-relevant part of a task note, as TaskNotes' TaskInfo holds it.
/** @param {Fm | null | undefined} fm @param {Record<string, string>} F @returns {TnTask} */
function tnTaskOf(fm, F) {
  const f = fm || {};
  const rec = f[F.recurrence];
  return {
    recurrence: typeof rec === 'string' && rec.trim() ? rec : undefined,
    recurrence_anchor: f[F.recurrenceAnchor] === 'completion' ? 'completion' : (f[F.recurrenceAnchor] ? String(f[F.recurrenceAnchor]) : undefined),
    scheduled: nonEmpty(f[F.scheduled]),
    due: nonEmpty(f[F.due]),
    dateCreated: nonEmpty(f[F.dateCreated]),
    complete_instances: strList(f[F.completeInstances]),
    skipped_instances: strList(f[F.skippedInstances]),
    googleCalendarExceptionOriginalScheduled: nonEmpty(f[F.googleCalendarExceptionOriginalScheduled]),
  };
}
// createRRule(): DTSTART from the rule, else scheduled, else dateCreated.
/** @param {TnTask} task */
function ruleOfTask(task) {
  if (!task.recurrence) return null;
  const fallback = task.scheduled ? tnDatePart(task.scheduled) : (task.dateCreated ? tnDatePart(task.dateCreated) : null);
  return parseRRule(task.recurrence, fallback);
}
/** @param {unknown} rec */
function explicitDtstart(rec) { const m = /DTSTART:(\d{4})(\d{2})(\d{2})/.exec(String(rec || '')); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; }
/** @param {string} rec */
function intervalOf(rec) { const m = /INTERVAL=(\d+)/.exec(rec); return m ? parseInt(m[1], 10) : 1; }
/** @param {string} rec */
function lookAheadDays(rec) {
  const i = intervalOf(rec);
  if (rec.includes('FREQ=DAILY')) return Math.max(30, i * 2);
  if (rec.includes('FREQ=WEEKLY')) return Math.max(90, i * 7 * 2);
  if (rec.includes('FREQ=MONTHLY')) return Math.max(400, i * 31 * 2);
  if (rec.includes('FREQ=YEARLY')) return Math.max(800, i * 366 * 2);
  return 365;
}
/** @param {string} rec */
function searchDays(rec) {
  const m = /(?:^|;)INTERVAL=(\d+)(?:;|$)/.exec(rec); const i = m ? parseInt(m[1], 10) : 1;
  if (rec.includes('FREQ=DAILY')) return Math.max(30, i * 2);
  if (rec.includes('FREQ=WEEKLY')) return Math.max(90, i * 7 * 2);
  if (rec.includes('FREQ=MONTHLY')) return Math.max(400, i * 31 * 2);
  if (rec.includes('FREQ=YEARLY')) return Math.max(800, i * 366 * 2);
  return 365;
}
// generateRecurringInstances(): occurrence days in [start, end].
/** @param {TnTask} task @param {string} start @param {string} end @returns {string[]} */
function instancesBetween(task, start, end) {
  const rule = ruleOfTask(task);
  if (!rule || end < start) return [];
  /** @type {string[]} */
  const out = [];
  let d = start < /** @type {string} */ (rule.dtstart) ? /** @type {string} */ (rule.dtstart) : start;
  for (; d <= end; d = addDays(d, 1)) if (occursOn(rule, d)) out.push(d);
  return out;
}
/** @param {TnTask & { recurrence: string }} task @param {string} today */
function nextScheduledBased(task, today) {
  const look = lookAheadDays(task.recurrence);
  const dt = explicitDtstart(task.recurrence);
  const start = dt && dt < today ? dt : today;
  const done = new Set([...task.complete_instances, ...task.skipped_instances]);
  for (const d of instancesBetween(task, start, addDays(today, look))) if (!done.has(d) && d >= today) return d;
  return null;
}
/** @param {TnTask & { recurrence: string }} task @param {string} today */
function nextCompletionBased(task, today) {
  const look = lookAheadDays(task.recurrence);
  const dt = explicitDtstart(task.recurrence);
  const start = dt || today;
  const skipped = new Set(task.skipped_instances);
  for (const d of instancesBetween(task, start, addDays(start, look))) if ((!dt || d > dt) && d >= today && !skipped.has(d)) return d;
  return null;
}
/** @param {TnTask} task @param {string} today @returns {string | null} */
function nextUncompleted(task, today) {
  if (!task.recurrence) return null;
  return (task.recurrence_anchor || 'scheduled') === 'completion' ? nextCompletionBased(/** @type {TnTask & { recurrence: string }} */ (task), today) : nextScheduledBased(/** @type {TnTask & { recurrence: string }} */ (task), today);
}
// updateToNextScheduledOccurrence()
/** @param {TnTask} task @param {boolean} maintainOffset @param {string} today */
function nextDates(task, maintainOffset, today) {
  const next = nextUncompleted(task, today);
  /** @type {string | null} */
  let scheduled = null;
  /** @type {string | null} */
  let due = null;
  /** @type {string | null} */
  let nextDue = null;
  if (next) {
    const os = task.scheduled ? toDayStr(tnDatePart(task.scheduled)) : null;
    const od = task.due ? toDayStr(tnDatePart(task.due)) : null;
    if (os && od) {
      // TaskNotes compares the due day's midnight with the occurrence's own
      // time: with a clock time in DTSTART, a due on that same day counts as before it.
      const timed = /DTSTART:\d{8}T(?!000000)\d{6}/.test(task.recurrence);
      const dueBefore = !maintainOffset && (timed ? od <= next : od < next);
      if (maintainOffset || dueBefore) nextDue = addDays(next, daysBetween(os, od));
    }
    scheduled = task.scheduled && task.scheduled.includes('T') ? `${next}T${task.scheduled.split('T')[1]}` : next;
    if (nextDue && task.due && task.due.includes('T')) due = `${nextDue}T${task.due.split('T')[1]}`;
    else if (nextDue) due = nextDue;
  }
  return { scheduled, due };
}
// formatDtstartValue(): date-only -> YYYYMMDD; a date-time -> local clock + 'Z' (TaskNotes' own format).
/** @param {unknown} s @param {(t: string) => Date} [parseLocal] */
function dtstartValue(s, parseLocal) {
  const t = String(s).trim();
  if (/T\d{2}:\d{2}/.test(t)) {
    const d = parseLocal ? parseLocal(t) : new Date(t);
    /** @param {number} n */
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}Z`;
  }
  return tnDatePart(t).replace(/-/g, '');
}
/** @param {{ recurrence?: string, scheduled?: string, dateCreated?: string }} task */
function addDtstart(task) {
  if (!task.recurrence) return null;
  if (task.recurrence.includes('DTSTART:')) return task.recurrence;
  const src = task.scheduled || task.dateCreated;
  if (!src) return null;
  return `DTSTART:${dtstartValue(src)};${task.recurrence}`;
}
/** @param {string | null | undefined} rec @param {string} day */
function updateDtstart(rec, day) {
  if (!rec) return null;
  const v = dtstartValue(day);
  if (rec.includes('DTSTART:')) return rec.replace(/DTSTART:[^;]+;?/, `DTSTART:${v};`);
  return `DTSTART:${v};${rec}`;
}
/** @param {TnTask} task @param {string} target */
function owningDay(task, target) {
  if ((task.recurrence_anchor || 'scheduled') === 'completion' || task.googleCalendarExceptionOriginalScheduled) return null;
  if (instancesBetween(task, target, target).includes(target)) return target;
  const done = new Set([...task.complete_instances, ...task.skipped_instances]);
  const past = instancesBetween(task, addDays(target, -searchDays(/** @type {string} */ (task.recurrence))), target);
  for (let i = past.length - 1; i >= 0; i--) if (!done.has(past[i])) return past[i];
  return nextUncompleted(task, target);
}
/** @param {string | undefined} scheduled @param {string} day */
function moveScheduledTo(scheduled, day) {
  if (!scheduled) return day;
  const part = tnDatePart(scheduled);
  return `${day}${scheduled.slice(part.length)}`;
}
// TaskNotes' getRecurringTaskActionDate() with no explicit day.
/** @param {TnTask} task @param {string} today */
function actionDay(task, today) {
  if (task.recurrence_anchor !== 'completion' && task.scheduled) return tnDatePart(task.scheduled);
  return today;
}

// buildRecurringTaskCompletePlan() + applyRecurringTaskCompleteFrontmatterChange().
// Mutates fm; returns { day, done } (the instance and its new state).
/** @param {Fm} fm @param {EngineCfg} cfg @param {{ today: string, day?: string | null, stamp: string }} opts */
function applyRecurringToggle(fm, cfg, opts) {
  const F = cfg.F;
  const task = tnTaskOf(fm, F);
  if (!task.recurrence) throw new Error('Task is not recurring');
  const today = opts.today;
  const target = opts.day || actionDay(task, today);
  const owning = owningDay(task, target);
  const dateStr = owning || target;
  const ci = task.complete_instances;
  const newComplete = !ci.includes(dateStr);
  const updated = { ...task };
  if (newComplete) { updated.complete_instances = ci.includes(dateStr) ? ci : [...ci, dateStr]; }
  else updated.complete_instances = ci.filter((d) => d !== dateStr);
  updated.skipped_instances = task.skipped_instances.filter((d) => d !== dateStr);
  const anchor = task.recurrence_anchor || 'scheduled';
  if (newComplete && typeof updated.recurrence === 'string') {
    if (anchor === 'completion') { const r = updateDtstart(updated.recurrence, dateStr); if (r) updated.recurrence = r; }
    else if (!updated.recurrence.includes('DTSTART:')) { const r = addDtstart(updated); if (r) updated.recurrence = r; }
  }
  const base = owning ? { ...updated, scheduled: moveScheduledTo(updated.scheduled, owning) } : updated;
  const floor = dateStr > today ? dateStr : today;
  const nd = nextDates(base, cfg.maintainDueOffset, floor);
  if (nd.scheduled) updated.scheduled = nd.scheduled;
  if (nd.due) updated.due = nd.due;
  // frontmatter
  if (!fm[F.completeInstances]) fm[F.completeInstances] = [];
  if (!fm[F.skippedInstances]) fm[F.skippedInstances] = [];
  const cur = strList(fm[F.completeInstances]);
  if (newComplete) { if (!cur.includes(dateStr)) fm[F.completeInstances] = [...cur, dateStr]; }
  else fm[F.completeInstances] = cur.filter((d) => d !== dateStr);
  fm[F.skippedInstances] = updated.skipped_instances || [];
  if (updated.recurrence !== task.recurrence) fm[F.recurrence] = updated.recurrence;
  if (updated.scheduled) fm[F.scheduled] = updated.scheduled;
  if (updated.due) fm[F.due] = updated.due;
  writeOptional(fm, F.googleCalendarExceptionOriginalScheduled);
  writeOptional(fm, F.googleCalendarMovedOriginalDates);
  fm[F.dateModified] = opts.stamp;
  return { day: dateStr, done: newComplete, next: updated.scheduled ? tnDatePart(updated.scheduled) : null };
}
// writeOptionalFrontmatterField() with the task's own current value.
/** @param {Fm} fm @param {string} key */
function writeOptional(fm, key) {
  const v = fm[key];
  if (v === null || v === undefined || (Array.isArray(v) && v.length === 0)) { delete fm[key]; return; }
  fm[key] = v;
}

/* ========================================================================== *
 * TaskNotes-compatible engine: property writes (TaskService.updateProperty)
 * ========================================================================== */

/** @param {unknown} s */
function coerceStatus(s) { const l = String(s).toLowerCase(); return l === 'true' || l === 'false' ? l === 'true' : String(s); }
/** @param {unknown} v */
function statusString(v) { if (typeof v === 'boolean') return v ? 'true' : 'false'; if (typeof v === 'string') return v; if (typeof v === 'number') return String(v); return ''; }

// One property, TaskNotes' order of writes. Mutates fm.
/** @param {Fm} fm @param {EngineCfg} cfg @param {string} prop @param {unknown} value @param {{ day: string, stamp: string }} opts */
function applyProperty(fm, cfg, prop, value, opts) {
  const F = cfg.F;
  const field = F[prop] || prop;
  const recurring = !!tnTaskOf(fm, F).recurrence;
  if (prop === 'status') {
    const st = statusString(value);
    fm[field] = coerceStatus(st);
    if (!recurring) {
      if (isCompletedIn(cfg, st)) fm[F.completedDate] = opts.day;
      else if (fm[F.completedDate]) delete fm[F.completedDate];
    }
  } else if (prop === 'due' && !value) {
    fm[field] = null; // kept empty, not removed: every task carries a Due row in Obsidian's hover (0.1.3)
  } else if (prop === 'scheduled' && !value) {
    delete fm[field];
  } else {
    fm[field] = value;
  }
  fm[F.dateModified] = opts.stamp;
  writeOptional(fm, F.googleCalendarExceptionOriginalScheduled);
  writeOptional(fm, F.googleCalendarMovedOriginalDates);
  return fm;
}

// toggleArchive(): archive tag and dateModified. Mutates fm.
/** @param {Fm} fm @param {EngineCfg} cfg @param {boolean} archive @param {string} stamp */
function applyArchive(fm, cfg, archive, stamp) {
  const tag = cfg.F.archiveTag;
  if (!archive) {
    if (Array.isArray(fm.tags)) { const t = /** @type {unknown[]} */ (fm.tags).filter((x) => x !== tag); if (!t.length) delete fm.tags; else fm.tags = t; }
  } else {
    if (!fm.tags) fm.tags = []; else if (!Array.isArray(fm.tags)) fm.tags = [fm.tags];
    const tags = /** @type {unknown[]} */ (fm.tags);
    if (!tags.includes(tag)) tags.push(tag);
  }
  fm[cfg.F.dateModified] = stamp;
  return fm;
}

/* ---- reminders (TaskNotes' `reminders`; GL-002 "Task reminders") -------- */

// The clock time a task rings at, from what is stored: a one-off task's due
// time; a repeating task's start time (`scheduled`, else its DTSTART).
/** @param {Fm | null | undefined} fm */
function ringTimeOf(fm) {
  if (!fm) return null;
  return ringField(fm) === 'scheduled' ? (timeOf(fm.scheduled) || ruleTimeOf(fm.recurrence)) : timeOf(fm.due);
}
// One entry in TaskNotes' format, as its quick reminders make it (no description).
/** @param {string} field @param {number} before @param {number} idMs */
function reminderEntry(field, before, idMs) { return { id: `rem_${idMs}`, type: 'relative', relatedTo: field, offset: offsetIso(before) }; }
// The reminder on the ringing field: minutes before (0 = at the time) or null
// (none). Other entries (absolute ones, the other field) stay as found. The
// key goes when the list is empty, as TaskNotes does. -> true when changed.
/** @param {Fm} fm @param {Record<string, string>} F @param {number | null} before @param {number} idMs */
function applyReminder(fm, F, before, idMs) {
  const key = F.reminders || 'reminders';
  const field = ringField(fm);
  const list = /** @type {Fm[]} */ (asList(fm[key]));
  /** @param {Fm} r */
  const ours = (r) => !!r && typeof r === 'object' && r.type === 'relative' && r.relatedTo === field && offsetMinutes(r.offset) != null;
  const mine = list.filter(ours);
  if (before == null ? !mine.length : (mine.length === 1 && offsetMinutes(mine[0].offset) === before)) return false;
  const keep = list.filter((r) => !ours(r));
  if (before != null) keep.push(reminderEntry(field, before, idMs));
  if (keep.length) fm[key] = keep; else delete fm[key];
  return true;
}
// A task that gets its first ringing time, with no choice made, rings "At the
// time" (default approved 2026-10-05). One that already had a time
// and no reminder keeps none.
/** @param {Fm} fm @param {Record<string, string>} F @param {boolean} hadRing @param {number} idMs */
function applyReminderDefault(fm, F, hadRing, idMs) {
  if (hadRing || !ringTimeOf(fm) || reminderOf(fm) != null) return false;
  return applyReminder(fm, F, 0, idMs);
}
// Repeat switched on or off: the reminder follows the field that rings.
/** @param {Fm} fm @param {Record<string, string>} F @param {string} from @param {string} to */
function retargetReminders(fm, F, from, to) {
  const key = F.reminders || 'reminders';
  const list = fm[key];
  if (from === to || !Array.isArray(list)) return;
  fm[key] = /** @type {Fm[]} */ (list).map((r) => (r && typeof r === 'object' && r.type === 'relative' && r.relatedTo === from ? { ...r, relatedTo: to } : r));
}

/* ========================================================================== *
 * TaskNotes-compatible engine: new task notes (TaskCreationService)
 * ========================================================================== */

/** @param {string} s */
function stripControl(s) { return s.replace(/./g, (c) => { const n = c.charCodeAt(0); return n <= 31 || (n >= 127 && n <= 159) ? '' : c; }); }
/** @param {unknown} s */
function titleForStorage(s) { if (!s || typeof s !== 'string') return 'untitled'; const t = stripControl(s.trim().replace(/\s+/g, ' ')).trim(); return t.length ? t : 'untitled'; }
/** @param {unknown} s */
function titleForFilename(s) {
  if (!s || typeof s !== 'string') return 'untitled';
  const t = stripControl(s.trim().replace(/\s+/g, ' ')).replace(/[<>:"/\\|?*#[\]]/g, '').replace(/^\.+|\.+$/g, '').trim();
  return t.length ? t : 'untitled';
}
/** @param {unknown} s */
function sanitizeForFilename(s) {
  if (!s || typeof s !== 'string') return 'untitled';
  const t = stripControl(s.trim().replace(/\s+/g, ' ').replace(/[<>:"/\\|?*#[\]]/g, '')).replace(/^\.+|\.+$/g, '').trim();
  return t.length ? t : 'untitled';
}
/** @param {unknown} v */
function splitDefaults(v) { return String(v || '').split(',').map((x) => x.trim()).filter(Boolean); }
/** @param {unknown} t */
function normTag(t) { return String(t == null ? '' : t).trim().replace(/^#+/, ''); }

// -> { folder, base, frontmatter (ordered object), body }. The caller picks
// the unique filename (name, name-2, name-3 ...) and stringifies the YAML.
/** @param {NewTaskInput} input @param {EngineCfg} cfg @param {string} stamp @param {string} today */
function planCreate(input, cfg, stamp, today) {
  const F = cfg.F;
  const raw = String(input.title || '').trim();
  if (!raw) throw new Error('Title is required');
  const title = titleForStorage(raw);
  const fileTitle = cfg.storeTitleInFilename ? titleForFilename(raw) : title;
  const priority = input.priority || cfg.defaultPriority;
  const status = input.status || cfg.defaultStatus;
  const recurrence = input.recurrence || undefined;
  const completedDate = !recurrence ? (isCompletedIn(cfg, status) ? today : undefined) : undefined;
  const contexts = input.contexts || (cfg.defaultContexts ? splitDefaults(cfg.defaultContexts) : []);
  const projects = input.projects || (cfg.defaultProjects ? splitDefaults(cfg.defaultProjects) : []);
  let tags = (input.tags || (cfg.defaultTags ? splitDefaults(cfg.defaultTags) : [])).map(normTag).filter(Boolean);
  const taskTag = normTag(cfg.taskTag);
  if (taskTag && !tags.includes(taskTag)) tags = [taskTag, ...tags];
  const data = {
    title, status, priority, due: input.due || undefined, scheduled: input.scheduled || undefined,
    contexts: contexts.length ? contexts : undefined, projects: projects.length ? projects : undefined,
    dateCreated: stamp, dateModified: stamp, recurrence, completedDate,
  };
  if (data.recurrence && !data.recurrence.includes('DTSTART:')) { const r = addDtstart(data); if (r) data.recurrence = r; }
  /** @type {Fm} */
  const fm = {};
  fm[F.title] = title; // removed below when the filename carries the title
  fm[F.status] = coerceStatus(status);
  fm[F.priority] = priority;
  fm[F.due] = data.due !== undefined ? data.due : null; // always present, empty when undated (0.1.3)
  if (data.scheduled !== undefined) fm[F.scheduled] = data.scheduled;
  if (data.contexts) fm[F.contexts] = data.contexts;
  if (data.projects) fm[F.projects] = data.projects;
  if (data.completedDate !== undefined) fm[F.completedDate] = data.completedDate;
  if (data.recurrence !== undefined) fm[F.recurrence] = data.recurrence;
  fm[F.dateCreated] = stamp;
  fm[F.dateModified] = stamp;
  if (Array.isArray(input.reminders) && input.reminders.length) fm[F.reminders || 'reminders'] = input.reminders; // TaskNotes writes them right before the tags
  fm.tags = tags;
  const custom = input.customFrontmatter && typeof input.customFrontmatter === 'object' ? input.customFrontmatter : {};
  for (const k of Object.keys(custom)) fm[k] = custom[k];
  const body = input.details ? String(input.details).trim().replace(/\r\n/g, '\n').trimEnd() : '';
  return { folder: cfg.tasksFolder, base: sanitizeForFilename(fileTitle), fileTitle, title, frontmatter: fm, body };
}
// Final file text once the unique name is known.
/** @param {ReturnType<typeof planCreate>} plan @param {string} uniqueName @param {EngineCfg} cfg @param {(o: Fm) => string} stringify */
function createContent(plan, uniqueName, cfg, stringify) {
  const fm = { ...plan.frontmatter };
  const represented = cfg.storeTitleInFilename && uniqueName === plan.fileTitle && plan.title === plan.fileTitle;
  if (represented) delete fm[cfg.F.title];
  let content = `---\n${stringify(toNote(fm))}---\n\n`;
  if (plan.body.length > 0) content += `${plan.body}\n`;
  return content;
}

/* ========================================================================== *
 * Reading tasks and projects for the views (pure)
 * ========================================================================== */

/** @param {unknown} link */
function projectKeyOf(link) {
  const t = wikilinkTarget(link);
  return t ? (/** @type {string} */ (t.split('#')[0].split('/').pop()).replace(/\.md$/i, '').trim() || null) : null;
}

// A task for Projects: the shared reader's fields plus what Projects shows.
// Archived notes are read too (they fill the Done lists).
/** @param {Fm | null | undefined} fm @param {string} path @param {string} basename @param {EngineCfg} cfg @param {boolean} [inArchive] @returns {ProjTask | null} */
function readTask(fm, path, basename, cfg, inArchive) {
  if (!fm || typeof fm !== 'object') return null;
  const tags = asList(fm.tags).map(String);
  if (!tags.includes(cfg.taskTag)) return null;
  const archived = !!inArchive || fm.archived === true || tags.includes(cfg.F.archiveTag);
  const view = archived ? { ...fm, archived: false, tags: tags.filter((t) => t !== cfg.F.archiveTag) } : fm;
  const it = /** @type {ProjTask | null} */ (taskFromFrontmatter(view, archived ? `${vaultFolders.tasks}/${basename}.md` : path, basename));
  if (!it) return null;
  it.path = path;
  it.archived = archived;
  it.title = taskTitleOf(fm, basename, cfg.F.title); // TaskNotes' field name for the title
  const links = asList(fm[cfg.F.projects]);
  it.projectLink = links.length ? String(links[0]) : null;
  it.projectKey = projectKeyOf(links[0]);
  it.priority = fm[cfg.F.priority] == null ? '' : String(fm[cfg.F.priority]);
  it.completedDate = toDayStr(fm[cfg.F.completedDate]);
  it.dateCreated = toDayStr(fm[cfg.F.dateCreated]);
  it.modified = toDayStr(fm[cfg.F.dateModified]);
  // Start: `scheduled` for a one-off task; the rule's DTSTART for a repeating one.
  it.start = it.recurrenceRaw ? (explicitDtstart(it.recurrenceRaw) || null) : toDayStr(fm[cfg.F.scheduled]);
  it.scheduled = toDayStr(fm[cfg.F.scheduled]);
  // Clock times (TaskNotes' 'YYYY-MM-DDTHH:MM'): Due's, and Starts' (a repeating task's start time is its time).
  it.dueTime = it.recurrenceRaw ? timeOf(fm[cfg.F.due]) : timeOf(view.due); // not it.time: none on a planned day away from Due
  it.startTime = it.recurrenceRaw ? it.time : timeOf(fm[cfg.F.scheduled]);
  // The reminder as stored, also while there is no time to ring at (it rings again once one comes back).
  it.reminderSet = reminderOf(fm);
  // The hand-made order on a project page (drag to sort); none = the automatic order.
  const po = fm.project_order == null || fm.project_order === '' ? NaN : Number(fm.project_order);
  it.projectOrder = Number.isFinite(po) ? po : null;
  return it;
}

/** @param {{ recurrenceRaw?: string | null, status: string }} t @param {EngineCfg} cfg */
function isOpenTask(t, cfg) { return t.recurrenceRaw ? !isCompletedIn(cfg, t.status) : !isCompletedIn(cfg, t.status); }
/** @param {ProjTask} t @param {string} today */
function isLaterTask(t, today) { return !t.recurrenceRaw && !!t.start && t.start > today && !isSomeday(t); }
// The shared rule (isOverdue): a one-off, unfinished task on a past day (due or planned).
/** @param {ProjTask} t @param {string} today @param {EngineCfg} cfg */
function isOverdueTask(t, today, cfg) { return !t.archived && isOverdue(t, today, completedStatusesOf(cfg)); }
// What the overdue counts show: also a repeating task's missed last day (isLate), which Move to today leaves alone.
/** @param {ProjTask} t @param {string} today @param {EngineCfg} cfg */
function isLateTask(t, today, cfg) { return !t.archived && isLate(t, today, completedStatusesOf(cfg)); }
/** @param {ProjTask} t @param {EngineCfg} cfg */
function isInboxTask(t, cfg) { return !t.archived && !t.recurrenceRaw && !t.projectLink && !t.plannedDay && !isSomeday(t) && isOpenTask(t, cfg); }

/** @param {unknown} value @param {EngineCfg} cfg */
function priorityWeight(value, cfg) { const p = cfg.priorities.find((x) => x.value === String(value)); return p ? p.weight : (String(value) === '' ? 0 : -1); }

// Mockup's order for open tasks: overdue first, then priority, then the day it
// sits on (no day last), then A to Z.
// Blocked tasks (a blocker still open) go below the ones that can be done now.
/** @param {ProjTask | null | undefined} t */
function isBlockedTask(t) { return !!(t && t.openBlockers && t.openBlockers.length); }
/** @param {ProjTask[]} list @param {string} today @param {EngineCfg} cfg */
function sortOpenTasks(list, today, cfg) {
  return [...list].sort((a, b) => (isBlockedTask(a) - isBlockedTask(b)) || (isOverdueTask(b, today, cfg) - isOverdueTask(a, today, cfg))
    || priorityWeight(b.priority, cfg) - priorityWeight(a.priority, cfg)
    || String(a.plannedDay || '9999').localeCompare(String(b.plannedDay || '9999'))
    || (!a.time - !b.time) || String(a.time || '').localeCompare(String(b.time || ''))
    || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || a.path.localeCompare(b.path));
}

// parent_area as written: the first non-empty entry ('' and [] count as none, review s1 #2).
/** @param {unknown} v */
function areaLinkOf(v) { return asList(v).map(String).find((x) => x.trim()) || null; }
/** @param {Fm} fm */
function sphereOfNote(fm) { const sp = typeof fm.sphere === 'string' ? fm.sphere.trim().toLowerCase() : ''; return sp === 'work' || sp === 'personal' ? sp : 'unsorted'; }
/** @param {Fm | null | undefined} fm @param {string} path @param {string} basename @returns {ProjNote | null} */
function readProject(fm, path, basename) {
  if (!fm || fm.type !== 'project') return null;
  return {
    path, name: basename, key: basename,
    sphere: sphereOfNote(fm),
    status: String(fm.status || '').trim().toLowerCase(),
    parentArea: areaLinkOf(fm.parent_area),
    goal: fm.goal ? String(asList(fm.goal)[0]) : null,
    client: fm.client ? String(asList(fm.client)[0]) : null,
    endDate: toDayStr(fm.end_date),
    why: typeof fm.why === 'string' ? fm.why.trim() : '',
    storedFrom: String(fm.stored_from || '').trim().toLowerCase(),
  };
}

// An area (GL-002 "Areas"): ongoing, no status; tasks find it by name, as they find a project.
/** @param {Fm | null | undefined} fm @param {string} path @param {string} basename @returns {AreaNote | null} */
function readArea(fm, path, basename) {
  if (!fm || fm.type !== 'area') return null;
  return {
    path, name: basename, key: basename, isArea: true, sphere: sphereOfNote(fm),
    goal: fm.goal ? String(asList(fm.goal)[0]) : null,
    client: fm.client ? String(asList(fm.client)[0]) : null,
  };
}
// Puts each project's area on it (area, areaName, areaPath). resolve(link, fromPath) -> the note's
// path or null. A link to a missing note or to anything but an area is no area: areaBad holds its
// text for the project page. Mutates and returns `projects`.
/** @param {ProjNote[]} projects @param {AreaNote[]} areas @param {(link: string, from: string) => string | null | undefined} resolve */
function linkAreas(projects, areas, resolve) {
  const byPath = new Map(areas.map((a) => [a.path, a]));
  for (const p of projects) {
    if (!p.parentArea) continue;
    const t = wikilinkTarget(p.parentArea);
    const a = t ? byPath.get(/** @type {string} */ (resolve(t.split('#')[0], p.path))) : null;
    if (a) Object.assign(p, { area: a.key, areaName: a.name, areaPath: a.path });
    else p.areaBad = wikilinkLabel(p.parentArea) || p.parentArea;
  }
  return projects;
}
// Areas for the Projects list: one sphere (or all) and the search, A to Z.
/** @param {AreaNote[]} areas @param {unknown} query @param {string | null} [sphere] */
function areaList(areas, query, sphere) {
  const q = String(query || '').trim().toLowerCase();
  return areas.filter((a) => (!sphere || a.sphere === sphere) && (!q || a.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
// An area's page and card: its open projects (overview order), its finished ones (latest first),
// and its own loose tasks counted the way a project's are.
/** @param {AreaNote} area @param {ProjNote[]} projects @param {ProjTask[]} tasks @param {string} today @param {EngineCfg} cfg */
function areaStats(area, projects, tasks, today, cfg) {
  const mine = projects.filter((p) => p.area === area.key);
  const open = mine.filter(isOpenProject).sort((a, b) => ((OPEN_ORDER[a.status] ?? 5) - (OPEN_ORDER[b.status] ?? 5)) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return { ...projectStats(area, tasks, today, cfg), openProjects: open, closedProjects: closedProjects(mine), inside: mine.map((p) => p.name) };
}
// "+ Add area": the note, as the form makes it. `client` is a note name (brackets optional); written
// through the YAML writer.
/** @param {string} name @param {string} sphere @param {unknown} client @param {string} today @param {(o: Fm) => string} stringify */
function areaNote(name, sphere, client, today, stringify) {
  const c = String(client || '').trim().replace(/^\[\[|\]\]$/g, '').trim();
  const y = c ? stringify({ client: `[[${c}]]` }).replace(/\n?$/, '\n') : '';
  return `---\ntype: area\ncreated: ${today}\nsphere: ${sphere}\n${y}---\n\n# ${name}\n`;
}
// Turn a project into an area and back (spec decision 6). false = refused (not that type, or a
// project still inside an area). Undo restores the whole note (writeWhole).
/** @param {Fm | null | undefined} fm */
function applyToArea(fm) {
  if (!fm || fm.type !== 'project' || areaLinkOf(fm.parent_area)) return false;
  fm.type = 'area';
  for (const k of ['status', 'end_date', 'stored_from']) delete fm[k];
  return true;
}
/** @param {Fm | null | undefined} fm @param {string | null} [goalLink] */
function applyToProject(fm, goalLink) {
  if (!fm || fm.type !== 'area') return false;
  fm.type = 'project'; fm.status = 'active';
  if (goalLink) fm.goal = goalLink;
  return true;
}

/** @param {{ key: string }} project @param {ProjTask[]} tasks @param {string} today @param {EngineCfg} cfg */
function projectStats(project, tasks, today, cfg) {
  const all = tasks.filter((t) => t.projectKey === project.key);
  const open = all.filter((t) => isOpenTask(t, cfg) && !t.archived);
  return {
    total: all.length,
    done: all.filter((t) => !isOpenTask(t, cfg)).length,
    open: open.filter((t) => !isLaterTask(t, today) && !isSomeday(t)).length,
    later: open.filter((t) => isLaterTask(t, today)).length,
    someday: open.filter((t) => isSomeday(t)).length,
    overdue: open.filter((t) => isLateTask(t, today, cfg)).length,
    movable: open.filter((t) => isOverdueTask(t, today, cfg)).length, // what "Move N overdue to today" moves
    next: sortOpenTasks(open.filter((t) => !isLaterTask(t, today) && !isSomeday(t) && !isBlockedTask(t)), today, cfg)[0] || null,
  };
}

// Open = what the overview lists (active, paused, waiting, blocked, backlog, anything
// not closed or shelved). The one rule: the overview, the task pickers and the
// sidebar's counts all use it.
/** @param {ProjNote | null | undefined} p */
function isOpenProject(p) { return !!p && !CLOSED_STATUSES.includes(p.status) && !SHELVED_STATUSES.includes(p.status); }

// Overview lists: [{ sphere, label, projects }], active, paused, waiting, blocked, backlog, A to Z.
// `sphere` ('work' / 'personal', from the sidebar's Work / Personal items) keeps that list only.
/** @param {ProjNote[]} projects @param {string} filter @param {unknown} query @param {string | null} [sphere] */
function overviewGroups(projects, filter, query, sphere) {
  const q = String(query || '').trim().toLowerCase();
  /** @type {{ sphere: string, label: string, projects: ProjNote[] }[]} */
  const out = [];
  for (const [sp, label] of [['work', 'Work'], ['personal', 'Personal'], ['unsorted', 'Unsorted']]) {
    if (sphere && sp !== sphere) continue;
    const list = projects.filter((p) => p.sphere === sp && isOpenProject(p) && (filter === 'all' || p.status === filter) && (!q || p.name.toLowerCase().includes(q)))
      .sort((a, b) => ((OPEN_ORDER[a.status] ?? 5) - (OPEN_ORDER[b.status] ?? 5)) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    if (list.length) out.push({ sphere: sp, label, projects: list });
  }
  return out;
}
// Projects board (spec 5): the six columns only; `area` keeps one sphere; the search
// looks at the name, the why and `extra` (description, next step).
/** @param {ProjNote | null | undefined} p @param {string | null} area @param {unknown} query @param {unknown[]} [extra] */
function onBoard(p, area, query, extra) {
  const q = String(query || '').trim().toLowerCase();
  return !!p && BOARD_COLUMNS.includes(p.status) && (!area || p.sphere === area)
    && (!q || [p.name, p.why, ...(extra || [])].some((x) => String(x || '').toLowerCase().includes(q)));
}
/** @typedef {{ key: string, path?: string, name: string, status: string }} GoalRef */
/** @typedef {{ p: ProjNote, st: ReturnType<typeof projectStats> }} BoardItem */
// "By goal": items grouped by goalOf(p) (a GoalRef or null). Groups in the order of
// their liveliest project (GOAL_RANK), then A to Z; projects the same way inside;
// projects with no goal under "No goal", last.
/** @param {BoardItem[]} items @param {(p: ProjNote) => GoalRef | null} goalOf */
function goalGroups(items, goalOf) {
  /** @param {unknown} a @param {unknown} b */
  const az = (a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
  /** @param {BoardItem} it */
  const rank = (it) => GOAL_RANK[it.p.status] ?? 9;
  /** @type {Map<string, { goal: GoalRef, items: BoardItem[] }>} */
  const groups = new Map();
  for (const it of items) {
    const g = goalOf(it.p) || { key: '', name: 'No goal', status: '' };
    if (!groups.has(g.key)) groups.set(g.key, { goal: g, items: [] });
    /** @type {{ items: BoardItem[] }} */ (groups.get(g.key)).items.push(it);
  }
  const out = [...groups.values()];
  for (const x of out) x.items.sort((a, b) => rank(a) - rank(b) || az(a.p.name, b.p.name));
  return out.sort((a, b) => Number(!a.goal.key) - Number(!b.goal.key) || rank(a.items[0]) - rank(b.items[0]) || az(a.goal.name, b.goal.name));
}
/** @typedef {{ path: string, title: string, project: string | null, updated: string | null, waiting: string }} OkItem */
// Team work waiting on the owner: work_status WAITING or BLOCKED and a
// waiting_on that starts with the owner's name, any case ("Sam's OK", "Sam: ...",
// not "Lee, then Sam"); a closed report never. Newest first.
/** @param {{ path: string, folder: string, fm: Fm, heading: string }[]} reports @param {string} owner @returns {OkItem[]} */
function okItems(reports, owner) {
  const who = new RegExp(`^\\s*${owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
  /** @type {OkItem[]} */
  const out = [];
  for (const r of reports) {
    const fm = r.fm || {};
    const ws = String(fm.work_status || '').trim().toUpperCase();
    const wait = (Array.isArray(fm.waiting_on) ? fm.waiting_on.join(', ') : typeof fm.waiting_on === 'string' ? fm.waiting_on : '').trim();
    if ((ws !== 'WAITING' && ws !== 'BLOCKED') || !who.test(wait) || statusOf(fm) === 'closed') continue;
    // Headings keep their [[links]] as typed: show the link's words; drop a ": progress" / "- progress report" ending.
    const title = String(r.heading || '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
      .replace(/\s*(?::|—|–|-)\s*progress(?: report)?\s*$/i, '').trim() || r.folder;
    out.push({ path: r.path, title, project: projectKeyOf(fm.project), updated: toDayStr(fm.updated), waiting: wait });
  }
  return out.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')) || a.title.localeCompare(b.title));
}
/** @typedef {{ total: number, from: string, to: string, rows: { name: string, share: number }[], untied: { reason: string, share: number }[], untiedShare: number, high: number }} AiRead */
// The AI-use file read for one window ('7d' / '30d'): shares (0..1) of the
// window's total, projects largest first; null when the file is not the expected shape.
/** @typedef {{ total?: unknown, from?: unknown, to?: unknown, projects?: Record<string, unknown>, untied?: Record<string, unknown> }} AiWindow */
/** @typedef {{ windows?: Record<string, AiWindow | undefined>, high_share?: unknown, generated?: unknown }} AiFile */
/** @param {AiFile | null} data @param {string} win @returns {AiRead | null} */
function aiShares(data, win) {
  const w = data && data.windows && data.windows[win];
  if (!w || !(Number(w.total) >= 0)) return null;
  const total = Number(w.total);
  /** @param {unknown} n */
  const share = (n) => (total > 0 ? Math.max(0, Number(n) || 0) / total : 0);
  const rows = Object.entries(w.projects || {}).map(([name, n]) => ({ name, share: share(n) })).filter((r) => r.share > 0).sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
  const untied = Object.entries(w.untied || {}).map(([reason, n]) => ({ reason, share: share(n) })).filter((r) => r.share > 0).sort((a, b) => b.share - a.share);
  const high = Number(data.high_share) > 0 && Number(data.high_share) <= 1 ? Number(data.high_share) : 0.25;
  return { total, from: typeof w.from === 'string' ? w.from : '', to: typeof w.to === 'string' ? w.to : '', rows, untied, untiedShare: untied.reduce((a, r) => a + r.share, 0), high };
}
// "26%", and "<1%" for a share too small to round up to 1.
/** @param {number} x */
function pctText(x) { const n = Math.round(x * 100); return x > 0 && n === 0 ? '<1%' : `${n}%`; }
// High on the whole number shown, as the mockup: "25%" is red when the mark is 25%.
/** @param {number} share @param {number} high */
function isHighShare(share, high) { return Math.round(share * 100) >= Math.round(high * 100); }
// Tasks board column of a task status: none or blank sits in Open; a status the
// board has no column for shows nowhere (as a project with an unknown status).
/** @param {unknown} status */
function taskColumn(status) { const s = String(status == null ? '' : status).trim(); return s === '' || s === 'none' ? 'open' : TASK_COLUMNS.includes(s) ? s : null; }
// The columns this vault's task settings have (Someday is LifeWorld's own, always there).
/** @param {EngineCfg} cfg */
function taskColumns(cfg) { return TASK_COLUMNS.filter((k) => k === 'someday' || cfg.statuses.some((x) => x.value === k)); }
// Tasks board cards: { t, p (its project or null), col }. An archived task that is
// still open is left out (as the List's task search). Area: the project's; a task
// with no project only when no area is chosen. Search: task or project name.
/** @typedef {{ t: ProjTask, p: ProjNote | null, col: string | null }} BoardRow */
/** @param {ProjTask[]} tasks @param {ProjNote[]} projects @param {EngineCfg} cfg @param {string | null} area @param {unknown} query @returns {BoardRow[]} */
function taskBoardRows(tasks, projects, cfg, area, query) {
  const byKey = new Map(projects.map((p) => [p.key, p]));
  const q = String(query || '').trim().toLowerCase();
  const cols = taskColumns(cfg); // the tab count must match what the columns show
  return tasks.filter((t) => !t.archived || !isOpenTask(t, cfg))
    .map((t) => ({ t, p: (t.projectKey && byKey.get(t.projectKey)) || null, col: taskColumn(t.status) }))
    .filter((x) => cols.includes(x.col) && (!area || (x.p && x.p.sphere === area))
      && (!q || [x.t.title, x.p ? x.p.name : x.t.project].some((v) => String(v || '').toLowerCase().includes(q))));
}
// One column's cards: Done and Closed newest finished first, the latest DONE_PREVIEW
// (as the done preview); the others in the List's open-task order.
/** @param {BoardRow[]} rows @param {string} col @param {string} today @param {EngineCfg} cfg @returns {BoardRow[]} */
function taskColumnCards(rows, col, today, cfg) {
  if (col === 'done' || col === 'closed') {
    /** @param {BoardRow} x */
    const day = (x) => x.t.completedDate || x.t.modified || '';
    return [...rows].sort((a, b) => day(b).localeCompare(day(a)) || a.t.title.localeCompare(b.t.title)).slice(0, DONE_PREVIEW);
  }
  const by = new Map(rows.map((x) => [x.t.path, x]));
  return sortOpenTasks(rows.map((x) => x.t), today, cfg).map((t) => /** @type {BoardRow} */ (by.get(t.path)));
}

// A card's text as plain words: links show their name ([[a/B|C]] -> C, [[a/B]] -> B,
// [x](url) -> x), embeds go, backticks and bold/italic marks are taken off. For titles and
// "why" too, so it leaves line starts alone ("- 3 degrees"); firstBodyLine strips those.
/** @param {unknown} text */
function plainLine(text) {
  return String(text || '')
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\[([^\]]+)\]\]/g, (m, /** @type {string} */ x) => wikilinkLabel(m) || x)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // shortcut: a URL with ( ) in it leaves a stray ), fine for a card
    .replace(/`+/g, '')
    .replace(/(\*\*|~~|==|\*)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/(^|[^\w])(__|_)(\S(?:.*?\S)?)\2(?![\w])/g, '$1$3') // _x_ only at word edges: snake_case stays
    .replace(/\s+/g, ' ').trim();
}
// A note's short description: its first body line that is not a heading, an embed or in a
// code block and has words left once cleaned (plainLine).
// Only real syntax is skipped: "#1 priority", "#beach" and "!important call" are text.
/** @param {unknown} text */
function firstBodyLine(text) {
  const s = String(text || '').replace(/\r\n/g, '\n');
  let fence = false;
  for (const l of s.slice(frontmatterEnd(s)).split('\n')) {
    const t = l.trim();
    if (t.startsWith('```')) { fence = !fence; continue; } // code blocks (dataview etc.) are never the description
    if (fence || !t || /^#{1,6}(\s|$)/.test(t)) continue;
    // Quote, callout, bullet, number, checkbox off first: "- [ ] (x)" is a checkbox, not a link.
    const p = plainLine(t.replace(/^(?:>\s*)*(?:\[![^\]]*\][+-]?\s*)?(?:(?:[-*+]|\d+[.)])(?:\s+|$))?(?:\[[ xX/\-><!?*]\](?:\s+|$))?/, ''));
    if (p) return p;
  }
  return '';
}
// + Add idea (spec 11): the New Project form's note shape (the Quick Create add-on), status
// idea and no goal; the one line is the first body line. `why` (free text) goes
// through the YAML writer; the other values are fixed or checked by the caller.
// The one line is kept exactly as typed (spaces included); only line breaks become a
// space, so it stays one line, and the ends are trimmed.
/** @param {string} title @param {unknown} line @param {unknown} why @param {string} sphere @param {string} today @param {(o: Fm) => string} stringify */
function ideaNote(title, line, why, sphere, today, stringify) {
  const w = String(why || '').trim(), l = String(line || '').replace(/\r\n|\r|\n/g, ' ').trim();
  const y = w ? stringify({ why: w }).replace(/\n?$/, '\n') : '';
  return `---\ntype: project\nstatus: idea\ncreated: ${today}\nsphere: ${sphere}\n${y}---\n\n# ${title}\n\n${l ? `${l}\n` : ''}`;
}
// "Oct 12, 4:10 PM": card dates and Activity times.
/** @param {number} ms */
function stampText(ms) { return new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(' at ', ', '); }
/** @param {ProjNote[]} projects @param {unknown} [query] @param {string | null} [sphere] */
function closedProjects(projects, query, sphere) {
  const q = String(query || '').trim().toLowerCase();
  return projects.filter((p) => CLOSED_STATUSES.includes(p.status) && (!sphere || p.sphere === sphere) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) => String(b.endDate || '').localeCompare(String(a.endDate || '')) || a.name.localeCompare(b.name));
}
// Tasks that belong to a project of one sphere (no sphere: all of them).
/** @param {ProjTask[]} tasks @param {ProjNote[]} projects @param {string | null} [sphere] */
function sphereTasks(tasks, projects, sphere) {
  if (!sphere) return tasks;
  const keys = new Set(projects.filter((p) => p.sphere === sphere).map((p) => p.key));
  return tasks.filter((t) => t.projectKey && keys.has(t.projectKey));
}
/** @type {Record<string, string>} */
const SPHERE_LABEL = { work: 'Work', personal: 'Personal', unsorted: 'Unsorted' };
// Task search (2+ characters): open tasks first, then done ones; at most `max`.
/** @param {ProjTask[]} tasks @param {unknown} query @param {EngineCfg} cfg @param {number} [max] */
function searchTasks(tasks, query, cfg, max) {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return [];
  /** @param {ProjTask} t */
  const fileName = (t) => String(t.path || '').split('/').pop().replace(/\.md$/i, '');
  const hit = tasks.filter((t) => t.title.toLowerCase().includes(q) || fileName(t).toLowerCase().includes(q) || String(t.project || '').toLowerCase().includes(q));
  return hit.sort((a, b) => (isOpenTask(b, cfg) - isOpenTask(a, cfg)) || a.title.localeCompare(b.title)).slice(0, max || 30);
}
// Find a task (mockup approved 2026-10-06): the Projects page search
// (searchTasks) over every task the page would list, Someday included.
/** @param {ProjTask[]} tasks @param {unknown} query @param {EngineCfg} cfg @param {number} [max] */
function findTasks(tasks, query, cfg, max) {
  return searchTasks(tasks.filter((t) => !t.archived || !isOpenTask(t, cfg)), query, cfg, max || 50);
}
// The toast after Unschedule: Due comes off too, except with "Just plan it" (Settings › Planning).
/** @param {{ due: string | null }} t */
function unscheduledText(t) { return !t.due ? 'Unscheduled' : (planning.setsDue ? 'Unscheduled. The due date was taken off' : 'Plan taken off. It stays on its due day'); }
// The grey line under a result: its project, then its day (or done / someday).
/** @param {ProjTask} t @param {string} today @param {EngineCfg} cfg */
function findNote(t, today, cfg) {
  const proj = t.project || t.projectKey || 'no project';
  let when;
  if (!isOpenTask(t, cfg)) when = 'done';
  else if (isSomeday(t)) when = 'someday';
  else if (t.recurrenceRaw) when = repeatWords(t.recurrenceRaw).toLowerCase();
  else if (t.due) when = `due ${shortDay(t.due, today)}`;
  else if (t.plannedDay) when = shortDay(t.plannedDay, today);
  else if (t.start && t.start > today) when = `starts ${shortDay(t.start, today)}`;
  else when = 'no day';
  return `${proj} · ${when}`;
}
// Where the typed text sits in `text` (case ignored): [before, match, after], or null.
/** @param {unknown} text @param {unknown} query */
function findMark(text, query) {
  const s = String(text || ''); const q = String(query || '').trim();
  if (q.length < 2) return null;
  const i = s.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? null : [s.slice(0, i), s.slice(i, i + q.length), s.slice(i + q.length)];
}
/** @param {ProjTask[]} tasks @param {EngineCfg} cfg */
function doneGroups(tasks, cfg) {
  const done = tasks.filter((t) => !isOpenTask(t, cfg)); // a repeating task counts once its status is finished (series over)
  /** @param {ProjTask} t */
  const day = (t) => t.completedDate || t.modified || '';
  done.sort((a, b) => day(b).localeCompare(day(a)) || a.title.localeCompare(b.title));
  return done.map((t) => ({ day: day(t), task: t }));
}

// Project status change -> the frontmatter writes (GL-002 end_date rule).
// stored_from lives only while the note is in cold storage (GL-002).
/** @param {Fm} fm @param {string} status @param {string} today */
function applyProjectStatus(fm, status, today) {
  fm.status = status;
  if (CLOSED_STATUSES.includes(status)) { if (!fm.end_date) fm.end_date = today; }
  else if (fm.end_date != null) delete fm.end_date;
  if (status !== 'cold-storage' && fm.stored_from !== undefined) delete fm.stored_from;
  return fm;
}

// Board actions (projects board, section 4). Every one changes only these
// fields; fieldsOf/undoFields are the Undo.
const MOVE_FIELDS = ['status', 'end_date', 'stored_from', 'why', 'goal', 'parent_area'];
/** @param {Fm} fm */
function fieldsOf(fm) { /** @type {Fm} */ const o = {}; for (const k of MOVE_FIELDS) if (fm[k] !== undefined) o[k] = fm[k]; return o; }
// Undo puts a field back only while it still holds what the move wrote, so a
// later hand edit survives; returns the moved fields it left alone.
/** @param {Fm} fm @param {Fm} before @param {Fm} after */
function undoFields(fm, before, after) {
  /** @param {unknown} a @param {unknown} b */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** @type {string[]} */
  const kept = [];
  for (const k of MOVE_FIELDS) {
    if (!same(fm[k], after[k])) { if (!same(before[k], after[k])) kept.push(k); continue; }
    if (k in before) fm[k] = before[k]; else delete fm[k];
  }
  return kept;
}
/** @param {Fm | null | undefined} fm */
function statusOf(fm) { return String((fm && fm.status) || '').trim().toLowerCase(); }
// Move to Cold Storage: remember the column it left; an empty answer keeps the old why.
// Storing twice (two dialogs) keeps the first column; a Done project keeps its finish date.
/** @param {Fm} fm @param {unknown} why @param {string} today */
function applyColdStorage(fm, why, today) {
  const from = statusOf(fm), end = fm.end_date;
  applyProjectStatus(fm, 'cold-storage', today);
  if (from && from !== 'cold-storage') fm.stored_from = from;
  if (end != null && (from === 'done' || from === 'cold-storage')) fm.end_date = end;
  const w = String(why || '').trim();
  if (w) fm.why = w;
  return fm;
}
// Where Restore sends a note: its stored_from column, else Backlog.
/** @param {Fm | null | undefined} fm */
function restoreTarget(fm) {
  const s = String((fm && fm.stored_from) || '').trim().toLowerCase();
  return BOARD_COLUMNS.includes(s) ? { status: s, fellBack: false } : { status: 'backlog', fellBack: true };
}
// The project page's status menu: an idea leaves only by Promote (goal asked), a
// stored project only by Restore (its saved column); nothing becomes an idea, and
// Cold Storage only from a board column. null = not offered. Same value: null.
/** @param {string} from @param {string} to @param {unknown} storedFrom */
function statusRoute(from, to, storedFrom) {
  if (from === to) return null;
  if (from === 'idea') return to === 'backlog' ? 'promote' : null;
  if (from === 'cold-storage') return to === restoreTarget({ stored_from: storedFrom }).status ? 'restore' : null;
  if (to === 'idea') return null;
  if (to === 'cold-storage') return BOARD_COLUMNS.includes(from) ? 'cold' : null;
  return 'write';
}
// The status menu's plain write: the note on disk decides, so a page drawn before the
// note was shelved cannot move it past Promote or Restore. false = refused.
/** @param {Fm} fm @param {string} status @param {string} today */
function applyPlainStatus(fm, status, today) { return !SHELVED_STATUSES.includes(statusOf(fm)) && applyProjectStatus(fm, status, today); }
/** @param {Fm} fm @param {string} today */
function applyRestore(fm, today) { const r = restoreTarget(fm); applyProjectStatus(fm, r.status, today); return r; }
/** @param {Fm | null | undefined} fm */
function hasGoalLink(fm) { return asList(fm && fm.goal).some((g) => String(g).includes('[[')); }
// Promote an idea: Backlog, with the goal link when one was picked.
/** @param {Fm} fm @param {string | null | undefined} goalLink @param {string} today */
function applyPromote(fm, goalLink, today) {
  if (goalLink) fm.goal = goalLink;
  return applyProjectStatus(fm, 'backlog', today);
}

// A task's project link, written the way the menu bar capture add-on writes it.
/** @param {unknown} path */
function projectLinkFor(path) { return `[[${String(path).replace(/\.md$/i, '')}]]`; }
/** @param {Fm} fm @param {Record<string, string>} F @param {string | null | undefined} link */
function applyProjectLink(fm, F, link) {
  const list = asList(fm[F.projects]).slice();
  if (link) { if (list.length) list[0] = link; else list.push(link); fm[F.projects] = list; }
  else { list.shift(); if (list.length) fm[F.projects] = list; else delete fm[F.projects]; }
  return fm;
}

/* ========================================================================== *
 * Steps: top-level Markdown checkboxes in the note body
 * ========================================================================== */

const STEP_RE = /^([-*+]) \[( |x|X)\] (.*)$/;
/** @param {string} text */
function frontmatterEnd(text) {
  if (!text.startsWith('---\n')) return 0;
  const i = text.indexOf('\n---', 4);
  if (i < 0) return 0;
  const nl = text.indexOf('\n', i + 4);
  return nl < 0 ? text.length : nl + 1;
}
// -> [{ line, done, text }] for unindented checkbox lines outside code blocks.
/** @param {unknown} text */
function readSteps(text) {
  const s = String(text || '').replace(/\r\n/g, '\n');
  const start = s.slice(0, frontmatterEnd(s)).split('\n').length - 1;
  const lines = s.split('\n');
  /** @type {{ line: number, done: boolean, text: string }[]} */
  const out = [];
  let fence = false;
  for (let i = start; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const m = STEP_RE.exec(lines[i]);
    if (m) out.push({ line: i, done: m[2] !== ' ', text: m[3] });
  }
  return out;
}
/** @param {unknown} text @param {number} line @param {boolean} done */
function setStepDone(text, line, done) {
  const lines = String(text).split('\n');
  const m = STEP_RE.exec(lines[line] || '');
  if (!m) return null;
  lines[line] = `${m[1]} [${done ? 'x' : ' '}] ${m[3]}`;
  return lines.join('\n');
}
// New step after the last step; with no steps yet, first in the body.
/** @param {unknown} text @param {unknown} title */
function addStep(text, title) {
  const s = String(text || '');
  const clean = String(title).replace(/\s+/g, ' ').trim();
  if (!clean) return s;
  const steps = readSteps(s);
  const line = `- [ ] ${clean}`;
  if (steps.length) {
    const lines = s.split('\n');
    let at = steps[steps.length - 1].line + 1;
    while (at < lines.length && /^\s{2,}\S/.test(lines[at])) at++; // keep its indented lines with it
    lines.splice(at, 0, line);
    return lines.join('\n');
  }
  const end = frontmatterEnd(s);
  const head = s.slice(0, end);
  const body = s.slice(end).replace(/^(?:[ \t]*\n)+/, '');
  if (!body.trim()) return `${head}${head ? '\n' : ''}${line}\n`;
  return `${head}${head ? '\n' : ''}${line}\n\n${body}`;
}
// The step line and its indented continuation lines.
/** @param {string[]} lines @param {number} line */
function stepBlock(lines, line) { let end = line + 1; while (end < lines.length && /^\s{2,}\S/.test(lines[end])) end++; return [line, end]; }
/** @param {unknown} text @param {number} line @param {number} dir */
function moveStep(text, line, dir) {
  const lines = String(text).split('\n');
  const steps = readSteps(text);
  const i = steps.findIndex((x) => x.line === line);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= steps.length) return null;
  const a = stepBlock(lines, steps[Math.min(i, j)].line); const b = stepBlock(lines, steps[Math.max(i, j)].line);
  if (a[1] !== b[0]) return null; // only swap neighbours that touch
  const first = lines.slice(a[0], a[1]); const second = lines.slice(b[0], b[1]);
  lines.splice(a[0], b[1] - a[0], ...second, ...first);
  return lines.join('\n');
}
/** @param {unknown} text @param {number} line */
function removeStep(text, line) {
  const lines = String(text).split('\n');
  if (!STEP_RE.test(lines[line] || '')) return null;
  const [a, b] = stepBlock(lines, line);
  lines.splice(a, b - a);
  return lines.join('\n');
}

/* ---- Dates with a clock time (task times v3, approved 2026-10-05) --------- */

const CLOCK_RE = '(\\d{1,2}(?::\\d{2})?\\s?(?:am|pm|a\\.m\\.|p\\.m\\.)|\\d{1,2}:\\d{2}|noon|midnight)';

// The typing box next to Starts and Due, and the one in the date-and-time
// picker: "tomorrow at 4pm", "next wednesday afternoon", "oct 20 3:30pm",
// "noon", "tuesday 9". -> null (empty) | { error } | { day, time, half, ask, kept }.
//  - The clock time is cut first, then a half-day word, then the rest is the
//    day (parseDayWord, so "next tuesday" on a Monday is the Tuesday after).
//  - No day typed: the task's current day (cur.day), else today ("tonight": today).
//  - Only a day typed: the task keeps its clock time (kept: true), the same as
//    a move to another day.
//  - "tuesday 9" (a bare hour): the day is kept and saved; ask: true says to
//    add am or pm for a time.
//  - A clock time sets the half (before 1 PM is Morning). Starts takes no
//    half-day word: it means "not before then", with or without a time.
/** @typedef {{ error?: string, day?: string, time?: string | null, half?: 'am' | 'pm' | null, ask?: boolean, kept?: boolean }} WhenRead */
/** @param {unknown} text @param {string} today @param {{ day?: string | null, time?: string | null } | null} [cur] @param {string} [kind] @returns {WhenRead | null} */
function parseWhen(text, today, cur, kind) {
  let s = ` ${String(text || '').toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (!s.trim()) return null;
  const c = cur || {};
  /** @type {string | null | undefined} */
  let time = null;
  /** @type {'am' | 'pm' | null} */
  let half = null;
  let tonight = false; let ask = false;
  /** @param {RegExpExecArray} m */
  const cutAt = (m) => { s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; };
  let m = new RegExp(`\\s(?:at\\s)?${CLOCK_RE}(?=\\s)`).exec(s);
  if (m) { time = parseClock(m[1]); if (!time) return { error: 'time' }; cutAt(m); }
  m = /\s(?:in the |this )?(morning|afternoon|evening|tonight)(?=\s)/.exec(s);
  if (m) { half = m[1] === 'morning' ? 'am' : 'pm'; tonight = m[1] === 'tonight'; cutAt(m); }
  let rest = s.replace(/\s+/g, ' ').trim().replace(/^on /, '').replace(/(?:^| )at$/, '').trim();
  let day = rest ? parseDayWord(rest, today) : null;
  if (rest && !day) {
    const b = /^(.*?)\s*(?:\bat )?(\d{1,2})$/.exec(rest);
    const before = b ? b[1].replace(/(?:^| )at$/, '').trim() : '';
    if (b && Number(b[2]) <= 24 && (!before || parseDayWord(before, today))) { day = before ? parseDayWord(before, today) : null; ask = true; rest = before; }
    else return { error: 'day' };
  }
  if (!day) day = tonight ? today : (c.day || today);
  let kept = false;
  if (!time && !half && c.time) { time = c.time; kept = true; }
  if (time) half = halfOfTime(time);
  if (kind === 'start' && half && !time) return { error: 'start-half' };
  return { day, time, half, ask, kept };
}

// "Thu, Oct 8" with "(today)" / "(tomorrow)", and the year when it isn't this one.
/** @param {string} day @param {string} today */
function dayLong(day, today) {
  const { m, d, y } = partsOf(day);
  const base = `${WEEKDAYS_SHORT[weekdayOf(day)]}, ${MONTHS_SHORT[m - 1]} ${d}${y !== Number(today.slice(0, 4)) ? ` ${y}` : ''}`;
  return base + (day === today ? ' (today)' : day === addDays(today, 1) ? ' (tomorrow)' : '');
}
/** @param {unknown} h */
function capHalf(h) { return h === 'am' ? 'Morning' : h === 'pm' ? 'Afternoon' : ''; }

// When a reminder rings: { day, time } moved `before` minutes earlier.
/** @param {string} day @param {string} time @param {unknown} before */
function ringAt(day, time, before) {
  const [h, mi] = time.split(':').map(Number);
  const total = h * 60 + mi - (Number(before) || 0);
  const dd = Math.floor(total / 1440); const m = total - dd * 1440;
  return { day: addDays(day, dd), time: `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}` };
}
// '4:15 PM', or 'Wed 4:30 PM' when it rings on another day than `day`.
/** @param {string} day @param {string} time @param {unknown} before */
function ringText(day, time, before) {
  const r = ringAt(day, time, before);
  return `${r.day !== day ? `${WEEKDAYS_SHORT[weekdayOf(r.day)]} ` : ''}${timeText(r.time)}`;
}
// "reminder at 4:15 PM (15 min before)" / "reminder at 4:30 PM" / "no reminder".
/** @param {string} day @param {string} time @param {number | null} before */
function reminderLine(day, time, before) {
  if (before == null) return 'no reminder';
  return `reminder at ${ringText(day, time, before)}${before ? ` (${reminderWords(before)})` : ''}`;
}

// The orange "what will be saved" line under a typing box and in the picker.
// Only a due time rings (and a repeating task's start time, each time).
// rem: the reminder that will be kept (minutes before, null = none); left out = at the time.
/** @param {WhenRead | null} r @param {string} kind @param {string} today @param {boolean} [repeating] @param {number | null} [rem] */
function whenPreview(r, kind, today, repeating, rem) {
  if (!r) return '';
  if (r.error === 'day') return "Didn't catch the day. Try: tomorrow at 4pm, next tuesday 9am, oct 20";
  if (r.error === 'time') return "Didn't catch the time. Try: 4pm, 9:30am, noon";
  if (r.error === 'start-half') return 'Starts takes a clock time (9am), not morning or afternoon';
  const due = kind === 'due';
  const before = rem === undefined ? 0 : rem;
  const parts = [`${due ? 'Due' : 'Starts'} ${dayLong(/** @type {string} */ (r.day), today)}${r.time ? `, ${timeText(r.time)}` : ''}`];
  if (due && r.time && repeating) parts.push(capHalf(halfOfTime(r.time)), "a repeating task rings at its start time");
  else if (due && r.time) parts.push(capHalf(halfOfTime(r.time)), reminderLine(r.day, r.time, before));
  else if (due && r.half) parts.push(`${capHalf(r.half)}, no set time`, 'no reminder');
  else if (due) parts.push('Any time', 'no reminder');
  else if (!due && r.time) parts.push(repeating ? (before == null ? 'no reminder' : `rings at ${ringText(r.day, r.time, before).replace(/^\w{3} /, '')}${before ? ` (${reminderWords(before)})` : ''} each time`) : 'no reminder (reminders ring at the due time)');
  if (r.ask) parts.push(r.time ? `keeps ${timeText(r.time)}; add am or pm to change it` : 'add am or pm for a time');
  return parts.join(' · ');
}
/** @type {[string, string][]} */
const REPEAT_PRESETS = [
  ['', "Doesn't repeat"], ['FREQ=DAILY', 'Every day'], ['FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', 'Every weekday (Mon to Fri)'],
  ['FREQ=WEEKLY', 'Every week on this day'], ['FREQ=WEEKLY;INTERVAL=2', 'Every 2 weeks'], ['FREQ=MONTHLY', 'Every month on this date'], ['FREQ=YEARLY', 'Every year'],
];
/** @param {unknown} raw */
function ruleBody(raw) { return String(raw || '').replace(/DTSTART(?:;[^:]*)?:[^;]+;?/i, '').replace(/^RRULE:/i, '').replace(/^;/, '').trim(); }

/* ---- small display helpers ----------------------------------------------- */
/** @param {string} day */
function longDay(day) { const { y, m, d } = partsOf(day); return `${MONTHS_SHORT[m - 1]} ${d}, ${y}`; }
/** @param {string} month */
function monthGrid(month) { const first = `${month}-01`; const mon = addDays(first, -((weekdayOf(first) + 6) % 7)); return Array.from({ length: 42 }, (_, i) => addDays(mon, i)); }
/** @param {string} month @param {number} n */
function shiftMonth(month, n) { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`; }
/** @param {string} month */
function monthTitle(month) { const [y, m] = month.split('-').map(Number); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}`; }
/** @param {string} today */
function nextMonday(today) { return addDays(today, ((8 - weekdayOf(today)) % 7) || 7); }

// Body of a project note for the page: frontmatter dropped, and the
// project-tasks list embed (this page already lists the tasks) left out.
/** @param {unknown} text */
function projectBodyForPage(text) {
  const s = String(text || '').replace(/\r\n/g, '\n');
  let body = s.slice(frontmatterEnd(s));
  body = body.replace(/^[ \t]*!\[\[[^\]]*\.base(?:#[^\]]*)?\]\][ \t]*$/gm, '');
  body = body.replace(/^## Tasks[ \t]*\n(?:[ \t]*\n)*(?=## |$)/m, '');
  return body.replace(/\n{3,}/g, '\n\n').trim();
}

// Project notes (spec: project notes panel). The "## Notes" section of a project note: from the
// end of its heading line to the next # or ## heading (### entries stay inside), code blocks and
// frontmatter skipped. -> { start, end } character offsets, or null when the note has none.
/** @param {string} s */
function notesSectionRange(s) {
  const fm = frontmatterEnd(s);
  let pos = 0; let fence = false; let start = -1;
  for (const line of s.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && pos >= fm) {
      if (start < 0) { if (/^##[ \t]+Notes[ \t]*\r?$/i.test(line)) start = pos + line.length; }
      else if (/^#{1,2}[ \t]/.test(line)) return { start, end: pos };
    }
    pos += line.length + 1;
  }
  return start < 0 ? null : { start, end: s.length };
}
// The note text with a new dated entry as the last one under "## Notes" ("## Notes" added at the
// end when missing). Only adds text: every existing character stays where it was.
const NOTE_ESCAPE = /^(#{1,6}(?=\s|$)|```|~~~|%%|<!--|\$\$)/;
/** @param {unknown} text @param {string} day @param {unknown} note */
function appendProjectNote(text, day, note) {
  const s = String(text || '');
  // One line, as typed; a leading heading, code fence, comment or math opener is escaped with "\" so it
  // can't end the section or swallow the rest of the note (projectNotes drops the "\" again on read).
  const line = String(note || '').replace(/\s*\n\s*/g, ' ').trim().replace(NOTE_ESCAPE, '\\$1');
  const entry = `### [[${day}]]\n${line}`;
  const r = notesSectionRange(s);
  if (!r) return `${s}${s && !s.endsWith('\n') ? '\n' : ''}${s.trim() ? '\n' : ''}## Notes\n\n${entry}\n`;
  let at = r.end;
  while (at > r.start && /\s/.test(s[at - 1])) at--;
  return `${s.slice(0, at)}\n\n${entry}${at === s.length ? '\n' : ''}${s.slice(at)}`;
}
// The entries under "## Notes", newest first: one per ### heading, its date the first [[YYYY-MM-DD]]
// link in the heading, its text the rest of the heading, or (when that's empty) its first paragraph.
/** @param {unknown} text */
function projectNotes(text) {
  const s = String(text || '').replace(/\r\n/g, '\n');
  const r = notesSectionRange(s);
  if (!r) return [];
  /** @typedef {{ day: string, title: string, body: string[] }} NoteEntry */
  /** @type {NoteEntry[]} */
  const out = [];
  /** @type {NoteEntry | null} */
  let cur = null;
  let fence = false;
  for (const line of s.slice(r.start, r.end).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    const h = !fence && /^###[ \t]+(.*)$/.exec(line);
    if (h) {
      const d = /\[\[(\d{4}-\d{2}-\d{2})(?:\|[^\]]*)?\]\]/.exec(h[1]);
      cur = { day: d ? d[1] : '', title: (d ? h[1].replace(d[0], '') : h[1]).replace(/^[\s—–:-]+/, '').trim(), body: [] };
      out.push(cur);
    } else if (cur && !fence) cur.body.push(line.trim().replace(/^\\(?=#|```|~~~|%%|<!--|\$\$)/, ''));
  }
  /** @param {string[]} b */
  const para = (b) => { const rest = b.slice(Math.max(0, b.findIndex(Boolean))); const j = rest.indexOf(''); return (j < 0 ? rest : rest.slice(0, j)).join(' '); };
  // File order is oldest first; newest first by date, same-day entries latest-added first, undated last.
  return out.map((e) => ({ day: e.day, text: e.title || para(e.body) })).reverse().sort((a, b) => b.day.localeCompare(a.day));
}
const NOTES_PREVIEW = 3;

// The "Blocked by" / "Blocks" picker on a task card. Every candidate is listed
// (no cap): the task's own project first (A to Z), then the other projects
// (by project name, then A to Z; Inbox tasks last). A search narrows both
// groups. Which rows are greyed out is decided by the caller, not here.
/** @template {{ title: string, projectKey?: string | null, project?: string | null }} C @param {C[]} cands @param {string | null | undefined} projectKey @param {unknown} query */
function depPickGroups(cands, projectKey, query) {
  const q = String(query || '').trim().toLowerCase();
  /** @param {unknown} a @param {unknown} b */
  const az = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base' });
  const hit = cands.filter((c) => !q || String(c.title).toLowerCase().includes(q));
  const mine = projectKey ? hit.filter((c) => c.projectKey === projectKey).sort((a, b) => az(a.title, b.title)) : [];
  const others = hit.filter((c) => !projectKey || c.projectKey !== projectKey)
    .sort((a, b) => (!a.projectKey) - (!b.projectKey) || az(a.project || a.projectKey, b.project || b.projectKey) || az(a.title, b.title));
  return { mine, others };
}

// The picker offers "Create task" when the typed text is not exactly (any case) a listed task's title.
// The task project pickers (task card, Inbox): "Areas" (A to Z), then "Projects" (`keep` filters
// and `order` sorts them). One Areas list on top reads clearer than a Work / Personal split. -> [{ label, notes }]
/** @param {(ProjNote | AreaNote)[]} notes @param {unknown} query @param {(p: ProjNote) => boolean} keep @param {(a: ProjNote, b: ProjNote) => number} order */
function projectPickGroups(notes, query, keep, order) {
  const q = String(query || '').trim().toLowerCase();
  /** @param {ProjNote | AreaNote} x */
  const hit = (x) => !q || x.name.toLowerCase().includes(q);
  const areas = notes.filter((x) => x.isArea && hit(x)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const projects = /** @type {ProjNote[]} */ (notes.filter((x) => !x.isArea)).filter((x) => keep(x) && hit(x)).sort(order);
  /** @type {{ label: string, notes: (ProjNote | AreaNote)[] }[]} */
  const groups = [{ label: 'Areas', notes: areas }, { label: 'Projects', notes: projects }];
  return groups.filter((g) => g.notes.length);
}

// One picker row: the name, a check mark on the task's own project or area, and the status of a
// project that is waiting, blocked or in the backlog (no "area" or "paused" label).
/** @param {HTMLElement} host @param {ProjNote | AreaNote} p @param {string | null | undefined} currentKey @param {(p: ProjNote | AreaNote) => void} onPick */
function projectPickRow(host, p, currentKey, onPick) {
  const b = el(host, 'button', 'a4pj-pop-q'); el(b, 'span', null, p.name);
  if (p.key === currentKey) { b.setAttr('aria-current', 'true'); setIcon(el(b, 'span', 'a4pj-k a4pj-k-cur'), 'check'); } else if (!p.isArea && p.status !== 'active' && p.status !== 'paused') el(b, 'span', 'a4pj-k', p.status);
  b.addEventListener('click', () => onPick(p));
}

/** @param {unknown} query @param {{ title: unknown }[]} listed */
function depCreateOffer(query, listed) {
  const q = String(query || '').trim();
  return q && !listed.some((c) => String(c.title).trim().toLowerCase() === q.toLowerCase()) ? q : null;
}

const TEXT_TASK_CONFIRM_OVER = 20; // more lines than this in one go asks "Create N tasks?" first

const logic = {
  depPickGroups, depCreateOffer, projectPickGroups,
  engineConfig, snapshotTaskNotes, isCompletedIn, completedStatusesOf, tnTimestamp, tnDatePart, tnTaskOf, ruleOfTask, instancesBetween, nextUncompleted, nextDates,
  addDtstart, updateDtstart, owningDay, actionDay, applyRecurringToggle, applyProperty, applyArchive, planCreate, createContent, titleForFilename, titleForStorage,
  sanitizeForFilename, readTask, isOpenTask, isBlockedTask, blockerLinks, blockerHolds, openBlockersOf, isLaterTask, isOverdueTask, isLateTask, isInboxTask, isSomeday, applySomeday, sortOpenTasks, readProject, readArea, linkAreas, areaList, areaStats, areaNote, applyToArea, applyToProject, projectStats, overviewGroups, closedProjects, isOpenProject, sphereTasks,
  searchTasks, findTasks, findNote, findMark, doneGroups, applyProjectStatus, projectLinkFor,
  ACTIVITY_CAP, addActivity, normalizeSettings, BOARD_COLUMNS, onBoard, goalGroups, okItems, aiShares, pctText, isHighShare, TASK_COLUMNS, taskColumn, taskColumns, taskBoardRows, taskColumnCards, firstBodyLine, plainLine, appendProjectNote, projectNotes, stampText, PROJECT_STATUSES, statusRoute, applyPlainStatus, ideaNote, fieldsOf, undoFields, statusOf, applyColdStorage, restoreTarget, applyRestore, hasGoalLink, applyPromote, applyProjectLink, readSteps, setStepDone, addStep, moveStep, removeStep, parseDayWord, understand, quickAddChips, quickAddPlan,
  repeatRule, repeatWords, firstOccurrence, ruleBody, parseClock, parseWhen, whenPreview, whenValue, dayLong, saveWhen, whenToast, whenPickerOpts, shortDay, monthGrid, shiftMonth, nextMonday, projectBodyForPage, projectKeyOf, priorityWeight,
  // shared (also exported by a4-today / a4-planner)
  timeOf, ruleTimeOf, halfOfTime, timeText, onDay, movedDate, untimedSlot,
  REMINDER_CHOICES, ringField, offsetMinutes, offsetIso, reminderOf, reminderShort, reminderWords,
  ringTimeOf, reminderEntry, applyReminder, applyReminderDefault, retargetReminders, ringAt, ringText, reminderLine, reminderAfter, parseReminderText,
  colorMap, linkDateText, taskLinkView, wikilinksIn, lineTaskTitle, lineTaskSkip, markAt, relocateLines, textTaskProject, selectedLines, TEXT_TASK_CONFIRM_OVER,
  parseRRule, occursOn, applyMove, orderForInsert, taskFromFrontmatter, taskTitleOf, isTaskDone, taskOnDay, sortByOrder, addDays, dayOf, toDayStr,
};

/* ========================================================================== *
 * The engine (Obsidian side): reads the vault, writes like TaskNotes
 * ========================================================================== */

class TaskEngine {
  /** @param {ProjectsPlugin} plugin */
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.busy = new Set();
    this.api = this.makeApi();
  }

  /** @returns {TaskNotesPlugin | null | undefined} */
  tn() { const p = this.app.plugins && this.app.plugins.plugins; return p ? /** @type {TaskNotesPlugin | undefined} */ (p.tasknotes) : null; }
  // TaskNotes' live settings when it is loaded, else the copy we kept.
  cfg() {
    const tn = this.tn();
    if (tn && tn.settings && tn.settings.fieldMapping) return engineConfig(tn.settings);
    return engineConfig(this.plugin.settings.tnSnapshot);
  }
  now() { return new Date(); }
  today() { return dayOf(this.now()); }
  /** @param {Date} [d] */
  stamp(d) { return tnTimestamp(d || this.now()); }
  /** @param {string} path */
  file(path) { const f = this.app.vault.getAbstractFileByPath(path); return f instanceof TFile ? f : null; }
  // A note's frontmatter; a task note's under LifeWorld's property names (Settings › Your vault).
  /** @param {TFile} file */
  fm(file) { const c = this.app.metadataCache.getFileCache(file); const fm = /** @type {Fm | null} */ ((c && c.frontmatter) || null); return file && inTaskFolders(file.path) ? readable(fm) : fm; }

  /* ---- reading ---------------------------------------------------------- */

  /** @param {boolean} [withArchive] */
  collectTasks(withArchive) {
    const cfg = this.cfg();
    /** @type {ProjTask[]} */
    const out = [];
    /** @param {TFolder} folder @param {boolean} inArchive */
    const walk = (folder, inArchive) => {
      for (const c of folder.children || []) {
        if (c instanceof TFolder) walk(c, inArchive);
        else if (c instanceof TFile && c.extension === 'md') {
          const cache = this.app.metadataCache.getFileCache(c);
          const t = readTask(readable(/** @type {Fm | null} */ (cache && cache.frontmatter)), c.path, c.basename, cfg, inArchive);
          if (!t) continue;
          const items = (cache && cache.listItems) || [];
          const steps = items.filter((li) => li.task !== undefined && li.parent < 0);
          t.steps = { total: steps.length, done: steps.filter((li) => li.task !== ' ').length };
          t.openBlockers = !t.archived && t.blockedBy.length && isOpenTask(t, cfg) ? this.openBlockers(t) : [];
          out.push(t);
        }
      }
    };
    const root = this.app.vault.getAbstractFileByPath(cfg.tasksFolder);
    if (root instanceof TFolder) walk(root, false);
    if (withArchive) { const ar = this.app.vault.getAbstractFileByPath(cfg.archiveFolder); if (ar instanceof TFolder && ar.path !== root?.path) walk(ar, true); }
    return out;
  }

  // The projects folder in one walk: { projects (each with its area, linkAreas), areas }.
  collectNotes() {
    /** @type {(ProjNote & { mtime?: number })[]} */
    const projects = [];
    /** @type {(AreaNote & { mtime?: number })[]} */
    const areas = [];
    const root = this.app.vault.getAbstractFileByPath(vaultFolders.projects);
    if (!(root instanceof TFolder)) return { projects, areas };
    for (const c of root.children || []) {
      if (!(c instanceof TFile) || c.extension !== 'md') continue;
      const fm = this.fm(c);
      const p = /** @type {(ProjNote & { mtime?: number }) | null} */ (readProject(fm, c.path, c.basename));
      if (p) { p.mtime = c.stat ? c.stat.mtime : 0; projects.push(p); continue; }
      const a = /** @type {(AreaNote & { mtime?: number }) | null} */ (readArea(fm, c.path, c.basename));
      if (a) { a.mtime = c.stat ? c.stat.mtime : 0; areas.push(a); }
    }
    linkAreas(projects, areas, (link, from) => { const f = this.app.metadataCache.getFirstLinkpathDest(link, from); return f instanceof TFile ? f.path : null; });
    return { projects, areas };
  }
  collectProjects() { return this.collectNotes().projects; }
  collectAreas() { return this.collectNotes().areas; }
  // The project or area a task's projectKey names (tasks match by note name), or null.
  /** @param {string | null | undefined} key */
  noteForKey(key) { if (!key) return null; const n = this.collectNotes(); return n.projects.find((p) => p.key === key) || n.areas.find((a) => a.key === key) || null; }

  /** @param {unknown} file */
  isTaskFile(file) {
    if (!(file instanceof TFile) || file.extension !== 'md') return false;
    const cfg = this.cfg();
    const fm = this.fm(file);
    if (!fm || !asList(fm.tags).map(String).includes(cfg.taskTag)) return false;
    return file.path.startsWith(`${cfg.tasksFolder}/`) || file.path.startsWith(`${cfg.archiveFolder}/`);
  }

  /* ---- dependencies (TaskNotes' blockedBy; "Blocks" is computed) ------- */

  completedStatuses() { return completedStatusesOf(this.cfg()); }
  depField() { return this.cfg().F.blockedBy || 'blockedBy'; }
  // The task note a blockedBy link leads to (null when it leads nowhere).
  /** @param {string} link @param {string} sourcePath */
  linkDest(link, sourcePath) { const f = this.app.metadataCache.getFirstLinkpathDest(link, sourcePath); return f instanceof TFile ? f : null; }
  /** @param {string} path */
  linksOf(path) { const f = this.file(path); const fm = f ? this.fm(f) : null; return fm ? blockerLinks({ blockedBy: fm[this.depField()] }) : []; }
  // Blockers that still hold, for any item with .path and .blockedBy.
  /** @param {{ path: string, blockedBy: string[] }} item */
  openBlockers(item) { return openBlockersOf(this.app, item, this.completedStatuses()); }
  // For the card: every entry, finished or not; a link to a deleted note is listed as missing.
  /** @param {string} path */
  blockerEntries(path) {
    const done = this.completedStatuses();
    return this.linksOf(path).map((link) => {
      const f = this.linkDest(link, path);
      if (!f) return { link, path: null, title: wikilinkLabel(`[[${link}]]`) || link, missing: true, holds: false };
      const fm = this.fm(f);
      return { link, path: f.path, title: taskTitleOf(fm, f.basename, this.cfg().F.title), missing: false, holds: blockerHolds(fm, f.path, done) };
    });
  }
  // Tasks whose blockedBy leads to `path` (the "Blocks" list), A to Z.
  /** @param {string} path */
  waitingOn(path) {
    const done = this.completedStatuses();
    /** @type {{ path: string, title: string, holds: boolean }[]} */
    const out = [];
    for (const t of this.collectTasks(false)) {
      if (t.path === path) continue;
      if ((t.blockedBy || []).some((l) => { const f = this.linkDest(l, t.path); return f && f.path === path; })) {
        const fm = this.fm(/** @type {TFile} */ (this.file(t.path)));
        out.push({ path: t.path, title: t.title, holds: blockerHolds(fm, t.path, done) });
      }
    }
    return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }
  // Open tasks that wait on `path` and on nothing else still open: ticking `path` frees them.
  /** @param {string} path */
  freedBy(path) {
    return this.collectTasks(false).filter((t) => isOpenTask(t, this.cfg()) && t.blockedBy && t.blockedBy.length)
      .filter((t) => { const ob = this.openBlockers(t); return ob.length === 1 && ob[0].path === path; });
  }
  // Would "waiting blocked by blocker" close a circle? Walks the blocker's own
  // blockers (all of them, finished or not); a loop already in the files ends the walk.
  /** @param {string} waitingPath @param {string} blockerPath */
  wouldLoop(waitingPath, blockerPath) {
    if (waitingPath === blockerPath) return true;
    /** @type {Set<string>} */
    const seen = new Set();
    /** @param {string} p @returns {boolean} */
    const walk = (p) => {
      if (p === waitingPath) return true;
      if (seen.has(p)) return false;
      seen.add(p);
      for (const l of this.linksOf(p)) { const f = this.linkDest(l, p); if (f && walk(f.path)) return true; }
      return false;
    };
    return walk(blockerPath);
  }
  // TaskNotes' entry for a new blocker, as its formatDependencyLink + serializeDependencies write it.
  /** @param {TFile} blockerFile @param {string} sourcePath */
  depEntry(blockerFile, sourcePath) { return { uid: `[[${this.app.metadataCache.fileToLinktext(blockerFile, sourcePath, true)}]]`, reltype: 'FINISHTOSTART' }; }
  /** @param {string} waitingPath @param {string} blockerPath */
  async addBlocker(waitingPath, blockerPath) {
    const bf = this.file(blockerPath);
    if (!bf || !this.file(waitingPath)) throw new Error('That task note is gone.');
    if (this.wouldLoop(waitingPath, blockerPath)) throw new Error("Can't: that would make a circle.");
    const F = this.depField(); const now = this.now();
    return this.write(waitingPath, (fm) => {
      const list = asList(fm[F]).slice();
      if (list.some((e) => { const l = blockerLinks({ blockedBy: [e] })[0]; const f = l ? this.linkDest(l, waitingPath) : null; return f && f.path === blockerPath; })) return false;
      list.push(this.depEntry(bf, waitingPath));
      fm[F] = list;
      fm[this.cfg().F.dateModified] = tnTimestamp(now);
      return true;
    });
  }
  // The picker's "Create task" row: a new task (the plugin's own create, so TaskNotes' or built-in
  // format, default status, nothing else) in projectPath, then linked as if picked. Undo takes both back.
  /** @param {{ path: string }} t @param {string} mode @param {string} title @param {string | null} [projectPath] */
  async createAndLink(t, mode, title, projectPath) {
    /** @type {NewTaskInput} */
    const input = { title };
    if (projectPath) input.projects = [projectLinkFor(projectPath)];
    const made = await this.plugin.createTask(input);
    const p = made && made.result && made.result.path;
    if (!p || !this.file(p)) throw new Error('The new task note was not found after creating it.');
    const link = mode === 'by' ? await this.addBlocker(t.path, p) : await this.addBlocker(p, t.path);
    return { result: made.result, undo: made.undo ? async () => { if (link && link.undo) await link.undo(); await made.undo(); } : null };
  }
  // Removes the entries that lead to blockerPath (or, for a deleted note, carry that link).
  /** @param {string} waitingPath @param {string | null} blockerPath @param {string} [link] */
  async removeBlocker(waitingPath, blockerPath, link) {
    const F = this.depField(); const now = this.now();
    return this.write(waitingPath, (fm) => {
      const list = asList(fm[F]);
      const keep = list.filter((e) => {
        const l = blockerLinks({ blockedBy: [e] })[0];
        if (!l) return true;
        const f = this.linkDest(l, waitingPath);
        return blockerPath ? !(f && f.path === blockerPath) : !(l === link && !f);
      });
      if (keep.length === list.length) return false;
      if (keep.length) fm[F] = keep; else delete fm[F];
      fm[this.cfg().F.dateModified] = tnTimestamp(now);
      return true;
    });
  }

  /* ---- writing (each returns an undo function) --------------------------- */

  // Runs `fn` on the frontmatter and remembers what the touched keys held
  // before, so Undo can put them back through the frontmatter API too.
  // keepOrder: Undo also puts a removed key back in its old place (rename).
  /** @template R @param {string} path @param {(fm: Fm) => R} fn @param {boolean} [keepOrder] @returns {Promise<Undoable<R | undefined>>} */
  async write(path, fn, keepOrder) {
    if (isExtPath(path)) throw new Error('This task lives outside a task note: change it where it lives.');
    const file = this.file(path);
    if (!file) throw new Error('That task note is gone.');
    /** @type {Record<string, { v: unknown } | null> | null} */
    let before = null;
    /** @type {R | undefined} */
    let result;
    /** @type {string[] | null} */
    let order = null;
    await this.app.fileManager.processFrontMatter(file, (/** @type {Fm} */ fm) => {
      const parsed = /** @type {unknown} */ (JSON.parse(JSON.stringify(fm)));
      const copy = /** @type {Fm} */ (parsed);
      order = Object.keys(copy);
      result = writable(fm, fn);
      const keys = new Set([...Object.keys(copy), ...Object.keys(fm)]);
      const was = /** @type {Record<string, { v: unknown } | null>} */ ({});
      before = was;
      for (const k of keys) if (JSON.stringify(copy[k]) !== JSON.stringify(fm[k])) was[k] = Object.prototype.hasOwnProperty.call(copy, k) ? { v: copy[k] } : null;
    });
    const undo = async () => {
      const f = this.file(path);
      if (!f) return;
      await this.app.fileManager.processFrontMatter(f, (/** @type {Fm} */ fm) => {
        for (const [k, b] of Object.entries(before || {})) { if (b) fm[k] = b.v; else delete fm[k]; }
        if (!keepOrder || !order) return;
        const now = { ...fm };
        for (const k of Object.keys(fm)) delete fm[k];
        for (const k of order) if (Object.prototype.hasOwnProperty.call(now, k)) fm[k] = now[k];
        for (const k of Object.keys(now)) if (!Object.prototype.hasOwnProperty.call(fm, k)) fm[k] = now[k];
      });
    };
    return { result, undo };
  }

  /** @param {string} path */
  async complete(path) {
    const cfg = this.cfg();
    const fm0 = this.fm(/** @type {TFile} */ (this.file(path) || {}));
    if (fm0 && isCompletedIn(cfg, statusString(fm0[cfg.F.status]))) return { result: null, undo: async () => {} };
    return this.setStatus(path, firstCompletedStatus(cfg));
  }
  /** @param {string} path */
  async uncomplete(path) {
    const cfg = this.cfg();
    const fm0 = this.fm(/** @type {TFile} */ (this.file(path) || {}));
    if (fm0 && !isCompletedIn(cfg, statusString(fm0[cfg.F.status]))) return { result: null, undo: async () => {} };
    return this.setStatus(path, cfg.defaultStatus);
  }
  /** @param {string} path @param {string} status */
  async setStatus(path, status) {
    const cfg = this.cfg();
    const now = this.now();
    const w = await this.write(path, (fm) => applyProperty(fm, cfg, 'status', status, { day: dayOf(now), stamp: tnTimestamp(now) }));
    const prev = this.plugin.settings.archiveQueue.find((x) => x.taskPath === path);
    const queued = await this.plugin.archiveQueueOnStatus(path, status, cfg, now);
    // Undo puts back an auto-archive this change cancelled (e.g. a Done task moved out of Done).
    return { result: w.result, undo: async () => { await w.undo(); if (queued || prev) await this.plugin.cancelArchive(path, prev); } };
  }
  /** @param {string} path @param {string} prop @param {unknown} value */
  async setProperty(path, prop, value) {
    const cfg = this.cfg();
    const now = this.now();
    if (prop === 'status') return this.setStatus(path, /** @type {string} */ (value));
    return this.write(path, (fm) => applyProperty(fm, cfg, prop, value, { day: dayOf(now), stamp: tnTimestamp(now) }));
  }
  // Repeating task: tick one occurrence (no day = TaskNotes' current one).
  /** @param {string} path @param {string | null} [day] */
  async toggleInstance(path, day) {
    const cfg = this.cfg();
    const now = this.now();
    const fm0 = this.fm(/** @type {TFile} */ (this.file(path) || {}));
    if (fm0 && !ruleOfTask(tnTaskOf(fm0, cfg.F))) throw new Error("This task's repeat rule can't be read here.");
    return this.write(path, (fm) => applyRecurringToggle(fm, cfg, { day: day || null, today: dayOf(now), stamp: tnTimestamp(now) }));
  }
  // The overdue roll: the same write as Today's; with "Just plan it" a past plan comes along too.
  /** @param {string} path @param {string} day @param {string | null} half @param {number} order */
  async move(path, day, half, order) {
    return this.write(path, (fm) => { applyMove(fm, day, half, order); if (!planning.setsDue && fm.planned_day && /** @type {string} */ (toDayStr(fm.planned_day)) < day) fm.planned_day = day; });
  }
  // Someday (mockup approved 2026-10-06; GL-002 status `someday`):
  // shared applySomeday plus dateModified, as any status change. Undo puts
  // the removed due date back in its old place.
  /** @param {string} path */
  async someday(path) {
    const cfg = this.cfg();
    const now = this.now();
    return this.write(path, (fm) => { applySomeday(fm); fm[cfg.F.dateModified] = tnTimestamp(now); }, true);
  }
  // The day comes off, Due too (0.1.16, as the Planner): the caller's toast offers Undo.
  /** @param {string} path */
  async unschedule(path) {
    return this.write(path, (fm) => { applyUnschedule(fm, planning.setsDue); });
  }
  /** @param {string} path @param {string | null | undefined} projectPath */
  async setProject(path, projectPath) {
    const cfg = this.cfg();
    const now = this.now();
    return this.write(path, (fm) => { applyProjectLink(fm, cfg.F, projectPath ? projectLinkFor(projectPath) : null); fm[cfg.F.dateModified] = tnTimestamp(now); });
  }
  // Due date, with or without a clock time ('YYYY-MM-DD' / 'YYYY-MM-DDTHH:MM').
  // half: undefined leaves planned_half (a time sets it: before 1 PM is
  // Morning); 'am' / 'pm' sets it; null removes it (Any time).
  // reminder: minutes before (0 = at the time), null = none, undefined = the
  // default (a first time rings "At the time"; anything else stays as it is).
  /** @param {string} path @param {string | null | undefined} value @param {string | null} [half] @param {number | null} [reminder] */
  async setDue(path, value, half, reminder) {
    const cfg = this.cfg();
    const now = this.now();
    return this.write(path, (fm) => {
      const had = ringTimeOf(fm);
      if (value && isSomeday(fm)) fm[cfg.F.status] = 'open'; // given a day: a normal task again
      applyProperty(fm, cfg, 'due', value || undefined, { day: dayOf(now), stamp: tnTimestamp(now) });
      const t = timeOf(value);
      if (t) fm.planned_half = halfOfTime(t);
      else if (half === 'am' || half === 'pm') fm.planned_half = half;
      else if (half === null && fm.planned_half != null) delete fm.planned_half;
      if (reminder === undefined) applyReminderDefault(fm, cfg.F, had, now.getTime());
      else if (ringTimeOf(fm)) applyReminder(fm, cfg.F, reminder, now.getTime());
    });
  }
  // The bell next to Due (or a repeating task's Starts): minutes before, or null for none.
  /** @param {string} path @param {number | null} before */
  async setReminder(path, before) {
    const cfg = this.cfg();
    const now = this.now();
    return this.write(path, (fm) => { if (applyReminder(fm, cfg.F, before, now.getTime())) fm[cfg.F.dateModified] = tnTimestamp(now); });
  }
  // Start date, with or without a clock time. A repeating task's start is its
  // rule's DTSTART (TaskNotes writes a time there as the local clock + Z) and
  // its current occurrence (`scheduled`) carries the same time.
  /** @param {string} path @param {string | null | undefined} value @param {number | null} [reminder] */
  async setStart(path, value, reminder) {
    const cfg = this.cfg();
    const fm0 = this.fm(/** @type {TFile} */ (this.file(path) || {})) || {};
    const rec0 = fm0[cfg.F.recurrence];
    const rec = typeof rec0 === 'string' && rec0.trim() ? rec0 : null;
    if (!rec && value && isSomeday(fm0)) { const now = this.now(); return this.write(path, (fm) => { fm[cfg.F.status] = 'open'; applyProperty(fm, cfg, 'scheduled', value, { day: dayOf(now), stamp: tnTimestamp(now) }); }); }
    if (!rec) return this.setProperty(path, 'scheduled', value || undefined);
    if (!value) throw new Error('A repeating task always has a first day.');
    const now = this.now();
    const t = timeOf(value);
    return this.write(path, (fm) => {
      const had = ringTimeOf(fm);
      if (isSomeday(fm)) fm[cfg.F.status] = 'open'; // a new start day brings a repeating someday task back
      fm[cfg.F.recurrence] = updateDtstart(/** @type {string | null | undefined} */ (fm[cfg.F.recurrence]), value);
      const old = toDayStr(fm[cfg.F.scheduled]);
      const nd = nextDates(tnTaskOf({ ...fm, [cfg.F.scheduled]: old ? whenValue(old, t) : value }, cfg.F), cfg.maintainDueOffset, dayOf(now));
      fm[cfg.F.scheduled] = nd.scheduled || value;
      if (t) fm.planned_half = halfOfTime(t);
      if (reminder === undefined) applyReminderDefault(fm, cfg.F, had, now.getTime());
      else if (ringTimeOf(fm)) applyReminder(fm, cfg.F, reminder, now.getTime());
      fm[cfg.F.dateModified] = tnTimestamp(now);
    });
  }
  // rule = RRULE body (no DTSTART) or '' to stop repeating.
  /** @param {string} path @param {string} rule */
  async setRepeat(path, rule) {
    const cfg = this.cfg();
    const now = this.now();
    const today = dayOf(now);
    return this.write(path, (fm) => {
      const F = cfg.F;
      const from = ringField(fm);
      if (!rule) {
        delete fm[F.recurrence];
        if (fm[F.scheduled] != null) delete fm[F.scheduled]; // TaskNotes' "current occurrence" pointer, not a start
      } else {
        const cur = typeof fm[F.recurrence] === 'string' ? explicitDtstart(fm[F.recurrence]) : null; // explicitDtstart takes unknown
        const from = cur || today;
        const first = firstOccurrence(rule, from);
        fm[F.recurrence] = `DTSTART:${first.replace(/-/g, '')};${rule}`;
        const nd = nextDates(tnTaskOf({ ...fm, [F.scheduled]: undefined }, F), cfg.maintainDueOffset, today);
        fm[F.scheduled] = nd.scheduled || first;
      }
      retargetReminders(fm, F, from, ringField(fm));
      fm[F.dateModified] = tnTimestamp(now);
    });
  }
  // New name for a task. The file takes the name (made safe for a file name,
  // as create does); the full text is kept in `title` only when the file name
  // could not carry it (a URL, a ":"), and a stale `title` is removed, so the
  // name shown is always the one typed. With "store title in file name" off,
  // only `title` changes. Undo puts back both the file name and `title`.
  /** @param {string} path @param {unknown} title */
  async rename(path, title) {
    const file = this.file(path);
    if (!file) throw new Error('That task note is gone.');
    const cfg = this.cfg(); const F = cfg.F;
    const raw = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '';
    if (!raw) return null;
    const stored = titleForStorage(raw);
    const name = cfg.storeTitleInFilename ? sanitizeForFilename(titleForFilename(raw)) : file.basename;
    const fm0 = this.fm(file) || {};
    if (stored === taskTitleOf(fm0, file.basename, F.title)) return null; // the name it already shows
    const has = Object.prototype.hasOwnProperty.call(fm0, F.title);
    const keep = !cfg.storeTitleInFilename || name !== stored;
    const fmChange = keep ? !(has && fm0[F.title] === stored) : has;
    if (name === file.basename && !fmChange) return null;
    const old = file.path;
    const target = `${file.parent ? file.parent.path + '/' : ''}${name}.md`;
    if (name !== file.basename) {
      if (this.app.vault.getAbstractFileByPath(target)) throw new Error('Another task already has that name.');
      await this.app.fileManager.renameFile(file, target);
    }
    const w = fmChange ? await this.write(target, (fm) => { if (keep) fm[F.title] = stored; else delete fm[F.title]; fm[F.dateModified] = this.stamp(); }, true) : null;
    return { result: target, undo: async () => {
      if (w) await w.undo();
      const f = this.file(target);
      if (target !== old && f && !this.app.vault.getAbstractFileByPath(old)) await this.app.fileManager.renameFile(f, old);
    } };
  }

  /** @param {NewTaskInput} input */
  async create(input) {
    const cfg = this.cfg();
    const now = this.now();
    // A new task with a time rings "At the time" unless a choice came with it (GL-002).
    const r0 = { due: input && input.due, scheduled: input && input.scheduled, recurrence: input && input.recurrence };
    if (input && input.reminders === undefined && ringTimeOf(r0)) input = { ...input, reminders: [reminderEntry(ringField(r0), 0, now.getTime())] };
    const plan = planCreate(input, cfg, tnTimestamp(now), dayOf(now));
    const folder = plan.folder;
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    /** @param {string} p */
    const exists = async (p) => !!this.app.vault.getAbstractFileByPath(p) || await this.app.vault.adapter.exists(p, false);
    /** @type {string | null} */
    let name = plan.base;
    if (await exists(`${folder}/${name}.md`)) {
      name = null;
      for (let i = 2; i <= 999; i++) if (!(await exists(`${folder}/${plan.base}-${i}.md`))) { name = `${plan.base}-${i}`; break; }
      if (!name) name = `${plan.base.substring(0, 50)}-${Date.now().toString(36)}`;
    }
    const path = `${folder}/${name}.md`;
    const content = createContent(plan, name, cfg, stringifyYaml);
    const file = await this.app.vault.create(path, content);
    return { result: { path: file.path, title: plan.title }, undo: async () => { const f = this.file(file.path); if (f) await this.app.fileManager.trashFile(f); } };
  }

  /* ---- steps (body checkboxes) ------------------------------------------ */

  /** @param {string} path @param {(text: string) => string | null} fn */
  async editBody(path, fn) {
    const file = this.file(path);
    if (!file) throw new Error('That task note is gone.');
    /** @type {string | null} */
    let before = null;
    /** @type {string | null} */
    let after = null;
    await this.app.vault.process(file, (text) => { const out = fn(text); if (out == null || out === text) return text; before = text; after = out; return out; });
    if (before == null) return { result: false, undo: async () => {} };
    return { result: true, undo: async () => { const f = this.file(path); if (f) await this.app.vault.process(f, (t) => (t === after ? before : t)); } };
  }
  /** @param {string} path */
  async steps(path) { const f = this.file(path); return f ? readSteps(await this.app.vault.cachedRead(f)) : []; }
  /** @param {string} path @param {number} line @param {boolean} done */
  toggleStep(path, line, done) { return this.editBody(path, (t) => setStepDone(t, line, done)); }
  /** @param {string} path @param {string} title */
  addStep(path, title) { return this.editBody(path, (t) => addStep(t, title)); }
  /** @param {string} path @param {number} line @param {number} dir */
  moveStep(path, line, dir) { return this.editBody(path, (t) => moveStep(t, line, dir)); }
  /** @param {string} path @param {number} line */
  removeStep(path, line) { return this.editBody(path, (t) => removeStep(t, line)); }

  /* ---- archive (AutoArchiveService.processItem + toggleArchive) --------- */

  /** @param {string} path */
  async archive(path) {
    const cfg = this.cfg();
    const file = this.file(path);
    if (!file) return true;
    await this.app.fileManager.processFrontMatter(file, (raw) => writable(raw, (fm) => applyArchive(fm, cfg, true, tnTimestamp(this.now()))));
    if (!cfg.moveArchivedTasks || !cfg.archiveFolder) return true;
    const target = `${cfg.archiveFolder}/${file.name}`;
    if (!this.app.vault.getAbstractFileByPath(cfg.archiveFolder)) await this.app.vault.createFolder(cfg.archiveFolder);
    if (this.app.vault.getAbstractFileByPath(target)) { new Notice(`"${file.basename}" is done, but the archive already has a note with that name, so it stays where it is.`); return true; }
    await this.app.fileManager.renameFile(file, target);
    return true;
  }

  /* ---- the TaskNotes-shaped surface Today and Planner call -------- */

  makeApi() {
    /** @param {string} path */
    const info = (path) => { const f = this.file(path); const fm = f ? this.fm(f) : null; const cfg = this.cfg(); return { path, status: fm ? statusString(fm[cfg.F.status]) : '', complete_instances: fm ? strList(fm[cfg.F.completeInstances]) : [] }; };
    // Frontmatter can read stale right after a write; return what we wrote.
    /** @param {string} path @param {() => Promise<unknown>} run */
    const after = async (path, run) => { await run(); return info(path); };
    return {
      apiVersion: 1,
      source: 'a4-projects',
      hasCapability: (/** @type {string} */ c) => ['tasks.read', 'tasks.write', 'recurring.write'].includes(c),
      lifecycle: { isReady: () => true },
      tasks: {
        complete: (/** @type {string} */ path) => after(path, () => this.complete(path)),
        uncomplete: (/** @type {string} */ path) => after(path, () => this.uncomplete(path)),
        create: async (/** @type {NewTaskInput | null | undefined} */ data) => { const r = await this.create(data || {}); return { ...info(r.result.path), path: r.result.path, title: r.result.title }; },
      },
      recurring: {
        toggleCompleteInstance: async (/** @type {string} */ path, /** @type {unknown} */ day) => {
          const r = await this.toggleInstance(path, day ? toDayStr(day) : null);
          const i = info(path);
          // The cache may lag the write by a moment: report the written list.
          const list = i.complete_instances.slice();
          if (r.result) { const has = list.includes(r.result.day); if (r.result.done && !has) list.push(r.result.day); if (!r.result.done && has) list.splice(list.indexOf(r.result.day), 1); }
          return { ...i, complete_instances: list };
        },
      },
    };
  }
}

/* ========================================================================== *
 * Plugin
 * ========================================================================== */

// "Where your tasks live", as drawn (mockup v6). Things only on a Mac (criterion 17).
/** @type {{ id: string, name: string, desc: string, key?: [string, string], tag?: string, mac?: boolean }[]} */
const SOURCES = [
  { id: 'builtin', name: 'LifeWorld tasks', desc: 'One note per task. Works with the Projects pages, repeats and reminders.' },
  { id: 'tasknotes', name: 'TaskNotes plugin', desc: 'Your TaskNotes tasks. TaskNotes must be turned on.' },
  { id: 'checkbox', name: 'Checkboxes in your notes', desc: 'Plain "- [ ]" lines in any note. Also reads the Tasks plugin\'s dates (📅 due, ⏳ scheduled) and priorities.' },
  { id: 'clickup', name: 'ClickUp', desc: 'Your ClickUp tasks for today and overdue. Ticking one closes it in ClickUp.', key: ['ClickUp key', 'In ClickUp: your avatar › Settings › Apps › API Token.'] },
  { id: 'todoist', name: 'Todoist', desc: 'Your Todoist tasks for today and overdue. Ticking one closes it in Todoist.', key: ['Todoist key', 'In Todoist: Settings › Integrations › Developer › API token.'] },
  { id: 'things', name: 'Things 3', tag: 'Mac only', desc: 'Your Things to-dos for today and overdue. Only offered on a Mac.', mac: true },
];

/** @param {unknown} raw @returns {ProjSettings} */
function normalizeSettings(raw) {
  const s = /** @type {Fm & { ui?: Fm }} */ (raw && typeof raw === 'object' ? raw : {});
  return /** @type {ProjSettings} */ ({
    // A saved Things choice is kept on a phone (it syncs back to the Mac); the phone shows a short note instead.
    source: SOURCES.some((x) => x.id === s.source) ? s.source : 'builtin',
    cbTag: typeof s.cbTag === 'string' ? s.cbTag : '', // Checkboxes: "Only lines with this tag"
    cuList: typeof s.cuList === 'string' ? s.cuList : '', // ClickUp: the list new tasks go to
    hideProps: s.hideProps !== false,
    okName: typeof s.okName === 'string' ? s.okName : '', // whose OK the board's first column collects
    tnSnapshot: s.tnSnapshot && typeof s.tnSnapshot === 'object' ? s.tnSnapshot : null,
    archiveQueue: Array.isArray(s.archiveQueue) ? /** @type {Fm[]} */ (s.archiveQueue).filter((x) => x && typeof x.taskPath === 'string' && Number.isFinite(x.archiveAfterTimestamp)) : [],
    ui: {
      closedOpen: !!(s.ui && s.ui.closedOpen),
      doneOpen: s.ui && s.ui.doneOpen && typeof s.ui.doneOpen === 'object' ? s.ui.doneOpen : {},
      later: s.ui && s.ui.later && typeof s.ui.later === 'object' ? s.ui.later : {},
      someday: s.ui && s.ui.someday && typeof s.ui.someday === 'object' ? s.ui.someday : {},
      // Projects page switches (spec 4): today's List + Projects until picked otherwise.
      view: s.ui && s.ui.view === 'board' ? 'board' : 'list',
      kind: s.ui && (s.ui.kind === 'tasks' || s.ui.kind === 'areas') ? s.ui.kind : 'projects',
      group: s.ui && s.ui.group === 'goal' ? 'goal' : 'status', // projects board: By status / By goal
    },
    activity: Array.isArray(s.activity) ? /** @type {Fm[]} */ (s.activity).filter((e) => e && Number.isFinite(e.at) && typeof e.text === 'string').slice(0, ACTIVITY_CAP) : [],
  });
}

/* ========================================================================== *
 * Task links (0.6.0, 2026-10-08, owner request): every link to a task note
 * shows the task the way TaskNotes' inline task link did before TaskNotes was
 * switched off on 2026-10-05: a status circle (clickable: done / back to
 * open), the priority dot, the task's title and its dates. Look measured from
 * TaskNotes 4.12.5 in a test Obsidian (ring 0.85em, 1.5px border in the
 * status colour; priority dot 0.7em; done = filled ring, struck title, row at
 * 60%). Reading view: a markdown post-processor puts the widget in front of
 * the link and hides the link. Live Preview: a CodeMirror view plugin
 * replaces [[link]] with the widget unless the cursor is in it (as TaskNotes
 * did). A tick goes through completeTask, the same write as every tick.
 * Not on task notes themselves: there the task card is the only task UI and
 * links stay plain (2026-10-04).
 * ========================================================================== */

/** @type {Record<string, string>} */
const LINK_STATUS_COLORS = { none: '#cccccc', open: '#ff5a2d', 'in-progress': '#0066cc', blocked: '#aa00aa', done: '#00aa00', closed: '#00aa00' };
/** @type {Record<string, string>} */
const LINK_PRIORITY_COLORS = { none: '#cccccc', low: '#00aa00', normal: '#ffaa00', high: '#ff0000' };

// value -> colour from TaskNotes' status or priority list (its live settings or our copy).
/** @param {unknown} list @param {Record<string, string>} fallback */
function colorMap(list, fallback) {
  const out = { ...fallback };
  for (const x of Array.isArray(list) ? /** @type {Fm[]} */ (list) : []) if (x && x.value != null && typeof x.color === 'string' && x.color) out[String(x.value)] = x.color;
  return out;
}

// "Due: Today", "Due: Oct 12", "Due: Oct 5 (overdue)", "Scheduled: Oct 12" (TaskNotes' wording).
/** @param {string} label @param {unknown} day @param {string} today @param {boolean} overdueOk */
function linkDateText(label, day, today, overdueOk) {
  if (!isDayStr(day)) return '';
  const { y, m, d } = partsOf(day);
  const words = day === today ? 'Today' : `${MONTHS_SHORT[m - 1]} ${d}${y !== Number(today.slice(0, 4)) ? `, ${y}` : ''}`;
  return `${label}: ${words}${overdueOk && day < today ? ' (overdue)' : ''}`;
}

// Everything the widget draws, from a readTask() item. Pure, for tests.
/** @param {ProjTask} t @param {EngineCfg} cfg @param {string} today @param {Record<string, string>} statusColors @param {Record<string, string>} priorityColors */
function taskLinkView(t, cfg, today, statusColors, priorityColors) {
  const done = t.recurrenceRaw ? t.completeInstances.includes(today) : isCompletedIn(cfg, t.status);
  const status = done && t.recurrenceRaw ? firstCompletedStatus(cfg) : t.status;
  const dates = [];
  if (t.due) dates.push(linkDateText('Due', t.due, today, !done));
  if (t.scheduled && !t.recurrenceRaw) dates.push(linkDateText('Scheduled', t.scheduled, today, false));
  return {
    done,
    statusColor: statusColors[status] || statusColors[cfg.defaultStatus] || 'var(--text-faint)',
    priorityColor: t.priority && priorityColors[t.priority] ? priorityColors[t.priority] : null,
    priorityLabel: t.priority ? ((cfg.priorities.find((p) => p.value === t.priority) || { label: '' }).label || t.priority) : '',
    dates: dates.filter(Boolean),
    recurring: !!t.recurrenceRaw,
  };
}

// The [[...]] links in a piece of text (not embeds): where, the link path, the alias.
/** @param {string} text @param {number} [offset] */
function wikilinksIn(text, offset) {
  /** @type {{ from: number, to: number, linkpath: string, alias: string | null }[]} */
  const out = [];
  const re = /\[\[([^[\]\n]+?)\]\]/g;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > 0 && text[m.index - 1] === '!') continue;
    const inner = m[1];
    const bar = inner.indexOf('|');
    const target = (bar === -1 ? inner : inner.slice(0, bar)).trim();
    const linkpath = target.split('#')[0].trim();
    if (!linkpath) continue;
    const alias = bar === -1 ? null : inner.slice(bar + 1).trim() || null;
    out.push({ from: (offset || 0) + m.index, to: (offset || 0) + m.index + m[0].length, linkpath, alias });
  }
  return out;
}

/* ---- text to task (right-click "Create task" on selected lines, 2026-10-16) ---- */

// A note line's task title: the words without the list, checkbox or quote marks in front, a
// trailing block id, or one trailing full stop. '' when nothing is left.
/** @param {unknown} line */
function lineTaskTitle(line) {
  return String(line || '')
    .replace(/\s+\^[A-Za-z0-9-]+\s*$/, '')
    .replace(/^\s*(?:>\s*)*/, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[^\]]\](?:\s+|$))?/, '') // a checkbox only counts after a list mark
    .trim()
    .replace(/(?<!\.)\.$/, '')
    .trim();
}

// Why a line cannot become a task: 'heading' (marking it would rename the heading and break
// links to it; counted in the message), 'format' (blank, rule, table row, code fence, math or
// comment marks: nothing to name a task), or null when it can.
/** @param {unknown} line */
function lineTaskSkip(line) {
  const s = String(line || '');
  if (/^\s{0,3}(?:>\s*)*#{1,6}(?:\s|$)/.test(s)) return 'heading';
  if (/^\s*(?:>\s*)*(?:\||```|~~~)/.test(s)) return 'format';
  if (!/[\p{L}\p{N}]/u.test(lineTaskTitle(s))) return 'format';
  return null;
}

// Where the mark goes: the end of the line, or just before a trailing block id (Obsidian only
// reads ^id at the very end, so links to that line keep working).
/** @param {unknown} line */
function markAt(line) {
  const s = String(line || '');
  const m = /\s+\^[A-Za-z0-9-]+\s*$/.exec(s);
  return m ? m.index : s.length;
}

// Finds each wanted line in the note as it is now: the line with the same text nearest to where it
// was, each line used once. docLines: the note's lines; items: [{ line, text }]. -> line numbers, -1 = gone.
/** @param {string[]} docLines @param {{ line: number, text: string }[]} items */
function relocateLines(docLines, items) {
  /** @type {Set<number>} */
  const used = new Set();
  return items.map((it) => {
    for (let d = 0; d < docLines.length; d++) {
      for (const l of d ? [it.line - d, it.line + d] : [it.line]) {
        if (l >= 0 && l < docLines.length && !used.has(l) && docLines[l] === it.text) { used.add(l); return l; }
      }
    }
    return -1;
  });
}

// Which project the new tasks go to. self: the note's own path when it is a project note;
// fmPaths: project notes its frontmatter project / projects / linked_projects name; linkPaths:
// every link from the note that leads to a project note, in note order, repeats kept.
// -> { project } when the note settles it, else { ask: true, candidates (most linked first),
// preselect (a path, or null for no project) }. lastPick: path or null, chosen earlier.
/** @param {{ self?: string | null, fmPaths?: string[], linkPaths?: string[] }} arg @param {string | null} [lastPick] */
function textTaskProject({ self, fmPaths, linkPaths }, lastPick) {
  if (self) return { project: self };
  const fm = [...new Set(fmPaths || [])];
  if (fm.length === 1) return { project: fm[0] };
  const links = [...new Set(linkPaths || [])];
  if (!fm.length && links.length === 1) return { project: links[0] };
  /** @param {string} p */
  const count = (p) => (linkPaths || []).filter((x) => x === p).length;
  const order = [...new Set([...fm, ...links])];
  const candidates = order.map((p, i) => ({ p, i, n: count(p) })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.p);
  return { ask: true, candidates, preselect: candidates.length ? candidates[0] : (lastPick || null) };
}

// The lines a selection covers, once each, top to bottom. A selection that ends at the very start
// of a line does not take that line; a bare cursor takes its own line.
/** @param {{ anchor: { line: number, ch: number }, head?: { line: number, ch: number } }[] | null | undefined} selections */
function selectedLines(selections) {
  /** @type {Set<number>} */
  const out = new Set();
  for (const s of selections || []) {
    const a = s.anchor; const h = s.head || s.anchor;
    const [from, to] = a.line < h.line || (a.line === h.line && a.ch <= h.ch) ? [a, h] : [h, a];
    const last = to.line > from.line && to.ch === 0 ? to.line - 1 : to.line;
    for (let l = from.line; l <= last; l++) out.add(l);
  }
  return [...out].sort((x, y) => x - y);
}

/** @typedef {typeof import('@codemirror/state') & typeof import('@codemirror/view') & typeof import('@codemirror/language')} CodeMirror */
class TaskLinks {
  /** @param {ProjectsPlugin} plugin */
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    /** @type {Set<string>} */
    this.busy = new Set();
    /** @type {number | null} */
    this.timer = null;
    /** @type {Set<import('@codemirror/view').EditorView>} */
    this.views = new Set(); // live-preview editors that drew widgets
    /** @type {import('@codemirror/state').StateEffectType<null> | null} */
    this.refreshEffect = null;
  }
  engine() { return this.plugin.engine; }
  colors() {
    const tn = this.engine().tn();
    const s = /** @type {Fm} */ ((tn && tn.settings && tn.settings.customStatuses) ? tn.settings : (this.plugin.settings.tnSnapshot || {}));
    return { status: colorMap(s.customStatuses, LINK_STATUS_COLORS), priority: colorMap(s.customPriorities, LINK_PRIORITY_COLORS) };
  }
  // No widgets on a task note itself (the task card is the task UI there).
  /** @param {string | null | undefined} sourcePath */
  skipSource(sourcePath) {
    const f = sourcePath ? this.app.vault.getAbstractFileByPath(sourcePath) : null;
    return f instanceof TFile && this.engine().isTaskFile(f);
  }
  // The task a link leads to, or null.
  /** @param {string} linkpath @param {string | null | undefined} sourcePath */
  taskFor(linkpath, sourcePath) {
    const f = this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath || '');
    const eng = this.engine();
    if (!(f instanceof TFile) || !eng.isTaskFile(f)) return null;
    const cfg = eng.cfg();
    return readTask(eng.fm(f), f.path, f.basename, cfg, f.path.startsWith(`${cfg.archiveFolder}/`));
  }
  /** @param {ProjTask} t */
  viewOf(t) { const c = this.colors(); return taskLinkView(t, this.engine().cfg(), this.engine().today(), c.status, c.priority); }
  /** @param {ProjTask} t @param {string} label */
  key(t, label) { const v = this.viewOf(t); return JSON.stringify([t.path, label, t.title, t.status, t.priority, t.due, t.scheduled, t.recurrenceRaw, t.completeInstances, v.done, v.statusColor, this.engine().today()]); }

  // The widget (both modes). linktext/sourcePath: how the original link opens.
  /** @param {ProjTask} t @param {string} label @param {string} linktext @param {string | null | undefined} sourcePath */
  build(t, label, linktext, sourcePath) {
    const el = createSpan({ cls: 'a4pj-tl' });
    el.dataset.taskPath = t.path;
    el.dataset.linktext = linktext;
    el.dataset.source = sourcePath || '';
    el.dataset.label = label || '';
    this.draw(el, t);
    /** @param {Event} e */
    const stop = (e) => { e.stopPropagation(); };
    el.addEventListener('pointerdown', stop);
    el.addEventListener('mousedown', (e) => { e.stopPropagation(); if (e.button === 0) e.preventDefault(); });
    el.addEventListener('mouseup', stop);
    el.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const now = this.taskFor(/** @type {string} */ (el.dataset.linktext), el.dataset.source);
      if (/** @type {HTMLElement} */ (e.target).closest('.a4pj-tl-dot')) { if (now) this.toggle(now, el); return; }
      this.app.workspace.openLinkText(/** @type {string} */ (el.dataset.linktext), /** @type {string} */ (el.dataset.source), Keymap.isModEvent(e));
    });
    el.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      e.preventDefault(); e.stopPropagation();
      this.app.workspace.openLinkText(/** @type {string} */ (el.dataset.linktext), /** @type {string} */ (el.dataset.source), 'tab');
    });
    el.addEventListener('keydown', (e) => {
      if (!/** @type {HTMLElement} */ (e.target).closest('.a4pj-tl-dot') || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); e.stopPropagation();
      const now = this.taskFor(/** @type {string} */ (el.dataset.linktext), el.dataset.source);
      if (now) this.toggle(now, el);
    });
    const holder = { hoverPopover: null };
    el.addEventListener('mouseover', (e) => {
      const title = /** @type {HTMLElement} */ (e.target).closest('.a4pj-tl-title');
      if (!title) return;
      this.app.workspace.trigger('hover-link', { event: e, source: 'preview', hoverParent: holder, targetEl: title, linktext: el.dataset.linktext, sourcePath: el.dataset.source });
    });
    return el;
  }
  /** @param {HTMLElement} el @param {ProjTask} t */
  draw(el, t) {
    const v = this.viewOf(t);
    el.empty();
    el.toggleClass('is-done', v.done);
    el.dataset.taskPath = t.path;
    const dot = el.createSpan({ cls: 'a4pj-tl-dot', attr: { role: 'button', tabindex: '0', 'aria-label': v.done ? 'Done. Click to mark not done' : 'Click to mark done' } });
    dot.style.borderColor = v.statusColor;
    if (v.done) dot.style.backgroundColor = v.statusColor;
    if (v.priorityColor) {
      const p = el.createSpan({ cls: 'a4pj-tl-pri', attr: { 'aria-label': `Priority: ${v.priorityLabel}` } });
      p.style.backgroundColor = v.priorityColor;
    }
    el.createSpan({ cls: 'a4pj-tl-title', text: el.dataset.label || t.title });
    if (v.recurring) setIcon(el.createSpan({ cls: 'a4pj-tl-rep', attr: { 'aria-label': 'Repeats' } }), 'refresh-ccw');
    for (const d of v.dates) el.createSpan({ cls: 'a4pj-tl-date', text: d });
  }

  /** @param {ProjTask} t @param {HTMLElement} [el] */
  async toggle(t, el) {
    if (this.busy.has(t.path)) return;
    this.busy.add(t.path);
    const eng = this.engine();
    const cfg = eng.cfg();
    const today = eng.today();
    const wasDone = t.recurrenceRaw ? t.completeInstances.includes(today) : isCompletedIn(cfg, t.status);
    // Show it at once; the real state redraws when the note changes.
    if (el) { el.toggleClass('is-done', !wasDone); const dot = /** @type {HTMLElement | null} */ (el.querySelector('.a4pj-tl-dot')); if (dot) dot.style.backgroundColor = wasDone ? '' : this.colors().status[firstCompletedStatus(cfg)] || ''; }
    const freed = !wasDone && !t.recurrenceRaw ? eng.freedBy(t.path) : [];
    try {
      const w = await this.plugin.completeTask(t, !wasDone);
      const undo = w && w.undo ? async () => { await w.undo(); this.refreshSoon(); } : null;
      if (t.recurrenceRaw) {
        const res = /** @type {{ day: string, done: boolean, next: string | null } | null | undefined} */ (w && w.result);
        this.plugin.toast.show(res ? (res.done ? `Done for ${shortDay(res.day, today)}${res.next ? `; next one ${shortDay(res.next, today)}` : ''}` : `Back to open for ${shortDay(res.day, today)}`) : 'Done', undo);
      } else if (!wasDone) this.plugin.toast.show(`Done: ${t.title}${unblocksText(freed)}`, undo);
      else this.plugin.toast.show('Back to open', undo);
    } catch (err) {
      console.error('[LifeWorld] task link tick failed', err);
      new Notice(`Could not update "${t.title}". ${errField(err, 'message') || ''}`.trim());
    } finally {
      this.busy.delete(t.path);
      this.refreshSoon();
    }
  }

  /* ---- reading view ---------------------------------------------------- */
  /** @param {HTMLElement} el @param {import('obsidian').MarkdownPostProcessorContext | null | undefined} ctx */
  postProcess(el, ctx) {
    const src = ctx && ctx.sourcePath;
    if (this.skipSource(src)) return;
    for (const a of Array.from(el.querySelectorAll('a.internal-link'))) {
      if (a.closest('.a4pj-tl, .a4pj-card, .tasknotes-inline-widget, .markdown-embed-title')) continue;
      if (a.previousElementSibling && a.previousElementSibling.hasClass && a.previousElementSibling.hasClass('a4pj-tl')) continue;
      const linktext = a.getAttribute('data-href') || a.getAttribute('href') || '';
      const linkpath = linktext.split('#')[0].trim();
      if (!linkpath || /^[a-z]+:\/\//i.test(linkpath)) continue;
      const t = this.taskFor(linkpath, src);
      if (!t) continue;
      const text = (a.textContent || '').trim();
      const base = /** @type {string} */ (linkpath.split('/').pop());
      const label = text && text !== linktext && text !== linkpath && text !== base ? text : '';
      const w = this.build(t, label, linktext, src);
      a.before(w);
      a.addClass('a4pj-tl-hidden');
    }
  }
  refreshReading() {
    for (const w of /** @type {HTMLElement[]} */ (Array.from(document.querySelectorAll('.markdown-rendered .a4pj-tl, .markdown-preview-view .a4pj-tl')))) {
      if (w.dataset.cm) continue;
      const t = this.taskFor(/** @type {string} */ (w.dataset.linktext).split('#')[0], w.dataset.source);
      if (!t) { const a = w.nextElementSibling; if (a && a.hasClass('a4pj-tl-hidden')) a.removeClass('a4pj-tl-hidden'); w.remove(); continue; }
      if (this.busy.has(t.path)) continue;
      this.draw(w, t);
    }
  }

  /* ---- live preview ---------------------------------------------------- */
  /** @param {CodeMirror} cm */
  editorExtension({ RangeSetBuilder, StateEffect, Prec, ViewPlugin, Decoration, WidgetType, syntaxTree }) {
    const { views } = this;
    /** @param {ProjTask} t @param {string} label @param {string} linktext @param {string} src */
    const draw = (t, label, linktext, src) => this.build(t, label, linktext, src);
    const refresh = StateEffect.define();
    this.refreshEffect = refresh;
    class LinkWidget extends WidgetType {
      /** @param {ProjTask} t @param {string} label @param {string} linktext @param {string} src @param {string} key */
      constructor(t, label, linktext, src, key) { super(); this.t = t; this.label = label; this.linktext = linktext; this.src = src; this.k = key; }
      /** @param {import('@codemirror/view').WidgetType} o */
      eq(o) { return o instanceof LinkWidget && o.k === this.k; }
      toDOM() { const el = draw(this.t, this.label, this.linktext, this.src); el.dataset.cm = '1'; return el; }
      ignoreEvent() { return true; }
    }
    /** @param {import('@codemirror/state').EditorState} state */
    const isLive = (state) => { try { return !!state.field(editorLivePreviewField, false); } catch { return false; } };
    /** @param {import('@codemirror/state').EditorState} state */
    const pathOf = (state) => { try { const i = state.field(editorInfoField, false); return i && i.file ? i.file.path : null; } catch { return null; } };
    // A [[link]] the editor itself treats as a link (not in code, not in the properties block).
    /** @param {import('@codemirror/state').EditorState} state @param {number} pos */
    const isLinkToken = (state, pos) => {
      try {
        const n = syntaxTree(state).resolveInner(pos, 1);
        return /hmd-internal-link/.test(n.name) && !/code|frontmatter|comment/.test(n.name);
      } catch { return true; }
    };
    /** @param {import('@codemirror/view').EditorView} view */
    const build = (view) => {
      try { return buildRaw(view); } catch (e) { console.error('[LifeWorld] task links: drawing failed', e); return Decoration.none; }
    };
    /** @param {import('@codemirror/view').EditorView} view */
    const buildRaw = (view) => {
      const state = view.state;
      if (!isLive(state)) return Decoration.none;
      const src = pathOf(state);
      if (!src || this.skipSource(src)) return Decoration.none;
      /** @type {import('@codemirror/state').RangeSetBuilder<import('@codemirror/view').Decoration>} */
      const b = new RangeSetBuilder();
      const sel = state.selection.ranges;
      // One pass over the viewport, widened to whole lines (visibleRanges can
      // split a line around hidden text and would add the same link twice).
      {
        const from = state.doc.lineAt(view.viewport.from).from; const to = state.doc.lineAt(view.viewport.to).to;
        for (const m of wikilinksIn(state.doc.sliceString(from, to), from)) {
          if (sel.some((s) => s.from < m.to && s.to >= m.from)) continue; // cursor in it: show the text
          if (!isLinkToken(state, m.from + 2)) continue;
          const t = this.taskFor(m.linkpath, src);
          if (!t) continue;
          const linktext = state.doc.sliceString(m.from + 2, m.to - 2).split('|')[0].trim();
          const label = m.alias || '';
          b.add(m.from, m.to, Decoration.replace({ widget: new LinkWidget(t, label, linktext, src, this.key(t, label)), inclusive: false }));
        }
      }
      return b.finish();
    };
    // Highest precedence: Obsidian hides the [[ ]] marks with its own replace
    // decorations, and on a redraw those could otherwise win over the widget.
    return Prec.highest(ViewPlugin.fromClass(class {
      /** @param {import('@codemirror/view').EditorView} view */
      constructor(view) { this.view = view; views.add(view); this.decorations = build(view); }
      /** @param {import('@codemirror/view').ViewUpdate} u */
      update(u) {
        const changedMode = isLive(u.startState) !== isLive(u.state) || pathOf(u.startState) !== pathOf(u.state);
        const poked = u.transactions.some((tr) => tr.effects.some((e) => e.is(refresh)));
        // The parser reaches lines further down later, in an update with no other flag (after a load the
        // chips stayed plain until a click). Same check as CodeMirror's own syntax highlighting.
        const parsed = syntaxTree(u.startState) !== syntaxTree(u.state);
        if (u.docChanged || u.viewportChanged || u.selectionSet || changedMode || poked || parsed) this.decorations = build(u.view);
      }
      destroy() { views.delete(this.view); }
    }, { decorations: (v) => v.decorations }));
  }
  refreshEditors() {
    if (!this.refreshEffect) return;
    for (const v of Array.from(this.views)) { try { v.dispatch({ effects: this.refreshEffect.of(null) }); } catch { this.views.delete(v); } }
  }

  // Any task note changed (a tick here, in Today, the Planner, the card, sync): redraw.
  refreshSoon() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.timer = null; this.refreshReading(); this.refreshEditors(); }, 120);
  }
  start() {
    const p = this.plugin;
    p.registerMarkdownPostProcessor((el, ctx) => this.postProcess(el, ctx));
    // CodeMirror loads here, so a missing module turns off only Live Preview links, never the plugin (review p2-s8 #3).
    /** @type {import('@codemirror/state').Extension[]} */
    const ext = [];
    p.registerEditorExtension(ext);
    Promise.all([import('@codemirror/state'), import('@codemirror/view'), import('@codemirror/language')])
      .then((ms) => { ext.push(this.editorExtension(/** @type {CodeMirror} */ (Object.assign({}, ...ms)))); this.app.workspace.updateOptions(); })
      .catch((e) => console.warn('[LifeWorld] task links in Live Preview unavailable', e));
    // A note in the task folders (Settings › Your vault); by path, so a deleted note (no cache left) counts too.
    /** @param {unknown} f */
    const isTask = (f) => f instanceof TFile && f.path.endsWith('.md') && inTaskFolders(f.path);
    p.registerEvent(this.app.metadataCache.on('changed', (f) => { if (isTask(f)) this.refreshSoon(); }));
    p.registerEvent(this.app.vault.on('rename', (f) => { if (isTask(f)) this.refreshSoon(); }));
    p.registerEvent(this.app.vault.on('delete', (f) => { if (isTask(f)) this.refreshSoon(); }));
    p.register(() => { if (this.timer) window.clearTimeout(this.timer); });
  }
  // Plugin off: put the plain links back in open reading views.
  stop() {
    for (const w of /** @type {HTMLElement[]} */ (Array.from(document.querySelectorAll('.a4pj-tl')))) { const a = w.nextElementSibling; if (a && a.hasClass && a.hasClass('a4pj-tl-hidden')) a.removeClass('a4pj-tl-hidden'); if (!w.dataset.cm) w.remove(); }
  }
}

// The Find window: Obsidian's own prompt (the quick switcher look), so arrows,
// Enter, Escape and the full-screen phone layout come with it.
/** @extends {SuggestModal<ProjTask>} */
class FindTaskModal extends SuggestModal {
  /** @param {ProjectsPlugin} plugin */
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.cfg = plugin.engine.cfg();
    this.today = plugin.engine.today();
    this.tasks = plugin.engine.collectTasks(true);
    /** @type {ProjTask[]} */
    this.shown = [];
    this.limit = 50;
    this.query = '';
    this.setPlaceholder('Find a task or project…');
    this.setInstructions([{ command: '↑↓', purpose: 'to move' }, { command: '↵', purpose: 'to open the task' }, { command: 'esc', purpose: 'to close' }]);
    this.modalEl.addClass('a4pj-find');
  }
  /** @param {string} query */
  getSuggestions(query) {
    this.query = query;
    this.shown = findTasks(this.tasks, query, this.cfg, this.limit);
    this.emptyStateText = String(query || '').trim().length < 2 ? 'Type a few letters of a task or project' : 'No task matches';
    return this.shown;
  }
  /** @param {ProjTask} t @param {HTMLElement} row */
  renderSuggestion(t, row) {
    if (t === this.shown[0] && row.parentElement) {
      const head = createDiv({ cls: 'a4pj-find-head', text: `Tasks · ${this.shown.length}` });
      row.parentElement.insertBefore(head, row);
    }
    row.addClass('mod-complex');
    const body = row.createDiv({ cls: 'suggestion-content' });
    /** @param {HTMLElement} host @param {string} text */
    const mark = (host, text) => {
      const m = findMark(text, this.query);
      if (!m) { host.appendText(text); return; }
      host.appendText(m[0]); host.createSpan({ cls: 'suggestion-highlight', text: m[1] }); host.appendText(m[2]);
    };
    mark(body.createDiv({ cls: 'suggestion-title' }), t.title);
    const note = body.createDiv({ cls: 'suggestion-note' });
    if (findMark(t.title, this.query)) note.appendText(findNote(t, this.today, this.cfg)); else mark(note, findNote(t, this.today, this.cfg));
    if (!isOpenTask(t, this.cfg)) row.addClass('a4pj-find-done');
  }
  /** @param {ProjTask} t */
  onChooseSuggestion(t) { this.plugin.openFile(t.path); }
}

/* Small dialogs for the board actions. Each calls done() once, on close:
 * the answer, or null / false when cancelled or dismissed. */
class AskModal extends Modal {
  /** @param {import('obsidian').App} app @param {string} question @param {string | null | undefined} value @param {(answer: string | null) => void} done */
  constructor(app, question, value, done) {
    super(app); this.question = question; this.value = value || ''; this.done = done;
    /** @type {string | null} */
    this.answer = null;
  }
  onOpen() {
    this.titleEl.setText(this.question);
    const input = this.contentEl.createEl('input', { type: 'text', cls: 'a4pj-ask-input' });
    input.value = this.value;
    const ok = () => { this.answer = input.value; this.close(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    row.createEl('button', { cls: 'mod-cta', text: 'OK' }).addEventListener('click', ok);
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    window.setTimeout(() => input.focus(), 0);
  }
  onClose() { this.contentEl.empty(); this.done(this.answer); }
}

/** @extends {SuggestModal<TFile>} */
class GoalPickModal extends SuggestModal {
  /** @param {import('obsidian').App} app @param {TFile[]} goals @param {string} name @param {(goal: TFile | null) => void} done */
  constructor(app, goals, name, done) {
    super(app); this.goals = goals;
    /** @type {((goal: TFile | null) => void) | null} */
    this.done = done;
    /** @type {TFile | null} */
    this.picked = null;
    this.setPlaceholder(`Which goal does "${name}" serve?`);
  }
  /** @param {string} q */
  getSuggestions(q) { const s = String(q || '').trim().toLowerCase(); return this.goals.filter((g) => g.basename.toLowerCase().includes(s)); }
  /** @param {TFile} g @param {HTMLElement} row */
  renderSuggestion(g, row) { row.setText(g.basename); }
  /** @param {TFile} g */
  onChooseSuggestion(g) { this.picked = g; this.finish(); }
  onClose() { window.setTimeout(() => this.finish(), 0); } // SuggestModal may close before it reports the choice
  finish() { const d = this.done; this.done = null; if (d) d(this.picked); }
}

// The project box for "Create task" when the note does not settle it (mockup-text-to-task.html).
// items: [{ path (null = no project), name, hint }], the preselected one first (SuggestModal
// highlights the first row). done(item) once; null when closed without a choice.
/** @typedef {{ path: string | null, name: string, hint: string }} ProjectChoice */
/** @extends {SuggestModal<ProjectChoice>} */
class TextTaskProjectModal extends SuggestModal {
  /** @param {import('obsidian').App} app @param {ProjectChoice[]} items @param {number} count @param {(it: ProjectChoice | null) => void} done */
  constructor(app, items, count, done) {
    super(app); this.items = items;
    /** @type {((it: ProjectChoice | null) => void) | null} */
    this.done = done;
    /** @type {ProjectChoice | null} */
    this.picked = null;
    this.modalEl.addClass('a4pj-ttt');
    this.setPlaceholder(`Which project ${count === 1 ? 'is this task' : `are these ${count} tasks`} for?`);
    this.setInstructions([{ command: 'Up / Down', purpose: 'to move' }, { command: 'Enter', purpose: 'to choose' }, { command: 'Esc', purpose: 'to cancel' }]);
  }
  /** @param {string} q */
  getSuggestions(q) { const s = String(q || '').trim().toLowerCase(); return this.items.filter((it) => it.name.toLowerCase().includes(s)); }
  /** @param {ProjectChoice} it @param {HTMLElement} row */
  renderSuggestion(it, row) { row.addClass('a4pj-ttt-row'); row.createSpan({ cls: 'a4pj-ttt-name', text: it.name }); if (it.hint) row.createEl('small', { cls: 'a4pj-ttt-hint', text: it.hint }); }
  /** @param {ProjectChoice} it */
  onChooseSuggestion(it) { this.picked = it; this.finish(); }
  onClose() { window.setTimeout(() => this.finish(), 0); } // SuggestModal may close before it reports the choice
  finish() { const d = this.done; this.done = null; if (d) d(this.picked); }
}

// "+ Add idea": title, one line, why, Work or Personal. Calls save(values) on OK
// and closes only when it resolves a note (a taken name keeps the form open).
class IdeaModal extends Modal {
  /** @param {import('obsidian').App} app @param {string | null | undefined} area @param {(v: { title: string, line: string, why: string, sphere: string }) => Promise<unknown>} save */
  constructor(app, area, save) { super(app); this.area = area; this.save = save; }
  onOpen() {
    this.titleEl.setText('Add an idea');
    /** @param {string} label @param {string} ph */
    const field = (label, ph) => { const w = this.contentEl.createDiv({ cls: 'a4pj-ask-field' }); w.createEl('label', { text: label }); const i = w.createEl('input', { type: 'text', cls: 'a4pj-ask-input' }); i.placeholder = ph; i.setAttr('aria-label', label); return i; };
    const title = field('Title', 'Weekly beach cleanup group');
    const line = field('One line', 'What it is, in a sentence');
    const why = field('Why it is worth keeping', 'Not a project yet: no date or helpers lined up');
    const w = this.contentEl.createDiv({ cls: 'a4pj-ask-field' }); w.createEl('label', { text: 'Work or personal' });
    const sel = w.createEl('select', { cls: 'dropdown' }); sel.setAttr('aria-label', 'Work or personal');
    for (const [v, l] of [['', 'Choose…'], ['work', 'Work'], ['personal', 'Personal']]) sel.createEl('option', { text: l, value: v });
    sel.value = this.area === 'work' || this.area === 'personal' ? this.area : '';
    let busy = false;
    const ok = async () => {
      if (busy) return;
      if (!title.value.trim()) { new Notice('Give the idea a title.'); title.focus(); return; }
      if (!sel.value) { new Notice('Choose work or personal.'); sel.focus(); return; }
      busy = true;
      try { if (await this.save({ title: title.value, line: line.value, why: why.value, sphere: sel.value })) this.close(); }
      finally { busy = false; }
    };
    // Enter steps to the next box; only the last one (why) saves: no Undo for a half-filled idea.
    [title, line, why].forEach((i, n, all) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (all[n + 1]) all[n + 1].focus(); else ok(); } }));
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    row.createEl('button', { cls: 'mod-cta', text: 'Add idea' }).addEventListener('click', ok);
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    window.setTimeout(() => title.focus(), 0);
  }
  onClose() { this.contentEl.empty(); }
}

// "+ Add area" (mockup screen 4): name, work or personal, optional client. Calls save(values) on
// Add and closes only when it resolves a note (a taken name keeps the form open).
class AreaModal extends Modal {
  /** @param {import('obsidian').App} app @param {string | null | undefined} sphere @param {(v: { name: string, sphere: string, client: string }) => Promise<unknown>} save */
  constructor(app, sphere, save) { super(app); this.sphere = sphere; this.save = save; }
  onOpen() {
    this.titleEl.setText('Add an area');
    this.contentEl.createEl('p', { cls: 'a4pj-modal-note', text: 'Ongoing work that never finishes, like a client or a product. Projects and one-off tasks can live inside it.' });
    /** @param {string} label @param {string} ph */
    const field = (label, ph) => { const w = this.contentEl.createDiv({ cls: 'a4pj-ask-field' }); w.createEl('label', { text: label }); const i = w.createEl('input', { type: 'text', cls: 'a4pj-ask-input' }); i.placeholder = ph; i.setAttr('aria-label', label); return i; };
    const name = field('Name', 'Northwind Bakery');
    const w = this.contentEl.createDiv({ cls: 'a4pj-ask-field' }); w.createEl('label', { text: 'Work or personal' });
    const sel = w.createEl('select', { cls: 'dropdown' }); sel.setAttr('aria-label', 'Work or personal');
    for (const [v, l] of [['', 'Choose…'], ['work', 'Work'], ['personal', 'Personal']]) sel.createEl('option', { text: l, value: v });
    sel.value = this.sphere === 'work' || this.sphere === 'personal' ? this.sphere : '';
    const client = field('Client (optional)', 'A person or company note, e.g. Jane Doe');
    let busy = false;
    const ok = async () => {
      if (busy) return;
      if (!name.value.trim()) { new Notice('Give the area a name.'); name.focus(); return; }
      if (!sel.value) { new Notice('Choose work or personal.'); sel.focus(); return; }
      busy = true;
      try { if (await this.save({ name: name.value, sphere: sel.value, client: client.value })) this.close(); }
      finally { busy = false; }
    };
    for (const i of [name, client]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
    const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
    row.createEl('button', { cls: 'mod-cta', text: 'Add area' }).addEventListener('click', ok);
    row.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    window.setTimeout(() => name.focus(), 0);
  }
  onClose() { this.contentEl.empty(); }
}

class ProjectsPlugin extends Plugin {
  /** @type {boolean | undefined} LifeWorld sets it before start: the task engine only, no pages (launch section 1) */
  pagesOff = undefined;

  async onload() {
    this.settings = normalizeSettings(await this.loadData().catch(() => null));
    this.engine = new TaskEngine(this);
    this.useSource();
    this.register(() => { if (this.ext) this.ext.stop(); this.ext = null; });
    this.toast = new Toast();
    this.register(() => this.toast.destroy());
    // pagesOff (LifeWorld sets it, launch section 1): the Projects switch is off but Today or the Planner
    // is on, so only the task engine runs: no Projects tab, ribbon button or page commands.
    if (!this.pagesOff) {
      this.registerView(VIEW_TYPE, (leaf) => new ProjectsView(leaf, this));
      this.addRibbonIcon('folder-kanban', 'Open Projects', () => this.openProjects({ page: 'overview' }));
      this.addCommand({ id: 'open', name: 'Open projects', callback: () => this.openProjects({ page: 'overview' }) });
      this.addCommand({ id: 'open-work', name: 'Open work projects', callback: () => this.openProjects({ page: 'overview', focus: 'work' }) });
      this.addCommand({ id: 'open-personal', name: 'Open personal projects', callback: () => this.openProjects({ page: 'overview', focus: 'personal' }) });
      this.addCommand({ id: 'open-inbox', name: 'Open the task inbox', callback: () => this.openProjects({ page: 'inbox' }) });
    }
    this.addCommand({ id: 'move-overdue-to-today', name: 'Move all overdue tasks to today', callback: () => this.moveOverdueToToday(null) });
    if (!this.pagesOff) this.addCommand({ id: 'add-task', name: 'Add a task to the inbox', callback: () => this.openProjects({ page: 'inbox', focusAdd: true }) });
    // Cmd/Ctrl+Shift+O: free in a default Obsidian and its plugins (checked 2026-10-06); changeable in Settings › Hotkeys.
    this.addCommand({ id: 'find-task', name: 'Find a task', callback: () => this.openFind() });
    this.addSettingTab(new ProjectsSettingTab(this.app, this));
    this.cards = new TaskCardManager(this);
    this.taskLinks = new TaskLinks(this);
    this.taskLinks.start();
    this.app.workspace.onLayoutReady(() => {
      this.snapshotTaskNotes();
      this.ensureDueType();
      this.cards.start();
      this.processArchiveQueue();
    });
    this.registerInterval(window.setInterval(() => this.processArchiveQueue(), 60000));
    this.registerEvent(this.app.workspace.on('css-change', () => this.cards.refreshAll()));
    this.hideTaskNotesOnTaskNotes();
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => this.textTaskMenu(menu, editor, info)));
  }

  // 0.1.3: Obsidian's hover shows an empty `due` as a date picker only when the property is typed
  // Date. Set once, through Obsidian's own type store, when it has no type; a chosen type is kept.
  ensureDueType() {
    const tm = this.app.metadataTypeManager;
    if (!tm || typeof tm.getAssignedWidget !== 'function' || typeof tm.setType !== 'function') return;
    const name = Object.keys(toNote({ [this.engine.cfg().F.due]: null }))[0];
    if (tm.getAssignedWidget(name)) return;
    Promise.resolve(tm.setType(name, 'date')).catch((e) => console.error('[LifeWorld] could not set the due property type', e));
  }

  /* TaskNotes stays installed as the fallback, but on a task note the task card is
   * the only task UI (2026-10-04). TaskNotes' own in-note task card is
   * off in its settings (showTaskCardInNote). What has no per-note setting is
   * hidden here, only on notes the engine recognises as tasks, without touching
   * TaskNotes' code: its Subtasks/relationships widget, the convert-to-task
   * button on step lines (styles.css, scoped to .a4pj-task-note), the inline
   * card it draws over links to other tasks (reduced to a plain link; clicks
   * open the linked note instead of TaskNotes' edit box), and its two
   * right-click menu entries. Obsidian's Linked/Unlinked mentions are untouched. */
  hideTaskNotesOnTaskNotes() {
    /** @param {EventTarget | null} t */
    const inTaskNote = (t) => { const e = /** @type {Element | null} */ (t); return e && e.closest && e.closest('.a4pj-task-note .tasknotes-inline-widget'); };
    /** @param {MouseEvent} e */
    const swallow = (e) => {
      const w = inTaskNote(e.target); if (!w) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (e.type !== 'click' && e.type !== 'auxclick') return;
      if (e.type === 'auxclick' && e.button !== 1) return;
      const card = /** @type {HTMLElement | null} */ (w.querySelector('[data-task-path]'));
      const file = card && this.app.vault.getAbstractFileByPath(/** @type {string} */ (card.dataset.taskPath));
      if (file instanceof TFile) this.app.workspace.getLeaf(e.type === 'auxclick' || Keymap.isModEvent(e)).openFile(file);
    };
    for (const type of /** @type {('click' | 'auxclick' | 'dblclick' | 'contextmenu')[]} */ (['click', 'auxclick', 'dblclick', 'contextmenu'])) this.registerDomEvent(document, type, swallow, true);
    // Menu items are added by TaskNotes' own file-menu handler, which may run
    // before or after this one: drop what is there, and catch what comes later.
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (!this.engine.isTaskFile(file) || !menu || !Array.isArray(menu.items)) return;
      /** @typedef {{ section?: string, titleEl?: unknown } | null | undefined} MenuItemLike */
      /** @param {MenuItemLike} it */
      const isTn = (it) => it && it.section === 'tasknotes';
      // TaskNotes adds a separator right before its entries; it goes with them.
      /** @param {MenuItemLike} it */
      const isSep = (it) => it && !it.titleEl && !('section' in it);
      const drop = () => { const a = /** @type {MenuItemLike[]} */ (menu.items); menu.items = a.filter((it, i) => !isTn(it) && !(isSep(it) && isTn(a[i + 1]))); };
      drop();
      if (!menu.lifeworldNoTn) {
        menu.lifeworldNoTn = true;
        const add = menu.addItem;
        /** @this {import('obsidian').Menu} @param {(item: import('obsidian').MenuItem) => unknown} cb */
        menu.addItem = function (cb) { const r = add.call(this, cb); drop(); return r; };
      }
    }));
  }

  onunload() { closeAllPops(); if (this.cards) this.cards.stop(); if (this.taskLinks) this.taskLinks.stop(); }

  async onExternalSettingsChange() {
    this.settings = normalizeSettings(await this.loadData().catch(() => null));
    this.useSource();
    this.cards.refreshAll();
    this.refreshActivity();
  }
  // An Activity entry (Undo, sync) is not a note change, so the open Activity tab is redrawn here.
  refreshActivity() { for (const l of this.app.workspace.getLeavesOfType(VIEW_TYPE)) { const v = /** @type {ProjectsView} */ (l.view); if (v && v.tab === 'activity') v.scheduleRender(); } }

  async save() { await this.saveData(this.settings); }

  // Keeps a copy of TaskNotes' field names, statuses and folders, so the
  // engine still writes the same way after TaskNotes is turned off.
  async snapshotTaskNotes() {
    const tn = this.engine.tn();
    const snap = tn && tn.settings ? snapshotTaskNotes(tn.settings) : null;
    if (!snap) return;
    if (JSON.stringify(snap) === JSON.stringify(this.settings.tnSnapshot)) return;
    this.settings.tnSnapshot = snap;
    await this.save();
  }

  // For Today / Planner: the engine for LifeWorld's own task notes (every choice but TaskNotes).
  taskApi() { return this.usesBuiltIn() ? this.engine.api : null; }
  usesBuiltIn() { return this.settings.source !== 'tasknotes'; }

  // The task source for checkbox lines, ClickUp, Todoist or Things (src/core/sources.js), or null for
  // task notes. Today and the Planner read it through extSource().
  useSource() {
    if (this.ext && this.ext.id === this.settings.source) return;
    if (this.ext) this.ext.stop();
    this.ext = makeSource(this, this.settings.source);
    this.app.workspace.trigger('lifeworld:tasks');
  }
  extSource() { return this.ext; }
  // Project and area notes by path -> their key (a checkbox task in one, or linking to one, is its task).
  projectNoteKeys() { const n = this.engine.collectNotes(); return new Map([...n.projects, ...n.areas].map((p) => [p.path, p.key])); }
  // Checkbox tasks as the Projects pages read tasks (criterion 24).
  checkboxTasks() {
    if (!this.ext || this.ext.id !== 'checkbox') return [];
    return this.ext.items().map((it) => /** @type {ProjTask} */ ({ ...it, archived: false, start: it.ext.start || null, scheduled: null, dueTime: null, startTime: null, completedDate: it.ext.doneDay || null, dateCreated: it.ext.created || null, steps: { total: 0, done: 0 }, openBlockers: [], reminderSet: null }));
  }
  /** @param {string} id */
  async setSource(id) {
    this.settings.source = id;
    await this.save();
    this.useSource();
    this.cards.refreshAll();
  }

  // Ticks/creates follow the task source: Built-in engine, or TaskNotes' API.
  /** @returns {TaskApi | null} */
  tnApi() {
    const tn = this.engine.tn(); const api = tn && tn.api;
    if (!api || api.apiVersion !== 1 || typeof api.hasCapability !== 'function' || !api.hasCapability('tasks.write')) return null;
    return api;
  }
  /** @param {ProjTask | ExtItem} t @param {boolean} wantDone @returns {Promise<{ result?: unknown, undo: (() => Promise<void>) | null }>} */
  async completeTask(t, wantDone) {
    if (t.ext && this.ext) { await this.ext.toggle(/** @type {ExtItem} */ (t), this.engine.today()); return { undo: null }; }
    if (!this.usesBuiltIn()) {
      const api = this.tnApi();
      if (!api) throw new Error('TaskNotes is not turned on. Switch the task source to Built-in in Settings › LifeWorld › Tasks.');
      if (t.recurrenceRaw) { await api.recurring.toggleCompleteInstance(t.path); return { undo: null }; }
      if (wantDone) await api.tasks.complete(t.path); else await api.tasks.uncomplete(t.path);
      return { undo: null };
    }
    if (t.recurrenceRaw) return this.engine.toggleInstance(t.path, null);
    return wantDone ? this.engine.complete(t.path) : this.engine.uncomplete(t.path);
  }
  /** @param {NewTaskInput} input @returns {Promise<{ result: { path: string, title?: string }, undo: (() => Promise<void>) | null }>} */
  async createTask(input) {
    // Checkboxes: a "- [ ]" line under "Tasks" in that day's daily note (decision C), linked to its project.
    if (this.ext && this.ext.id === 'checkbox') {
      const day = toDayStr(input.due) || toDayStr(input.customFrontmatter && input.customFrontmatter.planned_day);
      const project = projectKeyOf(asList(input.projects)[0]);
      const path = /** @type {string} */ (await this.ext.create({ title: /** @type {string} */ (input.title), day, project }));
      return { result: { path, title: input.title }, undo: null };
    }
    if (!this.usesBuiltIn()) {
      const api = this.tnApi();
      if (!api) throw new Error('TaskNotes is not turned on. Switch the task source to Built-in in Settings › LifeWorld › Tasks.');
      const t = await api.tasks.create(input);
      return { result: { path: /** @type {string} */ (t && (t.path || t.id)), title: input.title }, undo: null };
    }
    return this.engine.create(input);
  }

  /* ---- text to task: right-click "Create task" on selected lines ------------ */

  // The selected lines that can become tasks: [{ line, text, title }], how many already link to a
  // task (skipped) and how many are headings. Frontmatter, code, math, comment and table lines never count.
  /** @param {import('obsidian').Editor} editor @param {TFile} file */
  textTaskLines(editor, file) {
    const cache = /** @type {import('obsidian').CachedMetadata} */ (this.app.metadataCache.getFileCache(file) || {});
    const fmEnd = cache.frontmatterPosition ? cache.frontmatterPosition.end.line : -1;
    const blocks = (cache.sections || []).filter((x) => ['code', 'math', 'comment', 'table', 'html'].includes(x.type)).map((x) => [x.position.start.line, x.position.end.line]);
    /** @type {{ line: number, text: string, title: string }[]} */
    const out = [];
    let skipped = 0; let headings = 0;
    for (const line of selectedLines(editor.listSelections())) {
      if (line <= fmEnd || line >= editor.lineCount() || blocks.some(([a, b]) => line >= a && line <= b)) continue;
      const text = editor.getLine(line);
      const why = lineTaskSkip(text);
      if (why === 'heading') { headings++; continue; }
      if (why) continue;
      const isTask = wikilinksIn(text).some((l) => this.engine.isTaskFile(this.app.metadataCache.getFirstLinkpathDest(l.linkpath, file.path)));
      if (isTask) { skipped++; continue; }
      out.push({ line, text, title: lineTaskTitle(text) });
    }
    return { lines: out, skipped, headings };
  }

  /** @param {import('obsidian').Menu} menu @param {import('obsidian').Editor} editor @param {import('obsidian').MarkdownView | import('obsidian').MarkdownFileInfo} info */
  textTaskMenu(menu, editor, info) {
    const file = info && info.file;
    if (!(file instanceof TFile) || this.engine.isTaskFile(file)) return;
    const picked = this.textTaskLines(editor, file);
    if (!picked.lines.length) return;
    const n = picked.lines.length;
    // First in the menu, as in the approved mockup.
    // shortcut: Menu.sections is Obsidian's own section order (not in its typings); without it the entry
    // falls back to Obsidian's default place near the bottom. Recheck if a new Obsidian moves it.
    const SECTION = 'a4pj-text-to-task';
    if (Array.isArray(menu.sections) && !menu.sections.includes(SECTION)) menu.sections.unshift(SECTION);
    menu.addItem((it) => it.setTitle(n === 1 ? 'Create task' : `Create ${n} tasks`).setIcon('list-plus').setSection(SECTION)
      .onClick(() => this.createTasksFromLines(editor, file, picked).catch((e) => { console.error('[LifeWorld] create from lines', e); new Notice(`Could not create the tasks. ${errField(e, 'message') || ''}`); })));
  }

  // What the note says about its project: itself, its frontmatter, its links (project notes only).
  /** @param {TFile} file */
  textTaskProjectFacts(file) {
    const mc = this.app.metadataCache;
    const n = this.engine.collectNotes();
    /** @type {Map<string, ProjNote | AreaNote>} */
    const projects = new Map([...n.projects, ...n.areas].map((p) => [p.path, p])); // areas take tasks too
    /** @param {unknown} link @param {string} from */
    const toProject = (link, from) => { const f = mc.getFirstLinkpathDest(String(link).split('#')[0].split('|')[0], from); return f && projects.has(f.path) ? f.path : null; };
    const cache = /** @type {import('obsidian').CachedMetadata} */ (mc.getFileCache(file) || {});
    const fm = /** @type {Fm} */ (cache.frontmatter || {});
    const fmPaths = /** @type {string[]} */ ( ['project', 'projects', 'linked_projects'].flatMap((k) => asList(fm[k])).map((v) => wikilinkTarget(String(v)) || String(v)).map((l) => toProject(l, file.path)).filter(Boolean));
    const linkPaths = /** @type {string[]} */ ([...(cache.frontmatterLinks || []), ...(cache.links || [])].map((l) => toProject(l.link, file.path)).filter(Boolean));
    return { facts: { self: projects.has(file.path) ? file.path : null, fmPaths, linkPaths }, projects };
  }

  // A task's project chosen outside Projects (a #task bullet's Project row): areas, then open projects, A to Z,
  // and "No project" when it has one. Resolves the path, null for no project, undefined when closed.
  /** @param {boolean} has @returns {Promise<string | null | undefined>} */
  async pickProject(has) {
    const n = this.engine.collectNotes();
    /** @type {ProjectChoice[]} */
    const items = [...n.areas.map((a) => ({ path: a.path, name: a.name, hint: 'Area' })), ...n.projects.filter(isOpenProject).sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ path: p.path, name: p.name, hint: '' }))];
    if (has) items.push({ path: null, name: 'No project (Inbox)', hint: '' });
    /** @type {ProjectChoice | null} */
    const it = await new Promise((res) => new TextTaskProjectModal(this.app, items, 1, res).open());
    return it ? it.path : undefined;
  }

  // Resolves the project path, null for no project, or undefined when the box was cancelled.
  /** @param {TFile} file @param {number} count @returns {Promise<string | null | undefined>} */
  async textTaskPickProject(file, count) {
    const { facts, projects } = this.textTaskProjectFacts(file);
    const r = textTaskProject(facts, this.lastTextTaskProject);
    if (!r.ask) return r.project;
    /** @param {string} p */
    const name = (p) => (projects.get(p) || { name: p }).name;
    /** @param {string} p */
    const times = (p) => facts.linkPaths.filter((x) => x === p).length;
    /** @param {string} p */
    const hint = (p) => { const n = times(p); return n ? `mentioned ${n === 1 ? 'once' : `${n} times`} here` : ''; };
    /** @type {ProjectChoice} */
    const none = { path: null, name: 'No project (Inbox)', hint: '' };
    // After the note's own links (kept first on purpose): areas, then projects, A to Z, as in the task pickers.
    const candidates = /** @type {string[]} */ (r.candidates);
    const others = [...projects.values()].filter((p) => (p.isArea || isOpenProject(p)) && !candidates.includes(p.path)).sort((a, b) => (!a.isArea) - (!b.isArea) || a.name.localeCompare(b.name)).map((p) => ({ path: p.path, name: p.name, hint: '' }));
    /** @type {ProjectChoice[]} */
    let items = [...candidates.map((p) => ({ path: p, name: name(p), hint: hint(p) })), ...others, none];
    const first = items.findIndex((it) => it.path === r.preselect);
    const top = first === -1 ? items.length - 1 : first; // a last pick no longer open: no project first
    if (top > 0) items = [items[top], ...items.slice(0, top), ...items.slice(top + 1)];
    /** @type {ProjectChoice | null} */
    const it = await new Promise((res) => new TextTaskProjectModal(this.app, items, count, res).open());
    if (!it) return undefined;
    this.lastTextTaskProject = it.path; // only a choice made in the box counts as the last pick
    return it.path;
  }

  // picked: the menu's own list, so the label's count is what gets created.
  /** @param {import('obsidian').Editor} editor @param {TFile} file @param {ReturnType<ProjectsPlugin['textTaskLines']>} picked */
  async createTasksFromLines(editor, file, picked) {
    const { lines, skipped, headings } = picked;
    if (!lines.length) return;
    // A long selection (Select All) asks first; Cancel creates nothing.
    if (lines.length > TEXT_TASK_CONFIRM_OVER && !(await this.confirmAction(`Create ${lines.length} tasks?`, `Each of the ${lines.length} selected lines becomes its own task.`, `Create ${lines.length} tasks`))) return;
    const projectPath = await this.textTaskPickProject(file, lines.length);
    if (projectPath === undefined) return; // cancelled: nothing created, nothing marked
    const mc = this.app.metadataCache;
    const from = `[[${mc.fileToLinktext(file, this.engine.cfg().tasksFolder + '/x.md', true)}]]`;
    /** @type {{ line: number, text: string, title: string, link: string }[]} */
    const made = [];
    /** @type {string[]} */
    const failed = [];
    for (const l of lines) {
      try {
        /** @type {NewTaskInput} */
        const input = { title: l.title, details: `From ${from}` };
        if (projectPath) input.projects = [projectLinkFor(projectPath)];
        const w = await this.createTask(input);
        const tf = w && w.result && w.result.path ? this.app.vault.getAbstractFileByPath(w.result.path) : null;
        if (!(tf instanceof TFile)) throw new Error('the task note was not found after creating it');
        made.push({ ...l, link: mc.fileToLinktext(tf, file.path, true) });
      } catch (e) { console.error('[LifeWorld] create from line', e); failed.push(l.title); }
    }
    // Each line is found again now (the box and the creates take time). Still on screen in this
    // editor: one change, so one undo removes every mark. Otherwise straight into the note.
    const view = /** @type {import('obsidian').MarkdownView[]} */ (this.app.workspace.getLeavesOfType('markdown').map((l) => l.view)).find((v) => v && v.editor === editor);
    let marked = 0;
    if (made.length && view && view.file && view.file.path === file.path) {
      /** @type {string[]} */
      const doc = []; for (let i = 0; i < editor.lineCount(); i++) doc.push(editor.getLine(i));
      const at = relocateLines(doc, made);
      const changes = /** @type {import('obsidian').EditorChange[]} */ (made.map((m, i) => (at[i] < 0 ? null : { from: { line: at[i], ch: markAt(m.text) }, text: ` [[${m.link}|task]]` })).filter(Boolean));
      if (changes.length) editor.transaction({ changes });
      marked = changes.length;
    } else if (made.length) {
      await this.app.vault.process(file, (text) => {
        const doc = text.split('\n');
        relocateLines(doc, made).forEach((l, i) => { if (l >= 0) { const c = markAt(doc[l]); doc[l] = `${doc[l].slice(0, c)} [[${made[i].link}|task]]${doc[l].slice(c)}`; marked++; } });
        return doc.join('\n');
      });
    }
    const where = projectPath ? /** @type {string} */ (projectPath.split('/').pop()).replace(/\.md$/i, '') : 'the Inbox';
    /** @type {string[]} */
    const parts = [];
    if (made.length) parts.push(`Created ${made.length} task${made.length === 1 ? '' : 's'} in ${where}`);
    if (skipped) parts.push(`${skipped} line${skipped === 1 ? ' was' : 's were'} already a task`);
    if (headings) parts.push(`${headings} heading${headings === 1 ? '' : 's'} skipped`);
    if (made.length > marked) parts.push(`${made.length - marked} line${made.length - marked === 1 ? '' : 's'} changed meanwhile, not marked`);
    if (parts.length) this.toast.show(parts.join('; '));
    if (failed.length) new Notice(`Could not create ${failed.length === 1 ? 'this task' : 'these tasks'}: ${failed.join('; ')}`);
  }

  /* ---- auto-archive queue (same rule as TaskNotes' AutoArchiveService) -- */

  /** @param {string} path @param {string} status @param {EngineCfg} cfg @param {Date} now */
  async archiveQueueOnStatus(path, status, cfg, now) {
    const sc = statusConfigOf(cfg, status);
    if (!sc) return false;
    const fm = this.engine.fm(/** @type {TFile} */ (this.engine.file(path) || {})) || {};
    const rec = fm[cfg.F.recurrence];
    const recurring = typeof rec === 'string' && rec.trim();
    this.settings.archiveQueue = this.settings.archiveQueue.filter((x) => x.taskPath !== path);
    let queued = false;
    if (sc.autoArchive && !recurring) {
      this.settings.archiveQueue.push({ taskPath: path, statusChangeTimestamp: now.getTime(), archiveAfterTimestamp: now.getTime() + sc.autoArchiveDelay * 60000, statusValue: sc.value });
      queued = true;
    }
    await this.save();
    return queued;
  }
  // `restore`: the entry to put back in its place (Undo of a change that cancelled it).
  /** @param {string} path @param {ArchiveEntry | null | undefined} restore */
  async cancelArchive(path, restore) {
    const before = this.settings.archiveQueue.length;
    this.settings.archiveQueue = this.settings.archiveQueue.filter((x) => x.taskPath !== path);
    if (restore) this.settings.archiveQueue.push(restore);
    if (restore || this.settings.archiveQueue.length !== before) await this.save();
  }
  /** @param {number} [nowMs] */
  async processArchiveQueue(nowMs) {
    if (this.archiving) return;
    const q = this.settings.archiveQueue;
    if (!q.length) return;
    const now = nowMs || Date.now();
    const due = q.filter((x) => now >= x.archiveAfterTimestamp);
    if (!due.length) return;
    this.archiving = true;
    try {
      const keep = q.filter((x) => now < x.archiveAfterTimestamp);
      const cfg = this.engine.cfg();
      for (const item of due) {
        try {
          const f = this.engine.file(item.taskPath);
          if (!f) continue;                                   // gone or moved: done with it
          const fm = this.engine.fm(f) || {};
          if (statusString(fm[cfg.F.status]) !== String(item.statusValue)) continue; // reopened since
          if (asList(fm.tags).map(String).includes(cfg.F.archiveTag) || fm.archived === true) continue;
          await this.engine.archive(item.taskPath);
        } catch (e) { console.error('[LifeWorld] archive failed', item.taskPath, e); keep.push(item); }
      }
      this.settings.archiveQueue = keep;
      await this.save();
    } finally { this.archiving = false; }
  }

  /* ---- opening things --------------------------------------------------- */

  // opts.newTab (Cmd/Ctrl-click): a new Projects tab; otherwise the open one is reused.
  /** @param {Record<string, unknown>} state @param {{ newTab?: boolean } | null} [opts] */
  async openProjects(state, opts) {
    if (this.pagesOff) return null; // the Projects pages are switched off (section 1)
    const ws = this.app.workspace;
    let leaf = opts && opts.newTab ? null : ws.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) leaf = ws.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE, active: true, state });
    ws.revealLeaf(leaf);
    ws.setActiveLeaf(leaf, { focus: true });
    return leaf;
  }
  /** @param {string} path @param {{ newTab?: boolean } | null} [opts] */
  openProject(path, opts) { return this.openProjects({ page: 'project', project: path }, opts); }
  // Public (Today, Planner): the project or area note whose page this plugin shows
  // for `ref`, a note's path or a task's project link or name. Matched
  // by name, the same way the project page collects its tasks. Null: no page.
  /** @param {unknown} ref */
  projectPathFor(ref) {
    if (ref == null || ref === '') return null;
    const n = this.engine.collectNotes();
    const list = [...n.projects, ...n.areas]; // an area's page is drawn by the same page (renderArea)
    const s = String(ref);
    const byPath = list.find((p) => p.path === s);
    if (byPath) return byPath.path;
    const key = projectKeyOf(s);
    const hit = key ? list.find((p) => p.key === key) : null;
    return hit ? hit.path : null;
  }
  // Public (Planner's Group by: Area): every area, and which area each project or area is in.
  // -> { areas: [{ key, name, path }], of: { projectKey or areaKey: areaKey } }
  areaIndex() {
    const n = this.engine.collectNotes();
    /** @type {Record<string, string>} */
    const of = {};
    for (const a of n.areas) of[a.key] = a.key;
    for (const p of n.projects) if (p.area) of[p.key] = p.area;
    return { areas: n.areas.map((a) => ({ key: a.key, name: a.name, path: a.path })), of };
  }
  // Public (Sidebar's Work / Personal counts): does the overview list this
  // project note (its frontmatter) as open? Same reading and rule as the page.
  /** @param {Fm | null | undefined} fm */
  isOpenProjectNote(fm) { return isOpenProject(readProject(fm, '', '')); }
  // Public: open that project's page. Resolves false when there is none, so the
  // caller can open the note instead.
  /** @param {unknown} ref @param {{ newTab?: boolean } | null} [opts] */
  async openProjectPage(ref, opts) {
    if (this.pagesOff) return false; // no pages: the caller opens the note (section 1)
    const path = this.projectPathFor(ref);
    if (!path) return false;
    await this.openProject(path, opts);
    return true;
  }
  /** @param {string} id */
  has(id) { const c = this.app.commands; return !!(c && c.commands && c.commands[id]); }
  /** @param {string} id */
  run(id) { const c = this.app.commands; if (c && c.commands && c.commands[id]) { c.executeCommandById(id); return true; } return false; }
  // Today or the Planner switched off: no button to it (phase 2 section 6).
  todayOn() { return this.has(TODAY_COMMAND); }
  plannerOn() { return this.has(PLANNER_COMMAND); }
  /** @param {string | null} [projectKey] */
  openPlanner(projectKey) {
    if (!this.run(PLANNER_COMMAND)) { new Notice('The planner is not turned on.'); return; }
    if (!projectKey) return;
    window.setTimeout(() => {
      const leaf = this.app.workspace.getLeavesOfType('a4-planner')[0];
      const v = /** @type {{ render?: () => void, project?: string | null } | null} */ (leaf && leaf.view);
      if (v && typeof v.render === 'function' && 'project' in v) { v.project = projectKey; v.render(); }
    }, 150);
  }
  // Public (Today, Planner, the "Find a task" command): the Find window.
  openFind() { const m = new FindTaskModal(this); m.open(); return m; }
  openToday() { if (!this.run(TODAY_COMMAND)) new Notice('The today page is not turned on.'); }
  /** @param {string} path @param {boolean} [newTab] */
  openFile(path, newTab) { const f = this.engine.file(path); if (f) this.app.workspace.getLeaf(newTab === false ? false : 'tab').openFile(f); }
  // A task from a source (a checkbox line, ClickUp...) opens where it lives; a task note opens as before.
  /** @param {ProjTask | ExtItem} t @param {boolean} [newTab] */
  openTask(t, newTab) { if (t && t.ext && this.ext) this.ext.open(/** @type {ExtItem} */ (t), newTab !== false); else this.openFile(t.path, newTab); }

  /* ---- shared actions ---------------------------------------------------- */

  // Orders of the untimed tasks in a lane (timed ones sort first by the clock).
  /** @param {ProjTask[]} items @param {string} day @param {string | null} half */
  laneOrders(items, day, half) {
    return sortByOrder(items.filter((it) => !it.time && taskOnDay(it, day) && (it.plannedHalf || null) === (half || null))).map((x) => x.plannedOrder);
  }
  // A placement (applyPlacement, the Planner's rule and Settings › Planning): the due time goes
  // along while the task stays in its half of the day; into the other half (or Any time) it comes off.
  // The result says so (dropsTime) for the toast; Undo puts it back.
  /** @param {ProjTask | ExtItem} t @param {string} day @param {string | null} half @param {ProjTask[]} items @returns {Promise<{ undo: (() => Promise<void>) | null, result?: unknown, dropsTime?: string | null } | null>} */
  async placeTask(t, day, half, items) {
    if (t.ext && this.ext) { await this.ext.place(/** @type {ExtItem} */ (t), day, half); return { undo: null }; }
    if (t.recurrenceRaw) { new Notice('Repeating tasks follow their schedule.'); return null; }
    const orders = this.laneOrders(items.filter((x) => x.path !== t.path), day, half);
    const order = orderForInsert(orders, orders.length);
    /** @type {Undoable<unknown> & { dropsTime?: string | null }} */
    const w = await this.engine.write(t.path, (fm) => { applyPlacement(fm, day, half, order, planning.setsDue); });
    if (w) w.dropsTime = planning.setsDue && t.time && t.due && halfOfTime(t.time) !== (half || null) ? t.time : null;
    return w;
  }
  // "Move all overdue to today": one write per task (applyMove), one Undo.
  /** @param {string | null} projectKey */
  async moveOverdueToToday(projectKey) {
    const today = this.engine.today();
    const cfg = this.engine.cfg();
    const items = this.engine.collectTasks(false);
    const list = items.filter((t) => isOverdueTask(t, today, cfg) && (!projectKey || t.projectKey === projectKey));
    if (!list.length) { new Notice('Nothing is overdue.'); return 0; }
    /** @type {(() => Promise<void>)[]} */
    const undos = [];
    /** @type {Record<string, number[]>} */
    const lanes = {};
    for (const t of list.sort((a, b) => /** @type {string} */ (a.plannedDay).localeCompare(/** @type {string} */ (b.plannedDay)) || a.plannedOrder - b.plannedOrder)) {
      const half = t.plannedHalf || null;
      const key = half || '';
      if (!lanes[key]) lanes[key] = this.laneOrders(items.filter((x) => !list.includes(x)), today, half);
      const order = orderForInsert(lanes[key], lanes[key].length);
      lanes[key].push(order);
      try { const w = await this.engine.move(t.path, today, half, order); undos.push(w.undo); }
      catch (e) { console.error('[LifeWorld] move failed', t.path, e); }
    }
    this.toast.show(`${undos.length} overdue task${undos.length === 1 ? '' : 's'} moved to today`, async () => { for (const u of undos.reverse()) await u(); });
    return undos.length;
  }

  /* ---- projects board actions (spec 7-10, 12) ----------------------------
   * One processFrontMatter write each, touching only MOVE_FIELDS. Each
   * resolves true when the note changed, false when cancelled, refused or
   * failed (a refusal or failed write shows a notice and changes nothing).
   * The metadata cache lags a just-made write, so every guard reads the note
   * itself: inside the write, or (Delete, Promote's goal) a fresh read. */

  /** @param {string} name */
  refused(name) { new Notice(`Could not do that to "${name}". Try again in a moment.`); return false; }
  // Only the place and kind of file; whether it is a project is decided from the note itself.
  /** @param {string} path */
  projectFile(path) {
    const f = this.engine.file(path);
    if (f && f.extension === 'md' && f.path.startsWith(`${vaultFolders.projects}/`)) return f;
    this.refused(String(path).split('/').pop().replace(/\.md$/i, ''));
    return null;
  }
  // The frontmatter read from disk (not the cache); null when unreadable.
  /** @param {TFile} f @returns {Promise<Fm | null>} */
  async freshFm(f) {
    try {
      const info = getFrontMatterInfo(await this.app.vault.read(f));
      const yaml = /** @type {unknown} */ (info.exists ? parseYaml(info.frontmatter) : null);
      return /** @type {Fm | null} */ (yaml);
    } catch (e) { console.error('[LifeWorld] could not read', f.path, e); return null; }
  }
  // The write; returns its Undo, or null when it failed or was refused (not a
  // project, or apply returned false). apply returning 'same' = already
  // there: null, no notice.
  /** @param {TFile} f @param {(fm: Fm) => unknown} apply @returns {Promise<(() => Promise<boolean>) | null>} */
  async writeProject(f, apply) {
    /** @type {Fm} */
    let before = {};
    /** @type {Fm} */
    let after = {};
    let ok = false, same = false;
    try {
      await this.app.fileManager.processFrontMatter(f, (fm) => {
        if (fm.type !== 'project') return;
        before = fieldsOf(fm); const r = apply(fm); ok = r !== false && r !== 'same'; same = r === 'same'; after = fieldsOf(fm);
      });
    } catch (e) { console.error('[LifeWorld] project write failed', f.path, e); new Notice(`Could not change "${f.basename}".`); return null; }
    if (!ok) { if (!same) this.refused(f.basename); return null; }
    const changed = MOVE_FIELDS.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).length;
    // Resolves true only when at least one field was put back.
    return async () => {
      if (this.engine.file(f.path) !== f) { new Notice(`Could not undo: "${f.basename}" was deleted.`); return false; }
      /** @type {string[]} */
      let kept = [];
      try { await this.app.fileManager.processFrontMatter(f, (fm) => { kept = undoFields(fm, before, after); }); }
      catch (e) { console.error('[LifeWorld] undo failed', f.path, e); new Notice(`Could not undo the change to "${f.basename}".`); return false; }
      const undone = kept.length < changed;
      if (kept.length) new Notice(`${undone ? 'Undone, but your' : 'Nothing undone: your'} later change to ${kept.join(', ')} on "${f.basename}" was kept.`);
      return undone;
    };
  }
  // A failed save never fails the move itself: the note is already changed.
  /** @param {string} text */
  async logActivity(text) {
    this.settings.activity = addActivity(this.settings.activity, text, Date.now());
    this.refreshActivity();
    try { await this.save(); } catch (e) { console.error('[LifeWorld] activity save failed', e); }
  }
  // Board actions only; the List, Today and hand edits are not logged (spec 17).
  // Undo adds its own entry when it put something back; history is never rewritten.
  // Not awaited: the entry is in memory at once, the toast does not wait for the disk.
  /** @param {string} text @param {() => Promise<boolean>} undo */
  logged(text, undo) {
    this.logActivity(text);
    return async () => { if (await undo()) await this.logActivity(`Undone: ${text[0].toLowerCase()}${text.slice(1)}`); };
  }
  /** @param {string} path @param {string} status */
  async moveProject(path, status) {
    const f = this.projectFile(path);
    if (!f || !BOARD_COLUMNS.includes(status)) return false;
    const today = this.engine.today();
    // Ideas go through Promote (goal), Cold Storage through Restore.
    const undo = await this.writeProject(f, (fm) => {
      const s = statusOf(fm);
      if (s === status) return 'same'; // a card dropped back in its own column: silent
      return applyPlainStatus(fm, status, today);
    });
    if (!undo) return false;
    this.toast.show(`Moved "${f.basename}" to ${COLUMN_LABEL[status]}`, this.logged(`You moved ${f.basename} to ${COLUMN_LABEL[status]}.`, undo));
    return true;
  }
  // Tasks board move (spec 16): today's actions only, never a new writer. Done on a
  // one-off task and every other column but Someday: the status setter the task
  // card uses (completedDate, dateModified, auto-archive as today; for done that
  // is exactly the tick). Done on a repeating task: the tick, this occurrence only,
  // so it stays open (a Someday one stays in Someday, as the tick leaves it).
  // Closed on a repeating task ends the series (team call 2026-10-13); the toast
  // says so. Someday: the Someday action (a one-off task loses its day and due
  // date). Out of Someday: the status only, no date invented.
  /** @param {ProjTask} t @param {string} column */
  async moveTask(t, column) {
    const cfg = this.engine.cfg();
    if (t.archived || !taskColumns(cfg).includes(column)) return false; // nothing takes a task out of the archive
    const f = this.engine.file(t.path);
    if (!f) { new Notice(`Could not find "${t.title}". It may have been moved or renamed.`); return false; }
    const fm = this.engine.fm(f) || {};
    if (taskColumn(statusString(fm[cfg.F.status])) === column) return false; // dropped back in its own column: silent
    const today = this.engine.today(), label = TASK_COLUMN_LABEL[column];
    /** @type {{ result?: unknown, undo: (() => Promise<void>) | null } | undefined} */
    let w;
    let msg = `Moved "${t.title}" to ${label}`, text = `You moved the task "${t.title}" to ${label}.`;
    try {
      if (column === 'done' && t.recurrenceRaw) {
        const task = tnTaskOf(fm, cfg.F), day = actionDay(task, today), d = owningDay(task, day) || day;
        // The tick toggles: a second Done must not undo the first.
        if (strList(fm[cfg.F.completeInstances]).includes(d)) { new Notice(`"${t.title}" is already done for ${shortDay(d, today)}. It repeats, so it stays open.`); return false; }
        w = await this.completeTask(t, true);
        const r = /** @type {{ day: string, next?: string | null }} */ ((w && w.result) || { day: d });
        msg = `Done for ${shortDay(r.day, today)}${r.next ? `; next one ${shortDay(r.next, today)}` : ''}. It repeats, so it stays ${isSomeday({ status: statusString(fm[cfg.F.status]) }) ? 'in Someday' : 'open'}`;
        text = `You marked the task "${t.title}" done for ${shortDay(r.day, today)}.`;
      } else if (column === 'someday') {
        // A finished one-off task is reopened first (as unticking does), so no completedDate stays behind.
        const reopen = !t.recurrenceRaw && isCompletedIn(cfg, statusString(fm[cfg.F.status])) ? await this.engine.setStatus(t.path, cfg.defaultStatus) : null;
        /** @type {Undoable<unknown> | undefined} */
        let sd;
        try { sd = await this.engine.someday(t.path); } catch (e) {
          // Never leave a finished task reopened by a half move: put it back as it was.
          if (reopen) await reopen.undo().catch((u) => console.error('[LifeWorld] task move rollback failed', t.path, u));
          throw e;
        }
        const sdone = sd;
        w = { undo: async () => { try { await sdone.undo(); } finally { if (reopen) await reopen.undo(); } } };
        if (t.due && !t.recurrenceRaw) msg += '. The due date was taken off';
      } else {
        w = await this.engine.setStatus(t.path, column);
        if (column === 'closed' && t.recurrenceRaw) msg = `Canceled: "${t.title}" won't repeat any more`;
      }
    } catch (e) { console.error('[LifeWorld] task move failed', t.path, e); new Notice(`Could not move "${t.title}".`); return false; }
    const undo = w && w.undo;
    if (undo) this.toast.show(msg, this.logged(text, async () => { await undo(); return true; }));
    else { this.logActivity(text); this.toast.show(msg); }
    return true;
  }
  // Only from a board column (the cards that offer it).
  // Re-checked after the dialog: a second dialog on a stored note only updates the why.
  // `log` false: the project page's status menu, not the board (spec 17 logs board actions only).
  /** @param {string} path @param {boolean} [log] */
  async coldStoreProject(path, log = true) {
    const f = this.projectFile(path);
    if (!f) return false;
    const why = await this.ask(`Why are you storing "${f.basename}"?`, '');
    if (why == null) return false;
    const today = this.engine.today();
    const undo = await this.writeProject(f, (fm) => {
      const s = statusOf(fm);
      if (!BOARD_COLUMNS.includes(s) && s !== 'cold-storage') return false;
      applyColdStorage(fm, why, today);
    });
    if (!undo) return false;
    this.toast.show(`Moved "${f.basename}" to Cold Storage`, log ? this.logged(`You moved ${f.basename} to Cold Storage.`, undo) : undo);
    return true;
  }
  /** @param {string} path @param {boolean} [log] */
  async restoreProject(path, log = true) {
    const f = this.projectFile(path);
    if (!f) return false;
    const today = this.engine.today();
    /** @type {{ status: string, fellBack: boolean }} */
    let r = { status: '', fellBack: false };
    const undo = await this.writeProject(f, (fm) => { if (statusOf(fm) !== 'cold-storage') return false; r = applyRestore(fm, today); });
    if (!undo) return false;
    if (r.fellBack) new Notice(`"${f.basename}" had no earlier column saved, so it went to Backlog.`);
    this.toast.show(`Restored "${f.basename}" to ${COLUMN_LABEL[r.status]}`, log ? this.logged(`You restored ${f.basename} to ${COLUMN_LABEL[r.status]}.`, undo) : undo);
    return true;
  }
  // The goal is mandatory outside ideas: the fresh read decides whether to ask,
  // the write refuses a promote that would still leave no goal.
  /** @param {string} path @param {boolean} [log] */
  async promoteIdea(path, log = true) {
    const f = this.projectFile(path);
    if (!f) return false;
    let goal = null;
    if (!hasGoalLink(await this.freshFm(f))) {
      const g = await this.pickGoal(f.basename);
      if (!g) return false;
      goal = `[[${g.basename}]]`;
    }
    const today = this.engine.today();
    const undo = await this.writeProject(f, (fm) => {
      if (statusOf(fm) !== 'idea' || (!goal && !hasGoalLink(fm))) return false;
      applyPromote(fm, goal, today);
    });
    if (!undo) return false;
    this.toast.show(`Promoted "${f.basename}" to a project`, log ? this.logged(`You promoted ${f.basename} to a project.`, undo) : undo);
    return true;
  }
  // Cold Storage cards only (spec 10). Only this note, to the vault's own
  // .trash folder whatever the trash setting; tasks, goal and links untouched.
  // No write to check inside, so it reads the note itself, before and after the confirm.
  /** @param {string} path */
  async deleteProjectPermanently(path) {
    const f = this.projectFile(path);
    if (!f) return false;
    const stored = async () => {
      const fm = f.path.startsWith(`${vaultFolders.projects}/`) && await this.freshFm(f);
      return !!fm && fm.type === 'project' && statusOf(fm) === 'cold-storage';
    };
    if (!(await stored())) return this.refused(f.basename);
    const ok = await this.confirmAction('Delete permanently', `Delete "${f.basename}"? The project note goes to Obsidian's trash, so you can still get it back from there.`, 'Delete');
    if (!ok) return false;
    if (!(await stored())) return this.refused(f.basename);
    try { await this.app.vault.trash(f, false); }
    catch (e) { console.error('[LifeWorld] delete failed', f.path, e); new Notice(`Could not delete "${f.basename}".`); return false; }
    new Notice("Moved to Obsidian's trash. You can get it back from there.");
    await this.logActivity(`You deleted ${f.basename}.`);
    return true;
  }
  // Edit on a board card (and Edit idea, section 8): only `why`; an empty answer
  // keeps it. Not logged: spec 17 logs moves, not edits.
  /** @param {string} path @param {unknown} why */
  async setProjectWhy(path, why) {
    const w = String(why || '').trim();
    if (!w) return false;
    const f = this.projectFile(path);
    if (!f) return false;
    const undo = await this.writeProject(f, (fm) => { if (fm.why === w) return 'same'; fm.why = w; });
    if (!undo) return false;
    this.toast.show(`Saved why for "${f.basename}"`, undo);
    return true;
  }
  // "+ Add project" (spec 13): an add-on's own new project form (LifeWorld's setNewNoteForm), unchanged.
  // preset (an area page's "+ New project"): { sphere, area: the area note's path }, chosen in the form.
  /** @param {Record<string, unknown>} [preset] */
  addProject(preset) {
    try { if (ADDON.form && ADDON.form.open('project', preset)) return true; } catch (e) { console.error('LifeWorld: the add-on new-note form failed', e); }
    new Notice('The new project form comes from an add-on, and none is turned on.');
    return false;
  }
  // "+ Add idea" (spec 11): a short form, then one new project note with status idea.
  /** @param {string | null} [area] */
  addIdea(area) { new IdeaModal(this.app, area, (v) => this.createIdea(v)).open(); }
  // The only note this plugin creates for the board. Resolves the new file, or
  // null (the form stays open) when the name is taken or the write failed.
  // No Undo: removing a note is Delete permanently's job only (spec 19).
  /** @param {{ title: string, line: string, why: string, sphere: string }} v */
  async createIdea({ title, line, why, sphere }) {
    const t = String(title || '').replace(/\s+/g, ' ').trim();
    if (!t || !['work', 'personal'].includes(sphere)) return null;
    const name = sanitizeForFilename(t);
    const path = `${vaultFolders.projects}/${name}.md`;
    // Case-blind, like the Mac's disk: "beach cleanup" clashes with "Beach Cleanup".
    const dir = /** @type {TFolder | null} */ (this.app.vault.getAbstractFileByPath(vaultFolders.projects));
    const taken = /** @type {TFile | undefined} */ (((dir && dir.children) || []).find((c) => c.name.toLowerCase() === `${name}.md`.toLowerCase()));
    if (taken) { new Notice(`There is already a project called "${taken.basename}".`); return null; }
    let f;
    try { f = await this.app.vault.create(path, ideaNote(t, line, why, sphere, this.engine.today(), stringifyYaml)); }
    catch (e) { console.error('[LifeWorld] idea create failed', path, e); new Notice(`Could not add "${name}".`); return null; }
    this.toast.show(`Added the idea "${f.basename}"`);
    this.logActivity(`You added the idea ${f.basename}.`);
    return f;
  }
  /* ---- areas (GL-002 "Areas", mockup approved 2026-10-18) -------------------- */

  // The project page's Area choice: parent_area set to the area (path-qualified, as task links are)
  // or removed. The area is checked on disk-fresh data; Undo for 5 seconds.
  /** @param {string} path @param {string | null} areaPath */
  async setProjectArea(path, areaPath) {
    const f = this.projectFile(path);
    if (!f) return false;
    const area = areaPath ? this.engine.collectAreas().find((a) => a.path === areaPath) : null;
    if (areaPath && !area) return this.refused(f.basename);
    const link = area ? projectLinkFor(area.path) : null;
    const undo = await this.writeProject(f, (fm) => {
      if (link) { if (fm.parent_area === link) return 'same'; fm.parent_area = link; }
      else { if (fm.parent_area === undefined) return 'same'; delete fm.parent_area; }
    });
    if (!undo) return false;
    this.toast.show(area ? `Area: ${area.name}` : `"${f.basename}" is in no area now`, undo);
    return true;
  }
  // One write that keeps the whole frontmatter for Undo (turning a note into an area or back).
  // apply(fm) false = refused. Undo puts the old frontmatter back exactly (keys and order), only
  // while the note still holds what this wrote.
  /** @param {TFile} f @param {(fm: Fm) => unknown} apply @returns {Promise<(() => Promise<boolean>) | null>} */
  async writeWhole(f, apply) {
    /** @type {unknown} */
    let before = null;
    /** @type {unknown} */
    let after = null;
    try {
      await this.app.fileManager.processFrontMatter(f, (fm) => {
        const b = /** @type {unknown} */ (JSON.parse(JSON.stringify(fm)));
        if (apply(fm) === false) return;
        before = b; after = /** @type {unknown} */ (JSON.parse(JSON.stringify(fm)));
      });
    } catch (e) { console.error('[LifeWorld] write failed', f.path, e); new Notice(`Could not change "${f.basename}".`); return null; }
    if (!before) { this.refused(f.basename); return null; }
    return async () => {
      if (this.engine.file(f.path) !== f) { new Notice(`Could not undo: "${f.basename}" was deleted.`); return false; }
      let done = false;
      try {
        await this.app.fileManager.processFrontMatter(f, (fm) => {
          if (JSON.stringify(fm) !== JSON.stringify(after)) return;
          for (const k of Object.keys(fm)) delete fm[k];
          Object.assign(fm, before); done = true;
        });
      } catch (e) { console.error('[LifeWorld] undo failed', f.path, e); new Notice(`Could not undo the change to "${f.basename}".`); return false; }
      if (!done) new Notice(`Nothing undone: "${f.basename}" was changed again since.`);
      return done;
    };
  }
  // Project page menu: only for a project in no area (applyToArea re-checks the note itself).
  /** @param {string} path */
  async turnIntoArea(path) {
    const f = this.projectFile(path);
    if (!f) return false;
    const undo = await this.writeWhole(f, applyToArea);
    if (!undo) return false;
    this.toast.show(`"${f.basename}" is an area now`, undo);
    return true;
  }
  // Area page menu: only while no project is inside it. A project needs a goal (GL-002), so one is
  // asked for first when the area has none, as Promote does.
  /** @param {string} path */
  async turnIntoProject(path) {
    const f = this.projectFile(path);
    if (!f) return false;
    const a = this.engine.collectAreas().find((x) => x.path === f.path);
    if (!a || this.engine.collectProjects().some((p) => p.area === a.key)) return this.refused(f.basename);
    let goal = null;
    if (!hasGoalLink(await this.freshFm(f))) {
      const g = await this.pickGoal(f.basename);
      if (!g) return false;
      goal = `[[${g.basename}]]`;
    }
    const undo = await this.writeWhole(f, (fm) => applyToProject(fm, goal));
    if (!undo) return false;
    this.toast.show(`"${f.basename}" is a project again (Active)`, undo);
    return true;
  }
  // "+ Add area": a short form, then one new area note. Resolves the file, or null (the form stays
  // open) when the name is taken (any case, projects and areas share the folder) or the write failed.
  /** @param {string | null} [sphere] */
  addArea(sphere) { new AreaModal(this.app, sphere, (v) => this.createArea(v)).open(); }
  /** @param {{ name: string, sphere: string, client: string }} v */
  async createArea({ name, sphere, client }) {
    const t = String(name || '').replace(/\s+/g, ' ').trim();
    if (!t || !['work', 'personal'].includes(sphere)) return null;
    const base = sanitizeForFilename(t);
    const dir = /** @type {TFolder | null} */ (this.app.vault.getAbstractFileByPath(vaultFolders.projects));
    const taken = /** @type {TFile | undefined} */ (((dir && dir.children) || []).find((c) => c.name.toLowerCase() === `${base}.md`.toLowerCase()));
    if (taken) { new Notice(`There is already a project or area called "${taken.basename}".`); return null; }
    if (!dir) await this.app.vault.createFolder(vaultFolders.projects).catch(() => {});
    let f;
    try { f = await this.app.vault.create(`${vaultFolders.projects}/${base}.md`, areaNote(t, sphere, client, this.engine.today(), stringifyYaml)); }
    catch (e) { console.error('[LifeWorld] area create failed', e); new Notice(`Could not add "${base}".`); return null; }
    this.toast.show(`Added the area "${f.basename}"`);
    return f;
  }

  // Work waiting on the owner's OK, from the progress report in each open
  // work folder (not _archive). null when there is no work folder with a report.
  okWork() {
    const name = this.settings.okName.trim();
    if (!name) return null;
    const root = this.app.vault.getAbstractFileByPath(WIP_FOLDER);
    if (!(root instanceof TFolder)) return null;
    /** @type {{ path: string, folder: string, fm: Fm, heading: string }[]} */
    const reports = [];
    for (const d of root.children) {
      if (!(d instanceof TFolder) || d.name === '_archive') continue;
      const f = this.app.vault.getAbstractFileByPath(`${d.path}/progress-report.md`);
      const fm = f instanceof TFile ? this.engine.fm(f) : null;
      if (!fm || fm.type !== 'progress-report') continue;
      const hs = (this.app.metadataCache.getFileCache(/** @type {TFile} */ (f)) || {}).headings;
      reports.push({ path: /** @type {TFile} */ (f).path, folder: d.name, fm, heading: hs && hs[0] ? hs[0].heading : '' });
    }
    return reports.length ? okItems(reports, name) : null;
  }

  // Open goals (not achieved), A to Z, for Promote and By goal's folded list.
  goalFiles() {
    const root = this.app.vault.getAbstractFileByPath(vaultFolders.goals);
    /** @type {TFile[]} */
    const out = [];
    if (root instanceof TFolder) for (const c of root.children) {
      const fm = c instanceof TFile && c.extension === 'md' ? this.engine.fm(c) : null;
      if (fm && fm.type === 'goal' && statusOf(fm) !== 'achieved') out.push(/** @type {TFile} */ (c));
    }
    return out.sort((a, b) => a.basename.localeCompare(b.basename));
  }
  /** @param {string} name @returns {Promise<TFile | null>} */
  pickGoal(name) {
    const goals = this.goalFiles();
    if (!goals.length) { new Notice('There are no open goals yet. Make the goal first, then promote this idea.'); return Promise.resolve(null); }
    return new Promise((resolve) => new GoalPickModal(this.app, goals, name, resolve).open());
  }
  /** @param {string} question @param {string} [value] @returns {Promise<string | null>} */
  ask(question, value) { return new Promise((resolve) => new AskModal(this.app, question, value, resolve).open()); }
  /** @param {string} title @param {string} text @param {string} okLabel @returns {Promise<boolean>} */
  confirmAction(title, text, okLabel) { return confirmAction(this.app, title, text, okLabel); }
}

/* ========================================================================== *
 * Toast with Undo (one at a time, on document.body)
 * ========================================================================== */

class Toast {
  constructor() {
    /** @type {HTMLElement | null} */
    this.el = null;
    /** @type {number | null} */
    this.timer = null;
    /** @type {(() => Promise<unknown>) | null} */
    this.undo = null;
  }
  ensure() {
    if (this.el && this.el.isConnected) return;
    this.el = document.body.createDiv({ cls: 'a4pj-toast' });
    this.msg = this.el.createSpan({ cls: 'a4pj-toast-msg' });
    this.btn = this.el.createEl('button', { cls: 'a4pj-toast-undo', text: 'Undo' });
    this.btn.addEventListener('click', async () => {
      const u = this.undo; this.hide();
      if (u) { try { await u(); } catch (e) { console.error('[LifeWorld] undo failed', e); new Notice('Could not undo that.'); } }
    });
  }
  /** @param {string} message @param {(() => Promise<unknown>) | null} [undo] */
  show(message, undo) {
    this.ensure();
    this.msg.setText(message);
    this.undo = undo || null;
    this.btn.toggleClass('is-hidden', !undo);
    // Phone: sit above Obsidian's floating toolbar, measured, not guessed.
    const nav = /** @type {HTMLElement | null} */ (document.querySelector('.mobile-navbar'));
    const tel = /** @type {HTMLElement} */ (this.el);
    if (nav && nav.offsetParent) { const top = nav.getBoundingClientRect().top; tel.style.bottom = `${Math.max(12, Math.round(window.innerHeight - top + 12))}px`; }
    else tel.style.removeProperty('bottom');
    tel.addClass('is-on');
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), undo ? UNDO_MS : 1800);
  }
  hide() { if (this.timer) window.clearTimeout(this.timer); this.timer = null; this.undo = null; if (this.el) this.el.removeClass('is-on'); }
  destroy() { this.hide(); if (this.el) this.el.remove(); this.el = null; }
}

/* ========================================================================== *
 * Popovers (on document.body; the outside-click listener always goes with
 * the popover: dev notes 2026-10-03)
 * ========================================================================== */

/** @type {Set<Pop>} */
const openPops = new Set();
function closeAllPops() { for (const p of [...openPops]) p.close(); }
/** @type {<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement | null, tag: K, cls?: string | null, text?: string | null) => HTMLElementTagNameMap[K]} */
const el = (parent, tag, cls, text) => { const e = parent ? parent.createEl(tag) : document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** @typedef {{ narrow?: boolean, cls?: string, focus?: string, host?: HTMLElement | null, lift?: number, fit?: boolean, onClose?: () => void }} PopOpts */
class Pop {
  /** @param {HTMLElement} anchor @param {string | null} title @param {(box: HTMLElement, pop: Pop) => void} build @param {PopOpts} [opts] */
  constructor(anchor, title, build, opts) {
    const same = [...openPops].some((p) => p.anchor === anchor);
    closeAllPops();
    if (same) { this.dead = true; return; }
    this.anchor = anchor; this.opts = opts || {};
    this.el = document.body.createDiv({ cls: 'a4pj-pop' + (this.opts.narrow ? ' is-narrow' : '') + (this.opts.cls ? ' ' + this.opts.cls : '') });
    this.el.setAttr('role', 'dialog');
    if (title) el(this.el, 'div', 'a4pj-pop-title', title);
    anchor.addClass('is-open');
    openPops.add(this);
    /** @param {PointerEvent} e */
    this.away = (e) => { if (!this.el.contains(/** @type {Node} */ (e.target)) && !anchor.contains(/** @type {Node} */ (e.target))) this.close(); };
    document.addEventListener('pointerdown', this.away, true);
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); anchor.focus && anchor.focus(); } });
    build(this.el, this);
    this.place();
    const first = /** @type {HTMLElement | null} */ (this.el.querySelector(this.opts.focus || 'button, input'));
    if (first) first.focus({ preventScroll: true });
  }
  place() {
    const b = this.anchor.getBoundingClientRect();
    const w = this.el.offsetWidth; const h = this.el.offsetHeight;
    const host = this.opts.host ? this.opts.host.getBoundingClientRect() : { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight, width: window.innerWidth };
    let left; let top;
    if (this.opts.narrow) { left = host.left + Math.max(8, (host.width - w) / 2); top = Math.max(8, Math.min(host.bottom - (this.opts.lift || 0), window.innerHeight) - h - 12); }
    else {
      left = Math.max(host.left + 8, Math.min(b.right - w, host.right - w - 8));
      top = b.bottom + 6;
      if (this.opts.fit) {
        // A long list: take the roomier side of the button and scroll inside.
        const below = window.innerHeight - 8 - top; const above = b.top - 6 - 8;
        if (h > below && above > below) { this.el.style.maxHeight = `${Math.floor(above)}px`; top = Math.max(8, b.top - 6 - this.el.offsetHeight); }
        else if (h > below) this.el.style.maxHeight = `${Math.floor(Math.max(below, 160))}px`;
      } else if (top + h > window.innerHeight - 8) top = Math.max(8, b.top - h - 6);
    }
    this.el.style.left = `${Math.round(left)}px`; this.el.style.top = `${Math.round(top)}px`;
  }
  close() {
    if (this.dead) return;
    this.dead = true;
    document.removeEventListener('pointerdown', this.away, true);
    openPops.delete(this);
    this.el.remove();
    this.anchor.removeClass('is-open');
    if (this.opts.onClose) this.opts.onClose();
  }
}

// Month date picker: quick picks, a month grid (keyboard too), a typed date.
/** @param {HTMLElement} anchor @param {{ today: string, value?: string | null, title: string, onPick: (d: string | null) => void, allowClear?: boolean, note?: string, narrow?: boolean, host?: HTMLElement | null, lift?: number }} o */
function openDatePicker(anchor, o) {
  const today = o.today;
  let month = (o.value || today).slice(0, 7);
  return new Pop(anchor, o.title, (box, pop) => {
    box.addClass('a4pj-dp');
    /** @param {string | null} d */
    const pick = (d) => { pop.close(); o.onPick(d); };
    const q = el(box, 'div', 'a4pj-dp-quick');
    /** @type {[string, string | null][]} */
    const quick = [['Today', today], ['Tomorrow', addDays(today, 1)], ['Next week', nextMonday(today)]];
    if (o.allowClear !== false) quick.push(['No date', null]);
    for (const [label, d] of quick) {
      const b = el(q, 'button', null); el(b, 'span', null, label); el(b, 'span', 'a4pj-k', d ? `${WEEKDAYS_SHORT[weekdayOf(d)]} ${partsOf(d).d}` : '–');
      b.addEventListener('click', () => pick(d));
    }
    const cal = el(box, 'div');
    /** @param {string} [focusDay] */
    const draw = (focusDay) => {
      cal.empty();
      const head = el(cal, 'div', 'a4pj-mc-head');
      const pv = el(head, 'button', 'a4pj-mc-nav'); setIcon(pv, 'chevron-left'); pv.setAttr('aria-label', 'Previous month');
      el(head, 'span', null, monthTitle(month));
      const nx = el(head, 'button', 'a4pj-mc-nav'); setIcon(nx, 'chevron-right'); nx.setAttr('aria-label', 'Next month');
      pv.addEventListener('click', () => { month = shiftMonth(month, -1); draw(); });
      nx.addEventListener('click', () => { month = shiftMonth(month, 1); draw(); });
      const g = el(cal, 'div', 'a4pj-mc'); g.setAttr('role', 'grid');
      for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) el(g, 'span', 'a4pj-mc-dw', d);
      for (const d of monthGrid(month)) {
        const b = el(g, 'button', (d.slice(0, 7) !== month ? 'is-out ' : '') + (d === today ? 'is-today ' : '') + (d === o.value ? 'is-sel' : ''), String(partsOf(d).d));
        b.dataset.day = d;
        b.tabIndex = d === (focusDay || o.value || today) ? 0 : -1;
        b.setAttr('aria-label', `${shortDay(d, today)}${d === today ? ' (today)' : ''}${d === o.value ? ' (current)' : ''}`);
        b.addEventListener('click', () => pick(d));
        b.addEventListener('keydown', (e) => {
          const mv = /** @type {Record<string, number>} */ ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 })[e.key];
          if (!mv) return;
          e.preventDefault();
          const n = addDays(d, mv);
          if (n.slice(0, 7) !== month) { month = n.slice(0, 7); draw(n); }
          const t = /** @type {HTMLElement | null} */ (cal.querySelector(`[data-day="${n}"]`)); if (t) t.focus();
        });
      }
    };
    draw();
    const foot = el(box, 'div', 'a4pj-dp-foot');
    const ty = el(foot, 'input', 'a4pj-input'); ty.type = 'text'; ty.placeholder = 'Or type: friday, oct 20'; ty.setAttr('aria-label', 'Type a date');
    ty.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const d = parseDayWord(ty.value, today);
      if (d) pick(d); else { ty.value = ''; ty.placeholder = "Didn't catch that, try: oct 20"; }
    });
    if (o.value && o.allowClear !== false) { const c = el(foot, 'button', 'a4pj-dp-clear', 'Clear'); c.addEventListener('click', () => pick(null)); }
    if (o.note) el(box, 'div', 'a4pj-pop-note', o.note);
  }, { narrow: o.narrow, host: o.host, lift: o.lift, focus: '.a4pj-mc button[tabindex="0"]' });
}

/* ---- Starts / Due: date and time picker (task times v3 + review) ---------- *
 * A day from the quick picks, the month (arrow keys too) or the typing box;
 * then, optionally, a time: Any time / Morning / Afternoon / a clock time
 * (Due), or No time / a clock time (Starts). The clock is an hour wheel and a
 * minutes wheel (steps of 5, plus the task's own odd minute) with AM and PM
 * as two buttons. Keyboard: up/down change the focused part, left/right move
 * between hour, minutes and AM/PM, Enter saves, Escape closes. Nothing is
 * written until Save (or Enter); Cancel or Escape closes without saving; the
 * orange line says what will be. The wheels show three rows. On a
 * phone, a picked day folds the month to one line and the line and Save stay
 * pinned at the bottom. */

// The options for a task's Starts or Due picker.
/** @param {ProjTask} t @param {string} key @param {string} today */
function whenPickerOpts(t, key, today) {
  const due = key === 'due';
  return {
    kind: key, title: `${due ? 'Due' : 'Starts'} · ${t.title}`, today, repeating: !!t.recurrenceRaw,
    day: due ? t.due : t.start, time: due ? t.dueTime : t.startTime, half: due && !t.recurrenceRaw ? t.plannedHalf : null,
    allowClear: !(key === 'start' && t.recurrenceRaw),
    // The Reminder row: on Due for a one-off task, on Starts for a repeating one.
    rings: due ? !t.recurrenceRaw : !!t.recurrenceRaw, reminder: t.reminderSet,
  };
}
// r: null (clear) | { day, time, half }. half: 'am' / 'pm', null (Any time),
// undefined (leave as it is). A time sets the half itself.
// r.reminder: minutes before / null (none), from the picker's Reminder row;
// left out (the typing box) = the default rule (GL-002 "Task reminders").
/** @typedef {{ day: string, time?: string | null, half?: string | null, reminder?: number | null }} WhenPick */
/** @param {TaskEngine} engine @param {{ path: string }} t @param {string} key @param {WhenPick | null} r */
function saveWhen(engine, t, key, r) {
  const v = r ? whenValue(r.day, r.time) : null;
  const rem = r ? r.reminder : undefined;
  if (key === 'due') return engine.setDue(t.path, v, r && !r.time ? r.half : undefined, rem);
  return engine.setStart(t.path, v, rem);
}
// The reminder a save will leave: the task's own when it already rings (or
// had one set), "At the time" when it gets its first time, else none.
/** @param {ProjTask} t @param {string} key @param {WhenPick | null} r */
function reminderAfter(t, key, r) {
  const rings = key === 'due' ? !t.recurrenceRaw : !!t.recurrenceRaw;
  if (!rings || !r || !r.time) return null;
  if (t.reminderSet != null) return t.reminderSet;
  return (key === 'due' ? t.dueTime : t.startTime) ? null : 0;
}
/** @type {Record<number, string>} */
const REMINDER_LABEL = { 0: 'At the time', 5: '5 min', 15: '15 min', 30: '30 min', 60: '1 hour', 1440: '1 day' };
// "Other" in the Reminder row: "45 min", "2 hours", "1h30m", "3 days", "90"
// (minutes). -> minutes before, or null when it can't be read. Up to 30 days.
/** @param {unknown} s */
function parseReminderText(s) {
  const t = String(s || '').toLowerCase().replace(/\bbefore\b/g, ' ').replace(/\band\b/g, ' ').replace(/,/g, '.').trim();
  if (!t) return null;
  const re = /\s*(\d+(?:\.\d+)?)\s*(weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m)?\s*/y;
  /** @type {Record<string, number>} */
  const unit = { w: 10080, d: 1440, h: 60, m: 1 };
  let i = 0; let total = 0;
  while (i < t.length) {
    re.lastIndex = i;
    const m = re.exec(t);
    if (!m || !m[0]) return null;
    total += Number(m[1]) * unit[(m[2] || 'm')[0]];
    i = re.lastIndex;
  }
  total = Math.round(total);
  return total >= 0 && total <= 43200 ? total : null;
}
/** @param {ProjTask} t @param {string} key @param {WhenPick | null} r @param {string} today */
function whenToast(t, key, r, today) {
  const lab = key === 'due' ? 'Due' : 'Starts';
  if (!r) return `${key === 'due' ? 'Due' : 'Start'} date${(key === 'due' ? t.dueTime : t.startTime) ? ' and time' : ''} removed`;
  return `${lab} ${shortDay(r.day, today)}${r.time ? `, ${timeText(r.time)}` : (key === 'due' && r.half ? `, ${halfWord(r.half)}` : '')}`;
}

/** @param {HTMLElement} anchor @param {ReturnType<typeof whenPickerOpts> & { onSave: (r: WhenPick | null) => void, narrow?: boolean, host?: HTMLElement | null, lift?: number }} o */
function openWhenPicker(anchor, o) {
  const today = o.today;
  const due = o.kind === 'due';
  /** @type {string | null} */
  let day = o.day || null;
  /** @type {string | null} */
  let time = o.time || null;
  // Due: 'any' | 'am' | 'pm' | 'time'. Starts: 'any' (No time) | 'time'.
  /** @type {string} */
  let choice = time ? 'time' : (due && (o.half === 'am' || o.half === 'pm') ? o.half : 'any');
  let month = (day || today).slice(0, 7);
  let folded = !!(o.narrow && day); // phone: the month folds to one line once a day is picked
  /** @type {WhenRead | null} */
  let typedError = null;
  // Reminder row (reminder setup mockup): the stored choice; a task getting
  // its first time starts on "At the time". other: the Other box is open.
  /** @type {number | null} */
  let rem = time ? (o.reminder === undefined ? null : o.reminder) : (o.reminder == null ? 0 : o.reminder);
  let other = rem != null && !Object.prototype.hasOwnProperty.call(REMINDER_LABEL, rem);
  let otherText = other ? reminderWords(rem).replace(/ before$/, '') : '';
  return new Pop(anchor, o.title, (box, pop) => {
    box.addClass('a4pj-dp');
    const top = el(box, 'div', 'a4pj-wp-top');
    const tsec = el(box, 'div', 'a4pj-wp-time');
    const foot = el(box, 'div', 'a4pj-dp-foot');
    const ty = el(foot, 'input', 'a4pj-input'); ty.type = 'text'; ty.placeholder = due ? 'or type: tomorrow at 4pm' : 'or type: monday 9am'; ty.setAttr('aria-label', 'Type a date and time');
    const rsec = o.rings ? el(box, 'div', 'a4pj-wp-rem') : null;
    el(box, 'div', 'a4pj-pop-note', due
      ? 'Scroll or tap the hour and minutes, or use the arrow keys. A time picks Morning or Afternoon for you (before 1 PM is Morning). Start times don\'t ring.'
      : (o.repeating ? 'Starts: the first day this repeat runs. A start time on a repeating task rings each time it comes round.'
        : 'Starts: the first day it shows up. A start time doesn\'t ring; reminders ring at the due time.'));
    // The line, Cancel and Save stay pinned at the bottom (they matter most on a phone).
    const dock = el(box, 'div', 'a4pj-wp-dock');
    const pv = el(dock, 'div', 'a4pj-wp-pv'); pv.setAttr('aria-live', 'polite');
    const btns = el(dock, 'div', 'a4pj-wp-btns');
    const cn = el(btns, 'button', 'a4pj-wp-cancel', 'Cancel');
    const sv = el(btns, 'button', 'a4pj-wp-save', 'Save');
    // Cancel: close without saving, the same as Escape (2026-10-05).
    cn.addEventListener('click', () => { pop.close(); if (anchor.focus) anchor.focus(); });

    /** @returns {string | null} */
    const half = () => (choice === 'time' ? halfOfTime(time) : (choice === 'am' || choice === 'pm' ? choice : null));
    // The reminder Save writes: minutes / null; undefined when the row is off (no time).
    const remNow = () => (!rsec || choice !== 'time' ? undefined : (other ? parseReminderText(otherText) : rem));
    const remBad = () => !!rsec && choice === 'time' && other && parseReminderText(otherText) == null;
    /** @returns {WhenPick | null} */
    const state = () => (day ? { day, time: choice === 'time' ? time : null, half: choice === 'time' ? halfOfTime(time) : (due ? half() : null), reminder: remNow() } : null);
    /** @type {HTMLElement | null} */
    let otherOut = null;
    const updPv = () => {
      pv.toggleClass('is-err', !!typedError);
      if (typedError) { pv.setText(whenPreview(typedError, o.kind, today, o.repeating)); return; }
      const r = state();
      pv.setText(r ? whenPreview(r, o.kind, today, o.repeating, o.rings ? (r.reminder === undefined ? null : r.reminder) : undefined) : 'Pick a day');
      sv.disabled = !r || remBad();
      if (otherOut) {
        const n = parseReminderText(otherText);
        otherOut.toggleClass('is-err', n == null && !!otherText.trim());
        otherOut.setText(n == null ? (otherText.trim() ? "Didn't catch that" : '') : (r && r.time ? `before = ${ringText(r.day, r.time, n)}` : ''));
      }
      const tb = /** @type {HTMLElement | null} */ (tsec.querySelector('[data-choice="time"]')); if (tb) tb.setText(choice === 'time' ? timeText(time) : 'Set a time');
    };
    const save = () => { const r = state(); if (!r || remBad()) return; pop.close(); o.onSave(r); };

    // The Reminder row: None, At the time, 5/15/30 min, 1 hour, 1 day, Other.
    // Greyed out while there is no time (nothing to ring at).
    const drawRem = () => {
      if (!rsec) return;
      rsec.empty(); otherOut = null;
      const on = choice === 'time';
      rsec.toggleClass('is-off', !on);
      const lab = el(rsec, 'div', 'a4pj-wp-lab a4pj-wp-remlab');
      setIcon(el(lab, 'span', 'a4pj-ic'), on ? 'bell' : 'bell-off'); lab.appendText('Reminder');
      const chips = el(rsec, 'div', 'a4pj-wp-chips'); chips.setAttr('role', 'radiogroup'); chips.setAttr('aria-label', 'Reminder');
      /** @type {[number | null, string][]} */
      const opts = [[null, 'None'], ...REMINDER_CHOICES.map((n) => /** @type {[number, string]} */ ([n, REMINDER_LABEL[n]]))];
      for (const [n, label] of opts) {
        const sel = on && !other && rem === n;
        const b = el(chips, 'button', 'a4pj-wp-chip' + (sel ? ' is-on' : ''), label);
        b.setAttr('role', 'radio'); b.setAttr('aria-checked', String(sel)); b.disabled = !on;
        b.addEventListener('click', () => { rem = n; other = false; drawRem(); updPv(); });
      }
      if (on) {
        const ob = el(chips, 'button', 'a4pj-wp-chip is-other' + (other ? ' is-on' : ''), 'Other…');
        ob.setAttr('role', 'radio'); ob.setAttr('aria-checked', String(other));
        ob.addEventListener('click', () => { other = true; drawRem(); updPv(); const i = /** @type {HTMLElement | null} */ (rsec.querySelector('.a4pj-wp-otherin')); if (i) i.focus(); });
      }
      if (on && other) {
        const ow = el(rsec, 'div', 'a4pj-wp-other');
        const oi = el(ow, 'input', 'a4pj-input a4pj-wp-otherin'); oi.type = 'text'; oi.value = otherText; oi.placeholder = '2 hours'; oi.setAttr('aria-label', 'How long before');
        otherOut = el(ow, 'span', 'a4pj-wp-otherout'); otherOut.setAttr('aria-live', 'polite');
        oi.addEventListener('input', () => { otherText = oi.value; updPv(); });
        oi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } });
        el(rsec, 'div', 'a4pj-wp-remhelp', 'Type minutes, hours or days, e.g. "45 min", "2 hours", "3 days".');
      } else {
        el(rsec, 'div', 'a4pj-wp-remhelp', on ? `${o.repeating ? 'before it starts, each time' : "before it's due"}. Rings on your iPhone, Watch and Mac.` : 'Pick a time first. A task without a time has nothing to ring at.');
      }
      replace();
    };
    sv.addEventListener('click', save);

    /** @param {string | null} [focusDay] */
    const drawTop = (focusDay) => {
      top.empty();
      if (folded && day) {
        const line = el(top, 'div', 'a4pj-wp-fold');
        el(line, 'span', null, dayLong(day, today));
        const ch = el(line, 'button', 'a4pj-wp-change', 'change'); ch.setAttr('aria-label', 'Change the day');
        ch.addEventListener('click', () => { folded = false; drawTop(day); });
        return;
      }
      const q = el(top, 'div', 'a4pj-dp-quick');
      /** @type {[string, string | null][]} */
      const quick = [['Today', today], ['Tomorrow', addDays(today, 1)], ['Next week', nextMonday(today)]];
      if (o.allowClear !== false) quick.push(['No date', null]);
      for (const [label, d] of quick) {
        const b = el(q, 'button', d && d === day ? 'is-sel' : null); el(b, 'span', null, label); el(b, 'span', 'a4pj-k', d ? `${WEEKDAYS_SHORT[weekdayOf(d)]} ${partsOf(d).d}` : '–');
        b.addEventListener('click', () => { if (!d) { pop.close(); o.onSave(null); return; } setDay(d); });
      }
      const head = el(top, 'div', 'a4pj-mc-head');
      const pvb = el(head, 'button', 'a4pj-mc-nav'); setIcon(pvb, 'chevron-left'); pvb.setAttr('aria-label', 'Previous month');
      el(head, 'span', null, monthTitle(month));
      const nx = el(head, 'button', 'a4pj-mc-nav'); setIcon(nx, 'chevron-right'); nx.setAttr('aria-label', 'Next month');
      pvb.addEventListener('click', () => { month = shiftMonth(month, -1); drawTop(); });
      nx.addEventListener('click', () => { month = shiftMonth(month, 1); drawTop(); });
      const g = el(top, 'div', 'a4pj-mc'); g.setAttr('role', 'grid');
      for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) el(g, 'span', 'a4pj-mc-dw', d);
      for (const d of monthGrid(month)) {
        const b = el(g, 'button', (d.slice(0, 7) !== month ? 'is-out ' : '') + (d === today ? 'is-today ' : '') + (d === day ? 'is-sel' : ''), String(partsOf(d).d));
        b.dataset.day = d;
        b.tabIndex = d === (focusDay || day || today) ? 0 : -1;
        b.setAttr('aria-label', `${shortDay(d, today)}${d === today ? ' (today)' : ''}${d === day ? ' (picked)' : ''}`);
        b.addEventListener('click', () => setDay(d, true));
        b.addEventListener('keydown', (e) => {
          const mv = /** @type {Record<string, number>} */ ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 })[e.key];
          if (!mv) return;
          e.preventDefault();
          const n = addDays(d, mv);
          if (n.slice(0, 7) !== month) { month = n.slice(0, 7); drawTop(n); }
          const t = /** @type {HTMLElement | null} */ (top.querySelector(`[data-day="${n}"]`)); if (t) t.focus();
        });
      }
      if (focusDay) { const t = /** @type {HTMLElement | null} */ (top.querySelector(`[data-day="${focusDay}"]`)); if (t) t.focus({ preventScroll: true }); }
      replace();
    };
    // The panel changes height (month folded or open, clock shown or not): keep it on screen.
    const replace = () => { if (pop.el && pop.el.isConnected && !pop.dead) pop.place(); };
    /** @param {string} d @param {boolean} [keepFocus] */
    const setDay = (d, keepFocus) => {
      day = d; month = d.slice(0, 7); typedError = null;
      if (o.narrow) { folded = true; keepFocus = false; }
      drawTop(keepFocus ? d : null);
      updPv();
    };

    // The clock: hour and minutes wheels, AM/PM buttons.
    /** @type {{ focusCol: (i: number) => void } | null} */
    let wheel = null;
    const drawTime = () => {
      tsec.empty(); wheel = null;
      el(tsec, 'div', 'a4pj-wp-lab', 'Time (optional)');
      const seg = el(tsec, 'div', 'a4pj-seg a4pj-wp-seg');
      const opts = due ? [['any', 'Any time'], ['am', 'Morning'], ['pm', 'Afternoon'], ['time', 'Set a time']] : [['any', 'No time'], ['time', 'Set a time']];
      for (const [k, lab] of opts) {
        const b = el(seg, 'button', choice === k ? 'is-on' : '', k === 'time' && choice === 'time' ? timeText(time) : lab);
        b.dataset.choice = k;
        b.setAttr('aria-pressed', String(choice === k));
        b.addEventListener('click', () => {
          typedError = null;
          if (k === 'time') {
            if (choice !== 'time') { if (!time) time = choice === 'pm' ? '15:00' : '09:00'; if (!day) { day = today; month = today.slice(0, 7); drawTop(); } }
            choice = 'time';
          } else choice = k; // Morning / Afternoon / Any time: the clock time comes off, the half stays
          drawTime(); updPv();
          if (k === 'time' && wheel) wheel.focusCol(0);
        });
      }
      if (choice === 'time') wheel = clockWheel(tsec, /** @type {string} */ (time), (t) => { time = t; updPv(); }, save);
      drawRem();
      replace();
    };
    ty.addEventListener('input', () => {
      const r = parseWhen(ty.value, today, { day, time: choice === 'time' ? time : null }, o.kind);
      if (!r) { typedError = null; updPv(); return; }
      if (r.error) { typedError = r; updPv(); return; }
      typedError = null;
      day = /** @type {string} */ (r.day); month = day.slice(0, 7);
      if (r.time) { time = r.time; choice = 'time'; } else if (r.half && due) choice = r.half; else if (!r.kept) choice = due && choice !== 'time' ? choice : 'any';
      drawTop(); drawTime(); updPv();
      if (r.ask) pv.setText(whenPreview({ ...state(), ask: true }, o.kind, today, o.repeating));
    });
    ty.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!typedError) save(); } });
    drawTop(); drawTime(); updPv();
  }, { narrow: o.narrow, host: o.host, lift: o.lift, cls: 'a4pj-wp' + (o.narrow ? ' is-phone' : ''), focus: '.a4pj-mc button[tabindex="0"], .a4pj-wp-change' });
}

// Hour wheel 1-12, minutes wheel (steps of 5, plus `t`'s own minute so an
// existing time is never rounded), AM / PM as two buttons. onChange('HH:MM').
/** @param {HTMLElement} parent @param {string} t @param {(t: string) => void} onChange @param {() => void} onEnter */
function clockWheel(parent, t, onChange, onEnter) {
  const [H, M] = t.split(':').map(Number);
  const st = { h: H % 12 === 0 ? 12 : H % 12, m: M, pm: H >= 12 };
  const emit = () => onChange(`${pad2((st.h % 12) + (st.pm ? 12 : 0))}:${pad2(st.m)}`);
  const box = el(parent, 'div', 'a4pj-wp-wheel');
  el(box, 'div', 'a4pj-wp-band');
  /** @type {{ el: HTMLElement, step: (n: number) => void, focus: () => void, init?: () => void }[]} */
  const parts = [];
  /** @param {HTMLElement} c @param {HTMLElement} it @param {boolean} smooth */
  const center = (c, it, smooth) => c.scrollTo({ top: it.offsetTop - c.clientHeight / 2 + it.offsetHeight / 2, behavior: smooth ? 'smooth' : 'auto' });
  /** @param {number[]} values @param {number} cur @param {string} label @param {'h' | 'm'} key @param {(v: number) => string} fmt */
  const column = (values, cur, label, key, fmt) => {
    const c = el(box, 'div', 'a4pj-wp-col'); c.setAttr('role', 'listbox'); c.setAttr('aria-label', label); c.tabIndex = 0;
    el(c, 'div', 'a4pj-wp-pad');
    const items = values.map((v) => { const it = el(c, 'div', 'a4pj-wp-it' + (v === cur ? ' is-sel' : ''), fmt(v)); it.dataset.v = String(v); it.setAttr('role', 'option'); it.setAttr('aria-selected', String(v === cur)); return it; });
    el(c, 'div', 'a4pj-wp-pad');
    /** @param {HTMLElement} it @param {boolean} [smooth] */
    const pick = (it, smooth) => {
      items.forEach((x) => { x.toggleClass('is-sel', x === it); x.setAttr('aria-selected', String(x === it)); });
      st[key] = Number(it.dataset.v); emit();
      if (smooth != null) center(c, it, smooth);
    };
    items.forEach((it) => it.addEventListener('click', () => { c.focus({ preventScroll: true }); pick(it, true); }));
    let tmr = 0; let quiet = false;
    c.addEventListener('scroll', () => {
      if (quiet) return;
      window.clearTimeout(tmr);
      tmr = window.setTimeout(() => {
        const mid = c.scrollTop + c.clientHeight / 2;
        /** @type {HTMLElement | null} */
        let best = null;
        let bd = 1e9;
        for (const it of items) { const d = Math.abs(it.offsetTop + it.offsetHeight / 2 - mid); if (d < bd) { bd = d; best = it; } }
        if (best && !best.hasClass('is-sel')) pick(best);
      }, 120);
    });
    /** @param {number} n */
    const step = (n) => {
      const i = items.findIndex((x) => x.hasClass('is-sel'));
      const j = (i + n + items.length) % items.length;
      quiet = true; window.clearTimeout(tmr);
      pick(items[j], false);
      window.setTimeout(() => { quiet = false; }, 60);
    };
    parts.push({ el: c, step, focus: () => c.focus({ preventScroll: true }), init: () => { const s = items.find((x) => x.hasClass('is-sel')); if (s) center(c, s, false); } });
    return c;
  };
  const mins = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!mins.includes(M)) { mins.push(M); mins.sort((a, b) => a - b); }
  column(Array.from({ length: 12 }, (_, i) => i + 1), st.h, 'Hour', 'h', String);
  el(box, 'div', 'a4pj-wp-colon', ':');
  column(mins, st.m, 'Minutes', 'm', pad2);
  const ap = el(box, 'div', 'a4pj-wp-ampm'); ap.setAttr('role', 'radiogroup'); ap.setAttr('aria-label', 'AM or PM');
  const abtn = /** @type {[string, boolean][]} */ ([['AM', false], ['PM', true]]).map(([lab, pm]) => {
    const b = el(ap, 'button', st.pm === pm ? 'is-on' : '', lab);
    b.setAttr('role', 'radio'); b.setAttr('aria-checked', String(st.pm === pm)); b.tabIndex = st.pm === pm ? 0 : -1;
    b.addEventListener('click', () => setPm(pm, true));
    return b;
  });
  /** @param {boolean} pm @param {boolean} [focus] */
  const setPm = (pm, focus) => {
    st.pm = pm;
    abtn.forEach((b, i) => { const on = (i === 1) === pm; b.toggleClass('is-on', on); b.setAttr('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    emit();
  };
  parts.push({ el: ap, step: () => setPm(!st.pm, true), focus: () => abtn[st.pm ? 1 : 0].focus() });
  box.addEventListener('keydown', (e) => {
    const i = parts.findIndex((p) => p.el === e.target || p.el.contains(/** @type {Node} */ (e.target)));
    if (i < 0) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); parts[i].step(e.key === 'ArrowUp' ? -1 : 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const j = i + (e.key === 'ArrowLeft' ? -1 : 1); if (parts[j]) parts[j].focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
  });
  window.requestAnimationFrame(() => parts.forEach((p) => p.init && p.init()));
  return { focusCol: (/** @type {number} */ i) => { if (parts[i]) parts[i].focus(); } };
}

/* ========================================================================== *
 * Shared row pieces (project page, Inbox, search, task card)
 * ========================================================================== */

/* Task card colour (mockup-task-page-color, sample A "Soft", approved
 * 2026-10-07). On a theme that sets --ink-marker the card uses that marker
 * and these inline shades are ignored by the CSS. On any other
 * theme it follows the accent chosen in Today (same shades as Today), and
 * Ink blue when Today is not installed; "Follow Obsidian accent" leaves both
 * unset so the CSS falls back to Obsidian's accent. */
/** @type {Record<string, [string, string]>} */
const CARD_ACCENTS = {
  orange: ['#d43f16', '#ff5a2d'],
  blue: ['#1d4ed8', '#86aefc'],
  green: ['#1f6b3a', '#72cf94'],
  plum: ['#7a2e8a', '#d6a1e3'],
  amber: ['#8a5a00', '#efb54a'],
};
/** @param {import('obsidian').App} app */
function cardAccentId(app) {
  const td = partOf(app, 'a4-today');
  const id = td && td.look && td.look.accent;
  return typeof id === 'string' && (id === 'accent' || CARD_ACCENTS[id]) ? id : 'blue';
}
/** @param {HTMLElement} card @param {import('obsidian').App} app */
function setCardAccent(card, app) {
  const pair = CARD_ACCENTS[cardAccentId(app)];
  if (pair) { card.style.setProperty('--pj-acc-l', pair[0]); card.style.setProperty('--pj-acc-d', pair[1]); }
  else { card.style.removeProperty('--pj-acc-l'); card.style.removeProperty('--pj-acc-d'); }
}

/** @param {HTMLElement} parent @param {unknown} value @param {EngineCfg} cfg */
function priorityChip(parent, value, cfg) {
  const table = [...cfg.priorities].sort((a, b) => a.weight - b.weight);
  const i = table.findIndex((p) => p.value === String(value));
  const p = i >= 0 ? table[i] : { value: String(value || ''), label: value ? String(value) : 'None', weight: -1 };
  const bars = i >= 0 && table.length > 1 ? Math.round((3 * i) / (table.length - 1)) : 0;
  const top = i === table.length - 1;
  const c = el(parent, 'span', 'a4pj-chip a4pj-pri' + (top ? ' is-top' : '') + (bars <= 1 ? ' is-low' : ''));
  c.setAttr('aria-label', `Priority: ${p.label}`);
  const b = el(c, 'span', 'a4pj-bars');
  for (let k = 1; k <= 3; k++) el(b, 'i', k <= bars ? 'is-on' : '');
  c.appendText(p.label);
  return c;
}
/** @param {HTMLElement} parent @param {string | null} cls @param {string} text @param {string | null} icon @param {((c: HTMLElement) => void) | null} [onClick] @param {string} [label] */
function iconChip(parent, cls, text, icon, onClick, label) {
  const c = el(parent, 'span', `a4pj-chip ${cls || ''}`.trim());
  if (icon) setIcon(el(c, 'span', 'a4pj-ic'), icon);
  c.appendText(text);
  if (onClick) {
    c.addClass('is-click'); c.setAttr('role', 'button'); c.tabIndex = 0;
    if (label) c.setAttr('aria-label', label);
    c.addEventListener('click', (e) => { e.stopPropagation(); onClick(c); });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(c); } });
  }
  return c;
}
// The "Blocked" marker: a lock chip; hover names the blockers, a click or tap lists them.
/** @param {{ title: string }[] | null | undefined} freed */
function unblocksText(freed) { return freed && freed.length ? ` · unblocks ${freed.length === 1 ? freed[0].title : `${freed.length} tasks`}` : ''; }
/** @param {HTMLElement} parent @param {{ path: string, title: string }[]} blockers @param {(path: string) => void} open @param {PopOpts} [popOpts] */
function lockChip(parent, blockers, open, popOpts) {
  const names = blockers.map((b) => b.title).join(', ');
  return iconChip(parent, 'a4pj-lock', blockers.length > 1 ? `Blocked · ${blockers.length}` : 'Blocked', 'lock', (c) => {
    new Pop(c, 'Blocked by', (box, pop) => {
      for (const b of blockers) { const q = el(box, 'button', 'a4pj-pop-q'); el(q, 'span', null, b.title); el(q, 'span', 'a4pj-k', 'open'); q.addEventListener('click', () => { pop.close(); open(b.path); }); }
      el(box, 'div', 'a4pj-pop-note', 'This task can start once these are done. Ticking one clears the marker.');
    }, popOpts || {});
  }, `Blocked by: ${names}`);
}
/** @param {HTMLElement} parent @param {number} done @param {number} total @param {boolean} [big] */
function ring(parent, done, total, big) {
  const w = el(parent, 'div', 'a4pj-ring' + (big ? ' is-big' : ''));
  const r = 18; const c = 2 * Math.PI * r; const f = total ? done / total : 0;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 46 46'); svg.setAttribute('aria-hidden', 'true');
  for (const [cls, dash] of /** @type {[string, string | null][]} */ ([['a4pj-ring-bg', null], ['a4pj-ring-fg', `${(c * f).toFixed(1)} ${c.toFixed(1)}`]])) {
    const ci = document.createElementNS(NS, 'circle');
    for (const [k, v] of [['class', cls], ['cx', '23'], ['cy', '23'], ['r', String(r)], ['fill', 'none'], ['stroke-width', '5']]) ci.setAttribute(k, v);
    if (dash) { ci.setAttribute('stroke-linecap', 'round'); ci.setAttribute('stroke-dasharray', dash); }
    svg.appendChild(ci);
  }
  w.appendChild(svg);
  el(w, 'span', 'a4pj-ring-pct', total ? `${done}/${total}` : '–');
  if (total && `${done}/${total}`.length > 4) w.addClass('is-long');
  w.setAttr('aria-label', `${done} of ${total} done`);
  return w;
}

/* ========================================================================== *
 * The Projects view: overview, project page, Inbox
 * ========================================================================== */

/** @typedef {{ showProject?: boolean, inProject?: boolean, inDone?: boolean, inbox?: boolean, grp?: string }} RowOpts */
/** @typedef {{ mtime: number | null | undefined, line: string, reading?: number | null, targets?: Set<HTMLElement> | null, refills?: Set<() => void> | null }} CardDesc */
class ProjectsView extends ItemView {
  // Set on every render (no value before the first one).
  /** @type {EngineCfg} */ cfg;
  /** @type {string} */ today;
  /** @type {string} */ renderedToday;
  /** @type {ProjTask[]} */ tasks;
  /** @type {ProjNote[]} */ projects;
  /** @type {AreaNote[]} */ areas;
  /** @type {(ProjNote | AreaNote)[]} */ notes;
  /** @type {number | null | undefined} */ timer;
  /** @type {ResizeObserver | undefined} */ ro;
  /** @type {boolean | undefined} */ focusAdd;

  /** @param {import('obsidian').WorkspaceLeaf} leaf @param {ProjectsPlugin} plugin */
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    /** @type {{ page: string, project: string | null }} */
    this.state = { page: 'overview', project: null };
    this.filter = 'all';
    this.query = '';
    /** @type {Set<string>} */
    this.expanded = new Set();
    /** @type {Map<string, number>} */
    this.justDone = new Map(); // path -> timer: a ticked row stays in place, struck through, for the Undo time
    this.pending = false;
    this.narrow = false;
    /** @type {Component | null} */
    this.bodyComp = null;
    this.tab = 'projects'; // board tab: projects / ideas / cold / activity
    /** @type {string | null} */
    this.area = null;      // board Work / Personal button (null = both)
    /** @type {Map<string, CardDesc>} */
    this.descs = new Map(); // path -> { mtime, line }: card descriptions, read once per change
    /** @type {string | null} */
    this.dragPath = null;
    /** @type {AiFile | null} */ this.ai = null;      // the AI-use file, parsed; null hides the AI use tab
    this.aiWin = '7d';
    /** @type {AiFile | null} */ this.aiWeekOf = null; /** @type {AiRead | null} */ this.aiWeek = null; // card lines: read once per file
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { const s = this.state; return s.page === 'project' && s.project ? /** @type {string} */ (s.project.split('/').pop()).replace(/\.md$/, '') : s.page === 'inbox' ? 'Inbox' : this.area ? `${SPHERE_LABEL[this.area]} projects` : 'Projects'; }
  getIcon() { return 'folder-kanban'; }
  getState() { return { page: this.state.page, project: this.state.project, focus: this.area }; }
  /** @param {unknown} state @param {import('obsidian').ViewStateResult} result */
  async setState(state, result) {
    const s = /** @type {Fm} */ (state && typeof state === 'object' ? state : {});
    const page = typeof s.page === 'string' && ['overview', 'project', 'inbox'].includes(s.page) ? s.page : 'overview';
    const project = typeof s.project === 'string' ? s.project : null;
    // this.area (the Work / Personal button) is the only source. A state that names a focus sets it, a
    // saved tab included; the plain overview means all projects; other pages leave it.
    const area = 'focus' in s ? (s.focus === 'work' || s.focus === 'personal' ? s.focus : null) : page === 'overview' ? null : this.area;
    const changed = page !== this.state.page || project !== this.state.project || area !== this.area;
    this.area = area;
    this.state = { page, project };
    this.focusAdd = !!s.focusAdd;
    if (changed) { this.query = ''; this.expanded.clear(); this.tab = 'projects'; /** @type {string | null} */ this.noteFor = null; /** @type {string | null} */ this.showAllNotes = null; }
    this.render(true, changed);
    await super.setState(state, result);
    if (changed && result) result.layout = true; // saved over a quit, as a pressed button is
    this.refreshTitle();
  }

  refreshTitle() {
    // The tab title and the header strip follow the list. shortcut: leaf.updateHeader and the view's
    // titleEl are Obsidian internals (not in obsidian.d.ts 1.14.4, read in its app code); no public call
    // redraws a tab title. A throwing one is logged, the tab still opens. Upgrade if Obsidian adds one.
    // Each guarded alone, so one failing still lets the other run (review p2-s8 #5).
    const leaf = /** @type {{ updateHeader?: () => void }} */ (this.leaf);
    try { if (leaf && typeof leaf.updateHeader === 'function') leaf.updateHeader(); } catch (e) { console.error('LifeWorld: the Projects tab title did not update', e); }
    const titleEl = /** @type {{ titleEl?: HTMLElement }} */ (/** @type {unknown} */ (this)).titleEl;
    try { if (titleEl && titleEl.setText) titleEl.setText(this.getDisplayText()); } catch (e) { console.error('LifeWorld: the Projects header title did not update', e); }
  }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass('a4pj-root');
    // Tasks and projects (Projects reads no calendar or weather note).
    /** @param {unknown} p */
    const relevant = (p) => typeof p === 'string' && (inTaskFolders(p) || p.startsWith(vaultFolders.projects + '/') || p.startsWith(vaultFolders.goals + '/')
      || (p.startsWith(WIP_FOLDER + '/') && p.endsWith('/progress-report.md')));
    this.registerEvent(this.app.metadataCache.on('changed', (f) => { if (f && relevant(f.path)) this.scheduleRender(); }));
    this.registerEvent(this.app.vault.on('delete', (f) => { if (f && relevant(f.path)) this.scheduleRender(); }));
    this.registerEvent(this.app.vault.on('rename', (f, old) => { if ((f && relevant(f.path)) || relevant(old)) { if (this.state.project === old) this.state.project = f.path; this.scheduleRender(); } }));
    this.registerEvent(this.app.vault.on('create', (f) => { if (f && relevant(f.path)) this.scheduleRender(); }));
    for (const ev of /** @type {const} */ (['create', 'modify', 'delete'])) this.registerEvent(this.app.vault.on(/** @type {'create'} */ (ev), (f) => { if (f && f.path === AI_USE_FILE) void this.loadAi(); }));
    void this.loadAi();
    this.registerInterval(window.setInterval(() => { if (this.plugin.engine.today() !== this.renderedToday) this.render(); }, 30000));
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => { const w = this.contentEl.clientWidth; const n = w > 0 && w <= NARROW_WIDTH; if (n !== this.narrow) this.render(); });
      this.ro.observe(this.contentEl);
    }
    this.render(true);
  }

  async onClose() {
    if (this.ro) this.ro.disconnect();
    if (this.timer) window.clearTimeout(this.timer);
    for (const t of this.justDone.values()) window.clearTimeout(t);
    closeAllPops();
    if (this.bodyComp) { this.bodyComp.unload(); this.bodyComp = null; }
  }

  // Read the nightly AI-use file; a missing or broken file hides the tab.
  async loadAi() {
    /** @type {AiFile | null} */
    let data = null;
    try {
      const a = this.app.vault.adapter;
      if (await a.exists(AI_USE_FILE)) {
        const raw = /** @type {unknown} */ (JSON.parse(await a.read(AI_USE_FILE)));
        const d = raw && typeof raw === 'object' ? /** @type {AiFile} */ (raw) : null;
        data = aiShares(d, '7d') ? d : null;
      }
    } catch { data = null; }
    if (!this.contentEl.isConnected || JSON.stringify(data) === JSON.stringify(this.ai)) return; // closed meanwhile, or unchanged
    this.ai = data;
    this.scheduleRender();
  }

  scheduleRender() { if (this.timer) window.clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.timer = null; this.render(); }, 250); }

  /** @param {Record<string, unknown>} state */
  go(state) { return this.leaf.setViewState({ type: VIEW_TYPE, active: true, state }); } // this tab, not the first Projects tab

  // Phone toolbar overlap (same check as the Planner).
  navbarOverlap() {
    const nav = /** @type {HTMLElement | null} */ (document.querySelector('.mobile-navbar'));
    if (!nav || !nav.offsetParent) return 0;
    const nb = nav.getBoundingClientRect(); const rb = this.contentEl.getBoundingClientRect();
    const over = Math.round(rb.bottom - nb.top);
    return nb.height > 0 && over > 0 && over < 240 ? over : 0;
  }
  popOpts() { return { narrow: this.narrow, host: this.contentEl, lift: this.navbarOverlap() }; }

  /** @param {boolean} [force] @param {boolean} [resetScroll] */
  render(force, resetScroll) {
    const active = /** @type {HTMLInputElement | null} */ (document.activeElement);
    const typing = active && this.contentEl.contains(active) && active.tagName === 'INPUT' && active.value;
    if (!force && (openPops.size || typing)) { this.pending = true; return; }
    this.pending = false;
    this.dragPath = null; // a redraw replaces the dragged card, whose dragend may never arrive
    const root = this.contentEl;
    const old = root.querySelector('.a4pj-scroll');
    const scroll = old && !resetScroll ? old.scrollTop : 0;
    const focusKey = active && root.contains(active) ? active.getAttribute('data-focus') : null;
    this.narrow = root.clientWidth > 0 && root.clientWidth <= NARROW_WIDTH;
    root.toggleClass('is-narrow', this.narrow);
    const eng = this.plugin.engine;
    this.cfg = eng.cfg();
    this.today = eng.today();
    this.renderedToday = this.today;
    this.tasks = this.plugin.settings && this.plugin.settings.source === 'checkbox' ? this.plugin.checkboxTasks() : eng.collectTasks(true);
    ({ projects: this.projects, areas: this.areas } = eng.collectNotes());
    this.notes = [...this.projects, ...this.areas]; // what a task's project link can name
    if (this.bodyComp) { this.bodyComp.unload(); this.bodyComp = null; }
    root.empty();
    const sc = el(root, 'div', 'a4pj-scroll');
    const page = el(sc, 'div', 'a4pj-page');
    const lift = this.navbarOverlap();
    if (lift) page.style.paddingBottom = `${40 + lift}px`;
    try {
      if (this.state.page === 'project') this.renderProject(page);
      else if (this.state.page === 'inbox') this.renderInbox(page);
      else this.renderOverview(page);
    } catch (e) {
      console.error('[LifeWorld] render failed', e);
      el(page, 'div', 'a4pj-empty', 'this page could not be drawn');
    }
    sc.scrollTop = scroll;
    if (focusKey) { const f = /** @type {HTMLInputElement | null} */ (root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)); if (f) { f.focus({ preventScroll: true }); if (f.tagName === 'INPUT') { const v = f.value; f.value = ''; f.value = v; } } }
    if (this.focusAdd) { this.focusAdd = false; const i = /** @type {HTMLElement | null} */ (root.querySelector('.a4pj-qa input')); if (i) i.focus(); }
  }

  /** @typedef {{ label: string, cls?: string, icon?: string, aria?: string, run: (b: HTMLElement) => unknown }} HeadAction */
  /** @param {HTMLElement} page @param {[string, (() => void) | null][]} crumbs @param {string} title @param {(HeadAction | null | false)[]} [actions] */
  head(page, crumbs, title, actions) {
    const head = el(page, 'div', 'a4pj-head');
    const l = el(head, 'div', 'a4pj-head-l');
    const cr = el(l, 'div', 'a4pj-crumb');
    crumbs.forEach(([label, go], i) => {
      if (i) cr.appendText(' / ');
      if (go) { const b = el(cr, 'button', null, label); b.addEventListener('click', go); } else cr.appendText(label);
    });
    el(l, 'h1', 'a4pj-title', title);
    const act = el(head, 'div', 'a4pj-actions');
    for (const a of actions || []) if (a) { const b = el(act, 'button', 'a4pj-btn' + (a.cls ? ' ' + a.cls : ''), a.label); if (a.icon) { const i = createSpan({ cls: 'a4pj-ic' }); setIcon(i, a.icon); b.prepend(i); } if (a.aria) b.setAttr('aria-label', a.aria); b.addEventListener('click', () => a.run(b)); }
    return head;
  }

  /* ---- overview ---------------------------------------------------------- */

  /** @param {HTMLElement} page */
  renderOverview(page) {
    const cfg = this.cfg; const today = this.today;
    const inbox = this.tasks.filter((t) => isInboxTask(t, cfg));
    const overdueAll = this.tasks.filter((t) => isOverdueTask(t, today, cfg));
    const sp = this.area; // every page filters by the Work / Personal button
    const ui = this.plugin.settings.ui;
    const tasksKind = ui.kind === 'tasks'; // Tasks is always a board (spec 14)
    const areasKind = ui.kind === 'areas'; // its own page of area cards, never a board (Areas mockup, option 1)
    if (tasksKind && this.tab !== 'activity') this.tab = 'projects'; // Ideas and Cold Storage are for projects only
    if (this.tab === 'ai' && !this.ai) this.tab = 'projects'; // the AI-use file went away: before the title is drawn
    const board = !areasKind && (tasksKind || ui.view === 'board');
    const byGoal = board && !tasksKind && this.tab === 'projects' && ui.group === 'goal';
    // Read settings at click time: a Sync reload swaps the settings object under this page.
    /** @param {'kind' | 'view' | 'group'} key @param {string} k */
    const pick = async (key, k) => { const u = /** @type {Record<string, unknown>} */ (this.plugin.settings.ui); if (u[key] === k) return; u[key] = k; this.query = ''; this.render(true, true); await this.plugin.save(); };
    // Mockup: the board's Ideas, Cold Storage and Activity tabs show no List / Board, Inbox or overdue button; Ideas has + Add idea.
    const side = board && this.tab !== 'projects';
    this.head(page, areasKind ? [['/ Projects', () => pick('kind', 'projects')], ['Areas', null]] : sp ? [['/ Projects', () => this.go({ page: 'overview' })], [SPHERE_LABEL[sp], null]] : [['/ Projects', null]], areasKind ? 'Areas' : byGoal ? 'Projects by goal' : board ? (tasksKind ? TASK_BOARD_TITLE : BOARD_TITLE)[this.tab] : this.area ? `${SPHERE_LABEL[this.area]} projects` : 'Projects', side ? [
      this.tab === 'ideas' ? { label: '+ Add idea', cls: 'is-primary', run: () => this.plugin.addIdea(this.area) } : null,
    ] : [
      overdueAll.length ? { label: `Move ${overdueAll.length} overdue to today`, cls: 'is-warn', icon: 'calendar-check', run: () => this.plugin.moveOverdueToToday(null) } : null,
      { label: `Inbox · ${inbox.length}`, icon: 'inbox', run: () => this.go({ page: 'inbox' }) },
      // + Add task: the plugin's own New task box (Inbox page, as the "Add a task" command); new tasks start in Open.
      tasksKind ? { label: '+ Add task', cls: 'is-primary', run: () => this.go({ page: 'inbox', focusAdd: true }) }
        : board ? { label: '+ Add project', cls: 'is-primary', run: () => this.plugin.addProject() }
          : { label: '+ Add area', cls: 'is-primary', run: () => this.plugin.addArea(this.area) },
    ]);
    // Areas / Projects / Tasks (Areas first, owner request 2026-10-19), then List / Board (Projects only: Tasks is a board).
    const act = /** @type {HTMLElement} */ (page.querySelector('.a4pj-actions'));
    /** @type {['kind' | 'view' | 'group', string, [string, string][]][]} */
    const switches = [['kind', 'Show', [['areas', 'Areas'], ['projects', 'Projects'], ['tasks', 'Tasks']]]];
    if (ui.kind === 'projects' && !side) switches.push(['view', 'View', [['list', 'List'], ['board', 'Board']]]);
    if (board && !tasksKind && !side) switches.push(['group', 'Group projects by', [['status', 'By status'], ['goal', 'By goal']]]);
    for (const [key, name, opts] of switches.reverse()) {
      const seg = createDiv({ cls: 'a4pj-seg a4pj-switch', attr: { role: 'group', 'aria-label': name } });
      for (const [k, l] of opts) {
        const b = el(seg, 'button', ui[key] === k ? 'is-on' : '', l);
        b.setAttr('aria-pressed', String(ui[key] === k));
        b.addEventListener('click', () => pick(key, k));
      }
      act.prepend(seg);
    }
    if (tasksKind) { this.renderTaskBoard(page); return; }
    if (areasKind) {
      // The same Work / Personal buttons as the boards, not how the tab was opened (bug, 2026-10-28).
      this.areaButtons(page);
      const host = el(page, 'div', 'a4pj-lists');
      if (!this.areaSection(host, areaList(this.areas, '', this.area))) el(host, 'div', 'a4pj-empty', this.area ? `no ${SPHERE_LABEL[this.area].toLowerCase()} areas yet` : 'no areas yet');
      return;
    }
    if (board) { this.renderBoard(page); return; }
    this.areaButtons(page);
    const tools = el(page, 'div', 'a4pj-tools');
    const seg = el(tools, 'div', 'a4pj-seg');
    for (const [k, l] of [['all', 'All'], ['active', 'Active'], ['paused', 'Paused'], ['waiting', 'Waiting'], ['blocked', 'Blocked'], ['backlog', 'Backlog']]) {
      const b = el(seg, 'button', this.filter === k ? 'is-on' : '', l);
      b.addEventListener('click', () => { this.filter = k; this.render(true); });
    }
    const s = el(tools, 'label', 'a4pj-search');
    setIcon(el(s, 'span', 'a4pj-ic'), 'search');
    const inp = el(s, 'input'); inp.type = 'text'; inp.placeholder = 'Find a project or task'; inp.value = this.query;
    inp.setAttr('aria-label', 'Find a project or task'); inp.dataset.focus = 'search';
    const lists = el(page, 'div', 'a4pj-lists');
    inp.addEventListener('input', () => { this.query = inp.value; this.renderLists(lists); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inp.value) { e.preventDefault(); inp.value = ''; this.query = ''; this.renderLists(lists); } });
    this.renderLists(lists);
  }

  /** @param {HTMLElement} host */
  renderLists(host) {
    host.empty();
    const cfg = this.cfg; const today = this.today;
    const sp = this.area;
    const groups = overviewGroups(this.projects, this.filter, this.query, sp);
    // Areas on top (mockup choice 1 A): they have no status, so only under All.
    const areas = this.filter === 'all' ? areaList(this.areas, this.query, sp) : [];
    this.areaSection(host, areas);
    for (const g of groups) {
      const sec = el(host, 'div', 'a4pj-sphere'); sec.dataset.sphere = g.sphere;
      const sh = el(sec, 'div', 'a4pj-sphere-head'); el(sh, 'h3', null, g.label); el(sh, 'span', 'a4pj-count', String(g.projects.length));
      const grid = el(sec, 'div', 'a4pj-plist');
      for (const p of g.projects) this.projectCard(grid, p, projectStats(p, this.tasks, today, cfg));
    }
    const found = searchTasks(sphereTasks(this.tasks, this.notes, sp).filter((t) => !t.archived || !isOpenTask(t, cfg)), this.query, cfg, 30);
    if (found.length) {
      const sec = el(host, 'div', 'a4pj-found');
      const sh = el(sec, 'div', 'a4pj-lbar'); el(sh, 'span', 'a4pj-kicker', 'Tasks'); el(sh, 'span', 'a4pj-count', String(found.length));
      for (const t of found) this.taskRow(sec, t, { showProject: true });
    }
    if (!groups.length && !found.length && !areas.length) el(host, 'div', 'a4pj-empty', this.query ? 'nothing matches' : 'no projects here');
    const closed = closedProjects(this.projects, this.query, sp);
    if (!closed.length || this.filter !== 'all') return;
    const ui = this.plugin.settings.ui;
    const sec = el(host, 'div', 'a4pj-closed');
    const h = el(sec, 'button', 'a4pj-sec-head' + (ui.closedOpen ? '' : ' is-folded'));
    h.setAttr('aria-expanded', String(!!ui.closedOpen));
    setIcon(el(h, 'span', 'a4pj-chev a4pj-ic'), 'chevron-down'); el(h, 'span', 'a4pj-kicker', 'Closed'); el(h, 'span', 'a4pj-count', String(closed.length));
    h.addEventListener('click', async () => { ui.closedOpen = !ui.closedOpen; this.renderLists(host); await this.plugin.save(); });
    if (!ui.closedOpen) return;
    for (const p of closed) this.closedRow(sec, p);
  }

  // The Areas heading and cards: top of Projects > List, and the whole Areas page.
  /** @param {HTMLElement} host @param {AreaNote[]} areas */
  areaSection(host, areas) {
    if (!areas.length) return false;
    const sec = el(host, 'div', 'a4pj-sphere'); sec.dataset.sphere = 'areas';
    const sh = el(sec, 'div', 'a4pj-sphere-head'); el(sh, 'h3', null, 'Areas'); el(sh, 'span', 'a4pj-count', String(areas.length));
    const grid = el(sec, 'div', 'a4pj-plist');
    for (const a of areas) this.areaCard(grid, a, areaStats(a, this.projects, this.tasks, this.today, this.cfg));
    return true;
  }

  /** @param {HTMLElement} grid @param {ProjNote} p @param {ReturnType<typeof projectStats>} st @param {{ inArea?: boolean }} [o] */
  projectCard(grid, p, st, o = {}) {
    const c = el(grid, 'div', 'a4pj-pcard' + (p.status === 'active' ? '' : ' is-dim'));
    c.tabIndex = 0; c.setAttr('role', 'button'); c.setAttr('aria-label', `Open ${p.name}`); c.dataset.focus = `card:${p.path}`;
    ring(c, st.done, st.total);
    const m = el(c, 'div', 'a4pj-pmain');
    const top = el(m, 'div', 'a4pj-ptop');
    el(top, 'span', 'a4pj-pname', p.name);
    el(top, 'span', `a4pj-chip a4pj-st-${p.status || 'none'}`, p.status || 'no status');
    const meta = el(m, 'div', 'a4pj-pmeta');
    el(meta, 'span', null, `${st.open} open`);
    if (st.overdue) el(meta, 'span', 'is-warn', `${st.overdue} overdue`);
    if (st.later) el(meta, 'span', null, `${st.later} later`);
    if (p.areaName && !o.inArea) el(meta, 'span', null, p.areaName);
    if (p.client) el(meta, 'span', null, wikilinkLabel(p.client));
    const nx = el(m, 'div', 'a4pj-pnext' + (st.next ? '' : ' is-none'));
    el(nx, 'b', null, 'Next');
    el(nx, 'span', null, st.next ? st.next.title : (p.status === 'active' ? 'nothing to do yet: add a next step' : 'nothing open'));
    const go = () => this.go({ page: 'project', project: p.path });
    c.addEventListener('click', go);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  // Same shape as a project card, a stack icon where the ring would be (mockup choice 1 A).
  /** @param {HTMLElement} grid @param {AreaNote} a @param {ReturnType<typeof areaStats>} st */
  areaCard(grid, a, st) {
    const c = el(grid, 'div', 'a4pj-pcard is-area');
    c.tabIndex = 0; c.setAttr('role', 'button'); c.setAttr('aria-label', `Open the area ${a.name}`); c.dataset.focus = `card:${a.path}`;
    setIcon(el(c, 'div', 'a4pj-aicon'), 'layers');
    const m = el(c, 'div', 'a4pj-pmain');
    const top = el(m, 'div', 'a4pj-ptop');
    el(top, 'span', 'a4pj-pname', a.name);
    el(top, 'span', 'a4pj-chip', 'area');
    const meta = el(m, 'div', 'a4pj-pmeta');
    const n = st.openProjects.length;
    el(meta, 'span', null, `${n} ${n === 1 ? 'project' : 'projects'}`);
    el(meta, 'span', null, `${st.open} loose ${st.open === 1 ? 'task' : 'tasks'}`);
    if (st.overdue) el(meta, 'span', 'is-warn', `${st.overdue} overdue`);
    if (a.client) el(meta, 'span', null, wikilinkLabel(a.client));
    const nx = el(m, 'div', 'a4pj-pnext' + (st.next ? '' : ' is-none'));
    el(nx, 'b', null, 'Next');
    el(nx, 'span', null, st.next ? st.next.title : 'nothing open');
    const go = () => this.go({ page: 'project', project: a.path });
    c.addEventListener('click', go);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  /* ---- projects board (spec 5, 6, 13; mockup approved 2026-10-13) ---------- */

  // Tab counts are full totals, whatever area is chosen.
  /** @param {HTMLElement} page @param {[string, string, number?][]} list */
  boardTabs(page, list) {
    const tabs = el(page, 'div', 'a4pj-tabs'); tabs.setAttr('role', 'tablist');
    for (const [k, l, n] of list) {
      const b = el(tabs, 'button', this.tab === k ? 'is-on' : '', l);
      b.setAttr('role', 'tab'); b.setAttr('aria-selected', String(this.tab === k));
      if (n != null) el(b, 'span', 'a4pj-badge', String(n));
      b.addEventListener('click', () => { if (this.tab === k) return; this.tab = k; this.query = ''; this.render(true, true); });
    }
  }

  /** @param {HTMLElement} page */
  renderBoard(page) {
    this.boardTabs(page, [['projects', 'Projects', this.projects.filter((p) => onBoard(p)).length], ['ideas', 'Ideas', this.projects.filter((p) => p.status === 'idea').length],
      ['cold', 'Cold Storage', this.projects.filter((p) => p.status === 'cold-storage').length], ...(this.ai ? [['ai', 'AI use']] : []), ['activity', 'Activity']]);
    if (this.tab === 'activity') { this.renderActivity(page); return; }
    if (this.tab === 'ai') { if (this.ai) { this.renderAiUse(page); return; } this.tab = 'projects'; }
    if (this.tab === 'cold') { this.renderCold(page); return; }
    this.areaButtons(page);
    if (this.tab === 'ideas') { this.renderIdeas(page); return; }
    this.boardFrame(page, 'Find a project', 'Search title, reason, next step', (tiles, board, refill) => this.fillBoard(tiles, board, refill));
  }

  // Tasks board (spec 14, 15): Tasks and Activity tabs, the same area buttons,
  // tiles, search, columns, Move and drag as the projects board.
  /** @param {HTMLElement} page */
  renderTaskBoard(page) {
    this.boardTabs(page, [['projects', 'Tasks', taskBoardRows(this.tasks, this.notes, this.cfg).length], ['activity', 'Activity']]);
    if (this.tab === 'activity') { this.renderActivity(page); return; }
    this.areaButtons(page);
    this.boardFrame(page, 'Find a task', 'Search task or project name', (tiles, board) => this.fillTaskBoard(tiles, board));
  }

  /** @param {HTMLElement} page @param {string} label @param {string} placeholder @param {(tiles: HTMLElement, board: HTMLElement, refill: () => void) => void} fillWith */
  boardFrame(page, label, placeholder, fillWith) {
    const tiles = el(page, 'div', 'a4pj-tiles');
    const find = el(page, 'label', 'a4pj-bfind');
    el(find, 'span', null, label);
    const inp = el(find, 'input'); inp.type = 'search'; inp.placeholder = placeholder; inp.value = this.query; inp.dataset.focus = 'board-search';
    const board = el(page, 'div', 'a4pj-board');
    // Typing redraws the tiles and columns only, so the box keeps focus.
    const fill = () => fillWith(tiles, board, fill);
    inp.addEventListener('input', () => { this.query = inp.value; fill(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape' && inp.value) { e.preventDefault(); inp.value = ''; this.query = ''; fill(); } });
    // render() waits while the search box has text in it; leaving the box catches up.
    inp.addEventListener('blur', () => { if (this.pending) this.scheduleRender(); });
    fill();
  }

  /** @param {HTMLElement} tiles @param {HTMLElement} board @param {() => void} refill */
  fillBoard(tiles, board, refill) {
    tiles.empty(); board.empty();
    const cfg = this.cfg; const today = this.today;
    const shown = this.projects.filter((p) => onBoard(p))
      .map((p) => ({ p, st: projectStats(p, this.tasks, today, cfg) }))
      .filter(({ p, st }) => onBoard(p, this.area, this.query, [this.descOf(p, null, refill), st.next && st.next.title]))
      .sort((a, b) => /** @type {number} */ (b.p.mtime) - /** @type {number} */ (a.p.mtime) || a.p.name.localeCompare(b.p.name));
    const byGoal = this.plugin.settings.ui.group === 'goal';
    board.className = byGoal ? 'a4pj-board is-goals' : 'a4pj-board'; tiles.className = 'a4pj-tiles';
    if (byGoal) { this.fillGoals(board, shown); return; }
    const ok = this.okShown();
    if (ok) {
      board.className = 'a4pj-board has-ok'; tiles.className = 'a4pj-tiles has-ok';
      const list = this.boardColumn(tiles, board, 'ok', 'Needs my OK', 'Team work waiting for you', ok.length, 'nothing waiting for you', null);
      for (const x of ok) this.okCard(list, x);
    }
    for (const k of BOARD_COLUMNS) {
      const items = shown.filter((x) => x.p.status === k);
      const list = this.boardColumn(tiles, board, k, COLUMN_LABEL[k], COLUMN_SUB[k], items.length, 'Drop a project here', (path) => this.dropOn(path, k));
      for (const { p, st } of items) this.boardCard(list, p, st);
    }
  }

  // "By goal" (mockup 2026-10-15): a section per goal with its projects (status shown
  // on each card), then the goals no project on the board serves, folded. No tiles.
  /** @param {HTMLElement} board @param {BoardItem[]} shown */
  fillGoals(board, shown) {
    const groups = goalGroups(shown, (p) => this.goalOf(p));
    for (const { goal, items } of groups) {
      const sec = el(board, 'div', 'a4pj-goal');
      const gh = el(sec, 'div', 'a4pj-goalhead');
      const h = el(gh, 'h3', 'a4pj-goalh'); // a heading per goal, for screen-reader jumps
      const gp = goal.path;
      if (gp) { const b = el(h, 'button', 'a4pj-goalname', goal.name); b.addEventListener('click', () => this.plugin.openFile(gp)); }
      else el(h, 'span', 'a4pj-goalname', goal.name);
      if (GOAL_STATUS_LABEL[goal.status]) el(gh, 'span', `a4pj-pill is-goal-${goal.status}`, GOAL_STATUS_LABEL[goal.status]);
      el(gh, 'span', 'a4pj-goalcount', `${items.length} project${items.length === 1 ? '' : 's'}`);
      const row = el(sec, 'div', 'a4pj-goalrow');
      for (const { p, st } of items) this.boardCard(row, p, st, true);
    }
    if (!groups.length) el(board, 'div', 'a4pj-empty', this.query ? 'nothing matches' : 'no projects here');
    if (this.query || this.area) return; // the rest list is about every goal, not a filtered view
    const used = new Set(groups.map((g) => g.goal.key));
    const rest = this.plugin.goalFiles().filter((f) => !used.has(f.path));
    if (!rest.length) return;
    const d = el(board, 'details', 'a4pj-goalrest');
    el(d, 'summary', null, `Goals with no open project (${rest.length})`);
    const ul = el(d, 'ul');
    for (const f of rest) { const b = el(el(ul, 'li'), 'button', null, f.basename); b.addEventListener('click', () => this.plugin.openFile(f.path)); }
  }

  // The column's work, filtered like the board (area through the work's
  // project; work with no project shows in every area, as its area is unknown; search
  // reads the title, the waiting line and the project). null when the vault has no work folders.
  okShown() {
    const all = this.plugin.okWork();
    if (!all) return null;
    const q = String(this.query || '').trim().toLowerCase();
    const byKey = new Map(this.projects.map((p) => [p.key, p]));
    return all.filter((x) => (!this.area || !x.project || !byKey.has(x.project) || /** @type {ProjNote} */ (byKey.get(x.project)).sphere === this.area)
      && (!q || [x.title, x.waiting, x.project].some((v) => String(v || '').toLowerCase().includes(q))));
  }

  // A piece of team work, not a project (dashed); opens its progress report.
  /** @param {HTMLElement} host @param {OkItem} x */
  okCard(host, x) {
    const c = el(host, 'div', 'a4pj-bcard is-work');
    c.tabIndex = 0; c.setAttr('role', 'button'); c.setAttr('aria-label', `Open the progress report for ${x.title}`); c.dataset.focus = `okcard:${x.path}`;
    const top = el(c, 'div', 'a4pj-btop');
    el(el(top, 'div', 'a4pj-pills'), 'span', 'a4pj-pill is-proj', x.project || 'no project');
    el(top, 'span', 'a4pj-bwhen', x.updated || '');
    el(c, 'div', 'a4pj-btitle', x.title);
    el(c, 'div', 'a4pj-bwait', x.waiting);
    const open = () => this.plugin.openFile(x.path);
    el(el(c, 'div', 'a4pj-bacts'), 'button', null, 'Open progress page').addEventListener('click', open);
    c.addEventListener('click', (e) => { if (!/** @type {HTMLElement} */ (e.target).closest('button')) open(); });
    c.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); open(); } });
  }

  // A project's goal: the note its `goal` link resolves to, with that note's status.
  /** @param {ProjNote} p @returns {GoalRef | null} */
  goalOf(p) {
    if (!p.goal) return null;
    const link = (wikilinkTarget(p.goal) || '').split('#')[0].trim();
    if (!link) return null; // "[[#Heading]]" names no note: No goal
    const f = this.app.metadataCache.getFirstLinkpathDest(link, p.path);
    const fm = f ? this.plugin.engine.fm(f) : null;
    // A missing note, or a note that is not a goal: its name only, no status, no button.
    if (!fm || fm.type !== 'goal') return { key: `link:${f ? f.path : link}`, name: f ? f.basename : (wikilinkLabel(p.goal) || link), status: '' };
    return { key: /** @type {TFile} */ (f).path, path: /** @type {TFile} */ (f).path, name: /** @type {TFile} */ (f).basename, status: statusOf(fm) };
  }

  // One column with its tile; returns the card list. `n` is the full count.
  /** @param {HTMLElement} tiles @param {HTMLElement} board @param {string} k @param {string} label @param {string} sub @param {number} n @param {string} dropText @param {((path: string) => void) | null} onDrop */
  boardColumn(tiles, board, k, label, sub, n, dropText, onDrop) {
    const t = el(tiles, 'button', 'a4pj-tile'); t.dataset.col = k;
    el(t, 'b', null, String(n)); el(t, 'span', null, label);
    const col = el(board, 'div', 'a4pj-col'); col.dataset.col = k;
    t.addEventListener('click', () => { col.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' }); col.removeClass('is-flash'); void col.offsetWidth; col.addClass('is-flash'); });
    const hd = el(col, 'div', 'a4pj-colhead'); el(hd, 'h3', null, label); el(hd, 'span', 'a4pj-badge', String(n));
    el(col, 'div', 'a4pj-colsub', sub);
    const list = el(col, 'div', 'a4pj-cards');
    if (!n) el(list, 'div', this.query || !onDrop ? 'a4pj-empty' : 'a4pj-dropzone', this.query ? 'nothing matches' : dropText);
    if (!onDrop) return list; // a column nothing can be dropped on
    col.addEventListener('dragover', (e) => { if (!this.dragPath) return; e.preventDefault(); col.addClass('is-drop'); });
    col.addEventListener('dragleave', (e) => { if (!col.contains(/** @type {Node | null} */ (e.relatedTarget))) col.removeClass('is-drop'); });
    col.addEventListener('drop', (e) => { col.removeClass('is-drop'); if (!this.dragPath) return; e.preventDefault(); onDrop(this.dragPath); });
    return list;
  }

  /** @param {HTMLElement} tiles @param {HTMLElement} board */
  fillTaskBoard(tiles, board) {
    tiles.empty(); board.empty();
    const cfg = this.cfg; const today = this.today;
    const rows = taskBoardRows(this.tasks, this.notes, cfg, this.area, this.query);
    for (const k of taskColumns(cfg)) {
      const all = rows.filter((x) => x.col === k);
      const cards = taskColumnCards(all, k, today, cfg);
      const list = this.boardColumn(tiles, board, k, TASK_COLUMN_LABEL[k], TASK_COLUMN_SUB[k], all.length, 'Drop a task here', (path) => this.dropTask(path, k));
      for (const x of cards) this.taskCard(list, x);
      if (all.length > cards.length) el(list, 'div', 'a4pj-by', `The latest ${cards.length} of ${all.length}`);
    }
  }

  // Same rules as dropOn: same column makes no call; the board redraws from the notes.
  /** @param {string} path @param {string} column */
  dropTask(path, column) {
    this.dragPath = null;
    const t = this.tasks.find((x) => x.path === path);
    if (!t || t.archived || taskColumn(t.status) === column) return;
    this.plugin.moveTask(t, column);
  }

  // Desktop drag; phones use the Move menu (spec 18).
  /** @param {HTMLElement} c @param {string} path @param {string} name */
  draggable(c, path, name) {
    if (Platform.isMobile) return;
    c.draggable = true;
    c.addEventListener('dragstart', (e) => {
      this.dragPath = path;
      const a = /** @type {HTMLElement | null} */ (document.activeElement); if (a && a.tagName === 'INPUT' && this.contentEl.contains(a)) a.blur(); // or the drop's redraw waits on the search box
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); }
      c.addClass('is-dragging');
    });
    c.addEventListener('dragend', () => { c.removeClass('is-dragging'); this.dragPath = null; });
  }

  // Task card (spec 15): name, project with its area tag, due date (red when
  // overdue; a repeating task shows how it repeats), High or Low priority. An archived task (finished and filed away)
  // has no Move: no existing action takes it out of the archive.
  /** @param {HTMLElement} host @param {BoardRow} row */
  taskCard(host, { t, p, col }) {
    const today = this.today;
    const c = el(host, 'div', 'a4pj-bcard');
    c.tabIndex = 0; c.setAttr('aria-label', `Open ${t.title}`); c.dataset.focus = `tcard:${t.path}`;
    if (!t.archived) this.draggable(c, t.path, t.title);
    const top = el(c, 'div', 'a4pj-btop');
    const pills = el(top, 'div', 'a4pj-pills');
    if (p && (p.sphere === 'work' || p.sphere === 'personal')) el(pills, 'span', `a4pj-pill is-${p.sphere}`, SPHERE_LABEL[p.sphere]);
    el(pills, 'span', 'a4pj-pill is-proj', p ? p.name : t.projectKey ? (t.project || t.projectKey) : 'No project');
    if (p && p.areaName) el(pills, 'span', 'a4pj-pill is-proj', p.areaName);
    if (t.archived) el(pills, 'span', 'a4pj-pill is-proj', 'Archived');
    // The List's rule: a repeating task is never overdue and shows how it repeats, not its old due date.
    const late = !t.recurrenceRaw && !!t.due && t.due < today && ['open', 'in-progress', 'blocked'].includes(/** @type {string} */ (col));
    // Own line under the chips: beside them it wrapped and clipped in narrow columns.
    el(c, 'div', 'a4pj-bwhen' + (late ? ' is-late' : ''), t.recurrenceRaw ? repeatWords(t.recurrenceRaw) : t.due ? `${late ? 'Overdue' : 'Due'} ${shortDay(t.due, today)}` : 'No due date');
    el(c, 'div', 'a4pj-btitle', plainLine(t.title));
    // Normal is the default, so only High and Low get a tag (mockup).
    if (t.priority === 'high' || t.priority === 'low') el(el(c, 'div', 'a4pj-by'), 'span', `a4pj-pill is-${t.priority}`, t.priority === 'high' ? 'High priority' : 'Low priority');
    const acts = el(c, 'div', 'a4pj-bacts');
    if (!t.archived) { const mv = el(acts, 'button', null, 'Move'); mv.addEventListener('click', () => this.taskMoveMenu(mv, t, /** @type {string} */ (col))); }
    const open = () => this.plugin.openFile(t.path); // as the List opens a task
    el(acts, 'button', null, 'Edit').addEventListener('click', open);
    c.addEventListener('click', (e) => { if (!/** @type {HTMLElement} */ (e.target).closest('button')) open(); });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === c) open(); });
  }

  /** @param {HTMLElement} anchor @param {ProjTask} t @param {string} col */
  taskMoveMenu(anchor, t, col) {
    const m = new Menu();
    for (const k of taskColumns(this.cfg)) m.addItem((i) => i.setTitle(TASK_COLUMN_LABEL[k] + (k === col ? ' (here now)' : '')).setDisabled(k === col).onClick(() => this.plugin.moveTask(t, k)));
    const r = anchor.getBoundingClientRect();
    m.showAtPosition({ x: r.left, y: r.bottom });
  }

  /** @param {HTMLElement} page */
  areaButtons(page) {
    const areas = el(page, 'div', 'a4pj-areas'); areas.setAttr('role', 'group'); areas.setAttr('aria-label', 'Work or personal');
    for (const k of ['work', 'personal']) {
      const b = el(areas, 'button', this.area === k ? 'is-on' : '', SPHERE_LABEL[k]);
      b.setAttr('aria-pressed', String(this.area === k));
      b.addEventListener('click', () => { this.area = this.area === k ? null : k; this.render(true); this.refreshTitle(); this.app.workspace.requestSaveLayout(); });
    }
  }

  // Ideas and Cold Storage (spec 8, 11, 12): a heading, one line, cards two across.
  // No search on either; Cold Storage has no area buttons (mockup).
  /** @param {HTMLElement} page @param {string} title @param {string} note @param {number} [count] */
  shelf(page, title, note, count) {
    const hd = el(page, 'div', 'a4pj-sechead'); el(hd, 'h2', null, title);
    if (count != null) el(hd, 'span', 'a4pj-badge', String(count));
    el(page, 'p', 'a4pj-secnote', note);
    return el(page, 'div', 'a4pj-shelf');
  }
  /** @param {HTMLElement} grid @param {ProjNote} p @param {string[]} [pills] */
  shelfCard(grid, p, pills) {
    const c = el(grid, 'div', 'a4pj-bcard');
    c.tabIndex = 0; c.setAttr('aria-label', `Open ${p.name}`); c.dataset.focus = `scard:${p.path}`;
    const top = el(c, 'div', 'a4pj-btop');
    const pl = el(top, 'div', 'a4pj-pills');
    if (p.sphere === 'work' || p.sphere === 'personal') el(pl, 'span', `a4pj-pill is-${p.sphere}`, SPHERE_LABEL[p.sphere]);
    for (const t of pills || []) el(pl, 'span', 'a4pj-pill is-from', t);
    el(c, 'div', 'a4pj-btitle', p.name);
    this.descOf(p, el(c, 'div', 'a4pj-bdesc'));
    const open = () => this.go({ page: 'project', project: p.path }); // as on the board
    c.addEventListener('click', (e) => { if (!/** @type {HTMLElement} */ (e.target).closest('button')) open(); });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === c) open(); });
    return { c, top, sec: (/** @type {string} */ label, /** @type {unknown} */ text, /** @type {boolean} */ go = false) => { const s = el(c, 'div', 'a4pj-bsec'); el(s, 'span', 'a4pj-lab' + (go ? ' is-go' : ''), label); el(s, 'span', 'a4pj-btext', plainLine(text)); } };
  }
  /** @param {HTMLElement} page */
  renderIdeas(page) {
    const grid = this.shelf(page, 'Idea inbox', 'Keep rough thoughts here. Promote one only when it deserves a place on the project board.');
    const list = this.projects.filter((p) => p.status === 'idea' && (!this.area || p.sphere === this.area))
      .sort((a, b) => /** @type {number} */ (b.mtime) - /** @type {number} */ (a.mtime) || a.name.localeCompare(b.name));
    if (!list.length) el(grid, 'div', 'a4pj-empty', 'no ideas here yet');
    for (const p of list) {
      const { c, sec } = this.shelfCard(grid, p);
      if (p.why) sec('Why it is here', p.why);
      const btns = el(c, 'div', 'a4pj-sbtns');
      const ed = el(btns, 'button', 'a4pj-btn', 'Edit idea');
      ed.addEventListener('click', async () => { const v = await this.plugin.ask(`Why is "${p.name}" worth keeping?`, p.why || ''); if (v != null) await this.plugin.setProjectWhy(p.path, v); });
      el(btns, 'button', 'a4pj-btn is-outline', 'Promote to project').addEventListener('click', () => this.plugin.promoteIdea(p.path));
    }
  }
  /** @param {HTMLElement} page */
  renderCold(page) {
    const list = this.projects.filter((p) => p.status === 'cold-storage').sort((a, b) => /** @type {number} */ (b.mtime) - /** @type {number} */ (a.mtime) || a.name.localeCompare(b.name));
    const grid = this.shelf(page, 'Cold Storage', 'Projects you are not continuing right now, kept here until you want them back.', list.length);
    if (!list.length) el(grid, 'div', 'a4pj-empty', 'nothing in Cold Storage');
    for (const p of list) {
      const to = restoreTarget({ stored_from: p.storedFrom });
      const st = projectStats(p, this.tasks, this.today, this.cfg);
      const { c, top, sec } = this.shelfCard(grid, p, to.fellBack ? [] : [`Previously in ${COLUMN_LABEL[to.status]}`]);
      el(top, 'span', 'a4pj-bwhen', p.mtime ? `Stored ${stampText(p.mtime)}` : '');
      sec('Why it was stored', p.why || 'No reason saved.');
      sec('Saved next step', st.next ? st.next.title : 'None saved.', true);
      el(c, 'div', 'a4pj-bsec a4pj-by', to.fellBack ? 'No earlier column was saved: Restore returns this project to Backlog.' : `Restore returns this project to ${COLUMN_LABEL[to.status]}.`);
      const btns = el(c, 'div', 'a4pj-sbtns');
      el(btns, 'button', 'a4pj-btn is-del', 'Delete permanently').addEventListener('click', () => this.plugin.deleteProjectPermanently(p.path));
      el(btns, 'button', 'a4pj-btn is-fill', 'Restore').addEventListener('click', () => this.plugin.restoreProject(p.path));
    }
  }

  // Same column: no call at all. Otherwise moveProject; a refusal or failed write
  // shows its notice and the card stays put (the board only redraws from the notes).
  /** @param {string} path @param {string} column */
  dropOn(path, column) {
    this.dragPath = null;
    const p = this.projects.find((x) => x.path === path);
    if (!p || p.status === column) return;
    this.plugin.moveProject(path, column);
  }

  // The card's description: read once per note change, filled in when it arrives.
  // Read for hidden cards too (search reads it); until then the old line stands in,
  // and a search re-runs when the new one lands. Draws that ask while a read is
  // pending join it (one read; every waiting card filled, every waiting search re-run).
  /** @param {ProjNote} p @param {HTMLElement | null} target @param {() => void} [refill] */
  descOf(p, target, refill) {
    let d = this.descs.get(p.path);
    if (d && d.mtime === p.mtime) { if (target) target.setText(d.line); return d.line; }
    if (!d) this.descs.set(p.path, d = { mtime: null, line: '' });
    if (target) target.setText(d.line);
    if (d.reading !== p.mtime) {
      const f = this.plugin.engine.file(p.path);
      if (!f) return d.line;
      const mt = p.mtime, old = d.line;
      d.reading = mt; d.targets = new Set(); d.refills = new Set();
      this.app.vault.cachedRead(f).then((text) => {
        if (d.reading !== mt) return; // a newer change is being read
        const line = firstBodyLine(text), targets = /** @type {Set<HTMLElement>} */ (d.targets), again = /** @type {Set<() => void>} */ (d.refills);
        Object.assign(d, { mtime: mt, line, reading: null, targets: null, refills: null });
        for (const t of targets) t.setText(line);
        if (this.query && line !== old) for (const f of again) f();
      }).catch(() => { if (d.reading === mt) Object.assign(d, { reading: null, targets: null, refills: null }); });
    }
    if (target && d.targets) d.targets.add(target);
    if (refill && d.refills) d.refills.add(refill);
    return d.line;
  }

  /** @param {HTMLElement} host @param {ProjNote} p @param {ReturnType<typeof projectStats>} st @param {boolean} [showStatus] */
  boardCard(host, p, st, showStatus) {
    const c = el(host, 'div', 'a4pj-bcard');
    c.tabIndex = 0; c.setAttr('role', 'button'); c.setAttr('aria-label', `Open ${p.name}`); c.dataset.focus = `bcard:${p.path}`;
    if (!showStatus) this.draggable(c, p.path, p.name); // By goal has no columns to drop on
    const top = el(c, 'div', 'a4pj-btop');
    const pills = el(top, 'div', 'a4pj-pills');
    if (p.sphere === 'work' || p.sphere === 'personal') el(pills, 'span', `a4pj-pill is-${p.sphere}`, SPHERE_LABEL[p.sphere]);
    if (p.areaName) el(pills, 'span', 'a4pj-pill is-proj', p.areaName);
    if (showStatus) el(pills, 'span', 'a4pj-pill is-st', COLUMN_LABEL[p.status] || p.status);
    el(top, 'span', 'a4pj-bwhen', p.mtime ? stampText(p.mtime) : '');
    el(c, 'div', 'a4pj-btitle', p.name);
    this.descOf(p, el(c, 'div', 'a4pj-bdesc'));
    this.aiLine(c, pills, p);
    /** @param {string} label @param {unknown} text @param {boolean} [go] */
    const sec = (label, text, go) => { const s = el(c, 'div', 'a4pj-bsec'); el(s, 'span', 'a4pj-lab' + (go ? ' is-go' : ''), label); el(s, 'span', 'a4pj-btext', plainLine(text)); };
    if (p.why) sec('Why here', p.why);
    if (st.total) el(c, 'div', 'a4pj-by', `${st.done} of ${st.total} ${st.total === 1 ? 'task' : 'tasks'} done`);
    if (st.next) { sec('Next', st.next.title, true); el(c, 'div', 'a4pj-by', 'Click to read notes'); }
    const acts = el(c, 'div', 'a4pj-bacts');
    const mv = el(acts, 'button', null, 'Move'); mv.addEventListener('click', () => this.moveMenu(mv, p));
    const ed = el(acts, 'button', null, 'Edit'); ed.addEventListener('click', () => this.editWhy(p));
    const cs = el(el(c, 'div', 'a4pj-bacts2'), 'button', null, 'Move to Cold Storage');
    cs.addEventListener('click', () => this.plugin.coldStoreProject(p.path));
    const open = () => this.go({ page: 'project', project: p.path }); // the project page, as in the List; it has Open note
    c.addEventListener('click', (e) => { if (!/** @type {HTMLElement} */ (e.target).closest('button')) open(); });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === c) open(); });
  }

  /** @param {HTMLElement} anchor @param {ProjNote} p */
  moveMenu(anchor, p) {
    const m = new Menu();
    for (const k of BOARD_COLUMNS) m.addItem((i) => i.setTitle(COLUMN_LABEL[k] + (k === p.status ? ' (here now)' : '')).setDisabled(k === p.status).onClick(() => this.plugin.moveProject(p.path, k)));
    const r = anchor.getBoundingClientRect();
    m.showAtPosition({ x: r.left, y: r.bottom });
  }

  /** @param {ProjNote} p */
  async editWhy(p) {
    const v = await this.plugin.ask(`Why is "${p.name}" in ${COLUMN_LABEL[p.status] || p.status}?`, p.why || '');
    if (v != null) await this.plugin.setProjectWhy(p.path, v);
  }

  // AI use (mockup approved 2026-10-15): each project's share of the window's AI
  // work, red at or over the file's high share, and the untied share by reason.
  /** @param {HTMLElement} page */
  renderAiUse(page) {
    const a = aiShares(this.ai, this.aiWin);
    const wrap = el(page, 'div', 'a4pj-ai');
    const head = el(wrap, 'div', 'a4pj-sechead');
    el(head, 'h2', null, this.aiWin === '7d' ? 'AI use this week' : 'AI use, last 30 days');
    const seg = el(head, 'div', 'a4pj-seg'); seg.setAttr('role', 'group'); seg.setAttr('aria-label', 'Period');
    for (const [k, l] of [['7d', 'This week'], ['30d', 'Last 30 days']]) {
      const b = el(seg, 'button', this.aiWin === k ? 'is-on' : '', l); b.setAttr('aria-pressed', String(this.aiWin === k));
      b.addEventListener('click', () => { if (this.aiWin === k) return; this.aiWin = k; this.render(true); });
    }
    el(wrap, 'div', 'a4pj-secnote', `Share of all AI-team work, by project. Red means one project took ${pctText(a ? a.high : 0.25)} or more of the ${this.aiWin === '7d' ? 'week' : '30 days'}.`);
    if (!a || !a.total) { el(wrap, 'div', 'a4pj-empty', a ? 'no AI use recorded in this period' : 'no data for this period'); return; }
    if (a.untiedShare > 0) {
      el(wrap, 'div', 'a4pj-callout', `${pctText(a.untiedShare)} of AI use can't be tied to one project: `
        + a.untied.map((r) => `${AI_UNTIED_LABEL[r.reason] || r.reason} ${pctText(r.share)}`).join(', ')
        + '. That share is shown, never guessed into a project.');
    }
    const byName = new Map(this.projects.map((p) => [p.name.toLowerCase(), p]));
    /** @param {string} name @param {number} share @param {string} cls @param {(() => void) | null} go */
    const row = (name, share, cls, go) => {
      const r = el(wrap, go ? 'button' : 'div', 'a4pj-urow' + (cls ? ` ${cls}` : ''));
      const hi = cls === 'is-high';
      r.setAttr('aria-label', `${name}, ${pctText(share)} of AI use${hi ? ', high' : ''}`);
      const nm = el(r, 'span', 'a4pj-uname'); // name and pill share one cell, so every bar has the same track
      el(nm, 'b', null, name);
      if (hi) el(nm, 'span', 'a4pj-pill is-high', 'high'); // not by colour alone
      const bar = el(r, 'span', 'a4pj-ubar'); el(bar, 'i').style.width = `${Math.min(100, share * 100)}%`;
      el(r, 'span', 'a4pj-upct', pctText(share));
      if (go) r.addEventListener('click', go);
    };
    for (const x of a.rows) { const p = byName.get(x.name.toLowerCase()); row(x.name, x.share, isHighShare(x.share, a.high) ? 'is-high' : '', p ? () => { void this.go({ page: 'project', project: p.path }); } : null); }
    if (a.untiedShare > 0) row('Not tied to a project', a.untiedShare, 'is-none', null);
    const at = Date.parse(typeof this.ai.generated === 'string' ? this.ai.generated : '');
    const when = Number.isFinite(at) ? stampText(at) : '';
    el(wrap, 'div', 'a4pj-by', `Counted from Claude Code's own usage records (tokens processed), ${a.from} to ${a.to}${when ? `; updated ${when}` : ''}.`);
  }

  // A card's line for its share of this week's AI use (none at 0 or without the file).
  /** @param {HTMLElement} c @param {HTMLElement} pills @param {ProjNote} p */
  aiLine(c, pills, p) {
    if (this.aiWeekOf !== this.ai) { this.aiWeekOf = this.ai; this.aiWeek = this.ai && aiShares(this.ai, '7d'); } // once per file, not per card
    const a = this.aiWeek;
    const x = a && a.rows.find((r) => r.name.toLowerCase() === p.name.toLowerCase());
    if (!a || !x) return;
    const hi = isHighShare(x.share, a.high);
    if (hi) el(pills, 'span', 'a4pj-pill is-high', 'high AI use');
    const u = el(c, 'div', 'a4pj-use' + (hi ? ' is-high' : ''));
    el(u, 'span', null, hi ? `High AI use: ${pctText(x.share)}` : `AI use ${pctText(x.share)}`);
    el(el(u, 'span', 'a4pj-ubar'), 'i').style.width = `${Math.min(100, x.share * 100)}%`;
  }

  // Plain text only (el sets textContent): entries carry note names.
  /** @param {HTMLElement} page */
  renderActivity(page) {
    const rows = el(page, 'div', 'a4pj-activity');
    const list = this.plugin.settings.activity;
    if (!list.length) el(rows, 'div', 'a4pj-empty', 'nothing yet: moves made on the board show up here');
    for (const a of list) { const r = el(rows, 'div', 'a4pj-log'); el(r, 'span', 'a4pj-when', stampText(a.at)); el(r, 'span', null, a.text); }
  }

  /* ---- project page ------------------------------------------------------- */

  /** @param {HTMLElement} page */
  renderProject(page) {
    const cfg = this.cfg; const today = this.today;
    const area = this.areas.find((x) => x.path === this.state.project);
    if (area) { this.renderArea(page, area); return; }
    const p = this.projects.find((x) => x.path === this.state.project);
    if (!p) { this.head(page, [['/ Projects', () => this.go({ page: 'overview' })]], 'Project not found'); el(page, 'div', 'a4pj-empty', 'that project note is gone'); return; }
    const st = projectStats(p, this.tasks, today, cfg);
    // Mockup choice 2 A: the area in the path ("Projects / Work / Acme Co"), one click back to it.
    /** @type {[string, (() => void) | null][]} */
    const crumbs = [['/ Projects', () => this.go({ page: 'overview' })], [SPHERE_LABEL[p.sphere] || 'Unsorted', p.sphere === 'work' || p.sphere === 'personal' ? () => this.go({ page: 'overview', focus: p.sphere }) : null]];
    if (p.area) crumbs.push([/** @type {string} */ (p.areaName), () => this.go({ page: 'project', project: p.areaPath })]);
    this.head(page, crumbs, p.name, [
      this.plugin.todayOn() && { label: 'Open Today', run: () => this.plugin.openToday() },
      this.plugin.plannerOn() && { label: 'Open in Planner', run: () => this.plugin.openPlanner(p.key) },
      { label: '', icon: 'more-horizontal', aria: 'More', run: (b) => this.pageMenu(b, [[p.parentArea ? `Turn into an area (take it out of ${p.areaName || p.areaBad} first)` : 'Turn into an area', !!p.parentArea, () => this.plugin.turnIntoArea(p.path)]]) },
    ]);
    const ph = el(page, 'div', 'a4pj-phead');
    ring(ph, st.done, st.total);
    const facts = el(ph, 'div', 'a4pj-facts');
    /** @param {string} label */
    const fact = (label) => { const f = el(facts, 'span', 'a4pj-fact'); el(f, 'b', null, label); return f; };
    fact('Sphere').appendText(p.sphere === 'work' ? 'Work' : p.sphere === 'personal' ? 'Personal' : 'not set');
    const sel = el(fact('Status'), 'select', 'a4pj-select dropdown');
    // Ideas, Cold Storage and the way out of them go through Promote / Cold Storage / Restore (statusRoute).
    for (const v of PROJECT_STATUSES) { const o = el(sel, 'option', null, v); o.value = v; o.disabled = v !== p.status && !statusRoute(p.status, v, p.storedFrom); }
    if (!PROJECT_STATUSES.includes(p.status)) { const o = el(sel, 'option', null, p.status || '(none)'); o.value = p.status; }
    sel.value = p.status;
    sel.addEventListener('change', async () => {
      const f = this.plugin.engine.file(p.path); if (!f) return;
      const v = sel.value;
      const how = statusRoute(p.status, v, p.storedFrom);
      let done = false;
      if (how === 'promote') done = await this.plugin.promoteIdea(p.path, false);
      else if (how === 'restore') done = await this.plugin.restoreProject(p.path, false);
      else if (how === 'cold') done = await this.plugin.coldStoreProject(p.path, false);
      else if (how === 'write') {
        const undo = await this.plugin.writeProject(f, (fm) => applyPlainStatus(fm, v, today));
        if (undo) { this.plugin.toast.show(`Status: ${v}`, undo); done = true; }
      }
      if (!done) sel.value = p.status; // cancelled, refused or failed: show what the note still says
    });
    this.areaFact(fact('Area'), p);
    const goal = p.goal, client = p.client;
    if (goal) { const a = el(fact('Goal'), 'a', 'a4pj-link', wikilinkLabel(goal)); a.addEventListener('click', () => this.openLink(goal, p.path)); }
    if (client) { const a = el(fact('Client'), 'a', 'a4pj-link', wikilinkLabel(client)); a.addEventListener('click', () => this.openLink(client, p.path)); }
    fact('Open').appendText(`${st.open}${st.overdue ? ` · ${st.overdue} overdue` : ''}`);
    const nb = el(ph, 'button', 'a4pj-btn', 'Open note'); nb.addEventListener('click', () => this.plugin.openFile(p.path));

    const cols = el(page, 'div', 'a4pj-cols');
    const main = el(cols, 'div', 'a4pj-main');
    const file = this.plugin.engine.file(p.path);
    this.taskSection(main, p, st, { label: 'Open', placeholder: 'Add a task: "fix the hose tomorrow afternoon", "water plants every Monday", "!high due Friday"' });
    this.noteBody(main, p, file, 'Project note');
    // Side column
    const side = el(cols, 'div', 'a4pj-side');
    const c1 = el(side, 'div', 'a4pj-side-card');
    el(c1, 'div', 'a4pj-kicker', 'Progress');
    const br = el(c1, 'div', 'a4pj-bigring'); ring(br, st.done, st.total, true);
    el(br, 'div', null, `${st.done} of ${st.total} done${st.later ? `, ${st.later} waiting to start` : ''}.`);
    this.notesCard(side, p, file);
  }

  // The project page's Area choice (mockup choice 2 A): every area A to Z and "No area", written at
  // once with Undo. A link to a missing note or a non-area is shown struck, marked "not an area".
  /** @param {HTMLElement} f @param {ProjNote} p */
  areaFact(f, p) {
    if (p.areaBad) { el(f, 'span', 'a4pj-bad', p.areaBad); el(f, 'span', 'a4pj-chip is-warn', 'not an area'); }
    const sel = el(f, 'select', 'a4pj-select dropdown'); sel.setAttr('aria-label', 'Area');
    /** @type {[string, string][]} */
    const opts = [...(p.areaBad ? /** @type {[string, string][]} */ ([['', 'Change…']]) : []), ...areaList(this.areas, '').map((a) => /** @type {[string, string]} */ ([a.path, a.name])), ['-', 'No area']];
    for (const [v, l] of opts) { const o = el(sel, 'option', null, l); o.value = v; }
    const now = p.areaPath || (p.areaBad ? '' : '-');
    sel.value = now;
    sel.addEventListener('change', async () => {
      if (!sel.value || sel.value === now) return;
      if (!(await this.plugin.setProjectArea(p.path, sel.value === '-' ? null : sel.value))) sel.value = now;
    });
  }

  // The "More" (…) menu on a project or area page: [[title, disabled, run]].
  /** @param {HTMLElement} anchor @param {[string, boolean, () => unknown][]} items */
  pageMenu(anchor, items) {
    const m = new Menu();
    for (const [t, off, run] of items) m.addItem((i) => i.setTitle(t).setDisabled(off).onClick(run));
    const r = anchor.getBoundingClientRect();
    m.showAtPosition({ x: r.left, y: r.bottom });
  }

  /* ---- area page (mockup screen 2) ------------------------------------------ */

  /** @param {HTMLElement} page @param {AreaNote} a */
  renderArea(page, a) {
    const cfg = this.cfg; const today = this.today;
    const st = areaStats(a, this.projects, this.tasks, today, cfg);
    const sp = a.sphere === 'work' || a.sphere === 'personal' ? a.sphere : null;
    this.head(page, [['/ Projects', () => this.go({ page: 'overview' })], [SPHERE_LABEL[a.sphere], sp ? () => this.go({ page: 'overview', focus: sp }) : null], ['Area', null]], a.name, [
      this.plugin.todayOn() && { label: 'Open Today', run: () => this.plugin.openToday() },
      this.plugin.plannerOn() && { label: 'Open in Planner', run: () => this.plugin.openPlanner(a.key) },
      { label: '+ New project', cls: 'is-primary', run: () => this.plugin.addProject({ sphere: sp || undefined, area: a.path }) },
      // Ideas and stored projects count too but are not listed on the page, so the label names them all (review s1 #1).
      { label: '', icon: 'more-horizontal', aria: 'More', run: (b) => this.pageMenu(b, [[st.inside.length ? `Turn back into a project (first move out: ${st.inside.join(', ')})` : 'Turn back into a project', st.inside.length > 0, () => this.plugin.turnIntoProject(a.path)]]) },
    ]);
    const ph = el(page, 'div', 'a4pj-phead is-area');
    setIcon(el(ph, 'div', 'a4pj-aicon is-big'), 'layers');
    const facts = el(ph, 'div', 'a4pj-facts');
    /** @param {string} label */
    const fact = (label) => { const f = el(facts, 'span', 'a4pj-fact'); el(f, 'b', null, label); return f; };
    fact('Kind').appendText('Area, ongoing');
    fact('Sphere').appendText(sp ? SPHERE_LABEL[sp] : 'not set');
    const aClient = a.client, aGoal = a.goal;
    if (aClient) { const l = el(fact('Client'), 'a', 'a4pj-link', wikilinkLabel(aClient)); l.addEventListener('click', () => this.openLink(aClient, a.path)); }
    if (aGoal) { const l = el(fact('Goal'), 'a', 'a4pj-link', wikilinkLabel(aGoal)); l.addEventListener('click', () => this.openLink(aGoal, a.path)); }
    const np = st.openProjects.length;
    fact('Open').appendText(`${np} ${np === 1 ? 'project' : 'projects'} · ${st.open} loose ${st.open === 1 ? 'task' : 'tasks'}`);
    const nb = el(ph, 'button', 'a4pj-btn', 'Open note'); nb.addEventListener('click', () => this.plugin.openFile(a.path));

    const cols = el(page, 'div', 'a4pj-cols');
    const main = el(cols, 'div', 'a4pj-main');
    const lb = el(main, 'div', 'a4pj-lbar'); el(lb, 'span', 'a4pj-kicker', 'Projects'); el(lb, 'span', 'a4pj-count', String(np));
    const grid = el(main, 'div', 'a4pj-plist');
    if (!np) el(grid, 'div', 'a4pj-empty', 'no open projects in this area yet');
    for (const p of st.openProjects) this.projectCard(grid, p, projectStats(p, this.tasks, today, cfg), { inArea: true });
    // Finished projects, folded until opened (remembered per area, like the Done list).
    const closed = st.closedProjects;
    if (closed.length) {
      const ui = this.plugin.settings.ui; const key = `${a.path}#projects`;
      const sec = el(main, 'div', 'a4pj-closed a4pj-gap');
      const open = !!ui.doneOpen[key];
      const h = el(sec, 'button', 'a4pj-sec-head' + (open ? '' : ' is-folded'));
      h.setAttr('aria-expanded', String(open));
      setIcon(el(h, 'span', 'a4pj-chev a4pj-ic'), 'chevron-down'); el(h, 'span', 'a4pj-kicker', 'Finished projects'); el(h, 'span', 'a4pj-count', String(closed.length));
      h.addEventListener('click', async () => { if (open) delete ui.doneOpen[key]; else ui.doneOpen[key] = true; this.render(true); await this.plugin.save(); });
      if (open) for (const p of closed) this.closedRow(sec, p);
    }
    this.taskSection(main, a, st, { label: 'Loose tasks', barFirst: true, gap: true, placeholder: 'Add a task: "send the monthly invoice friday", "!high due Monday"' });
    const file = this.plugin.engine.file(a.path);
    this.noteBody(main, a, file, 'Area note');
    const side = el(cols, 'div', 'a4pj-side');
    const c1 = el(side, 'div', 'a4pj-side-card');
    el(c1, 'div', 'a4pj-kicker', 'In this area');
    /** @param {...(string | number)} bits */
    const stat = (...bits) => { const d = el(c1, 'div', 'a4pj-stat'); bits.forEach((b, i) => (i % 2 ? d.appendText(String(b)) : el(d, 'b', null, String(b)))); };
    stat(np, ` open ${np === 1 ? 'project' : 'projects'}`);
    stat(closed.length, ` finished ${closed.length === 1 ? 'project' : 'projects'}`);
    stat(st.open, ` loose ${st.open === 1 ? 'task' : 'tasks'} open, `, st.done, ' done');
    el(c1, 'p', 'a4pj-small', 'An area never closes. Finished projects fold away under it.');
    this.notesCard(side, a, file);
  }

  // One row of a closed project (the Closed list's look).
  /** @param {HTMLElement} sec @param {ProjNote} p */
  closedRow(sec, p) {
    const st = projectStats(p, this.tasks, this.today, this.cfg);
    const r = el(sec, 'div', 'a4pj-closed-row' + (p.status === 'done' ? '' : ' is-failed'));
    r.tabIndex = 0; r.setAttr('role', 'button');
    el(r, 'span', 'a4pj-nm', p.name);
    el(r, 'span', `a4pj-chip a4pj-st-${p.status}`, p.status === 'done' ? '✓ done' : `✕ ${p.status}`);
    el(r, 'span', 'a4pj-chip', p.sphere === 'work' ? 'Work' : p.sphere === 'personal' ? 'Personal' : 'Unsorted');
    if (st.total) el(r, 'span', 'a4pj-count', `${st.done}/${st.total} ${st.total === 1 ? 'task' : 'tasks'}`);
    el(r, 'span', 'a4pj-when', p.endDate ? `closed ${longDay(p.endDate)}` : '');
    const go = () => this.go({ page: 'project', project: p.path });
    r.addEventListener('click', go); r.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  // A project's (or an area's loose) tasks: the add box, the open list with its later and someday
  // tick boxes, then Done. o: { label, placeholder, barFirst (the bar above the add box), gap }.
  /** @param {HTMLElement} main @param {ProjNote | AreaNote} p @param {ReturnType<typeof projectStats>} st @param {{ label: string, placeholder: string, barFirst?: boolean, gap?: boolean }} o */
  taskSection(main, p, st, o) {
    const cfg = this.cfg; const today = this.today;
    const mine = this.tasks.filter((t) => t.projectKey === p.key);
    const open = mine.filter((t) => !t.archived && (isOpenTask(t, cfg) || this.justDone.has(t.path)));
    const later = open.filter((t) => isLaterTask(t, today));
    const someday = open.filter((t) => isSomeday(t));
    const showLater = !!this.plugin.settings.ui.later[p.path];
    const showSomeday = !!this.plugin.settings.ui.someday[p.path];
    if (!o.barFirst) this.quickAdd(main, { project: p, placeholder: o.placeholder });
    const lb = el(main, 'div', 'a4pj-lbar' + (o.gap ? ' a4pj-gap' : ''));
    el(lb, 'span', 'a4pj-kicker', o.label); el(lb, 'span', 'a4pj-count', String(open.length - later.length - someday.length));
    if (st.movable) { const b = el(lb, 'button', 'a4pj-btn a4pj-small is-warn', `Move ${st.movable} overdue to today`); b.addEventListener('click', () => this.plugin.moveOverdueToToday(p.key)); }
    if (later.length) {
      const tg = el(lb, 'label', 'a4pj-toggle');
      const cb = el(tg, 'input'); cb.type = 'checkbox'; cb.checked = showLater;
      tg.appendText(`Show later tasks (${later.length})`);
      cb.addEventListener('change', async () => { if (cb.checked) this.plugin.settings.ui.later[p.path] = true; else delete this.plugin.settings.ui.later[p.path]; this.render(true); await this.plugin.save(); });
    }
    // Someday (mockup approved 2026-10-06): hidden until ticked, like later tasks.
    if (someday.length) {
      const tg = el(lb, 'label', 'a4pj-toggle a4pj-toggle-someday');
      const cb = el(tg, 'input'); cb.type = 'checkbox'; cb.checked = showSomeday;
      tg.appendText(`Show someday tasks (${someday.length})`);
      cb.addEventListener('change', async () => { if (cb.checked) this.plugin.settings.ui.someday[p.path] = true; else delete this.plugin.settings.ui.someday[p.path]; this.render(true); await this.plugin.save(); });
    }
    if (o.barFirst) this.quickAdd(main, { project: p, placeholder: o.placeholder });
    const list = el(main, 'div', 'a4pj-list');
    const shown = open.filter((t) => (isSomeday(t) ? showSomeday : (showLater || !isLaterTask(t, today))));
    // Hand-sorted tasks first in their dragged order, the rest below in the automatic order.
    /** @param {ProjTask[]} xs */
    const hand = (xs) => { const s = sortOpenTasks(xs, today, cfg); return [...s.filter((t) => t.projectOrder != null).sort((a, b) => /** @type {number} */ (a.projectOrder) - /** @type {number} */ (b.projectOrder)), ...s.filter((t) => t.projectOrder == null)]; };
    const groups = /** @type {[string, ProjTask[]][]} */ ([['now', shown.filter((t) => !isSomeday(t) && !isLaterTask(t, today))], ['later', shown.filter((t) => isLaterTask(t, today))], ['someday', shown.filter((t) => isSomeday(t))]]);
    if (!shown.length) el(list, 'div', 'a4pj-empty', 'nothing open here');
    for (const [grp, xs] of groups) for (const t of hand(xs)) this.taskRow(list, t, { inProject: true, grp });
    // Done
    const done = doneGroups(mine, cfg).filter((d) => !this.justDone.has(d.task.path));
    const ui = this.plugin.settings.ui;
    const ds = el(main, 'div', 'a4pj-done');
    const dOpen = !!ui.doneOpen[p.path];
    const dh = el(ds, 'button', 'a4pj-sec-head' + (dOpen ? '' : ' is-folded'));
    dh.setAttr('aria-expanded', String(dOpen));
    setIcon(el(dh, 'span', 'a4pj-chev a4pj-ic'), 'chevron-down'); el(dh, 'span', 'a4pj-kicker', 'Done'); el(dh, 'span', 'a4pj-count', String(done.length));
    dh.addEventListener('click', async () => { if (dOpen) delete ui.doneOpen[p.path]; else ui.doneOpen[p.path] = true; this.render(true); await this.plugin.save(); });
    if (dOpen) {
      const all = this.showAllDone === p.path;
      /** @type {string | null} */
      let last = null;
      for (const d of all ? done : done.slice(0, DONE_PREVIEW)) {
        if (d.day !== last) { last = d.day; el(ds, 'div', 'a4pj-done-day', d.day ? (d.day === today ? 'Today' : shortDay(d.day, today)) : 'Earlier'); }
        this.taskRow(ds, d.task, { inProject: true, inDone: true });
      }
      if (!all && done.length > DONE_PREVIEW) { const m = el(ds, 'button', 'a4pj-more', `Show all ${done.length}`); m.addEventListener('click', () => { /** @type {string | undefined} */ this.showAllDone = p.path; this.render(true); }); }
    }
  }

  // The note's own body, rendered.
  /** @param {HTMLElement} main @param {{ path: string }} p @param {TFile | null} file @param {string} label */
  noteBody(main, p, file, label) {
    const body = el(main, 'div', 'a4pj-body-note');
    el(body, 'div', 'a4pj-kicker', label);
    const md = el(body, 'div', 'a4pj-md markdown-rendered');
    // MarkdownRenderer leaves link clicks to the view that owns the text. Opens in a new tab like the
    // page's other links; links the reading-view post-processor owns are skipped the same way it does.
    /** @param {MouseEvent} e */
    const onBodyLinkClick = (e) => {
      if (e.defaultPrevented || (e.type === 'auxclick' && e.button !== 1)) return;
      const t = /** @type {HTMLElement | null} */ (e.target);
      const a = t && t.closest ? t.closest('a.internal-link') : null;
      if (!a || a.closest('.a4pj-tl, .a4pj-card, .tasknotes-inline-widget, .markdown-embed-title') || a.hasClass('a4pj-tl-hidden')) return;
      const href = a.getAttribute('data-href') || a.getAttribute('href');
      if (!href) return;
      e.preventDefault();
      void this.app.workspace.openLinkText(href, p.path, Keymap.isModEvent(e) || 'tab');
    };
    md.addEventListener('click', onBodyLinkClick);
    md.addEventListener('auxclick', onBodyLinkClick);
    if (!file) return;
    this.bodyComp = new Component(); this.bodyComp.load();
    const comp = this.bodyComp;
    this.app.vault.cachedRead(file).then((text) => {
      if (comp !== this.bodyComp) return;
      const src = projectBodyForPage(text);
      if (!src) { el(md, 'div', 'a4pj-muted', 'The note is empty.'); return; }
      return MarkdownRenderer.render(this.app, src, md, p.path, comp);
    }).catch((e) => console.warn('[LifeWorld] note render failed', e));
  }

  // Notes (mockup Option B, 2026-10-17): the "## Notes" entries as a timeline, newest first.
  /** @param {HTMLElement} side @param {{ path: string }} p @param {TFile | null} file */
  notesCard(side, p, file) {
    const today = this.today;
    const nc = el(side, 'div', 'a4pj-notes');
    const nh = el(nc, 'div', 'a4pj-notes-head'); el(nh, 'span', 'a4pj-kicker', 'Notes');
    const tl = el(nc, 'div', 'a4pj-ntl');
    if (file) this.app.vault.cachedRead(file).then((text) => {
      const all = projectNotes(text);
      if (!all.length) { el(tl, 'div', 'a4pj-muted', 'No notes yet. Switch the add box to Note to add one.'); return; }
      el(nh, 'span', 'a4pj-count', String(all.length));
      const showAll = this.showAllNotes === p.path;
      all.slice(0, showAll ? all.length : NOTES_PREVIEW).forEach((n, i) => {
        const it = el(tl, 'div', 'a4pj-nitem' + (i === 0 ? ' is-latest' : ''));
        el(it, 'div', 'a4pj-ndate', n.day ? (n.day === today ? 'Today' : shortDay(n.day, today)) : '');
        this.noteText(el(it, 'div', 'a4pj-ntext'), n.text, p.path);
      });
      if (!showAll && all.length > NOTES_PREVIEW) { const m = el(tl, 'button', 'a4pj-more', `Show all ${all.length}`); m.addEventListener('click', () => { this.showAllNotes = p.path; this.render(true); }); }
    }).catch((e) => console.warn('[LifeWorld] notes read failed', e));
  }

  // A note's text as plain words with its wikilinks clickable (the card's links open like Goal and Client).
  /** @param {HTMLElement} parent @param {unknown} text @param {string} from */
  noteText(parent, text, from) {
    for (const part of String(text).replace(/!\[\[[^\]]*\]\]/g, '').split(/(\[\[[^\]]+\]\])/)) {
      if (part.startsWith('[[')) {
        const a = el(parent, 'a', 'a4pj-link', wikilinkLabel(part)); a.tabIndex = 0; a.setAttr('role', 'link');
        a.addEventListener('click', () => this.openLink(part, from));
        a.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.openLink(part, from); });
      } else {
        const t = plainLine(part); // plainLine trims, so the spaces around links are put back
        if (t) parent.appendText(`${/^\s/.test(part) ? ' ' : ''}${t}${/\s$/.test(part) ? ' ' : ''}`);
      }
    }
  }

  // Note mode of the add box: a dated entry under the project note's "## Notes", written with
  // vault.process so nothing else in the note changes.
  /** @param {{ path: string }} p @param {string} text */
  async addProjectNote(p, text) {
    const f = this.plugin.engine.file(p.path);
    if (!f) throw new Error('The project note is missing.');
    const day = this.plugin.engine.today();
    await this.app.vault.process(f, (old) => appendProjectNote(old, day, text));
  }

  /** @param {unknown} link @param {string} [from] */
  openLink(link, from) {
    const t = wikilinkTarget(link);
    if (t) this.app.workspace.openLinkText(t, from || '', 'tab');
  }

  /* ---- quick add (plain words) -------------------------------------------- */

  /** @param {HTMLElement} parent @param {{ project?: ProjNote | AreaNote, placeholder: string }} o */
  quickAdd(parent, o) {
    const qa = el(parent, 'div', 'a4pj-qa');
    // Project page: the "Add a task" label is a Task / Note menu (mockup Option B). Task each time the page opens.
    let note = !!o.project && this.noteFor === o.project.path;
    const row = o.project ? el(qa, 'div', 'a4pj-qa-row') : qa;
    const mode = o.project ? el(row, 'button', 'a4pj-qa-mode') : null;
    const inp = el(row, 'input'); inp.type = 'text'; inp.dataset.focus = `qa:${o.project ? o.project.path : 'inbox'}`;
    const parse = el(qa, 'div', 'a4pj-parse');
    /** @param {boolean} n */
    const setMode = (n) => {
      note = n;
      if (o.project) this.noteFor = n ? o.project.path : null;
      inp.placeholder = n ? "What happened, or what you're waiting on" : this.narrow && o.project ? 'Add a task: "call Max friday !high"' : o.placeholder;
      inp.setAttr('aria-label', n ? 'Add a note' : 'Add a task');
      qa.toggleClass('is-note', n);
      if (mode) {
        mode.empty(); mode.appendText(n ? 'Add a note' : 'Add a task'); setIcon(el(mode, 'span', 'a4pj-ic'), 'chevron-down');
        mode.setAttr('aria-label', `${n ? 'Add a note' : 'Add a task'}, change mode`);
      }
    };
    if (mode) {
      mode.setAttr('aria-haspopup', 'menu');
      mode.addEventListener('click', () => {
        const m = new Menu();
        for (const n of [false, true]) m.addItem((i) => i.setTitle(n ? 'Add a note' : 'Add a task').setChecked(note === n).onClick(() => { setMode(n); show(); inp.focus(); }));
        const r = mode.getBoundingClientRect();
        m.showAtPosition({ x: r.left, y: r.bottom });
      });
    }
    const show = () => {
      parse.empty();
      if (note) { el(parse, 'span', 'a4pj-hint', "Saved under Notes in the project note, with today's date."); return; }
      if (!inp.value.trim()) { el(parse, 'span', 'a4pj-hint', 'Dates, times (friday 3pm), mornings and afternoons, repeats and priority are picked up as you type.'); return; }
      const r = understand(inp.value, this.today);
      el(parse, 'span', 'a4pj-hint', 'Adds:');
      for (const c of quickAddChips(r, this.today, o.project ? o.project.name : null, this.cfg.defaultPriority)) el(parse, 'span', 'a4pj-chip is-got', c);
      el(parse, 'span', 'a4pj-hint', '· Enter');
    };
    inp.addEventListener('input', show);
    inp.addEventListener('blur', () => { if (this.pending && !inp.value) this.scheduleRender(); });
    inp.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !inp.value.trim()) return;
      e.preventDefault();
      if (note) {
        const typed = inp.value;
        inp.value = '';
        const proj = /** @type {ProjNote | AreaNote} */ (o.project);
        try { await this.addProjectNote(proj, typed); this.plugin.toast.show(`Note added to ${proj.name}`); }
        catch (err) { console.error('[LifeWorld] note failed', err); new Notice(`Could not add that note. ${errField(err, 'message') || ''}`); inp.value = typed; }
        this.scheduleRender();
        window.setTimeout(() => { const i = /** @type {HTMLElement | null} */ (this.contentEl.querySelector(`[data-focus="${CSS.escape(/** @type {string} */ (inp.dataset.focus))}"]`)); if (i) i.focus(); }, 300);
        return;
      }
      const r = understand(inp.value, this.today);
      if (!r.title) return;
      const { input, lane } = quickAddPlan(r, this.today);
      if (o.project) input.projects = [projectLinkFor(o.project.path)];
      if (lane) { const orders = this.plugin.laneOrders(this.tasks.filter((t) => !t.archived), lane.day, lane.half); /** @type {Fm} */ (input.customFrontmatter).planned_order = orderForInsert(orders, orders.length); }
      if (!Object.keys(/** @type {Fm} */ (input.customFrontmatter)).length) delete input.customFrontmatter;
      inp.value = ''; show();
      try {
        const w = await this.plugin.createTask(input);
        this.plugin.toast.show(o.project ? `Added to ${o.project.name}` : (r.due || r.plannedDay || r.recurrence ? 'Added (it has a day, so it skips the Inbox)' : 'Captured'), w.undo);
      } catch (err) { console.error('[LifeWorld] add failed', err); new Notice(`Could not add that task. ${errField(err, 'message') || ''}`); inp.value = r.title; }
      this.scheduleRender();
      window.setTimeout(() => { const i = /** @type {HTMLElement | null} */ (this.contentEl.querySelector(`[data-focus="${CSS.escape(/** @type {string} */ (inp.dataset.focus))}"]`)); if (i) i.focus(); }, 300);
    });
    setMode(note);
    show();
    return inp;
  }

  /* ---- a task row ----------------------------------------------------------- */

  /** @param {HTMLElement} parent @param {ProjTask} t @param {RowOpts} o */
  taskRow(parent, t, o) {
    const cfg = this.cfg; const today = this.today;
    const pendingDone = this.justDone.has(t.path);
    const done = pendingDone || (!t.recurrenceRaw && !isOpenTask(t, cfg));
    const blocked = !done && !o.inDone && isBlockedTask(t);
    const r = el(parent, 'div', 'a4pj-task' + (done ? ' is-done' : '') + ((isLaterTask(t, today) || isSomeday(t)) && !done ? ' is-later' : '') + (blocked ? ' is-blocked' : ''));
    r.dataset.path = t.path;
    if (o.grp && !done && !t.ext) {
      r.dataset.grp = o.grp;
      const g = el(r, 'span', 'a4pj-grip'); setIcon(g, 'grip-vertical'); g.setAttr('aria-label', 'Drag to sort');
      g.addEventListener('pointerdown', (e) => this.dragSort(e, g, r, o.grp || ''));
    }
    if (o.inProject && !o.inDone) {
      const has = t.steps && t.steps.total;
      const ex = el(r, 'button', 'a4pj-expand' + (has ? (this.expanded.has(t.path) ? ' is-open' : '') : ' is-blank'));
      setIcon(ex, 'chevron-right');
      if (has) { ex.setAttr('aria-label', this.expanded.has(t.path) ? 'Hide steps' : 'Show steps'); ex.addEventListener('click', () => { if (this.expanded.has(t.path)) this.expanded.delete(t.path); else this.expanded.add(t.path); this.render(true); }); }
      else ex.tabIndex = -1;
    }
    const tick = el(r, 'button', 'a4pj-tick' + (done ? ' is-on' : ''));
    if (done) setIcon(tick, 'check');
    tick.setAttr('aria-label', done ? 'Mark not done' : 'Mark done');
    tick.dataset.focus = `tick:${t.path}`;
    tick.addEventListener('click', (e) => { e.stopPropagation(); this.tick(t, r, tick); });
    const m = el(r, 'div', 'a4pj-tmain');
    const tt = el(m, 'div', 'a4pj-ttitle is-link', t.title);
    tt.setAttr('role', 'link'); tt.tabIndex = 0;
    const openIt = () => this.plugin.openTask(t);
    tt.addEventListener('click', openIt);
    tt.addEventListener('keydown', (e) => { if (e.key === 'Enter') openIt(); });
    const meta = el(m, 'div', 'a4pj-tmeta');
    if (blocked) lockChip(meta, /** @type {{ path: string, title: string }[]} */ (t.openBlockers), (p) => this.plugin.openFile(p), this.popOpts());
    priorityChip(meta, t.priority, cfg);
    if (o.showProject && t.projectKey) {
      el(meta, 'span', 'a4pj-chip a4pj-proj', t.project || t.projectKey);
      const p = this.projects.find((x) => x.key === t.projectKey); // its project's area, when it has one
      if (p && p.areaName) iconChip(meta, 'a4pj-proj', p.areaName, 'layers');
    }
    if (o.inbox && t.dateCreated) el(meta, 'span', 'a4pj-chip', `added ${shortDay(t.dateCreated, today)}`);
    if (!o.inDone) this.dateChips(meta, t);
    else if (t.archived) el(meta, 'span', 'a4pj-chip', 'archived');
    if (t.steps && t.steps.total) el(meta, 'span', 'a4pj-chip', `${t.steps.done}/${t.steps.total} steps`);
    if (!done && !o.inDone && !o.inbox && !t.recurrenceRaw) {
      const sb = el(r, 'button', 'a4pj-sched'); setIcon(sb, 'calendar'); sb.setAttr('aria-label', 'Schedule'); sb.dataset.focus = `sched:${t.path}`;
      sb.addEventListener('click', (e) => { e.stopPropagation(); this.openSchedule(t, sb); });
    }
    if (o.inbox) {
      const acts = el(r, 'div', 'a4pj-acts');
      const pb = el(acts, 'button', 'a4pj-btn a4pj-small'); setIcon(el(pb, 'span', 'a4pj-ic'), 'folder'); pb.appendText('Project');
      pb.addEventListener('click', (e) => { e.stopPropagation(); this.openProjectPick(t, pb, r); });
      const sb = el(acts, 'button', 'a4pj-btn a4pj-small'); setIcon(el(sb, 'span', 'a4pj-ic'), 'calendar'); sb.appendText('Schedule');
      sb.addEventListener('click', (e) => { e.stopPropagation(); this.openSchedule(t, sb, r); });
    }
    if (o.inProject && !o.inDone && this.expanded.has(t.path)) this.renderSteps(parent, t);
    return r;
  }

  // Drag a project task by its grip: a line shows where it lands; Escape or letting go outside the list puts it back.
  /** @param {PointerEvent} e @param {HTMLElement} grip @param {HTMLElement} row @param {string} grp */
  dragSort(e, grip, row, grp) {
    const list = row.parentElement;
    if (e.button !== 0 || !list) return;
    e.preventDefault(); e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    let on = false; let idx = -1;
    /** @type {HTMLElement | null} */
    let line = null;
    const rows = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll(`.a4pj-task[data-grp="${grp}"]`)]);
    /** @param {PointerEvent} ev */
    const move = (ev) => {
      if (!on && Math.abs(ev.clientY - y0) < 5) return; // a few pixels is a click, not a drag
      if (!on) { on = true; row.addClass('is-dragging'); line = el(list, 'div', 'a4pj-dropline'); }
      const lr = list.getBoundingClientRect();
      const ln = /** @type {HTMLElement} */ (line);
      if (ev.clientX < lr.left || ev.clientX > lr.right || ev.clientY < lr.top - 24 || ev.clientY > lr.bottom + 24) { idx = -1; ln.hide(); return; }
      const rs = rows();
      idx = rs.findIndex((x) => { const b = x.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (idx < 0) idx = rs.length;
      const y = idx < rs.length ? rs[idx].getBoundingClientRect().top : rs[rs.length - 1].getBoundingClientRect().bottom;
      ln.show(); ln.setCssProps({ top: `${y - lr.top + list.scrollTop - 1}px` });
    };
    /** @param {boolean} commit */
    const end = (commit) => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key, true);
      if (line) line.remove();
      row.removeClass('is-dragging');
      if (commit && on && idx >= 0) void this.dropSort(rows().map((x) => x.dataset.path || ''), row.dataset.path || '', idx);
    };
    const up = () => end(true);
    const cancel = () => end(false);
    /** @param {KeyboardEvent} ev */
    const key = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key, true);
  }

  // Writes project_order: the first drag in a list numbers every task in it (nothing jumps), later drags only the moved one.
  /** @param {string[]} paths @param {string} moved @param {number} idx */
  async dropSort(paths, moved, idx) {
    const from = paths.indexOf(moved);
    if (from < 0 || idx === from || idx === from + 1) return;
    const next = paths.filter((p) => p !== moved);
    const at = idx > from ? idx - 1 : idx;
    next.splice(at, 0, moved);
    const byPath = new Map(this.tasks.map((t) => [t.path, t]));
    const list = next.map((p) => byPath.get(p));
    const eng = this.plugin.engine;
    try {
      if (list.some((t) => !t || t.projectOrder == null)) {
        for (const [i, t] of list.entries()) if (t && t.projectOrder !== (i + 1) * 10) await eng.write(t.path, (fm) => { fm.project_order = (i + 1) * 10; });
      } else {
        const others = /** @type {ProjTask[]} */ (list).filter((t) => t.path !== moved).map((t) => /** @type {number} */ (t.projectOrder));
        await eng.write(moved, (fm) => { fm.project_order = orderForInsert(others, at); });
      }
    } catch (err) { console.error('[LifeWorld] sort', err); new Notice(String((err && err.message) || err)); }
    // No render here: the metadata 'changed' event redraws once the new order is read (an early redraw flashed the old one).
  }

  /** @param {HTMLElement} meta @param {ProjTask} t */
  dateChips(meta, t) {
    const today = this.today; const cfg = this.cfg;
    const open = isOpenTask(t, cfg);
    if (isSomeday(t) && open) el(meta, 'span', 'a4pj-chip', 'someday');
    if (t.start && open && (t.recurrenceRaw ? t.start > today : true)) {
      iconChip(meta, 'is-start', `Starts ${shortDay(t.start, today)}${t.startTime ? `, ${timeText(t.startTime)}` : ''}`, 'calendar', t.ext ? null : (c) => this.pickDate(t, 'start', c), 'Start date and time: the first day it shows up. Open the calendar');
    }
    if (t.due && !t.recurrenceRaw) {
      const late = isOverdueTask(t, today, cfg) && t.due < today;
      const d = daysBetween(t.due, today);
      const tm = t.dueTime ? `, ${timeText(t.dueTime)}` : '';
      iconChip(meta, late ? 'is-warn' : (t.due === today ? 'is-today' : 'is-due'), late ? `Due ${shortDay(t.due, today)}${tm} · ${d}d late` : `Due ${shortDay(t.due, today)}${tm}`, 'calendar',
        open && !t.ext ? (c) => this.pickDate(t, 'due', c) : null, 'Due date and time: when it must be done. Open the calendar');
    }
    const missed = t.recurrenceRaw && open && !t.archived ? lastMissedDay(t, today, completedStatusesOf(cfg)) : null;
    if (missed) el(meta, 'span', 'a4pj-chip is-warn', `Missed ${shortDay(missed, today)}`);
    if (t.plannedDay && t.plannedDay !== t.due && !t.recurrenceRaw) el(meta, 'span', 'a4pj-chip' + (t.plannedDay < today && open ? ' is-warn' : ''), `On ${shortDay(t.plannedDay, today)}${t.plannedHalf ? `, ${halfWord(t.plannedHalf)}` : ''}`);
    else if (t.due && t.plannedHalf && !t.dueTime && !t.recurrenceRaw) el(meta, 'span', 'a4pj-chip', halfWord(t.plannedHalf));
    if (t.recurrenceRaw) el(meta, 'span', 'a4pj-chip', `${repeatWords(t.recurrenceRaw).replace(/^Every/, 'repeats every').replace(/^Repeats/, 'repeats')}${t.time ? `, ${timeText(t.time)}` : (t.plannedHalf ? `, ${halfWord(t.plannedHalf)}` : '')}`);
  }

  /** @param {ProjTask} t @param {HTMLElement} row @param {HTMLElement} btn */
  async tick(t, row, btn) {
    const cfg = this.cfg;
    if (row.hasClass('is-busy')) return;
    const today = this.plugin.engine.today();
    if (today !== this.renderedToday) { new Notice('A new day started; the page has been refreshed.'); this.render(true); return; }
    const wasDone = this.justDone.has(t.path) || (!t.recurrenceRaw && !isOpenTask(t, cfg));
    // A row ticked a moment ago: a second click is the same as Undo.
    if (this.justDone.has(t.path) && this.lastUndo && this.lastUndo.path === t.path) { const u = this.lastUndo.undo; this.clearJustDone(t.path); this.plugin.toast.hide(); if (u) await u(); this.render(true); return; }
    row.addClass('is-busy');
    row.toggleClass('is-done', !wasDone);
    btn.toggleClass('is-on', !wasDone); btn.empty(); if (!wasDone) setIcon(btn, 'check');
    const freed = !wasDone && !t.recurrenceRaw ? this.plugin.engine.freedBy(t.path) : [];
    try {
      const w = await this.plugin.completeTask(t, !wasDone);
      if (t.recurrenceRaw) {
        const res = /** @type {{ day: string, done: boolean, next: string | null } | null | undefined} */ (w && w.result);
        const msg = res ? (res.done ? `Done for ${shortDay(res.day, today)}${res.next ? `; next one ${shortDay(res.next, today)}` : ''}` : `Back to open for ${shortDay(res.day, today)}`) : 'Done';
        this.plugin.toast.show(msg, w && w.undo);
      } else if (!wasDone) {
        this.justDone.set(t.path, window.setTimeout(() => { this.clearJustDone(t.path); this.render(); }, UNDO_MS));
        /** @type {{ path: string, undo: (() => Promise<void>) | null } | null} */
        this.lastUndo = { path: t.path, undo: w && w.undo };
        const wu = w && w.undo;
        this.plugin.toast.show(`Done: ${t.title}${unblocksText(freed)}`, wu ? async () => { this.clearJustDone(t.path); await wu(); this.render(true); } : null);
      } else {
        this.plugin.toast.show('Back to open', w && w.undo);
      }
    } catch (err) {
      console.error('[LifeWorld] tick failed', err);
      new Notice(`Could not update "${t.title}". ${errField(err, 'message') || ''}`.trim());
      row.toggleClass('is-done', wasDone);
    } finally { row.removeClass('is-busy'); this.scheduleRender(); }
  }
  /** @param {string} path */
  clearJustDone(path) { const t = this.justDone.get(path); if (t) window.clearTimeout(t); this.justDone.delete(path); if (this.lastUndo && this.lastUndo.path === path) this.lastUndo = null; }

  /** @param {HTMLElement} parent @param {ProjTask} t */
  async renderSteps(parent, t) {
    const box = el(parent, 'div', 'a4pj-steps');
    const steps = await this.plugin.engine.steps(t.path);
    for (const s of steps) {
      const r = el(box, 'div', 'a4pj-step' + (s.done ? ' is-done' : ''));
      const tk = el(r, 'button', 'a4pj-tick a4pj-tick-sm' + (s.done ? ' is-on' : '')); if (s.done) setIcon(tk, 'check');
      tk.setAttr('aria-label', s.done ? 'Mark step not done' : 'Mark step done');
      tk.addEventListener('click', async () => {
        try { const w = await this.plugin.engine.toggleStep(t.path, s.line, !s.done); if (!w.result) new Notice('That step changed in the note; refreshing.'); } catch { new Notice('Could not update that step.'); }
        this.scheduleRender();
      });
      el(r, 'div', 'a4pj-step-t', s.text);
    }
    const add = el(box, 'div', 'a4pj-step-add');
    el(add, 'span', 'a4pj-plus', '+');
    const inp = el(add, 'input'); inp.type = 'text'; inp.placeholder = 'Add a step, press enter'; inp.dataset.focus = `step:${t.path}`;
    inp.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !inp.value.trim()) return;
      e.preventDefault();
      const v = inp.value; inp.value = '';
      try { const w = await this.plugin.engine.addStep(t.path, v); this.plugin.toast.show('Step added', w.undo); } catch { new Notice('Could not add that step.'); inp.value = v; }
      this.scheduleRender();
    });
  }

  /* ---- Inbox ---------------------------------------------------------------- */

  /** @param {HTMLElement} page */
  renderInbox(page) {
    const cfg = this.cfg;
    this.head(page, [['/ Projects', () => this.go({ page: 'overview' })]], 'Inbox');
    this.quickAdd(page, { placeholder: 'Capture something (no project or date needed)' });
    const list = this.tasks.filter((t) => isInboxTask(t, cfg) || (this.justDone.has(t.path) && !t.projectLink && !t.plannedDay))
      .sort((a, b) => (isBlockedTask(a) - isBlockedTask(b)) || priorityWeight(b.priority, cfg) - priorityWeight(a.priority, cfg) || String(b.dateCreated || '').localeCompare(String(a.dateCreated || '')) || a.title.localeCompare(b.title));
    const lb = el(page, 'div', 'a4pj-lbar');
    el(lb, 'span', 'a4pj-kicker', 'No project, no date'); el(lb, 'span', 'a4pj-count', String(list.length));
    if (!list.length) el(page, 'div', 'a4pj-empty', 'Inbox empty. Nice.');
    const box = el(page, 'div', 'a4pj-list a4pj-inbox');
    for (const t of list) this.taskRow(box, t, { inbox: true });
  }

  /* ---- popovers -------------------------------------------------------------- */

  /** @param {HTMLElement | null | undefined} row */
  leave(row) { if (row) row.addClass('is-leaving'); }

  /** @param {ProjTask} t @param {string} key @param {HTMLElement} anchor */
  pickDate(t, key, anchor) {
    openWhenPicker(anchor, { ...whenPickerOpts(t, key, this.today), ...this.popOpts(),
      onSave: async (r) => {
        try {
          const w = await saveWhen(this.plugin.engine, t, key, r);
          this.plugin.toast.show(whenToast(t, key, r, this.today), w && w.undo);
        } catch (e) { new Notice(String(errField(e, 'message') || e)); }
        this.scheduleRender();
      },
    });
  }

  /** @param {ProjTask} t @param {HTMLElement} anchor @param {HTMLElement} [row] */
  openSchedule(t, anchor, row) {
    const today = this.today;
    new Pop(anchor, `Schedule · ${t.title}`, (box, pop) => {
      const tom = addDays(today, 1);
      /** @param {string} d @param {string | null} h */
      const place = async (d, h) => {
        pop.close();
        try {
          const w = await this.plugin.placeTask(t, d, h, this.tasks.filter((x) => !x.archived));
          if (w) { this.leave(row); this.plugin.toast.show(`On ${shortDay(d, today)}${h ? `, ${halfWord(h)}` : ''}${w.dropsTime ? `. ${timeText(w.dropsTime)} time taken off` : ''}`, w.undo); }
        } catch (e) { console.error(e); const plain = e && typeof e === 'object' && 'plain' in e ? e.plain : null; new Notice(plain ? String(plain) : 'That did not work. Nothing was changed.'); }
        this.scheduleRender();
      };
      for (const [label, d, h] of /** @type {[string, string, string | null][]} */ ([['Today morning', today, 'am'], ['Today afternoon', today, 'pm'], ['Tomorrow morning', tom, 'am'], ['Tomorrow afternoon', tom, 'pm'], ['Any time today', today, null]])) {
        const b = el(box, 'button', 'a4pj-pop-q'); el(b, 'span', null, label); el(b, 'span', 'a4pj-k', `${WEEKDAYS_SHORT[weekdayOf(d)]} ${partsOf(d).d}`);
        b.addEventListener('click', () => place(d, h));
      }
      const other = el(box, 'button', 'a4pj-pop-q'); el(other, 'span', null, 'Another day…'); el(other, 'span', 'a4pj-k', 'calendar');
      other.addEventListener('click', () => { pop.close(); openDatePicker(anchor, { title: `Put it on · ${t.title}`, value: t.plannedDay, today, ...this.popOpts(), allowClear: false, onPick: (d) => { if (d) place(d, t.plannedHalf || null); } }); });
      // Someday (mockup approved 2026-10-06): no day, kept for later.
      // A task with a due date asks first: the due date comes off too.
      if (!isSomeday(t)) {
        const sd = el(box, 'button', 'a4pj-pop-q a4pj-pop-someday'); el(sd, 'span', null, 'Someday'); el(sd, 'span', 'a4pj-k', 'no day, kept for later');
        const go = async () => {
          pop.close();
          try { const w = await this.plugin.engine.someday(t.path); this.leave(row); this.plugin.toast.show(t.due ? 'Moved to Someday. The due date was taken off' : 'Moved to Someday', w.undo); }
          catch (e) { console.error(e); new Notice('That did not work. Nothing was changed.'); }
          this.scheduleRender();
        };
        sd.addEventListener('click', () => {
          if (!t.due) { go(); return; }
          box.empty();
          el(box, 'div', 'a4pj-pop-title', `Someday · ${t.title}`);
          el(box, 'div', 'a4pj-pop-note', `Due ${shortDay(t.due, today)}${t.dueTime ? `, ${timeText(t.dueTime)}` : ''}. Someday takes the due date off too, so it no longer sits on a day${t.dueTime && t.reminderSet != null ? ' or rings' : ''}.`);
          const yes = el(box, 'button', 'a4pj-wp-save a4pj-pop-go', 'Move to Someday'); yes.addEventListener('click', go);
          const no = el(box, 'button', 'a4pj-pop-q'); el(no, 'span', null, 'Keep the due date'); no.addEventListener('click', () => { pop.close(); this.openSchedule(t, anchor, row); });
          pop.place(); yes.focus();
        });
      }
      el(box, 'div', 'a4pj-pop-sep');
      for (const [k, lab] of [['start', 'Starts'], ['due', 'Due']]) {
        const r2 = el(box, 'div', 'a4pj-pop-row');
        el(r2, 'label', null, lab);
        const v = k === 'due' ? t.due : t.start;
        const vt = k === 'due' ? t.dueTime : t.startTime;
        const db = el(r2, 'button', 'a4pj-pick' + (v ? '' : ' is-dash')); setIcon(el(db, 'span', 'a4pj-ic'), 'calendar'); db.appendText(v ? `${shortDay(v, today)}${vt ? `, ${timeText(vt)}` : ''}` : 'Pick a date');
        db.addEventListener('click', (e) => { e.stopPropagation(); pop.close(); this.pickDate(t, k, anchor); });
      }
      el(box, 'div', 'a4pj-pop-note', 'Starts = the first day it shows up. Due = when it must be done; a due time rings.');
      if (t.plannedDay) {
        el(box, 'div', 'a4pj-pop-sep');
        const u = el(box, 'button', 'a4pj-pop-q'); el(u, 'span', null, 'Unschedule'); el(u, 'span', 'a4pj-k', t.due ? (planning.setsDue ? 'no day, no due date' : 'its due date stays') : 'no day');
        u.addEventListener('click', async () => { pop.close(); try { const w = await this.plugin.engine.unschedule(t.path); this.plugin.toast.show(unscheduledText(t), w.undo); } catch { new Notice('Could not unschedule it.'); } this.scheduleRender(); });
      }
    }, this.popOpts());
  }

  /** @param {ProjTask} t @param {HTMLElement} anchor @param {HTMLElement} [row] @param {() => void} [onDone] */
  openProjectPick(t, anchor, row, onDone) {
    new Pop(anchor, `Move to project · ${t.title}`, (box, pop) => {
      const find = el(box, 'input', 'a4pj-input a4pj-find'); find.type = 'text'; find.placeholder = 'Find a project';
      const host = el(box, 'div', 'a4pj-pop-list');
      /** @param {ProjNote | AreaNote | null} p */
      const choose = async (p) => {
        pop.close();
        try {
          const w = await this.plugin.engine.setProject(t.path, p ? p.path : null);
          if (p) this.leave(row);
          this.plugin.toast.show(p ? `Moved to ${p.name}` : 'Back to the Inbox', w.undo);
        } catch { new Notice('Could not move it.'); }
        if (onDone) onDone(); else this.scheduleRender();
      };
      const draw = () => {
        host.empty();
        const q = find.value.trim().toLowerCase();
        const n = this.plugin.engine.collectNotes();
        for (const g of projectPickGroups([...n.areas, ...n.projects], q, (p) => isOpenProject(p) && p.status !== 'backlog', (a, b) => (a.status !== 'active') - (b.status !== 'active') || a.name.localeCompare(b.name))) {
          el(host, 'div', 'a4pj-grp', g.label);
          for (const p of g.notes) projectPickRow(host, p, t.projectKey, choose);
        }
        if (t.projectLink) { el(host, 'div', 'a4pj-pop-sep'); const nb = el(host, 'button', 'a4pj-pop-q'); el(nb, 'span', null, 'No project (back to Inbox)'); nb.addEventListener('click', () => choose(null)); }
      };
      find.addEventListener('input', draw);
      find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = /** @type {HTMLElement | null} */ (host.querySelector('.a4pj-pop-q')); if (b) b.click(); } });
      draw();
    }, { ...this.popOpts(), cls: 'is-wide' });
  }
}

/* ========================================================================== *
 * The task card: shown above a task note in the normal note view.
 * Obsidian's Properties list and the inline title are hidden on task notes
 * (display only, a class on the view); "All properties" brings them back.
 * The note itself is never changed by showing the card.
 * ========================================================================== */

/** @typedef {{ undo?: (() => Promise<unknown>) | null, result?: unknown } | null | undefined} ActResult */
/** @typedef {(fn: () => Promise<ActResult>, msg?: string | ((w: ActResult) => string)) => Promise<void>} CardAct */
/** @typedef {{ narrow: boolean, host: HTMLElement }} CardPopOpts */
class TaskCardManager {
  /** @param {ProjectsPlugin} plugin */
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    /** @type {WeakMap<MarkdownView, boolean>} */
    this.showProps = new WeakMap(); // view -> true when "All properties" is open
    /** @type {Map<MarkdownView, MutationObserver>} */
    this.observers = new Map();     // view -> MutationObserver (Reading view is drawn lazily)
    /** @type {number | null} */
    this.timer = null;
  }
  start() {
    const p = this.plugin;
    const later = () => this.schedule();
    p.registerEvent(this.app.workspace.on('layout-change', later));
    p.registerEvent(this.app.workspace.on('file-open', later));
    p.registerEvent(this.app.workspace.on('active-leaf-change', later));
    p.registerEvent(this.app.workspace.on('resize', later));
    // Another task changing can change this card's Blocked by / Blocks rows.
    p.registerEvent(this.app.metadataCache.on('changed', (f) => { if (this.shownPaths().has(f.path)) this.schedule(); else if (f.path.startsWith(vaultFolders.projects + '/')) this.schedule(); else if (f.path.startsWith(vaultFolders.tasks + '/') && this.anyTaskShown()) this.schedule(); }));
    p.registerEvent(this.app.vault.on('delete', () => { if (this.anyTaskShown()) this.schedule(); }));
    p.registerEvent(this.app.vault.on('rename', later));
    this.refreshAll();
  }
  stop() {
    if (this.timer) window.clearTimeout(this.timer);
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) this.clear(/** @type {MarkdownView} */ (leaf.view));
    for (const o of this.observers.values()) o.disconnect();
    this.observers.clear();
  }
  // A view's card host that has no card yet (e.g. Reading view drawn just now).
  /** @param {MarkdownView} view */
  missing(view) { return this.hosts(view).some((h) => !h.parent.querySelector(':scope > .a4pj-card')); }
  /** @param {MarkdownView} view */
  watch(view) {
    if (this.observers.has(view) || typeof MutationObserver === 'undefined') return;
    const o = new MutationObserver(() => { if (view.file && view.containerEl.hasClass('a4pj-task-note') && this.missing(view)) this.refresh(view); });
    o.observe(view.contentEl, { childList: true, subtree: true });
    this.observers.set(view, o);
  }
  schedule() { if (this.timer) window.clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.timer = null; this.refreshAll(); }, 120); }
  anyTaskShown() { return this.app.workspace.getLeavesOfType('markdown').some((l) => l.view && l.view.containerEl && l.view.containerEl.hasClass('a4pj-task-note')); }
  shownPaths() { /** @type {Set<string>} */ const s = new Set(); for (const l of this.app.workspace.getLeavesOfType('markdown')) { const v = /** @type {MarkdownView} */ (l.view); if (v && v.file) s.add(v.file.path); } return s; }

  refreshAll() {
    /** @type {Set<unknown>} */
    const live = new Set(this.app.workspace.getLeavesOfType('markdown').map((l) => l.view));
    for (const [v, o] of this.observers) if (!live.has(v)) { o.disconnect(); this.observers.delete(v); }
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const v = leaf.view;
      if (!(v instanceof MarkdownView)) continue;
      try { this.refresh(v); } catch (e) { console.error('[LifeWorld] task card failed', e); }
    }
  }

  /** @param {MarkdownView | null | undefined} view */
  clear(view) {
    if (!view || !view.containerEl) return;
    const o = this.observers.get(view); if (o) { o.disconnect(); this.observers.delete(view); }
    view.containerEl.removeClass('a4pj-task-note', 'a4pj-hide-props', 'a4pj-builtin');
    view.containerEl.querySelectorAll('.a4pj-card').forEach((c) => c.remove());
  }

  /** @param {MarkdownView} view */
  hosts(view) {
    /** @type {{ mode: string, parent: Element, before: Node | null }[]} */
    const out = [];
    const sizer = view.contentEl.querySelector('.markdown-source-view .cm-sizer');
    if (sizer) {
      const content = sizer.querySelector(':scope > .cm-contentContainer');
      out.push({ mode: 'source', parent: sizer, before: content || sizer.firstChild });
    }
    const ps = view.contentEl.querySelector('.markdown-reading-view .markdown-preview-sizer');
    if (ps) {
      const header = ps.querySelector(':scope > .mod-header');
      if (header) out.push({ mode: 'preview', parent: header, before: null });
      else out.push({ mode: 'preview', parent: ps, before: ps.firstChild });
    }
    return out;
  }

  /** @param {MarkdownView} view */
  refresh(view) {
    const file = view.file;
    const engine = this.plugin.engine;
    if (!file || !engine.isTaskFile(file)) { this.clear(view); return; }
    const c = view.containerEl;
    c.addClass('a4pj-task-note');
    this.watch(view);
    c.toggleClass('a4pj-hide-props', this.plugin.settings.hideProps && !this.showProps.get(view));
    c.toggleClass('a4pj-builtin', this.plugin.usesBuiltIn());
    for (const h of this.hosts(view)) {
      let card = /** @type {HTMLElement | null} */ (h.parent.querySelector(':scope > .a4pj-card'));
      if (!card) { card = createDiv({ cls: 'a4pj-card a4pj-root-card' }); h.parent.insertBefore(card, h.before); }
      else if (h.before && card.nextSibling !== h.before) h.parent.insertBefore(card, h.before);
      const ae = /** @type {HTMLInputElement | null} */ (document.activeElement);
      if (ae && card.contains(ae) && (ae.isContentEditable || (ae.tagName === 'INPUT' && ae.value))) continue; // never redraw under the cursor
      this.render(card, view, file);
    }
    // A card left in a host that is gone from this file's view.
    /** @type {NodeListOf<HTMLElement>} */ (c.querySelectorAll('.a4pj-card')).forEach((x) => { if (x.dataset.path && x.dataset.path !== file.path) x.remove(); });
  }

  // Redrawing empties the card first. On a short note the page then has
  // nothing to scroll for a moment, the browser sets the scroll back to the
  // top, and it stays there once the card is back. Holding the card's height
  // while it is redrawn keeps the page exactly where it was.
  /** @param {HTMLElement} card @param {MarkdownView} view @param {TFile} file */
  render(card, view, file) {
    const hold = card.isConnected ? card.offsetHeight : 0;
    if (hold) card.style.minHeight = `${hold}px`;
    try { this.draw(card, view, file); } finally { card.style.removeProperty('min-height'); }
  }

  /** @param {HTMLElement} card @param {MarkdownView} view @param {TFile} file */
  draw(card, view, file) {
    const plugin = this.plugin; const engine = plugin.engine;
    const cfg = engine.cfg(); const today = engine.today();
    const fm = engine.fm(file);
    const inArchive = file.path.startsWith(`${cfg.archiveFolder}/`);
    const t = readTask(fm, file.path, file.basename, cfg, inArchive);
    if (!t) { card.remove(); return; }
    const cache = this.app.metadataCache.getFileCache(file);
    const items = ((cache && cache.listItems) || []).filter((li) => li.task !== undefined && li.parent < 0);
    t.steps = { total: items.length, done: items.filter((li) => li.task !== ' ').length };
    card.empty();
    card.dataset.path = file.path;
    const narrow = view.contentEl.clientWidth > 0 && view.contentEl.clientWidth <= NARROW_WIDTH;
    card.toggleClass('is-narrow', narrow);
    setCardAccent(card, plugin.app);
    const popOpts = { narrow, host: view.contentEl };
    const project = engine.noteForKey(t.projectKey); // a project or an area (a loose task)
    const open = isOpenTask(t, cfg);
    const done = !t.recurrenceRaw && !open;
    const refresh = () => this.schedule();
    /** @type {CardAct} */
    const act = async (fn, msg) => { try { const w = await fn(); if (msg) plugin.toast.show(typeof msg === 'function' ? msg(w) : msg, w && w.undo); } catch (e) { console.error('[LifeWorld] card', e); const er = /** @type {{ plain?: string, message?: string } | null} */ (e && typeof e === 'object' ? e : null); new Notice(String((er && (er.plain || er.message)) || e)); } refresh(); };

    // crumb + buttons
    const bar = el(card, 'div', 'a4pj-card-bar');
    const cr = el(bar, 'div', 'a4pj-crumb');
    // The Projects pages switched off (section 1): the crumb is plain text and the project opens its note.
    if (plugin.pagesOff) cr.appendText('/ Projects');
    else { const b1 = el(cr, 'button', null, '/ Projects'); b1.addEventListener('click', () => plugin.openProjects({ page: 'overview' })); }
    cr.appendText(' / ');
    if (project) { const b2 = el(cr, 'button', null, project.name); b2.addEventListener('click', () => (plugin.pagesOff ? this.app.workspace.openLinkText(project.path, '', false) : plugin.openProject(project.path))); }
    else if (t.projectKey) cr.appendText(t.project || t.projectKey);
    else if (plugin.pagesOff) cr.appendText('Inbox');
    else { const b3 = el(cr, 'button', null, 'Inbox'); b3.addEventListener('click', () => plugin.openProjects({ page: 'inbox' })); }
    cr.appendText(inArchive ? ' / Task (archived)' : ' / Task');
    const acts = el(bar, 'div', 'a4pj-actions');
    if (plugin.plannerOn()) el(acts, 'button', 'a4pj-btn', 'Open in Planner').addEventListener('click', () => plugin.openPlanner(null));
    if (plugin.todayOn()) el(acts, 'button', 'a4pj-btn', 'Show on Today').addEventListener('click', () => { if (t.plannedDay !== today && !(t.recurrenceRaw && taskOnDay(t, today))) new Notice('Not on today yet: choose a day to put it there.'); plugin.openToday(); });

    // tick + name
    const top = el(card, 'div', 'a4pj-card-top');
    const canceled = done && statusString(/** @type {Fm} */ (fm)[cfg.F.status]) === 'closed'; // shown as Canceled
    const big = el(top, 'button', 'a4pj-bigtick' + (done ? ' is-on' : '') + (canceled ? ' is-canceled' : ''));
    if (done) setIcon(big, canceled ? 'x' : 'check');
    big.setAttr('aria-label', canceled ? 'Set back to open' : done ? 'Mark not done' : (t.recurrenceRaw ? 'Mark this occurrence done' : 'Mark done'));
    big.addEventListener('click', () => { const freed = !done && !t.recurrenceRaw ? engine.freedBy(t.path) : []; act(() => plugin.completeTask(t, !done), (w) => {
      if (t.recurrenceRaw) { const r = /** @type {{ day: string, done: boolean, next: string | null } | null | undefined} */ (w && w.result); return r ? (r.done ? `Done for ${shortDay(r.day, today)}${r.next ? `; next one ${shortDay(r.next, today)}` : ''}` : `Back to open for ${shortDay(r.day, today)}`) : 'Done'; }
      return done ? 'Back to open' : `Done: ${t.title}${unblocksText(freed)}`;
    }); });
    const name = el(top, 'div', 'a4pj-tname' + (canceled ? ' is-canceled' : done ? ' is-done' : ''), t.title);
    name.contentEditable = 'true'; name.spellcheck = false; name.setAttr('aria-label', 'Task name'); name.setAttr('role', 'textbox');
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } if (e.key === 'Escape') { name.textContent = t.title; name.blur(); } });
    name.addEventListener('blur', () => { const v = (name.textContent || '').replace(/\s+/g, ' ').trim(); if (v && v !== t.title) act(() => engine.rename(t.path, v), 'Renamed'); else name.textContent = t.title; });

    const f = el(card, 'div', 'a4pj-fields');
    /** @param {string} lab */
    const row = (lab) => { el(f, 'div', 'a4pj-lab', lab); return el(f, 'div', 'a4pj-val'); };
    // Project
    const pb = el(row('Project'), 'button', 'a4pj-pick'); setIcon(el(pb, 'span', 'a4pj-ic'), 'folder');
    pb.appendText(project ? project.name : (t.projectKey ? t.project || t.projectKey : 'No project (Inbox)')); setIcon(el(pb, 'span', 'a4pj-ic a4pj-caret'), 'chevron-down');
    pb.addEventListener('click', (e) => { e.stopPropagation(); this.projectPick(t, pb, popOpts, refresh); });
    // Status
    const ss = el(row('Status'), 'div', 'a4pj-seg a4pj-stseg');
    const stOf = statusString(/** @type {Fm} */ (fm)[cfg.F.status]);
    for (const [k, lab] of [['open', 'Open'], ['in-progress', 'In progress'], ['blocked', 'Waiting'], ['closed', 'Canceled']]) {
      if (!cfg.statuses.some((s) => s.value === k)) continue;
      const b = el(ss, 'button', stOf === k ? 'is-on' : '', lab);
      b.dataset.st = k;
      b.addEventListener('click', () => { if (stOf !== k) act(() => engine.setStatus(t.path, k), `Status: ${lab}`); });
    }
    // Priority
    const ps = el(row('Priority'), 'div', 'a4pj-prisel');
    for (const pr of [...cfg.priorities].sort((a, b) => b.weight - a.weight)) {
      const b = el(ps, 'button', String(t.priority) === pr.value ? 'is-on' : '');
      priorityChip(b, pr.value, cfg);
      b.setAttr('aria-pressed', String(String(t.priority) === pr.value));
      b.addEventListener('click', () => { if (String(t.priority) !== pr.value) act(() => engine.setProperty(t.path, 'priority', pr.value), `Priority: ${pr.label}`); });
    }
    // When (day + half)
    const vw = row('When');
    if (t.recurrenceRaw) el(vw, 'span', 'a4pj-muted', 'by its repeat');
    else {
      const wb = el(vw, 'button', 'a4pj-pick' + (t.plannedDay ? (t.plannedDay < today && open ? ' is-late' : '') : ' is-dash'));
      setIcon(el(wb, 'span', 'a4pj-ic'), 'calendar');
      wb.appendText(t.plannedDay ? (t.due && t.due === t.plannedDay ? `${shortDay(t.plannedDay, today)} (its due day)` : shortDay(t.plannedDay, today)) : 'Not planned');
      wb.addEventListener('click', (e) => {
        e.stopPropagation();
        openDatePicker(wb, { title: `When · ${t.title}`, value: t.plannedDay, today, ...popOpts, allowClear: !!t.plannedDay,
          note: planning.setsDue ? 'The day you pick becomes its due date (same as the Planner).' : (t.due ? 'The day to do it (Today and the Planner). Its due date stays.' : 'The day to do it (Today and the Planner).'),
          onPick: (d) => act(async () => d ? plugin.placeTask(t, d, t.plannedHalf || null, engine.collectTasks(false)) : engine.unschedule(t.path), d ? `On ${shortDay(d, today)}` : unscheduledText(t)) });
      });
    }
    // A clock time on Due (or a repeating task's start) picks the half itself:
    // the buttons give way to one line saying so (change it on Due / Starts).
    if (t.time) {
      const ln = el(vw, 'span', 'a4pj-auto');
      setIcon(el(ln, 'span', 'a4pj-ic'), 'clock');
      ln.appendText(`${halfOfTime(t.time) === 'am' ? 'Morning' : 'Afternoon'}, from the ${timeText(t.time)} ${t.recurrenceRaw ? 'start' : 'due'} time`);
    } else {
      const hs = el(vw, 'div', 'a4pj-seg a4pj-halfseg');
      for (const [k, lab] of /** @type {[string, string][]} */ ([['am', 'Morning'], ['pm', 'Afternoon'], ['', 'Any time']])) {
        const b = el(hs, 'button', (t.plannedHalf || '') === k ? 'is-on' : '', lab);
        b.dataset.half = k || 'any';
        b.addEventListener('click', () => {
          if ((t.plannedHalf || '') === k) return;
          const half = k || null;
          if (t.recurrenceRaw) act(() => engine.write(t.path, (x) => { if (half) x.planned_half = half; else delete x.planned_half; }), lab);
          else act(() => plugin.placeTask(t, t.plannedDay || today, half, engine.collectTasks(false)), `${t.plannedDay ? shortDay(t.plannedDay, today) : 'Today'}, ${lab.toLowerCase()}`);
        });
      }
    }
    // Starts / Due
    // Starts / Due: a date and an optional clock time (task times v3). The
    // button opens the picker; the box understands plain words and shows what
    // it understood under it before Enter saves.
    for (const [k, lab, help] of /** @type {[string, string, string][]} */ ([['start', 'Starts', 'first day it shows up'], ['due', 'Due', 'must be done by']])) {
      if (k === 'due' && t.recurrenceRaw && !t.due) continue;
      const v = row(lab);
      const val = k === 'due' ? t.due : t.start;
      const tm = k === 'due' ? t.dueTime : t.startTime;
      const late = k === 'due' && val && val < today && open && !t.recurrenceRaw;
      const dueToday = k === 'due' && val === today && open && !t.recurrenceRaw;
      const b = el(v, 'button', 'a4pj-pick' + (val ? '' : ' is-dash') + (late ? ' is-late' : '') + (dueToday ? ' is-today' : '') + (k === 'start' && val ? ' is-set' : ''));  // a due time is shown plainly; the bell next to it carries the colour (reminder mockup)
      setIcon(el(b, 'span', 'a4pj-ic'), 'calendar'); b.appendText(val ? `${lab} ${shortDay(val, today)}${tm ? `, ${timeText(tm)}` : ''}` : 'Pick a date');
      b.setAttr('aria-label', `${lab} date and time, open the calendar (${help})`);
      /** @param {WhenPick | null} r */
      const save = (r) => act(() => saveWhen(engine, t, k, r), whenToast(t, k, r, today));
      b.addEventListener('click', (e) => { e.stopPropagation(); openWhenPicker(b, { ...whenPickerOpts(t, k, today), ...popOpts, onSave: save }); });
      const tyw = el(v, 'span', 'a4pj-tyw');
      const ty = el(tyw, 'input', 'a4pj-typed'); ty.type = 'text'; ty.placeholder = k === 'start' ? 'type: monday 9am' : 'type: tomorrow at 4pm'; ty.setAttr('aria-label', `Type a ${lab.toLowerCase()} date and time`);
      const pv = el(tyw, 'div', 'a4pj-typed-pv'); pv.setAttr('aria-live', 'polite');
      const parse = () => parseWhen(ty.value, today, { day: val, time: tm }, k);
      const upd = () => {
        const r = parse();
        pv.empty(); pv.toggleClass('is-on', !!r); pv.toggleClass('is-err', !!(r && r.error));
        if (!r) return;
        pv.appendText(whenPreview(r, k, today, !!t.recurrenceRaw, reminderAfter(t, k, r)));
        if (!r.error) el(pv, 'span', 'a4pj-enter', 'Enter to save');
      };
      ty.addEventListener('input', upd);
      ty.addEventListener('blur', () => pv.removeClass('is-on'));
      ty.addEventListener('focus', upd);
      ty.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { ty.value = ''; upd(); return; }
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const r = parse();
        if (!r || r.error) { upd(); return; }
        ty.value = ''; upd(); ty.blur(); // saved: the box empties so the card can redraw with the new value
        save({ day: /** @type {string} */ (r.day), time: r.time, half: r.time ? undefined : (r.half || undefined) });
      });
      if (val && !(k === 'start' && t.recurrenceRaw)) {
        const x = el(v, 'button', 'a4pj-x'); setIcon(x, 'x');
        const what = `Remove the ${lab === 'Due' ? 'due' : 'start'} date${tm ? ' and its time' : ''}`;
        x.setAttr('aria-label', what); x.setAttr('title', what);
        x.addEventListener('click', () => save(null));
      }
      // Only a due time rings (a repeating task's start time rings each time it
      // comes round). The bell says when, and is the button to change it.
      const rings = k === (t.recurrenceRaw ? 'start' : 'due');
      if (rings && val && open && !inArchive) {
        if (tm) this.bellButton(v, t, k, val, tm, popOpts, act);
        else el(v, 'span', 'a4pj-rem-hint', 'add a time to set a reminder');
      } else if (tm && !rings) b.setAttr('title', "A start time doesn't ring; reminders ring at the due time.");
    }
    // Repeats
    const rb = el(row('Repeats'), 'button', 'a4pj-pick' + (t.recurrenceRaw ? '' : ' is-dash'), repeatWords(t.recurrenceRaw));
    rb.addEventListener('click', (e) => { e.stopPropagation(); this.repeatPick(t, rb, popOpts, act); });
    // Blocked by / Blocks (dependencies mockup round 4)
    this.depRow(row('Blocked by'), t, 'by', popOpts, act);
    this.depRow(row('Blocks'), t, 'blocks', popOpts, act);
    const ob = open && !inArchive ? engine.openBlockers({ path: t.path, blockedBy: t.blockedBy }) : [];
    if (ob.length) { const bn = el(card, 'div', 'a4pj-blocked-note'); setIcon(el(bn, 'span', 'a4pj-ic'), 'lock'); el(bn, 'span', null, `Waiting on ${ob.map((b) => b.title).join(' and ')}. Shown dimmed and lower in lists until then.`); }
    // small meta + all properties
    const sm = el(card, 'div', 'a4pj-small-meta');
    el(sm, 'span', null, t.dateCreated ? `Created ${longDay(t.dateCreated)}` : 'Created: not recorded');
    el(sm, 'span', null, t.recurrenceRaw ? `${t.completeInstances.length} done so far` : (t.completedDate ? `${canceled ? 'Canceled' : 'Completed'} ${longDay(t.completedDate)}` : 'Not completed'));
    const steps = /** @type {{ total: number, done: number }} */ (t.steps);
    if (steps.total) el(sm, 'span', null, `Steps ${steps.done}/${steps.total} (the tick boxes in the note)`);
    if (plugin.settings.hideProps) {
      const n = Object.keys(fm || {}).length;
      const showing = !!this.showProps.get(view);
      const pl2 = el(sm, 'button', 'a4pj-linkbtn', showing ? 'Hide all properties' : `All properties (${n})`);
      pl2.addEventListener('click', () => { this.showProps.set(view, !showing); this.refresh(view); });
    }
    // add a step
    const add = el(card, 'div', 'a4pj-step-add');
    el(add, 'span', 'a4pj-plus', '+');
    const ai = el(add, 'input'); ai.type = 'text'; ai.placeholder = steps.total ? 'Add a step, press Enter (steps are the tick boxes below)' : 'Add a step, press Enter';
    ai.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !ai.value.trim()) return;
      e.preventDefault();
      const v = ai.value; ai.value = '';
      await act(() => engine.addStep(t.path, v), 'Step added');
    });
  }

  // The bell next to Due (reminder setup mockup): "4:15 PM · 15 min before",
  // or a dashed "No reminder". A click lists the choices with the time each
  // would ring; Other… takes typed words ("2 hours").
  /** @param {HTMLElement} parent @param {ProjTask} t @param {string} k @param {string} day @param {string} tm @param {CardPopOpts} popOpts @param {CardAct} act */
  bellButton(parent, t, k, day, tm, popOpts, act) {
    const engine = this.plugin.engine;
    const cur = t.reminderSet;
    const each = k === 'start' ? ' each time' : '';
    const b = el(parent, 'button', 'a4pj-bell' + (cur == null ? ' is-none' : ''));
    setIcon(el(b, 'span', 'a4pj-ic'), cur == null ? 'bell-off' : 'bell');
    b.appendText(cur == null ? 'No reminder' : `${ringText(day, tm, cur)}${cur ? ` · ${reminderWords(cur)}` : ' · at the time'}`);
    setIcon(el(b, 'span', 'a4pj-ic a4pj-caret'), 'chevron-down');
    b.setAttr('aria-label', cur == null ? 'No reminder. Change the reminder' : `Reminder at ${ringText(day, tm, cur)}${each}. Change the reminder`);
    b.setAttr('aria-haspopup', 'true');
    /** @param {number | null} n */
    const set = (n) => act(() => engine.setReminder(t.path, n), n == null ? 'No reminder' : `Reminder: ${reminderWords(n).toLowerCase()}${each}`);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      new Pop(b, null, (box, pop) => {
        box.addClass('a4pj-bellmenu');
        /** @param {string} label @param {number | null} n @param {string | null} k2 */
        const item = (label, n, k2) => {
          const q = el(box, 'button', 'a4pj-pop-q' + (cur === n ? ' is-cur' : ''));
          el(q, 'span', null, label); if (k2) el(q, 'span', 'a4pj-k', k2);
          q.addEventListener('click', () => { pop.close(); if (cur !== n) set(n); });
        };
        item('No reminder', null, null);
        el(box, 'div', 'a4pj-pop-sep');
        for (const n of REMINDER_CHOICES) item(n ? reminderWords(n) : 'At the time', n, ringText(day, tm, n));
        if (cur != null && !REMINDER_CHOICES.includes(cur)) item(reminderWords(cur), cur, ringText(day, tm, cur));
        el(box, 'div', 'a4pj-pop-sep');
        const oth = el(box, 'button', 'a4pj-pop-q'); el(oth, 'span', null, 'Other…');
        oth.addEventListener('click', () => {
          oth.remove();
          const w = el(box, 'div', 'a4pj-wp-other');
          const oi = el(w, 'input', 'a4pj-input a4pj-wp-otherin'); oi.type = 'text'; oi.placeholder = '2 hours'; oi.setAttr('aria-label', 'How long before');
          const out = el(w, 'span', 'a4pj-wp-otherout');
          el(box, 'div', 'a4pj-wp-remhelp', 'Type minutes, hours or days, e.g. "45 min", "2 hours", "3 days". Enter saves.');
          oi.addEventListener('input', () => { const n = parseReminderText(oi.value); out.toggleClass('is-err', n == null && !!oi.value.trim()); out.setText(n == null ? (oi.value.trim() ? "Didn't catch that" : '') : `before = ${ringText(day, tm, n)}`); });
          oi.addEventListener('keydown', (e2) => { if (e2.key !== 'Enter' || e2.isComposing) return; e2.preventDefault(); const n = parseReminderText(oi.value); if (n == null) return; pop.close(); set(n); });
          oi.focus(); pop.place();
        });
      }, { ...popOpts, cls: 'is-bell' });
    });
    return b;
  }

  // mode 'by': this task's own blockedBy. mode 'blocks': worked out from the
  // other tasks; adding or removing there writes the OTHER task's blockedBy.
  /** @param {HTMLElement} host @param {ProjTask} t @param {string} mode @param {CardPopOpts} popOpts @param {CardAct} act */
  depRow(host, t, mode, popOpts, act) {
    const engine = this.plugin.engine;
    const box = el(host, 'div', 'a4pj-deps');
    /** @type {{ path: string | null, title: string, holds: boolean, missing?: boolean, link?: string }[]} */
    const list = mode === 'by' ? engine.blockerEntries(t.path) : engine.waitingOn(t.path);
    if (!list.length) el(box, 'span', 'a4pj-muted', mode === 'by' ? 'Nothing' : 'No task waits on this');
    for (const x of list) {
      const d = el(box, 'span', 'a4pj-dep' + (x.missing ? ' is-missing' : (x.holds ? '' : ' is-done')));
      if (mode === 'by') el(d, 'span', 'a4pj-dep-st', x.missing ? 'gone' : (x.holds ? 'open' : '✓ done'));
      const a = el(d, x.path ? 'a' : 'span', 'a4pj-dep-t', x.title);
      const xp = x.path;
      if (xp) { a.setAttr('role', 'link'); a.tabIndex = 0; a.addEventListener('click', () => this.plugin.openFile(xp)); a.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.plugin.openFile(xp); }); }
      if (x.missing) d.setAttr('aria-label', 'That task note no longer exists; it blocks nothing');
      const rm = el(d, 'button', 'a4pj-x'); setIcon(rm, 'x'); rm.setAttr('aria-label', `Remove ${x.title}`);
      rm.addEventListener('click', () => act(() => (mode === 'by' ? engine.removeBlocker(t.path, x.path, x.link) : engine.removeBlocker(/** @type {string} */ (x.path), t.path)), 'Removed'));
    }
    const add = el(box, 'button', 'a4pj-dep-add', mode === 'by' ? '+ Waiting on…' : '+ Add a task that waits on this');
    add.addEventListener('click', (e) => { e.stopPropagation(); this.depPick(t, mode, add, popOpts, act); });
  }

  /** @param {ProjTask} t @param {string} mode @param {HTMLElement} anchor @param {CardPopOpts} popOpts @param {CardAct} act */
  depPick(t, mode, anchor, popOpts, act) {
    const engine = this.plugin.engine; const cfg = engine.cfg();
    new Pop(anchor, mode === 'by' ? `${t.title} is waiting on…` : `Which task waits on ${t.title}?`, (box, pop) => {
      const find = el(box, 'input', 'a4pj-input a4pj-find'); find.type = 'text'; find.placeholder = 'Find a task'; find.setAttr('aria-label', 'Find a task');
      const host = el(box, 'div', 'a4pj-pop-list');
      /** @type {{ path: string | null }[]} */
      const already = mode === 'by' ? engine.blockerEntries(t.path) : engine.waitingOn(t.path);
      const taken = new Set(already.map((x) => x.path).filter(Boolean));
      const all = engine.collectTasks(false).filter((c) => c.path !== t.path && !c.archived && isOpenTask(c, cfg) && !taken.has(c.path));
      const proj = engine.noteForKey(t.projectKey);
      const projName = proj ? proj.name : (t.project || t.projectKey);
      const draw = () => {
        host.empty();
        host.scrollTop = 0;
        const q = find.value.trim();
        const { mine, others } = depPickGroups(all, t.projectKey, q);
        const make = depCreateOffer(q, [...mine, ...others]);
        if (t.projectKey) {
          el(host, 'div', 'a4pj-grp', projName);
          if (!mine.length && !make) el(host, 'div', 'a4pj-pop-empty', 'No other open task in this project.');
          for (const c of mine) row(c, true);
          if (make) createRow(make);
          if (others.length) el(host, 'div', 'a4pj-grp', 'Other projects');
        } else if (others.length) el(host, 'div', 'a4pj-grp', 'Open tasks');
        for (const c of others) row(c);
        if (!t.projectKey && make) createRow(make);
        else if (!t.projectKey && !others.length) el(host, 'div', 'a4pj-pop-note', 'No open task matches.');
      };
      /** @param {string} title */
      const createRow = (title) => {
        const where = proj ? proj.name : 'the Inbox';
        const first = !host.querySelector('.a4pj-pop-q:not(.is-no)'); // Enter in the search box picks this row
        const b = el(host, 'button', 'a4pj-pop-q a4pj-pop-make');
        el(b, 'span', null, `+  Create task "${title}" in ${where}`);
        if (first) el(b, 'span', 'a4pj-k', 'Enter ↵');
        b.setAttr('aria-label', mode === 'by' ? `Create task ${title} in ${where}, and wait on it` : `Create task ${title} in ${where}, waiting on this one`);
        b.addEventListener('click', () => {
          pop.close();
          act(() => engine.createAndLink(t, mode, title, proj ? proj.path : null), mode === 'by' ? `Created, and now waiting on ${title}` : `Created; ${title} now waits on this`);
        });
      };
      /** @param {ProjTask} c @param {boolean} [own] */
      const row = (c, own) => {
        const loop = mode === 'by' ? engine.wouldLoop(t.path, c.path) : engine.wouldLoop(c.path, t.path);
        const b = el(host, 'button', 'a4pj-pop-q' + (loop ? ' is-no' : ''));
        el(b, 'span', null, c.title);
        if (loop || !own) el(b, 'span', 'a4pj-k', loop ? 'would loop' : (c.project || c.projectKey || 'Inbox'));
        if (loop) {
          b.setAttr('aria-disabled', 'true');
          b.setAttr('aria-label', `${c.title}: can't, that would make a circle`);
          b.addEventListener('click', () => new Notice("Can't: that would make a circle."));
          return;
        }
        b.addEventListener('click', () => {
          pop.close();
          act(() => (mode === 'by' ? engine.addBlocker(t.path, c.path) : engine.addBlocker(c.path, t.path)), mode === 'by' ? `Now waiting on ${c.title}` : `${c.title} now waits on this`);
        });
      };
      find.addEventListener('input', draw);
      find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = /** @type {HTMLElement | null} */ (host.querySelector('.a4pj-pop-q:not(.is-no)')); if (b) b.click(); } });
      draw();
      el(box, 'div', 'a4pj-pop-note', mode === 'by' ? 'Open tasks only, this project first. A task that already waits on this one is greyed out.' : 'Saved on the other task (as its "Blocked by"); nothing is stored twice.');
    }, { ...popOpts, cls: 'is-wide is-deps', fit: true });
  }

  /** @param {ProjTask} t @param {HTMLElement} anchor @param {CardPopOpts} popOpts @param {() => void} refresh */
  projectPick(t, anchor, popOpts, refresh) {
    const engine = this.plugin.engine;
    new Pop(anchor, 'Project', (box, pop) => {
      const find = el(box, 'input', 'a4pj-input a4pj-find'); find.type = 'text'; find.placeholder = 'Find a project';
      const host = el(box, 'div', 'a4pj-pop-list');
      /** @param {ProjNote | AreaNote | null} p */
      const choose = async (p) => {
        pop.close();
        try { const w = await engine.setProject(t.path, p ? p.path : null); this.plugin.toast.show(p ? `Moved to ${p.name}` : 'Back to the Inbox', w.undo); } catch { new Notice('Could not move it.'); }
        refresh();
      };
      const draw = () => {
        host.empty();
        const q = find.value.trim().toLowerCase();
        const n = engine.collectNotes();
        for (const g of projectPickGroups([...n.areas, ...n.projects], q, isOpenProject, (a, b) => ((OPEN_ORDER[a.status] ?? 5) - (OPEN_ORDER[b.status] ?? 5)) || a.name.localeCompare(b.name))) {
          el(host, 'div', 'a4pj-grp', g.label);
          for (const p of g.notes) projectPickRow(host, p, t.projectKey, choose);
        }
        el(host, 'div', 'a4pj-pop-sep');
        const nb = el(host, 'button', 'a4pj-pop-q'); el(nb, 'span', null, 'No project (back to Inbox)'); nb.addEventListener('click', () => choose(null));
      };
      find.addEventListener('input', draw);
      draw();
    }, { ...popOpts, cls: 'is-wide' });
  }

  /** @param {ProjTask} t @param {HTMLElement} anchor @param {CardPopOpts} popOpts @param {CardAct} act */
  repeatPick(t, anchor, popOpts, act) {
    const engine = this.plugin.engine;
    const current = ruleBody(t.recurrenceRaw);
    new Pop(anchor, 'Repeats', (box, pop) => {
      for (const [k, lab] of REPEAT_PRESETS) {
        const b = el(box, 'button', 'a4pj-pop-q'); el(b, 'span', null, lab);
        if (current === k) el(b, 'span', 'a4pj-k', 'current');
        b.addEventListener('click', () => { pop.close(); if (current !== k) act(() => engine.setRepeat(t.path, k), k ? `Repeats: ${lab.toLowerCase()}` : "Doesn't repeat"); });
      }
      el(box, 'div', 'a4pj-pop-sep');
      const ty = el(box, 'input', 'a4pj-input a4pj-find'); ty.type = 'text'; ty.placeholder = 'Or type: every other friday';
      ty.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !ty.value.trim()) return;
        e.preventDefault();
        const rule = repeatRule(ty.value);
        if (!rule) { ty.value = ''; ty.placeholder = "Didn't catch that. Try: every monday"; return; }
        pop.close(); act(() => engine.setRepeat(t.path, rule), 'Repeat changed');
      });
      el(box, 'div', 'a4pj-pop-note', 'Ticking a repeating task finishes this occurrence; the next one shows up on its day.');
    }, popOpts);
  }
}

/* ========================================================================== *
 * Settings
 * ========================================================================== */

class ProjectsSettingTab extends PluginSettingTab {
  /** @param {import('obsidian').App} app @param {ProjectsPlugin} plugin */
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  /** @returns {Group[]} */
  getSettingDefinitions() {
    const s = this.plugin.settings;
    const q = s.archiveQueue.length;
    return [{ type: 'group', cls: 'a4pj-settings', items: [
      // Where your tasks live (mockup v6): one choice; Things only on a Mac.
      { name: 'Where your tasks live', desc: 'Today, the Planner and Projects read the one you pick.',
        aliases: [...SOURCES.map((x) => x.name), ...SOURCES.flatMap((x) => (x.key ? [x.key[0]] : [])), 'Only lines with this tag', 'New ClickUp tasks go to'],
        render: (row) => { row.settingEl.addClass('a4pj-src-head'); this.drawSources(blockRow(row, '')); } },
      { name: "Hide Obsidian's properties list on task notes",
        desc: 'The task card shows and edits the same fields, and opens the full list for anything unusual. Nothing in the notes changes either way.',
        render: (row) => row.addToggle((t) => t.setValue(s.hideProps).onChange(async (v) => { s.hideProps = v; await this.plugin.save(); this.plugin.cards.refreshAll(); })) },
      // Only in a vault with work folders: elsewhere the column has nothing to read.
      ...(this.app.vault.getAbstractFileByPath(WIP_FOLDER) instanceof TFolder ? [{ name: 'Your name, for "Needs my OK"',
        desc: `Work in the "${WIP_FOLDER}" folders whose progress report is waiting on this name gets the first column on the projects board. Leave empty for no column.`,
        render: (/** @type {Setting} */ row) => row.addText((t) => {
          t.setPlaceholder('Your first name').setValue(s.okName);
          t.inputEl.setAttr('aria-label', 'Your name');
          t.inputEl.addEventListener('change', async () => { s.okName = t.getValue().trim(); t.setValue(s.okName); await this.plugin.save();
            for (const l of this.app.workspace.getLeavesOfType(VIEW_TYPE)) if (l.view instanceof ProjectsView) l.view.scheduleRender(); });
        }) }] : []),
      { name: 'Archive', searchable: false, render: (row) => blockRow(row, '', true).createDiv({ cls: 'setting-item-description a4pj-set-note', text: `Done tasks move to the archive folder five minutes after they are ticked, as with TaskNotes${q ? ` (${q} waiting now)` : ''}.` }) },
    ] }];
  }

  // The choices and, under them, what the chosen one needs (a tag, a key, a list).
  /** @param {HTMLElement} el */
  drawSources(el) {
    const s = this.plugin.settings;
    const box = el.createDiv({ cls: 'a4pj-srcs', attr: { role: 'radiogroup', 'aria-label': 'Where your tasks live' } });
    for (const x of SOURCES.filter((y) => !y.mac || thingsOffered() || s.source === y.id)) {
      const on = s.source === x.id;
      const row = box.createDiv({ cls: `a4pj-src${on ? ' is-on' : ''}`, attr: { role: 'radio', 'aria-checked': String(on), tabindex: '0', 'data-src': x.id } });
      row.createSpan({ cls: 'a4pj-src-dot' });
      const t = row.createDiv();
      const b = t.createEl('b', { text: x.name });
      if (x.tag) b.createSpan({ cls: 'a4pj-src-tag', text: x.tag });
      t.createEl('small', { text: x.desc });
      const pick = async () => {
        if (s.source === x.id) return;
        if (x.id === 'tasknotes' && !this.plugin.tnApi()) new Notice('TaskNotes is not turned on, so ticks and new tasks will not work until it is.');
        await this.plugin.setSource(x.id); this.redraw();
      };
      row.addEventListener('click', pick);
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    }
    const src = SOURCES.find((x) => x.id === s.source) || SOURCES[0];
    const sub = el.createDiv({ cls: 'a4pj-src-sub' });
    if (src.id === 'checkbox') {
      new Setting(sub).setName('Only lines with this tag').setDesc('Leave empty to count every checkbox.').addText((t) => {
        t.setPlaceholder('#task').setValue(s.cbTag);
        t.inputEl.setAttr('aria-label', 'Only lines with this tag');
        t.inputEl.addEventListener('change', async () => { s.cbTag = cleanTag(t.getValue()); t.setValue(s.cbTag); await this.plugin.save(); this.app.workspace.trigger('lifeworld:tasks'); });
      });
      sub.createDiv({ cls: 'setting-item-description', text: 'New tasks you add from Today or the Planner go into that day\'s daily note, under a "Tasks" heading.' });
      const tasksOn = !!(this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins['obsidian-tasks-plugin']);
      sub.createDiv({ cls: 'setting-item-description', text: tasksOn ? 'Tasks plugin found: ticking a repeating task goes through it, so the next one appears.' : 'Without the Tasks plugin, a tick marks the line done with today\'s date; a repeating task does not get its next copy.' });
    }
    if (src.key) {
      new Setting(sub).setName(src.key[0]).setDesc(`${src.key[1]} Your key stays on this device: it is not synced or backed up, so paste it once on each device.`).addText((t) => {
        t.inputEl.type = 'password';
        t.inputEl.setAttr('aria-label', src.key[0]);
        t.inputEl.setAttr('autocomplete', 'off');
        t.setPlaceholder('Paste your key').setValue(keyOf(this.app, src.id));
        t.inputEl.addEventListener('change', () => { setKey(this.app, src.id, t.getValue()); if (this.plugin.ext) this.plugin.ext.refresh().then(() => { if (src.id === 'clickup' && el.isConnected) this.redraw(); }); });
      });
      const lists = src.id === 'clickup' && this.plugin.ext ? /** @type {{ lists?: Map<string, string> }} */ (this.plugin.ext).lists : null;
      if (lists && lists.size) {
        new Setting(sub).setName('New ClickUp tasks go to').addDropdown((d) => {
          for (const [id, name] of lists) d.addOption(id, name);
          d.setValue(s.cuList && lists.has(s.cuList) ? s.cuList : [...lists.keys()][0]);
          d.onChange(async (v) => { s.cuList = v; await this.plugin.save(); });
        });
      }
    }
    if (src.id === 'things') sub.createDiv({ cls: 'setting-item-description', text: thingsOffered() ? 'No key needed. The first time, your Mac asks once to let Obsidian use Things.' : 'Things tasks show only on a Mac.' });
    if (this.plugin.ext && this.plugin.ext.status().error) sub.createDiv({ cls: 'setting-item-description mod-warning', text: this.plugin.ext.status().error });
  }

  display() { this.containerEl.empty(); drawRows(this.containerEl, this.getSettingDefinitions()); }
  // LifeWorld's page sets this to draw itself again; alone, this page draws again.
  redraw() { this.display(); }
}

ProjectsPlugin.logic = logic;
ProjectsPlugin.ProjectsSettingTab = ProjectsSettingTab; // for tests (Where your tasks live)
export default ProjectsPlugin;
ProjectsPlugin.TaskEngine = TaskEngine;
ProjectsPlugin.TaskLinks = TaskLinks; // for tests/test-dependencies.js
ProjectsPlugin.ProjectsView = ProjectsView; // for tests (switch clicks)
ProjectsPlugin.IdeaModal = IdeaModal; // for tests (Enter in the form)
ProjectsPlugin.AreaModal = AreaModal;
ProjectsPlugin.cardAccent = { CARD_ACCENTS, cardAccentId, setCardAccent }; // for tests/test-projects.js (task card colour)
