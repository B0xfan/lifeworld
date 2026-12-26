# Contributing to LifeWorld

Thanks for wanting to help. Bug reports, ideas and small fixes are all welcome.

## Reporting a bug

[Open an issue](https://github.com/B0xfan/lifeworld/issues) and include:

- your LifeWorld version (Settings › Community plugins) and your Obsidian version
- your device: Mac, Windows, Linux, iPhone, iPad or Android
- what you did, what you expected, and what happened instead
- a screenshot if the problem is something you can see

If you can, turn off your other plugins and check whether the bug is still there. Some
plugins change how notes are drawn or catch clicks first, and knowing that saves a lot of
guessing.

## Suggesting a feature

Open an issue and describe what you want to do, not only how the button should look. I read
every issue, but LifeWorld tries to stay simple, so not every idea will make it in.

## Sending a change

For a typo or a small bug fix, a pull request is fine as it is. For anything bigger, please
open an issue first so we can agree on the approach before you spend time on it.

To work on the code you need Node.js 20 or later:

```bash
npm ci
npm run build   # builds main.js and styles.css from src/
npm test        # build, lint, then every test in tests/
```

`main.js` and `styles.css` are built files and are not committed; edit the files in `src/`.
To try a build, copy `main.js`, `manifest.json` and `styles.css` into a test vault's
`.obsidian/plugins/lifeworld/` folder and restart Obsidian. Use a test vault, not your real one.

A pull request should:

- pass `npm test` with no new lint warnings
- add or update a test in `tests/` when it changes behaviour
- keep tasks as plain Markdown notes that TaskNotes can still read
- work on phones as well as desktop, or switch itself off there
- add no tracking, and no network request unless the user turns the feature on. A new
  request also goes in the "Your data and the network" table in the README.

By sending a pull request you agree that your change is released under the
[MIT licence](LICENSE).
