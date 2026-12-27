# Publishing a report to the Briefs app

For scheduled tasks. The app is static files on GitHub Pages; reports live encrypted on the `briefs-data` branch.
This repository is public, so never commit a report, the access code or a link code in plain text.

1. Clone this repository with push access. Set `BRIEFS_CODE` for the command only.
2. Write each tab as Markdown, and a `report.json` beside them, in a temporary folder outside the repository:

```json
{
  "task": "<this task's id from the scheduled-task list>",
  "title": "NY Brief, Wed 16 Dec",
  "headline": "ES Neutral (−1), NQ Long Mild (+2)",
  "tabs": [{ "name": "Brief", "file": "brief.md" }, { "name": "Full notes", "file": "notes.md" }],
  "tasks": [{ "id": "…", "name": "…", "short": "NY Brief", "schedule": "Weekdays 07:41 ET", "enabled": true }]
}
```

3. `tasks` is EVERY scheduled task on the account, in list order, copied from the scheduled-task list in this run.
   This is how a new task appears in the app. Leave out one-time reminders. `short` is optional, two or three words.
   Never include a task's prompt.
4. Run `BRIEFS_CODE=… node briefs/tools/publish.mjs publish report.json`. It encrypts, pushes and notifies the phone.
5. If it prints `Error` or `FAILED`, say so in one line in your message. Don't publish some other way.

What the app picks up from the first tab:

- `## Bias` with a table `Contract | Direction | Conviction | Score` becomes the coloured header. A line
  `**Bias:** ES Long Mild (+3, was +1) · NQ Neutral (0, was −1)` works too.
- `**Trigger:** …` moves into the header. Each `## Heading` becomes a section that folds.
- A fenced code block gets a Copy button.

Other commands: `tasks tasks.json` (update the list only), `link <code>` (connect a phone), `list`, and `--dry-run`.
