# LifeWorld

<img src="docs/icon.png" alt="LifeWorld icon" width="96" align="right">

LifeWorld turns your vault into a planner: a Today page for the day ahead, a Planner for the day, week
and month, a page for every project and area, and a sidebar that keeps it all one click away. Every
part can be switched on or off, so you can run only the Today page, only the Planner, or all of it.
Inside your notes, typed bullets give a line a type, link people, places and dates with @, and keep
editable tables (see Writing in your notes).
Tasks stay plain Markdown notes with properties, so you can read, search and edit them like any other
note, and they are still there if you turn LifeWorld off.

![The Today page](screenshots/today-light.png)

## The parts

Open **Settings → LifeWorld → Parts** and switch on the ones you want. Each works on its own. The task
engine runs whenever the Today page, the Planner or Projects is on.

### Today page

Your day on one page. Pick the cards you want, drag them where you like with **Edit layout** on the
page, and remove the ones you don't use (removing a card only hides it). The cards:

- Weather for your town, the next hours or the next days, and tides if you live by the sea
- Quick capture, which drops a thought into today's daily note
- Morning tasks, afternoon tasks, today's checkbox tasks, and everything overdue
- Calendar: today and the next 7 days, from calendar links you add
- Habits: tick today's habits and watch the streak grow
- Mood: a short check-in and a page that shows how your weeks went
- World clock: your time and any places you add, on a 24-hour sun ring or a classic dial
- Active projects, recent notes, pinned shortcuts (**Pin** on the card adds a note or folder from a search, × takes it off)
- Notes: short notes that stay on the Today page until you tick them off. Pin one to keep it at the top; links to other notes open them. They live in one ordinary note (Settings, Notes file), so you can edit them by hand too
- Latest journal entry, and a journal box that writes a line into today's daily note
- Activity heatmap: a year of active days and your current streak
- News feeds: the newest headlines from feeds you add, off until you turn it on
- A Planner shortcut
- Month calendar, two cards wide or across the bottom row: the month with a dot on busy days and the events of the day you pick, from Dateline (Mac) or your calendar links (Google Calendar, Apple Calendar). Pick the source and switch single Dateline calendars on or off in Settings
- Calendar (month, one column): the same month calendar in a normal column, the month on top and the day's events underneath
- Focus timer: 25 or 50 minute runs and a 5 minute break, with a task from today's list and a count of today's runs
- Vault stats: notes, words, links and notes with no links, with the change since Monday
- Daily quote: one quote a day from a built-in list, or from a note of your own
- Countdowns: days left to the dates you add, and birthdays from notes with a `birthday` property
- On this day: notes from this date in earlier years
- Random note: one note to rediscover, skipping daily notes and folders you exclude

These eight are off until you add them.

For a picture behind the top of the page, choose **Banner scene** in the settings: Mountains, Coast or
Volcano. It changes by itself through the day, from dawn to night, using your weather's sunrise and
sunset, and the greeting takes its colours from the scene. It is off until you choose one. It follows the
weather too: clouds, rain or a storm come over the scene when your weather says so.

A new install starts with Quick capture, the task cards, Calendar, Recent notes, Mood, Habits and
Active projects. The rest are one click away under **Settings → LifeWorld → Today page**.

A task with a reminder and a clock time pops up inside Obsidian while it is open, with Done, In 10 minutes,
Open and Dismiss. It starts off: turn it on with **Reminder pop-ups** under **Settings → LifeWorld → Planning**.
It works with the Today page, the Planner or Projects on, with task notes, and stays off with the TaskNotes
plugin, which has its own alerts.

![The Today page in dark mode](screenshots/today-dark.png)

### Planner

Your day, week or month as a board. Drag tasks onto a day, then into the morning or the afternoon.
Undated tasks wait in a list until you place them, and calendar events show next to your tasks.
Placing a task on a day sets its due date, or, if you prefer, only plans it for that day and keeps the
due date as it is (**Settings → LifeWorld → Planning**).

