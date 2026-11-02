# Visual evaluation preview

This is the isolated, dependency-free browser mode of the linked workspaces.
It starts empty; authored browser records remain temporary. Append
`?examples=qualification` only to exercise the explicitly labelled synthetic
demonstration journeys. It does not read or modify the
incumbent profiles, access XLPro, use cloud AI, or persist records when opened
in a normal browser. The same UI now also runs in a locally persistent
[Windows evaluation host](../README.md); only that host supplies the narrow
desktop bridge and uses its own separate local profile.
External backup/export, confirmed file restoration and read-only original
Dashboard export analysis are available only in the Windows host. Preflight
reports are window-local, not migrated records. Browser mode exposes no save/open
file capability.

The original dedicated XL mark, gold/slate visual identity, light dossier rail
and narrow-window resume-first layout are shared with the Windows application.
Illustrative reasoning remains secondary, explicitly labelled and separate from
operational evidence. The asset set is local; no external font or image is loaded.

Open `preview\index.html` in a current desktop browser. If local-file script policies
prevent it from working, serve **this suite directory only** on loopback:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory C:\XLProIntegration\preview
```

Open `http://127.0.0.1:8765/`. The I/O-free meeting preview rules live in
the dedicated `domain` subdirectory, within the file preview's resource boundary.
Stop that owned server when evaluation is complete.
Do not expose it on the network; it is a static preview, not an authenticated
application service.

## Implemented interactions

- Create, search, select and edit local dossiers, starting at PV-0001.
- Explicit qualification mode retains three read-only synthetic dossiers for regression coverage.
- Add, edit and reorder dossier steps with todo/in-progress/blocked/completed states,
  completion timestamps, automatic dossier closure and reopening by default.
- Explicitly switch a custom dossier to independently chosen manual status, without
  completing/reopening steps, overriding its journal or inventing annual results.
  A stored undated manual closure remains visibly unknown. Return to automatic
  explicitly to recalculate status; a needed closure records the current validation
  time, never an invented historical instant. Older dossiers keep automatic mode.
- Create separately named meetings and select their independent drafts/minutes.
- Edit their title and context before closure: optional civil-minute start/end,
  location, declared participants, organizational dossier links, agenda and notes.
  Review/closed minutes retain read-only context; no time zone or calendar sync is
  inferred. Links do not select outcome destinations or create dossier effects.
- Attribute outcomes with optional plain-text authors. Linked journal entries
  retain that author and their real source; action authors remain in the minutes.
- Resume work from a daily overview with explicit local/global environment labels.
- Set high/normal/low priorities and optional date-only start/deadline fields.
  Planning groups custom dossiers by overdue/today/next seven days/later/undated,
  with an independent completed-dossier toggle and links to the actual dossier.
  Dates never change step completion; no Gantt editor or external calendar is connected.
- Review annual step counts and monthly completions in the displayed device time zone.
  Completed steps use an explicit corrected realization day or their recorded
  completion timestamp in the device time zone; unfinished ones use planned year.
  Completed-step forms can correct dates back to 1900, including before dossier
  creation, but not into the future. Uncheck the correction to use the original
  timestamp; reopening removes it without rewriting source minutes or planned year.
  Create/rename/remove annual objectives and common families, set dossier defaults, and
  retain individual step overrides including an explicit opt-out. Removing a classification
  preserves all work and references; a window-local undo restores only its catalogue entry.
  Annual totals remain independent from task filters; examples never enter the result.
- Switch workspaces without changing the selected dossier.
- Expand step details in place without changing their status.
- Add dated manual facts, decisions, blockages and notes to a custom dossier journal.
  Manual and meeting entries retain their distinct origins; corrections use a new point.
- Keep separate free dossier notes, without changing its journal, lifecycle or
  Assistant report. Submit or reset the form before leaving; browser edits remain
  temporary. Optional journal authors are explicit text, not authenticated identities.
- Set, edit or clear a positive whole-number annual goal target. It counts only
  completed linked steps in that goal's year, never caps actual results or changes
  work states, and is never inferred when omitted.
- Create and edit project-owned anomalies/evolutions with inert external references.
  Resolve/deliver and reopen them with dated state history, without changing dossier
  steps automatically. Outstanding counts appear in the daily overview and dossier.
  Canonical synthetic fixtures can also exercise explicitly undated item-history
  baselines: known states and missing modification dates remain visibly distinct
  from actual later transitions. Unchanged submission preserves unknown dates and
  raw multiline metadata; metadata edits never create a state transition.
  New item forms still create fully recorded histories, not partial baselines.
  The browser preview never imports a legacy export. In the packaged desktop host,
  a separate guarded additive-merge journey supports approved exports including
  historical steps and read-only meeting archives, with explicit reference/classification decisions, external backup
  and native confirmation. Missing environments stay unknown, not local. Imported
  source identity/reference is preserved through later metadata edits and restart.