![The Planner](screenshots/planner-light.png)

### Projects and areas

Your projects, as a list or as a board by status, each with its own page of tasks and notes. The Work and
Personal buttons at the top show one side or both. Drag a task by the dots on its left to put a project's list in your own order.
Areas hold ongoing work that never finishes, like a studio or your home, with the
projects and one-off tasks that belong to it. An Inbox collects tasks with no project or date yet.

![Projects as a board](screenshots/projects-board-dark.png)

### Sidebar

A panel on the left with search, Today and the Planner at the top, then your folders with a note count
on each. Drag a note onto a folder to move it, and pick how each folder sorts. Turn the Sidebar off and
Obsidian's normal file list comes back. Under **Settings → LifeWorld → Sidebar**, **My groups** gathers your
folders under names you choose. Your folders and notes stay where they are. Rename or move a folder LifeWorld
uses, inside Obsidian, and its settings follow it. Renamed or moved outside Obsidian, the folder is marked as
missing, with a button to pick where it went. Click a folder in the path at the top of a note and the Sidebar opens on that
folder.

![The Sidebar](screenshots/sidebar-dark.png)

## Writing in your notes

Do your planning inside a daily note or any other note: give a line a type, link people, places and dates,
make tasks and keep a table, without leaving the page. Turn it on with **Typed bullets** under
**Settings → LifeWorld → Bullet types**. Off, LifeWorld leaves your bullets as they are.

![Typed lines in a daily note](screenshots/notes-typed-light.png)

### Give a line a type with `#`

Type `#` at the end of a line and pick a type: Task, Person, Meeting, Journal, Project and any type of your
own. The line gets the type's icon on the left and its name on the right, and the type's fields show
underneath as one small row. Click a field to fill it in. A Meeting's People field fills itself with the
people already linked on the line. The `#Meeting` text stays in the note, so search and other plugins still
read it, and it shows again when your cursor is on the line.

Pick **Task** and the line becomes a task note in your Tasks folder, with the project of the note you typed
it in. Its Status, Due and Project show under it: Project opens the same project list Projects uses, and Due
opens a calendar. The arrow left of a task rolls its rows up out of the way and opens them again.

![The # menu](screenshots/hash-menu-light.png)

**Add the suggested types**, under **Bullet types** in the settings, adds Meeting, Journal, Project, Goal,
Habit, Topic, Video, Source, Company and Place, each with an icon and a colour, and finds a folder that
matches each name (People, Companies, Places). Types you already have stay as they are. **Add a type**
makes your own, with fields of the kinds Text, Date, Number, Choice and Link to a note. **Tana-style outline look**
gives every note round bullet dots and thin lines down to each bullet's children.

### Link notes with @

Type `@` and a menu lists every type that keeps its own note in a folder (Person, Company, Place,
Project and your own), then Date, Note (any note in the vault) and File (PDFs, images and other files).
Pick a type to see its notes, or keep typing to search all of them at once. A name with no note yet
offers **Add ... as a new Person** (or Company, Place and so on), which makes the note in that type's
folder. A note's other names count too: picking an alias writes the link with that name showing. People
show as a round badge with their initials, companies with a small badge and places with a map pin.

![The @ menu](screenshots/at-menu-light.png)

### Dates

Dates go through the @ menu too. `@tom`, `@fri`, `@next fri`, `@dec 30` and `@2026-12-30` offer that day,
and **@Date** lists the next days and **Pick a date…**, which opens a month calendar. The date is saved
as a link to that day's daily note, such as `[[2026-12-30]]`, named the way your Daily notes settings say, so
the daily note lists everything dated that day. On the page it shows as a chip: Today, Tomorrow or
"Wed, Dec 30", faint once the day has passed. Click the chip to change or clear the date, and Cmd+click
(Ctrl+click on Windows) to open that day's note. A month on its own (`@feb`) makes a month chip that opens
the Planner on that month.

![The date shortcut](screenshots/date-menu-light.png)

### Editable tables

**Insert editable table** (in the command palette and the editor's right-click menu) asks for a title and
puts a table in the note. Each row is an ordinary bullet in your note with its fields under it, so nothing
is locked inside the table. Use the **+** by the title to add a row and **+ Add** at the end of the header to add
a column (a field of the row type). Click a cell to edit it. Number columns show their Sum and Average underneath.
Click a column's name to sort by it or delete the column, drag a column's edge to make it wider, and use
the bin at the end of a row to delete it. The **···** menu renames the table, shows only this note's rows,
edits the row type or deletes the table. Undo (Cmd+Z, Ctrl+Z on Windows) takes back a cell edit, a sort or a
deleted row in the open note; adding or deleting a column is not undone.

![An editable table](screenshots/table-light.png)

## Where your tasks come from

LifeWorld reads one task source at a time (**Settings → LifeWorld → Tasks**):

- **LifeWorld's own task notes**: one note per task, in the TaskNotes format. If the TaskNotes plugin
  is installed, you can let it do the writing instead.
- **Checkboxes** in any note, including the Tasks plugin's date and priority signs.
- **Todoist** or **ClickUp**, with your own API token.
- **Things 3**, on a Mac only.

Add a task by typing a sentence like `call Max friday 3pm !high`; LifeWorld picks out the day,
the time and the priority. Tasks can repeat, wait on other tasks, and move to an archive folder when
they are done. One button moves everything overdue to today, with Undo.

## Add your calendar

The Calendar card and the Month calendar read your Google or Apple calendar from its private link. Copy
the link once, then paste it into LifeWorld.

**Google Calendar**

1. On a computer, open Google Calendar and select **Settings** (the gear at the top right).
2. On the left, under **Settings for my calendars**, select the calendar you want.
3. Select **Integrate calendar**.
4. Copy the link under **Secret address in iCal format**.

Keep this link to yourself: anyone who has it can see the calendar. If it gets out, select **Reset** in
the same place to make a new one, then add the new link to LifeWorld.

**Apple Calendar (iCloud)**

1. On a computer or tablet, go to icloud.com/calendar and sign in.
2. Hold the pointer over the calendar in the sidebar (on a tablet, tap next to its name), then select the
   share button.
3. Turn on **Public Calendar**, then select **Copy**.

Apple calls this a public calendar because anyone with the link can see it. The link is not listed
anywhere, so keep it to yourself.

**Paste it into LifeWorld**

1. Open **Settings → LifeWorld → Today page**. The **Calendar links** section shows when the Calendar
   card is on, or when the Month calendar is set to Calendar links.
2. Under **Calendar links**, select **Add** next to **Add a calendar link**, paste the link and give it a
   name if you like.
3. Repeat for each calendar you want to see.

A calendar link stays on the device you added it on. It is not synced or backed up, so add it again on
your phone, tablet or other computer.

![Calendar settings](screenshots/settings-calendars-light.png)

## Companion: LifeWorld Capture

[LifeWorld Capture](https://github.com/B0xfan/lifeworld-capture) is a free companion plugin. It puts a pen icon in your computer's menu bar: type a thought from any app and it lands in today's daily note, your inbox or a LifeWorld task. Computers only. Find it in Settings, Community plugins, or from the Menu bar capture row at the top of LifeWorld's settings.

## Getting started

1. In Obsidian, open **Settings → Community plugins → Browse**, search for "LifeWorld", select
   **Install**, then **Enable**.
2. The first time LifeWorld starts, a welcome window shows what it found in your vault: your daily
   notes, your tasks (task notes or checkboxes), your projects folder and your top folders. Nothing is
   changed until you select **Start with this**, which sets LifeWorld up with what it found. **Set up
   later** or the X closes it without changing anything, and it does not open by itself again. To see
   it again, open **Settings → LifeWorld → Your vault** and select **Run setup**.
3. Open **Settings → LifeWorld**. Under **Parts**, switch on the parts you want.
4. Under **Your vault**, check the folders. A new install uses `Tasks` (finished ones in `Tasks/Archive`),
   `Projects`, `Goals`, `Habits`, `Journal` and `Mood`, and your settings from Obsidian's Daily notes plugin. Point them at your own folders if
   you already have them. The names of the task properties can be changed there too.
5. Select the sun icon in the ribbon to open the Today page, or run **LifeWorld: Open today** from the
   command palette.

Times show the way your device's region does. To pick one style, open **Settings → LifeWorld** and set
**Time format** to 12-hour (2:00 PM) or 24-hour (14:00). Calendars, the Planner, the world clock, weather,
tides and mood check-ins all follow it.

LifeWorld works on Obsidian for desktop, iPhone, iPad and Android. Things 3 is offered only on a Mac.

![The welcome window](screenshots/welcome-light.png)

![Settings](screenshots/settings-light.png)

## Your data and the network

There is no account, no payment and no tracking of any kind. LifeWorld reads and writes notes inside
your vault and keeps its settings in its own plugin folder. API tokens, the Stormglass key and calendar
links are kept on each device in Obsidian's local storage, never in the settings file or a note, so
Obsidian Sync and git backups do not carry them.

LifeWorld connects to the internet only for features you switch on:

| Feature | Service | What is sent |
| --- | --- | --- |
| Weather on the Today page | [Open-Meteo](https://open-meteo.com) forecast (`api.open-meteo.com`), free, no account | The latitude and longitude of the town you picked |
| Tides (part of Weather) | Open-Meteo marine (`marine-api.open-meteo.com`), or [Stormglass](https://stormglass.io) (`api.stormglass.io`) with your own key, at most once a day | The same latitude and longitude |
| Town search (Weather) and place search (World clock) | Open-Meteo geocoding (`geocoding-api.open-meteo.com`) | The letters you type, from 3 letters on |
| Calendar | The calendar links you add (Google, Apple, Outlook or any ICS address) | A request to each link, every 30 minutes |
| News feeds | The feed sites you add | A request to each feed, when the Today page opens and at most once an hour |
| Todoist tasks | Todoist (`api.todoist.com`) with your token | Your token; reads your tasks and writes the changes you make |
| ClickUp tasks | ClickUp (`api.clickup.com`) with your token | Your token; reads your tasks and writes the changes you make |

With these off, LifeWorld makes no network requests. If you pick Things 3 (macOS desktop only),
LifeWorld reads and updates your Things to-dos by running Things' own AppleScript, because Things
offers no other way to read them. macOS asks you to allow it once, and nothing goes online. This is
the only reason LifeWorld runs an outside command.

If you pick Dateline for the Month calendar (macOS desktop only), LifeWorld asks the Dateline app on
the same Mac for that month's events over Dateline's local Assistant connection. It only reads, nothing
goes online, and Dateline asks you once whether to let LifeWorld in.

## Support

Found a bug or have an idea? Please [open an issue](https://github.com/B0xfan/lifeworld/issues). I read
every one.

LifeWorld is free. If it helps you and you would like to say thanks, you can
[buy me a coffee](https://buymeacoffee.com/workbenchgoods).

## Licence

MIT, see [LICENSE](LICENSE). LifeWorld also bundles ical.js (Mozilla Public License 2.0, unmodified)
and four handwriting fonts under the SIL Open Font License; their notices are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and at the end of `main.js`.

**Built on TaskNotes.** LifeWorld's task engine contains code ported from
[TaskNotes](https://github.com/callumalpass/tasknotes) and
[@tasknotes/model](https://github.com/callumalpass/tasknotes-model) by Callum Alpass (MIT License), and
it reads and writes task notes in the same format, so both plugins can work on the same notes. Thank
you, Callum. Full notice: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