- Search dossier descriptions, steps, journal text and anomaly/evolution titles/references.
- Edit an in-memory report and display it in the Dashboard.
- Retain report drafts and per-dossier/per-workspace scroll position in memory.
- Search all synthetic dossiers from a keyboard-operated quick switcher.
- Navigate to dossier-specific investigation, comparison or journal commands.
- Inspect a labelled, synthetic expected/observed comparison without reading files.
- Prepare an invented meeting with action/decision/blockage/note outcomes.
- Add, edit, remove and undo removal of temporary meeting outcomes.
- Review the exact destinations before explicitly closing the synthetic meeting.
- Project linked actions into pending steps and other linked outcomes into journal
  points. General outcomes remain only in the minutes.
- Retain source meeting identity and prevent duplicate projection on repeated closure.
- Toggle concentration mode without losing the dossier or report draft.
- Collapse the dossier index on narrow windows.
- Explain the distinct per-send cloud and separately confirmed operation agreements.
- Show the native operational workbench without enabling it in browser mode. Only
  the Windows host provides explicit engine connection, fixed jobs/human decisions,
  study/image selection, local evidence reading and positional file comparison.
  Windows bundles its own frozen engine, SDK and unmodified CLI; an external
  original engine remains an optional explicitly approved connection. No operation
  happens just because this interface is displayed.
- Review a native-picked ICS file before adding selected meetings. Recurrence,
  unsupported time zones and ambiguous civil times are refused, not guessed.
- Move/order dossiers in the three-column board, consult the date timeline,
  prepare a current linked-dossier agenda and copy minutes.
- Remove unlinked records explicitly with in-window undo. Preserve closed minutes
  and their links; continue with a new empty-outcome follow-up meeting.
- Visible focus, responsive layout and reduced motion.

The new-record browser workflow uses the same validated domain and forms as the
desktop host, but **does not save to disk**. Submission commits to browser memory
only; reload loses it. Unsubmitted project/status/step/journal/item/new-meeting/meeting-context forms are distinct
from submitted state and protect navigation while they are being edited.

The first two visual proposals were rejected. This iteration adds market-informed
interaction patterns; it is not an approved brand identity or a completed redesign.
`DESIGN.md` remains a historical record of the rejected second proposal.

## Public interaction references

These are design evidence, not copied implementations or a claim that the products
were installed and tested. Publisher screenshots were inspected where available;
documentation alone does not establish real-world performance or security.

- [Navicat UI](https://www.navicat.com/en/products/navicat-ui?product=navicat-premium):
  environment identification and contextual navigation.
- [TablePlus](https://tableplus.com/): compact Windows object/data workspace.
- [DataGrip comparison](https://www.jetbrains.com/help/datagrip/compare-data.html):
  comparison scope and matching policy must be explicit.
- [XMLSpy](https://www.altova.com/xmlspy-xml-editor): structured data and source traceability.
- [GitKraken Desktop](https://www.gitkraken.com/git-client): side-by-side change review.
- [Things](https://culturedcode.com/things/features/): daily overview and progressive disclosure.
- [Raycast Action Panel](https://manual.raycast.com/action-panel):
  actions scoped to the current work.
- [DevToys](https://devtoys.app/): a coherent local utility workbench.

These patterns do not replace the Dashboard's meeting/annual semantics or the
Assistant's guarded operations. A comparison is not approval to apply a change;
the browser prototype implements neither native operation. The Windows host uses
separate native permissions for the actual constrained engine operations.

`browser-check.mjs`, `tracking-check.mjs`, `annual-check.mjs`, `preservation-check.mjs`
`meeting-context-check.mjs` and `status-check.mjs` export deterministic interaction checks. A
Playwright-capable host supplies its owned `page` and the isolated `baseUrl`;
optional `screenshotDirectory` captures the two workspaces at desktop and narrow
widths. It requires no saved user profile. This is not a production security,
performance or accessibility certification.

Reloading loses edits by design, as stated throughout the interface. A report
round trip here demonstrates navigation only, not durable save, conflict
handling, automatic diagnosis or operational permission enforcement.

The host-independent rules in `domain\meeting-workflow.js` are separate from
the view and work with immutable in-memory state. The browser uses a classic
script so the file-based preview remains usable; Node uses the same module for
deterministic tests:

```powershell
node --test Tools\XLProIntegration\preview\domain\meeting-workflow.test.js
```

The synthetic `meetingSteps`/`points` projection is not a migration or storage
contract for the incumbent Dashboard. No real meeting or calendar was imported.
The full meeting lifecycle (calendar import, invitations, reminders, external synchronization, persisted
reopening), migration, operational adapters, signed installation
and updates remain unimplemented. Browser-mode persistence and recovery remain
unavailable by design; the separate desktop evaluation now saves its bounded
snapshot and supports explicitly confirmed restoration of a previous checkpoint.
