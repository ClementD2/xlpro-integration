# XLPro Integration — local tracking evaluation

One Windows desktop application hosts two linked workspaces:
**XLPro DASHBOARD INTEGRATION** and **XLPro ASSISTANT INTEGRATION**.
The current deliverable is an **unsigned Windows evaluation**, portable or
staged per user using the included PowerShell installer. It is not an approved
production identity or enterprise installer.
Normal use starts without demonstration dossiers or meetings. The first new
profile starts at PV-0001; imported PV-0001 through PV-0003 are no longer
renumbered solely because of examples. Existing dossiers, counters, drafts,
historical source links and closed minutes are retained. Synthetic records are
available only through explicit browser qualification mode or the diagnostic
package's validated temporary test-profile opt-in, never the hardened package.
Version 0.19.0 introduces the daily Assistant workstation: fixed workspace
navigation, a bounded central conversation and an always-reachable composer on
desktop. Atelier, Preuves and Retour au suivi are directly accessible side panels;
their position and width can be changed using pointer, keyboard or clickable
controls without changing tracking data. The eight independent per-send choices
remain explicit, default unchecked and reset after an accepted send. New messages
do not interrupt reading; an explicit shortcut returns to the latest message.
Existing tracking, meetings, imports, backups and the separate profile are retained.
The debugger bridge accepts a bodyless DAP control acknowledgement without claiming
the expected runtime state; missing read results still fail explicitly.
This is an unsigned daily-use candidate, not an approved corporate deployment.
Version 0.18.6 runs evidence tools off the SDK event loop and gives read-only Git
commands their own Windows process-tree lifetime, bounded output and cancellation.
A blocked Git launcher or child can no longer hold inherited output pipes open
indefinitely during timeout cleanup.
Version 0.18.5 introduced deadlines for SDK connection, authentication, session creation, response
waiting and cleanup, supports interruption before session creation, and displays
the current phase and last actual engine event instead of an unexplained busy state.
Version 0.18.4 adds separately approved preparation and launch of a single-use
qualification environment: verified Data and study copies, with a fresh profile
and dedicated caches. It preserves ordinary workshop launching and refuses an
old bridge rather than silently ignoring isolation.
Version 0.18.3 clears obsolete debugger stop metadata after resumption and
termination, follows actual Assistant/command progress, and dispatches native
VS Code opening directly without waiting for the editor's lifetime.
Version 0.18.2 creates the Assistant debugger workspace without automatic CMake
configuration or preset selection, matching the guarded manual workshop.
The 0.18.1 correction explicitly permits approved debugger launches without a
study, resolving an agent instruction that contradicted the existing tool contract.
The verified sign-in feedback introduced in 0.18.0 remains, along with the visual redesign
with an original dedicated
XL mark, XLPro 400-inspired gold and XLPro 6300-inspired slate, a light dossier
rail and a task-first workspace. These are reference-inspired colors, not certified
corporate tokens or an official Legrand logo. On narrow windows the selected
dossier's next step precedes the full register. Illustrative reasoning and
technical maintenance are secondary disclosures; per-send permissions remain visible.
Obsolete promotional panels and the earlier theme have been removed, without
changing schema 12, the separate profile or existing dossier references.

The application includes an **owned, frozen Assistant engine**, its Python SDK and
the unmodified redistributable Copilot CLI. Running Python or the old Assistant
is no longer a prerequisite. It also adds reviewed ICS file import, an ordered
three-column project board, a read-only date timeline, weekly/upcoming-meeting
focus, generated agendas, copyable minutes, guarded removal/undo and follow-up
meetings without replaying prior decisions.
The **explicit additive Dashboard migration journey** accepts
version-1 exports containing dossiers, manual journal, anomalies/evolutions and
annual catalogues, **historical steps and read-only meeting archives**.
The existing external-engine connection remains an explicitly selected alternative.
Preparation is read-only.
Occupied PVs require explicit renumber-or-exclude decisions; catalogue conflicts
require explicit reuse or a distinct entry. An external backup and a separate
default-cancel confirmation precede the atomic addition. Existing dossiers are
never overwritten. Missing environments stay explicitly unknown, not local.
No live profile was migrated by development qualification. Other than a
user-selected supported export, no catalogue, study, cache, source proposal,
AI history or incumbent operational profile is migrated into the evaluation.
An explicitly approved engine connection reads its current state and conversation
ephemerally; it does not copy them into the tracking database.
Item-history baselines, independent dossier status, honest unknown historical
closure, meeting context/authors, notes and annual goal targets remain available.
Closed minutes and imported archives deliberately remain immutable; continuation
creates a new empty-outcome meeting. Linked records cannot be destructively
removed. This is not production migration or real-account/debugger qualification.

## 0.19.0 release qualification

The final Windows candidate passed 283 unit checks, 237 browser checks and 232
diagnostic packaged-desktop checks. The hardened runtime also passed native
startup, normal close/restart, retained synthetic-profile and disabled-inspector
checks. A separately staged temporary installation verified all 827 inventoried
files and ran its actual bundled engine, SDK and CLI; it created no user shortcut
and did not open the default profile.

The portable ZIP contains exactly those files plus the distribution manifest:
828 files, each checked against its expected SHA-256, with no unexpected,
duplicate or unsafe archive entries. Its size is 295,857,438 bytes and SHA-256 is
`1327a89deab1c127159a35d64918a37a6e27873077db488959a1052513814ecc`.
The four shipped workstation assets match the final source byte for byte.
These checks qualify the unsigned daily-use candidate, not corporate signing,
real-study business acceptance or a migration of the user's live profile.
Lexan investigation is explicitly abandoned and is not a delivery prerequisite.

## Run the packaged application

The complete portable archive is
`dist\XLPro-Integration-0.19.0-Windows-x64.zip`. Extract the whole archive, then
open `XLPro Integration.exe` inside its application directory. The archive
includes the owned engine, SDK, CLI, runtime, license notices and optional
installer; no separate old Assistant is needed.

From this directory, open:

```powershell
& ".\dist\hardened\0.19.0\XLPro Integration Evaluation-win32-x64\XLPro Integration.exe"
```

Keep the **entire application directory** together. The EXE requires its bundled
Chromium/Electron resources and `resources\app.asar`; copying the EXE alone does
not produce a standalone application. No Node installation or local web server
or Python installation is needed to run the package. It runs with the current Windows user's rights.
If corporate policy or Windows blocks unsigned applications, do not disable those
protections; obtain an approved signed build before wider distribution.

The evaluation creates its own profile at
`%APPDATA%\XLProIntegrationEvaluation`, separate from the existing tools.
The data file is `evaluation.sqlite`. Closing normally flushes pending changes;
the interface reports success only after the host confirms the transaction.
Force-terminating Windows or the process can lose not-yet-committed edits.

### Optional staged per-user installation

The package includes `Install.ps1` and `distribution.json`. The installer verifies
every listed file's SHA-256, copies only that inventory, verifies the staged copy,
then publishes a new `%LOCALAPPDATA%\XLProIntegration\Versions\<version>` directory.
It never overwrites an existing version or modifies the separate AppData profile.
Versioned Start-menu shortcuts leave previous versions available. No administrator,
service, registry installation, scheduled updater or automatic application launch
is involved. Close older running instances before launching the new version.

The default requires both a valid Authenticode executable and a detached CMS
`distribution.p7s` seal over the exact manifest bytes, signed by the explicitly
supplied trusted certificate thumbprint with a valid trust chain. An executable
signature alone does not authenticate the complete runtime. This evaluation
contains neither certificate nor seal: signed distribution remains blocked and
has not been positively qualified. No certificate discovery or signing is attempted.

Only when unsigned evaluation is allowed by organizational policy:

```powershell
& ".\dist\hardened\0.19.0\XLPro Integration Evaluation-win32-x64\Install.ps1" -AllowUnsignedEvaluation
```

Do not bypass execution policy or Windows protections. Hashes detect corruption;
an unsigned inventory does not establish a trusted publisher. The full runtime
directory remains necessary. Removing a version and its versioned shortcut is
manual; the separate data profile is deliberately retained. Retaining an old
executable is **not** a schema downgrade: after a newer payload is saved, rollback
requires an appropriate earlier backup and compatible executable.

### Owned Assistant engine and optional external connection

**Activer l’Assistant intégré** starts the packaged engine as an owned child.
Its history, technical state, logs and managed debug study copy are confined to
`Engine` inside this application's separate profile. No old history, descriptors
or studies are discovered or imported. **Se connecter à GitHub Copilot…** opens
the unmodified official CLI login in its own console after native confirmation.
The console can close immediately when an authentication is already available,
including an inherited environment credential. Process completion alone is not
reported as authentication: the bundled SDK then checks its official status
without creating a model session. The UI distinguishes recognized authentication,
missing authentication and an unavailable status check; no account identifier,
token or raw CLI output is returned to the renderer. Recognized authentication is
not proof that a model request or entitlement will succeed. No account login is
performed during qualification.
**Choisir l’atelier de compilation…** explicitly selects an existing
`Build\LocalDev` containing its guarded build scripts, independent Data and the
associated Sources checkout. Git metadata is read only after that selection.
Compiler, Git/CMake, VS Code and its C++ extension remain workshop prerequisites,
not another running Assistant application. Build commands do not bypass PowerShell
execution policy. Source/data permissions remain per-send even after selection.
Changing the workshop stops only the idle owned engine; source-restore backups
are bound to their original Sources root.

The engine modules are adapted from the authorized LocalDev source contracts:
`assistant_service`, `agent_control`, `diagnostic_evidence`, `runtime_log`,
`agent_debugger` and the loopback HTTP host. Immutable installed resources,
private state and selected workshop paths are separate. The bundled VS Code
bridge consumes an explicitly generated workspace instead of relative install
paths. Source, data, command and debugger guards remain active.

Normal close sends an owner-only pipe message and waits for engine exit.
An active job, storage scan or chat refuses shutdown without killing accepted
work. Parent failure interrupts pending chat and lets an accepted build finish;
it never terminates an independently running XLPro4. No existing engine PID is
adopted or terminated.

Alternatively, the [native client](desktop/atelier-client.cjs) can connect to an
already running external engine. Select its `dashboard-session.json` through
**Relier un ancien moteur déjà lancé…** and separately approve reading its
current state and shared conversation.
Only canonical literal `http://127.0.0.1:<port>/#<token>` descriptors are accepted.
Native-only credentials remain ephemeral; there are no redirects, proxy selection,
arbitrary endpoint paths or automatic retries. Timeouts bound wall-clock time,
including slow-drip responses. A timeout does not prove a command was not received.
Capability authentication does not certify the local process's signed identity.

The [operational UI](preview/assistant.js) exposes diagnostics, fixed
update/configure/build/test/run/debug actions, storage measurement and confirmed
cleanup, proposed source changes/apply/restore, pending human decisions and
interruption. Native confirmations are separate from cloud consent. Jobs execute
with the account's rights, not in an OS sandbox. Acceptance is not execution success.
After acceptance, the UI follows actual pending decisions, processing, responses,
interruption and job exit results. A visible shortcut focuses the pending request
without granting permission. A failed state refresh exposes uncertainty and offers
manual state refresh; commands are never resent automatically.
**Ouvrir VS Code (atelier)** retains the manual workshop's existing
`XLPro4-local.code-workspace`, requesting the official local `Code.exe` directly
instead of waiting on `Develop.ps1` and its `code.cmd` intermediary. It uses no
engine control streams and removes inherited `ELECTRON_RUN_AS_NODE`. The job
reports `outcome=requested`, not an editor-ready claim or a successful C++ launch,
and does not remain busy until the IDE closes. Missing files, spawn errors and
an observed immediate nonzero exit remain failures. A later IDE crash cannot be
ruled out by dispatch alone. The original cold CLI failure's cause is not established.
Disconnecting does not stop or roll back an engine. Closing the application
stops its idle owned engine, not an external one.
Its catalogue/SDK/debugger/runtime capabilities are conditional on that engine's
actual configuration and access. The frozen engine is exercised without a
cloud request; real-account prompts, source changes, compilation and live C++
debugging are not inferred from that local proof.

### Engine build and license boundary

The build requires Windows x64 Python 3.13, not the installed user runtime.
Create `.engine-build\venv`, install
`desktop\engine\requirements.txt`, then run `npm run build:engine` before
`npm run package:win`. SDK/build dependencies and CLI are version-pinned.
PyInstaller uses an onedir bundle. Installed executables, dependencies and
notices remain outside ASAR and inside the distribution hash inventory.
`ThirdPartyNotices` contains Python and dependency license texts, including
PyInstaller's bootloader exception. The entire `@github/copilot-win32-x64`
package, including its license, is redistributed unmodified as a subordinate
component of the integrated application. No right to modify or independently
redistribute the CLI as the primary product is asserted.

The SDK wheel omits its MIT license file; the build explicitly includes
`desktop\engine\licenses\github-copilot-sdk-LICENSE.txt`, from the
[SDK 1.0.28 release](https://raw.githubusercontent.com/github/copilot-sdk/v1.0.28/LICENSE).

`node desktop\engine-smoke.cjs` exercises the real frozen engine and the SDK-to-CLI
JSON-RPC status handshake using an owned synthetic profile, with empty runtime
configuration and logged-in-user access disabled, without sending a cloud prompt.
Pass the installed engine directory to exercise that exact installed copy.
Packaging uses a versioned output directory and retains the previously qualified
0.14 package rather than overwriting it.

Each message requires new cloud consent. Source, catalogue, attached-study,
diagnostic and selected-dossier access are distinct choices; agent mode requires
explicit source **and** catalogue permissions. An attached study is limited to
64 MiB, copied to engine memory after confirmation and identified by the digest
rechecked for its later authorized use. Study interpretation remains partial, not
a full saved-study deserializer. PNG/JPEG copies up to 2 MiB require a native
selection and separate image/cloud disclosure agreements. Their signatures are
checked without decoding in the UI; this is not complete image-format validation.
Accepted sends reset consent and the local image copy; failure retains the draft
without resending it. The shared engine conversation is not dossier-scoped.
Only an explicitly selected response enters the displayed dossier's report draft.

The debugger has two distinct, explicitly approved launch modes:
`useStudy=false` starts only the selected workshop's Debug executable, without
requiring or preparing any study. `useStudy=true` requires an attached study
authorized for that send and prepares only its managed working copy, never the
original. Both modes retain the workshop safety guard and per-action confirmation.
`stopAtEntry=true` intentionally pauses before normal application startup; an
absent application window at that point is not evidence of failed launch.
Opening the bridge and reading its idle status neither launches XLPro4 nor takes
over an existing manual debug session. A newly generated bridge workspace sets
`cmake.configureOnOpen=false` and `cmake.useCMakePresets=never`: configuring and
building remain explicit guarded workshop operations, not automatic CMake Tools
startup actions. This avoids an unrelated preset-selection prompt while the
debugger extension is waiting for startup to finish. The 40-second bridge timeout,
workspace trust and C++ extension dependency remain unchanged. An already responding
bridge is reused without rewriting its workspace or interrupting its session.
Use the rebuilt package and restart the application to load corrected frozen-engine
instructions; source edits do not change an already running engine. Current-stop
`reason` and `threadId` are cleared on continuation, process exit, adapter exit and
owned-session termination. An already active VS Code bridge keeps its loaded
extension until its session and window are closed normally; it is not hot-reloaded
or interrupted to activate a correction.

For an explicitly requested isolated reproduction, `debugger_control` supports
`prepareIsolation`. It requires an authorized attached study and a native approval,
but does **not** open VS Code or launch XLPro. It copies the selected workshop's
entire runtime Data tree, including existing caches but excluding Git metadata,
into `Engine\qualification\<isolationId>\Data`, copies the study and creates an
empty dedicated `Profile\cache`. No existing private profile is copied. The tool
hashes the original/copy files, executable and PDB and publishes `ready.json` only
after verification. Limits are 40,000 files / 8 GiB and at least 60 GiB remaining
free disk space. Links, hard-linked files, changing sources and incomplete copies
fail explicitly. An incomplete directory is retained for inspection, not launched
or silently removed.

The returned `isolationId` can then be used with `launch`, `useStudy=true` and
the same study authorized for that send. This requires a **second** native
approval. Python and the actual extension recheck the baseline; the extension
uses only the derived Data/profile/cache/study paths and marks the environment
consumed before attempting startup. A failed or completed attempt is not reused:
prepare a fresh environment. Arbitrary path/environment overrides and silent
fallback to the ordinary workshop are not supported. An older bridge without
`isolationProtocol: 1` is refused before launch and must be closed/reopened normally
with the updated package. No active user session is interrupted automatically.

This is filesystem separation of the configured runtime roots, **not an OS
sandbox**, not a guarantee of zero writes and not an isolation of every external
service/plugin side effect. XLPro may calculate or regenerate caches inside the
copies. A fresh profile does not inherit the original contour/country/login:
establish effective runtime selections before interpreting business behavior.
No actual study, catalogue or XLPro launch is part of the automated synthetic
isolation tests. No real-data preparation or launch is performed by installing
or merely opening the application.

Assistant connection, authentication and session creation each have a 60-second
deadline. Response waiting is separately bounded to 180 seconds in read-only mode
or 1,200 seconds in agent mode. Every SDK release step has a 10-second deadline;
failure to stop the owned SDK client requests its scoped `force_stop`, never
termination of XLPro, VS Code or unrelated Copilot processes. Cleanup errors are
reported alongside the original error, not hidden behind an endless busy state.
Interrupt cancels the request even before session creation; cleanup remains bounded
and is not interrupted a second time. These deadlines bound awaited SDK operations,
not an OS watchdog for arbitrary blocked Python/native code. The UI displays the
current SDK phase and last timestamped engine event without inventing percentage
completion or assuming that a quiet engine is making progress. No request is retried
automatically, and a repaired lifecycle is not proof of a successful Lexan diagnosis.

Evidence handlers execute in worker threads so synchronous reads cannot starve the
SDK timer or interrupt callback. Source/catalogue searches retain their literal,
case-insensitive, tracked-file scope and 15-second deadline. Read-only repository
status uses the same process runner with its existing 30-second deadline.
Git starts suspended, joins an owned Windows job, and resumes only after ownership
is established. Closing that job stops its descendants, including launcher children,
never unrelated Git, Copilot, XLPro or VS Code processes. Output uses temporary files
rather than inherited pipes, is limited to 2 MiB per stream and is deleted afterward.
Git filesystem-monitor hooks and optional index locking are disabled for these reads;
no global Git configuration changes. Timeout, interruption and ownership failures
remain explicit errors. These controls do not turn arbitrary native/file operations
into an OS sandbox or guarantee a successful model answer.

Independent native file reading/comparison needs no engine. UTF-8 text files are
limited to 1 MiB; excerpts to 120 lines/16,000 characters; displayed differences to
120 rows/500 characters per side. Every changed positional line is counted and
omissions disclosed. Exact-byte hashes, timestamps and file names accompany the
result; BOM/line endings can differ with no numbered-line changes. This is neither
semantic XML comparison nor a cause diagnosis. Linked ancestors and changed files
are rejected, originals remain unchanged, and contents are not automatically
persisted or sent to cloud.

## What is connected

- The same dossier identity travels between tracking and investigation.
- New dossiers receive independent opaque identities and stable sequential PV codes,
  starting at PV-0001 in a fresh normal profile. Existing high-water counters
  remain unchanged. Metadata can be edited without changing references or step provenance.
- Dossier steps can be added, edited, reordered, blocked, completed and reopened.
  In the default automatic mode, completing all nonempty steps closes the dossier. Reopening or adding a step to a
  closed dossier returns it to work in progress. A repeated completion retains its
  original timestamp; reopening clears that timestamp. New steps retain their year.
- **Statut du dossier** is available in every custom dossier rubric. Explicitly
  choose manual mode to retain a separately selected pending/in-progress/done
  status, independent from steps, journal and meeting contributions. This never
  completes/reopens a step, fabricates a realization or rewrites history.
  Declaring a new actual transition to done records its current timestamp.
  A stored manual done record may lack a historical closure timestamp; loading,
  editing work or resubmitting unchanged status keeps it absent and shows that
  uncertainty explicitly. There is no UI for inventing an old closure time.
  Returning to automatic recomputes from work: it may close or reopen the dossier.
  A needed new closure is timestamped at that explicit validation, not backdated;
  an existing valid closure is retained. Steps, source links and their recorded
  realization dates remain unchanged. Planning follows dossier status; annual
  reporting continues to count only actual completed steps.
- Report drafts and returned summaries are saved separately.
- Annual reporting aggregates actual custom dossier steps, not example records or
  project completion counts. Unfinished steps use their editable planned year;
  completed steps use an explicitly corrected realization day, or otherwise their
  completion timestamp in the device's displayed IANA time zone.
  Reopening a step returns it to its planned year and removes its old monthly result.
  This is the current state, not a frozen annual ledger.
- On a completed step, enable **Corriger la date de réalisation pour le bilan**,
  choose a date from 1900-01-01 through today in the device time zone, then submit.
  An explicit date can predate dossier creation, supporting historical work entry.
  The day stays the same across time zones; no midnight/noon timestamp is invented.
  Unchecking returns to the recorded timestamp's local day. Reopening removes both
  the original completion timestamp and correction; completing again starts with
  a fresh timestamp, not an old correction. Repeated completion, classification,
  reordering and metadata edits retain the explicit correction.
  Original step completion and dossier closure timestamps are not rewritten by
  date correction; journal, item history, source minutes and planned year are unchanged.
  Corrections are current-state fields, not a tamper-proof or versioned audit trail.
- Create/rename/remove up to 100 common families and 200 annual objectives. Family
  names are case-insensitively unique; objectives have stable identities and an
  optional explicit target of completed steps in their year. Targets are positive
  safe integers, not inferred from planned work; leave the target blank to remove
  it. Actual counts are never capped at the target, and linked work in another
  realization year does not count toward it. Changing a target changes no work.
  Project defaults pass to steps only when their override is absent.
  An explicitly empty override means no classification, not inheritance.
  Goals show linked steps realized/planned outside their own year without counting
  them toward that year's result. Filters leave the overall annual counts unchanged.
- Removing a classification keeps every dossier, step and classification reference.
  Unresolved references count as unclassified, not as renewed inheritance. One
  window-local undo restores just the removed catalogue entry, not older projects.
  The dossier's existing free-text family/context remains separate: no automatic
  conversion to annual families or legacy-data migration is performed.
- Priorities retain the incumbent meaning: 1 high, 2 normal, 3 low. New dossiers
  default to normal with no invented dates. Start/deadline are optional exact
  Gregorian dates (years 0001–9999); when both exist, deadline must not precede start.
  Editing or clearing them never changes steps, closure or issue lifecycle.
- Planning covers custom dossiers only: overdue, today, next seven days, later,
  undated, then optionally completed. Due today is not overdue; completed dossiers
  never appear overdue. Rows sort by group, deadline, priority, then PV number.
  The reference day is the device's local day; date-only differences do not depend
  on daylight-saving hours. Day changes refresh on midnight/focus without replacing
  unsubmitted forms. The daily view exposes imminent deadlines and high priorities.
  This is a bounded agenda, not a Gantt editor, calendar import or external sync.
- Manual dated journal entries distinguish facts, decisions, blockages and notes.
  Adding a point starts an automatic pending dossier; it does not reopen a completed dossier
  or override a manually selected status.
  Entries are append-only in the interface: add a correction rather than rewriting
  the original. Manual and meeting points appear newest first, with their origin.
- Each custom dossier has separately editable **Notes du dossier**, available in
  every dossier rubric. Up to 20,000 characters are retained as inert plain text,
  including whitespace. Notes do not create dated journal entries, evidence or
  Assistant reports; saving/clearing them never changes step or dossier lifecycle.
  A no-op keeps its modification date. Unsaved notes retain the existing form,
  navigation, native-close and backup guards. Submitting unchanged notes preserves
  canonical stored line endings even though HTML textareas normalize their display.
- Manual journal entries may carry an explicit author of up to 160 characters.
  This is declared free text, not authenticated identity or an audit signature.
  No author is inferred from Windows, and previous entries are not rewritten.
  Omitted authors remain omitted when loading older profiles. Notes and author
  text participate in both dossier filtering and quick search.
- Project-owned anomalies and evolutions have a title, optional inert external
  reference, and open/in-progress/resolved-delivered states. State changes append a
  dated history, including reopening. Saving the same state does not reset its date.
  The original type and identity are retained; title/reference edits are not versioned.
  Item lifecycle is independent from step completion and dossier closure; outstanding
  items remain visible on the dossier and daily overview even on a closed dossier.
  There is no remote issue synchronization, deletion, or tamper-proof audit claim.
- Dossier filtering and quick search include descriptions, steps, journal text,
  anomaly/evolution titles and external references.
- Named meeting drafts can be created, selected independently, edited, reviewed and
  explicitly closed. Their title and optional context can be edited before closure:
  civil start/end, location, participants, linked dossiers, agenda and free notes.
  Start/end are exact Gregorian `YYYY-MM-DDTHH:mm` values, independently optional;
  when both exist, end cannot precede start. No time zone, UTC instant or duration is
  inferred, including at daylight-saving boundaries. Dossier links are organizational
  references, not outcome destinations or automatic journal/step creation.
  Review and closed minutes show context read-only. Closed minutes cannot be edited.
  Calendar import, invitations, reminders, synchronization, reopening and deletion are
  not implemented. An existing ICS UID is retained as inert text, not a calendar link.
- Optional outcome authors remain declared text. A linked decision, blockage or note
  carries its author into the reconstructed journal with its source; action authors
  stay accessible in the minutes. No authenticated identity is inferred.
- A linked action becomes a pending step, not an executed operation.
- A custom dossier's meeting-sourced action can change lifecycle/order, but its source
  text remains immutable. The original closed minutes remain visible through its source
  link. Adding a meeting action to an automatically closed dossier reopens it;
  a manually selected status remains unchanged.
- Decisions, blockages and notes linked to a dossier enter its journal.
- General outcomes stay in the minutes. Source identities prevent duplicate
  projection when a closed meeting is reconstructed on restart.
- The selected dossier, meeting, workspace, dossier section, comparison tab and
  explicitly chosen annual year are retained.
- Save errors and revision conflicts stay visible without discarding in-memory work.

Search filters, completed-planning visibility, concentration mode, scroll positions,
the one-item outcome removal undo and the last classification-removal undo
remain window-local. The [browser preview](preview/README.md) deliberately remains
temporary: without the desktop bridge, reload resets all edits.
Project forms and inline status/step/journal/item/new-meeting/meeting-context forms require explicit submission. Their
unsubmitted edits are not part of autosave; navigation/normal close are guarded until
they are submitted or cancelled. Meeting outcome edits and report drafts autosave
in the desktop host. Creating or submitting a record does not imply a successful disk
commit: the local save status remains authoritative.

## Local persistence and recovery contract

The [snapshot validator](preview/domain/evaluation-state.js) validates schema 12,
with bounded local records, meeting outcomes, reports and enumerated navigation.
A valid version-1 through version-11 evaluation payload upgrades in memory without modifying
its original on-disk bytes. Existing version-2 custom dossiers receive empty manual
point/item collections without changing their identities, steps, minutes or reports.
Existing custom dossiers receive normal priority and blank dates; no historical
date is inferred from creation or completion. Version-3 journal and item histories
and version-4 schedules are preserved. Annual catalogues start empty, step classifications
remain inherited/unset, and the annual year defaults to the current local year until
explicitly selected. Version-5 annual catalogues, navigation, classifications and
timestamps remain intact; no historical realization date is inferred.
Version-6 historical dates remain intact; notes, journal authors and goal targets
are not invented on upgrade.
Version-7 notes, authors and targets remain intact. Meeting context, outcome authors
and meeting update timestamps are not invented during upgrade. A newly submitted
context requires an actual update timestamp; backwards edits and closure fail explicitly.
Unchanged submission preserves raw stored line endings, participant text, dossier-link
ordering, the optional calendar reference, update timestamp and committed revision.
Version-8 context, authors and meeting timestamps remain intact. No manual status
override is inferred on upgrade. Only an explicit `statusMode: "manual"` permits
independent dossier status and an optional closure timestamp on a done dossier.
Automatic records retain the original strict step/closure consistency checks;
non-done records cannot carry a closure timestamp in either mode.
Version-9 complete item histories, dates and status choices remain intact. No
partial-history baseline or modification timestamp is inferred during upgrade.
Version-10 item baselines and unknown modification dates are retained without
inventing an environment or source attribution.
Version-11 provenance and unknown environments remain unchanged. Historical step
markers, journal-to-archive links and meeting archives are not invented on upgrade.
On the next committed edit, the old payload is retained as a checkpoint and a version-12
payload is written. SQLite table schema remains version 1.
This upgrade is **not an import from the original Dashboard**. Earlier evaluation
executables cannot read version 12; retain the updated executable. Versions 1–5
cannot contain the new `completedOn` field; claiming an old schema does not bypass validation.
Versions 1–6 cannot claim the new notes, journal-author or goal-target fields.
Versions 1–7 cannot claim meeting context, meeting update timestamps or outcome authors.
Versions 1–8 cannot claim the independent manual status field.
Versions 1–9 cannot claim the new item-history baseline.
Versions 1–10 cannot claim `scope: "unknown"` or `dashboardSource`.
Versions 1–11 cannot claim step/meeting source markers, archived transmission
timestamps or explicit imported journal-to-meeting links.
Only `local`, `global` and `unknown` are stored scope values. Unknown is visible
on the dossier, overview and editor, never presented as local/global.
New manual dossiers keep the existing local default unless explicitly changed.
A migrated dossier's `dashboardSource` retains original `id`, original PV `num`,
original-byte SHA-256 `digest` and actual canonical UTC `importedAt`. Original
source IDs cannot repeat across migrated dossiers in a single workspace.
Imported journal points carry `origin: "dashboard"` only inside an attributed
dossier, distinguishing their source dates/authors from later local manual entries.

The [tracking domain](preview/domain/tracking-workflow.js) owns project identity,
ordered step lifecycle and named meeting contracts. It permits at most 200 custom
dossiers, 100 steps per custom dossier, 100 custom meetings and 100 outcomes per
meeting. Each custom dossier permits 100 manual points and 100 anomalies/evolutions;
each item permits 100 history events. A newly created local item's required initial
open event counts toward this limit. At history capacity, another state change
fails explicitly; metadata edits are still possible.
Titles, declared journal authors and external references are at most 160 characters;
free dossier notes 20,000; step/outcome/journal text 2,000; descriptions
and report drafts 4,000. Empty family/activity remain explicit empty values in
storage; display fallbacks do not overwrite them. Planned/classification years accept
1900–9999. Completion timestamps remain mandatory for completed steps, bounded by
the dossier's recorded creation and modification. Optional `completedOn` is a strict
Gregorian realization day, only on completed steps, independent of these timestamps.
The correction API validates against explicit current time and an explicit IANA zone;
loading historical state does not reinterpret or discard a correction after a clock
or time-zone change. Undated legacy completion import remains unimplemented.

An item may explicitly carry `historyBaseline: { state: "open" | "wip" | "done" }`
to represent a known state with **unknown preceding history and an unknown state date**.
The marker contains no timestamp and is never inferred from an empty history.
In this mode, `history` may start empty and `updatedAt` may be absent. The current
state must match the baseline until the first recorded transition. A state change
appends only the actual new state and timestamp, retains the baseline unchanged
and requires a real `updatedAt`. A metadata-only edit updates modification time
without appending a state event. All events obey chronology, adjacent states must
differ, and the final event must match the current state. The first event cannot
repeat the baseline. Unknown earlier transitions do not count as invented events.
Complete-history items still require their original open event at `createdAt`,
an update timestamp and all prior consistency checks. Creation/editing APIs cannot
add, erase or modify a baseline through normal item form input.
An unchanged item submission is a no-op, retaining both absence of a modification
date and the committed revision. Untouched title/reference text, including raw
CRLF and surrounding whitespace, is preserved even when another field changes;
actually edited fields retain the existing trimming rules.
The UI labels missing history and an unknown modification date separately from
real recorded transitions. Item states never change dossier steps or annual
realizations. A baseline is neither proof of an import nor a tamper-proof audit.
This contract alone does not import an original Dashboard; the separate guarded
merge journey below is required.

Meeting context permits 100 declared participants of at most 160 characters and
200 distinct known dossier links. Location and outcome author are at most 160
characters; agenda 4,000; notes 20,000; optional ICS UID 512. These remain plain
text, not HTML, verified identities, invitations or executable references.

The [annual domain](preview/domain/annual-workflow.js) owns catalogue edits and the
timezone-explicit projection shared by renderer and deterministic tests. Catalogue
names are at most 120 characters for families and 200 for objectives. Renaming a
classification never replaces its identity or rewrites dossier/step timestamps.

Meeting action source identity/text must match its closed outcome. Custom action
steps retain persisted completion and ordering; journal effects and the historical
fixtures' action effects are reconstructed through the shared meeting workflow.
Reconstruction never resets a completed custom action or appends its duplicate.

The [host store](desktop/store.cjs) uses SQLite rollback journaling (`DELETE`) and
`synchronous=FULL`. A transaction validates the live digest and expected revision,
saves the previous snapshot, and advances a separate monotonic revision clock.
Only the five newest previous snapshots are retained. Failed writes roll back
both the current state and checkpoint changes. A stale revision cannot overwrite
a newer one.

**Restore previous checkpoint** asks for native confirmation and replaces the
whole evaluation snapshot, including navigation. It is not a per-field undo or
a merge. The newest checkpoint is used; an invalid checkpoint fails visibly
instead of silently selecting older history. No automatic reseeding occurs for
damaged saved state. An unsupported schema is rejected without migration.
Repeated restoration does not traverse a version-history interface.

Checkpoints live in the **same SQLite file**: they can recover a damaged current
snapshot, but not a destroyed, lost or structurally corrupt database.
The SHA-256 payload digest detects accidental change; it is not authentication,
encryption or protection from another program running as the same user.
Profile contents are not application-encrypted: **do not enter secrets, sensitive
business content or production operational records in this unsigned evaluation**.

### External backups

Open **Sauvegardes externes** in the local-save bar, then **Exporter le suivi…**.
Submit or cancel open forms first. The desktop host flushes confirmed edits, opens
the native Windows save picker with overwrite confirmation, and writes a complete
backup of dossiers, ordered steps, journal, item histories, annual catalogues,
minutes, draft reports, returned reports and persisted navigation. The three
fixed examples retain their existing evaluation semantics.

The [backup module](desktop/backup.cjs) owns a UTF-8 JSON envelope with
`format: "xlpro-integration-evaluation-backup"`, `formatVersion: 1`,
`exportedAt`, `applicationVersion`, an exact JSON-string `payload`, and `sha256`.
The digest covers metadata and the original payload string **before** upgrading
supported snapshot versions 1–11 in memory. Envelope and snapshot versions are
independent. Unknown formats/fields, future versions, malformed text, changed
checksums and files larger than **16 MiB (16,777,216 bytes)** fail explicitly.
This bound also applies to export; oversized state is never silently truncated.
Metadata has strict timestamp/version bounds. The checksum is neither a signature
nor proof of a trusted source, and the file is **not encrypted**.

The host writes an exclusively created same-directory temporary file, syncs and
closes it, then renames it onto the destination. A failed replacement does not
truncate an existing file; the owned temporary file is cleaned up. Keep backups
outside both the application directory and its profile, on approved storage.
Host path checks also resolve filesystem aliases before rejecting these protected
locations. The renderer never receives a filesystem path or general I/O capability.

**Restaurer un fichier…** verifies the chosen file before a separate native,
default-cancel confirmation. Replacement is whole-state, never merge/per-field
undo. A valid current snapshot is retained as a checkpoint. Optimistic revision
checks cover the picker/confirmation delay; another writer cannot be overwritten
using an older window's revision. Native backup dialogs cannot overlap.
Cancellation/invalid input leave the profile unchanged. Saving confirmed edits
before the picker is separate from restoring, and unsubmitted forms remain guarded.
The source backup file is never rewritten by restoration.

An external file can repopulate a **fresh separate profile after loss**, or
explicitly recover a corrupt/missing current payload in an otherwise usable
evaluation database. Invalid current bytes are not retained as a valid checkpoint.
It does **not** repair structural SQLite damage, replace an unknown database schema,
or import the original Dashboard/Assistant. An unreadable database remains inert
and visibly failed; restoration can instead target a fresh evaluation profile.

### Original Dashboard migration preflight — no import

Open **Reprise de l’ancien Dashboard**, then **Analyser un export JSON…**.
Choose a synthetic/test export produced by the original Dashboard's full-state
JSON export (`registre-suivi-YYYY-MM-DD.json`). The evaluation is not qualified
for sensitive or production records. It never searches the old profile or reads
its browser storage, databases or sharing server.

The [preflight module](desktop/dashboard-import.cjs) accepts only the confirmed
`AppState.version: 1` contract: `seq`, `projects`, `meetings`, `families`, `goals`.
It does not reuse the original importer's permissive normalization, accept
array-only legacy variants, or mistake evaluation backups for original exports.
Future versions, malformed UTF-8/JSON and files larger than 16 MiB fail explicitly.
Each collection is bounded to 1,000 entries and the analysis to 50,000 entries;
an exceeded bound fails instead of producing a supposedly complete partial report.

Counts cover all bounded source entries, including nested steps, completions,
journal points, anomalies/evolutions and meeting outcomes. Each issue category
shows its full occurrence count and at most three representative source paths.
Occurrences can overlap: this is not a count of distinct broken records.
The dossier list is a separately labelled preview capped at 200 representable
entries. Titles/references remain source values, rendered as inert text.
The original-byte SHA-256 and length identify what was read; neither authenticates
the source or constitutes authorization to import.

Notes of up to 20,000 characters, journal authors of up to 160 characters and
positive safe-integer goal targets now have equivalent storage contracts.
Meeting context and outcome authors have equivalent bounded contracts, including
exact civil-minute dates, schedule ordering and unique dossier links. The analyzer
validates these limits without truncating, importing or returning their raw contents;
representability of these fields does not establish overall compatibility.
Independent dossier status and missing historical dossier closure dates are now
representable without completing steps or inventing a date. Preflight reports
these source conditions as notices, not unsupported-field blockers; it does not
silently convert any record or establish overall compatibility.
Missing item histories are now representable as an explicit undated baseline.
Every source item receives a notice, including an open item that might have been
reopened; no opening, resolution or update date is derived from its creation date.
The analyzer still constructs no candidate and performs no transfer.
Explicit journal source links are preserved by the separate merge planner below.
Date-only, undated and historical
step completions remain distinct; the analyzer never supplies missing instants.
Already pushed meeting outcomes use read-only archival without replay; no action
correspondence is guessed. Actual existing PV references, identities, catalogue
conflicts and target capacities are checked. Local/global environment and contour
cannot be inferred from this export and are always flagged per source dossier.

Submit or cancel open forms first. Confirmed edits may finish saving before the
picker; the analysis itself does not write the source, SQLite state or checkpoints.
The host compares the selected export against the committed profile and checks
its revision again after reading. A concurrent change rejects that comparison.
Native inspection/backup dialogs cannot overlap. Later local saves mark the
report stale. The report stays only in window memory and is neither persisted
in snapshots/backups nor restored after restart. A corrupt profile must be
recovered separately; inspection is not repair.

The analysis does not execute the separate merge journey described below.
A successful preflight is not a claim of migration readiness or legacy parity.
There is no scheduled backup, cloud synchronization, retention policy, encrypted
archive, or supported profile-management UI in this evaluation.

### Explicit additive Dashboard migration

The approved policy is **keep the current work and add source records with
explicit conflict resolution**, never wholesale replacement or implicit
field-by-field overwrite. Open **Reprise de l’ancien Dashboard**, choose
**Préparer une fusion…**, and select the approved full JSON export in Windows.
Preparation reads only that chosen file and the evaluation's committed snapshot.
It never searches the original profile or calls its sharing server.

The [merge planner](desktop/dashboard-merge.cjs) supports dossiers, historical
steps, explicit journal-to-meeting links and **read-only archived meetings**.
Unsupported fields, broken classifications/links, demo records, malformed data
or chronology fail the whole operation.
No unsupported portion is silently omitted to produce a partial success.

Completed historical steps retain exactly a UTC timestamp, a date-only value,
an explicit empty value or an absent date, without inventing instants. Original
planned-year presence and raw text remain source metadata. An undated completion
counts in its planned/fallback year but not a fabricated month; a date-only source
completion counts on that day. Unchanged editing retains its precision; real
reopening/recompletion records only the actual new transition. Explicit annual
date correction remains available.

Both originally open and closed source meetings become immutable archives,
retaining context, raw minutes, explicit destinations, original transmission
timestamps and source identity. Existing steps/points are kept as supplied; no
action is matched by text, reconstructed or projected twice. A source-open archive
is not an editable local draft. Create a new normal meeting to continue its work.
Excluded referenced dossiers block the complete merge rather than silently dropping
links. Duplicate source identities are skipped, not synchronized. This preserves
content without claiming editable legacy-meeting parity.

For a supported export, the plan preserves source text, raw line endings, manual
status, creation/update timestamps, notes, journal kind/date/author, current
item states, original item creation and exact external references. Source items
receive an explicit undated baseline, no fabricated modification date or dated
opening/resolution events. Source status is manual; a source done dossier keeps
an honestly unknown closure date. Environment is `unknown` and contour is
`Non précisé`, as explicitly approved; neither is guessed from content.
An explicit later metadata edit can fill them without changing source attribution.

No PV number is reserved for examples in normal use. Every actually occupied source PV or
original dossier-ID conflict needs an explicit **new PV** or **exclude** choice.
The deterministic new PV is above the maximum source/target counter and shown
before confirmation. It is not inferred as the identity of an existing dossier.
The original PV remains visible on the migrated dossier. Import IDs are stable,
kind-scoped SHA-256 keys derived from original IDs; no title/text matching is used.
An already migrated source identity defaults to exclusion and cannot be added
again even if its title, status or file digest changed. This does not synchronize
later source changes; reconciliation of an updated source is not implemented.

Catalogue ID/name conflicts require explicit reuse of a selected existing entry
or a distinct new name where possible. Reuse never changes the target's name,
year or goal quota. Source references are remapped only through these explicit
choices. Excluded dossiers are not transferred; catalogue decisions are separate
and their exact addition counts remain visible even if every dossier is excluded.
Capacity is checked on the actual candidate, including selected exclusions/reuse.

Changing decisions disables commit until **Recalculer et vérifier l’aperçu**.
The final acknowledgment covers references, exclusions, classifications and
unknown environments. The renderer receives only a preview and opaque token;
the original bytes, selected path and candidate snapshot remain native-only.
Changing choices rotates the token. The revision is rechecked after preparation,
and again before/after each native confirmation/backup step. Original bytes are
reread and their digest must still match. A stale token, source or target rejects.
Plans and source content remain in memory, not persisted in snapshots or backups.

**Sauvegarder puis confirmer la fusion…** requires a separate native external
backup location, then a default-cancel Windows confirmation. Backups cannot
replace the selected source or live inside the profile/runtime. Backup failure,
picker cancellation, confirmation cancellation and concurrent writes leave the
profile unchanged. A completed backup may remain after cancellation/rejection.
The final validated addition uses the existing atomic revision-checked SQLite
transaction and checkpoints the previous snapshot. All existing dossiers,
meetings, drafts, reports, catalogues selected for reuse and navigation remain
unchanged. The token is consumed before commit, preventing silent retry/replay
after an uncertain response. Reload the profile before retrying an unconfirmed
result. The external backup and **Restaurer le point précédent** provide the
existing explicit whole-state rollback paths.

Qualification uses synthetic records and temporary profiles. A user-supplied
export can be analyzed read-only without constituting authorization to migrate
the live evaluation profile. Signing, approved handling of real records and
independent production qualification remain required.

Windows packaging uses the packager's supported `tmpdir: false` mode to build
directly in the output directory, avoiding transient final-directory rename
failures observed on Windows. Close the owned evaluation executable before
repackaging; locked-file errors still fail explicitly rather than being ignored.

## Desktop boundary

The Electron host was selected to qualify the existing linked interaction slice
as a runnable Windows application without first rewriting its UI. This does not
establish that Electron beats all alternatives in footprint, performance or
enterprise support. The portable runtime is materially larger than a native-only
or system-WebView host; no comparative memory/startup benchmark is claimed.

The [main process](desktop/main.cjs) serves an allowlisted local `xlpro://suite`
asset protocol; it opens no HTTP listener. The renderer has sandboxing and context
isolation enabled, Node integration and webviews disabled, and a restrictive CSP.
Remote requests, external navigation, popups, downloads and permission requests
are denied. The [preload bridge](desktop/preload.cjs) exposes only
load/save/confirmed checkpoint restore, dedicated native backup and original-export
inspection pickers, constrained revision/token-bound additive migration,
fixed authenticated operational requests/native evidence selection, and close
acknowledgement, reviewed native ICS selection and bounded clipboard writes;
there is no generic SQL,
filesystem, shell, arbitrary URL or command-execution bridge. IPC checks the owned main
frame. These are bounded safeguards, **not completed security qualification**.

The development and packaged evaluation still require production hardening:
signed distribution and update trust, production debug policy,
real-data handling and retention, corporate distribution and
independent security/accessibility/performance qualification.
The evaluation disables RunAsNode, NODE_OPTIONS and extra file-protocol privileges,
requires ASAR-only loading and enables embedded ASAR integrity. The exact fused
artifacts are exercised natively. `npm run package:hardened` produces the default
inspect-disabled candidate under `dist\hardened\<version>`, with Node CLI
inspection and renderer DevTools disabled. It also removes Chromium remote
debugging switches before creating a window. `npm run test:hardened` launches
that exact executable without debugger injection and checks native window
startup, graceful close/restart, synthetic state preservation and refusal of
requested Node/Chromium inspection ports. No real profile is opened.
`npm run package:win` keeps a separate diagnostic evaluation package under
`dist\<version>` for Playwright UI qualification; its Node CLI inspection
remains enabled. Its UI checks do not substitute for exact hardened-binary
testing. Both packages remain unsigned evaluations, not a production trust
decision or independently approved security policy.
The bundled engine, guarded lifecycle controls and reviewed ICS import are
delivered. Reordering within a board column retains the dossier's lifecycle mode;
changing columns explicitly selects manual status without changing its steps.
ICS import is not live calendar synchronization. Additive migration deliberately
does not reconcile later source edits or overwrite existing records.
An Assistant view for a new dossier deliberately starts without synthetic evidence
or an automatic conclusion; its report is manually authored.

## Source repository boundaries

The dedicated [ClementD2/xlpro-integration](https://github.com/ClementD2/xlpro-integration)
GitHub repository is private and contains application source,
tests, synthetic contract examples, design documentation and dependency lockfiles.
Runtime distributions, dependencies, generated engine builds and qualification
outputs remain local. Real tracking profiles, migration exports, backups,
credentials and signing keys must never be staged or committed. `.gitignore`
excludes the application's standard local-data names; choosing a different
backup filename does not make that file safe to publish.

Publishing source does not publish a Windows release or provide a trusted
signature. Keep the separately qualified hardened distribution and its receipt;
the diagnostic package is not its substitute. No source-control operation
imports, reads or synchronizes the real tracking database.

## Reproduce the evaluation

From this directory, using Node 24.14.0 or later and Windows x64 Python 3.13:

```powershell
npm ci
python -m venv .engine-build\venv
.\.engine-build\venv\Scripts\python.exe -m pip install -r desktop\engine\requirements.txt
npm run build:engine
npm test
npm run package:win
npm run test:browser
npm run test:desktop
npm run package:hardened
npm run test:hardened
node desktop\distribution-smoke.cjs --hardened
```

`npm start` starts the development desktop host and uses the same distinct
evaluation profile as the package. The first Electron use may download its
pinned runtime. Build/test dependencies are local, pinned development dependencies.
`package:win` first runs `build:brand`, rendering the original local SVG symbol
into 16/32/48/256 Windows icon entries and the native window PNG with installed
Edge. The SVG wordmark and favicon are packaged and served by the fixed asset
allowlist; no network image or font is required.
`test:browser` uses an installed Microsoft Edge through Playwright, with an
ephemeral loopback-only static server stopped at completion.

`test:desktop` launches the **packaged executable**, not a browser imitation. It
first verifies empty normal profiles, first PV-0001 creation, empty-route/search
behavior, first meeting, restart, original PV-0001..3 imports and preservation
of legacy drafts. The remaining fixture journeys use the explicit
`XLPRO_EVALUATION_TEST_EXAMPLES=1` opt-in alongside a validated
`XLPRO_EVALUATION_TEST_PROFILE`; the hardened package ignores that opt-in.
The host-provided `examplesEnabled` load metadata is independent of stored
snapshots and available even when a corrupt profile needs explicit recovery.
The suite also verifies custom dossier
creation/editing, step ordering/block/close/reopen, manual journal, anomaly/evolution
states and history, named meetings, historical completion-date correction, manual report,
free notes, declared journal authors, optional goal targets,
restart, linked contributions, conflict presentation and confirmed recovery. It also
exercises real external file I/O, cancellation, altered/truncated/future/oversized
backup rejection, confirmation-time revision conflicts, restoration into a fresh
profile, damaged-payload recovery and refusal to repair structural database damage.
Original Dashboard preflight additionally verifies cancellation, source-file and
SQLite byte preservation, malformed/future/oversized input, source-title escaping,
concurrent-profile rejection, ephemeral reports and representable field limits.
Only explicitly owned synthetic profiles/files are removed. Native picker choices
and confirmation responses are stubbed inside the test process; production backup
still requires the user's native file selection and restoration decision.
It never opens the default profile. Screenshots/runtime evidence are written
under ignored `desktop-test-results`; build outputs and hashes under ignored
`dist`. Packaged assets are allowlisted; tests, inventories, profiles and
development dependencies are excluded. Electron license notices remain bundled.
Historical-step precision, archived minutes/no replay and unchanged native
resubmission are exercised through the actual merge/restart/UI journey.
Operational command-path proof uses an owned authenticated loopback fixture, never an incumbent
service: connection cancellation, consent/image transmission, native decisions,
jobs, file comparison, remounting during refresh and explicit report handoff.
Additional native journeys start the actual bundled engine, cancel sign-in,
import reviewed ICS, copy minutes through a test-only clipboard stub, create
follow-up meetings, and remove/undo records without orphaning private reports.
The actual frozen and installed SDK/CLI perform a local JSON-RPC status handshake
with logged-in-user access disabled, without sign-in, a model session or a cloud prompt.
The frozen and installed engine also exercise their official authentication-status
query in a temporary empty engine profile; only a boolean is consumed, never an
account identifier. Native success/failure feedback uses synthetic login outcomes,
not an automated real OAuth login.
Installer tests use isolated synthetic destinations and never install into the
user's real application directory. The distribution smoke copies the exact
inventoried package through its own installer, rechecks every installed hash,
launches that installed executable, and retains an explicit synthetic draft
across restart in a separate temporary profile. It uses `-NoShortcut`: real
Start-menu integration and signed installation remain unqualified.
Run native and installed-runtime qualification serially. Full runtime installation
has a bounded ten-minute allowance; the small synthetic installer unit fixture
retains its shorter limit.

The observed packaged runtime is Electron 45.1.0, Chromium 156.0.8078.49, Node
24.22.1 and SQLite 3.53.4. Store unit tests and the smoke harness's external
inspection use the developer Node's SQLite, which can differ; consult the
generated runtime report rather than inferring the desktop version from PATH.
Automated coverage does not replace real task testing or certify production use.

The 0.18.6 source-search repair passed 277 Node-runner unit tests. Its twelve
synthetic Python lifecycle cases include synchronous evidence-tool timeout and
interruption. Eight additional Python cases use real Windows processes to verify
launcher descendants, inherited output, timeout, cancellation, pre-cancelled work,
output limits, nonzero exits, refusal before execution on ownership failure and
unchanged tracked-search inputs/index. A local search of the selected workshop
also returned normally, including under the frozen engine's DLL search environment;
this did not contact Copilot, read the full study or launch XLPro.
The earlier 0.18.5 package/archive remain unchanged. No completed Lexan diagnosis
is claimed by these repairs or offline checks.

The 0.18.5 lifecycle repair passed 276 Node-runner unit tests, including ten
synthetic Python cases for blocked startup/auth/session/response, bounded cleanup,
preserved primary errors, cancellation before session creation and normal success.
The diagnostic packaged suite passed 232 checks, including actual phase/event
rendering and no invented progress; the browser suite passed 218 checks.
The hardened runtime and its isolated installation passed the existing checks.
These runs use synthetic profiles and mocked model responses: they do not establish
where the earlier real request blocked or demonstrate a completed Lexan diagnosis.
The earlier 0.18.4 package and archive are retained unchanged.

The 0.18.4 isolation change passed 275 Node-runner unit tests, including a wrapper
executing 18 Python qualification cases and 11 tests driving the actual extension's
launch logic. These cover separate approvals, unchanged originals, fresh copies,
modified/missing/extra files, links, insufficient space, one-use consumption,
changes during approval and refusal of an old bridge. The existing eleven Python
debugger-policy cases and five native-opening cases remain included. The browser
and diagnostic packaged suites passed 218 and 230 checks respectively. The exact
hardened runtime and its isolated installed copy passed startup/restart and
inspection refusal; 827 installed runtime files were rehashed. The frozen
qualification module, debugger execution code, tool policy and bundled extension
match the reviewed source. The earlier native GUI dispatch evidence remains
versioned 0.18.3 with unchanged launcher/native source hashes; it is not a new
0.18.4 real-workshop test. No real Data snapshot, study launch or Lexan rendering
is qualified by these automated checks. The 0.18.3 archive is retained unchanged.

The 0.18.3 operational correction passed 263 unit tests, including eleven Python
debugger-policy/workspace cases, five Python native-opening cases and four tests
of the actual JavaScript extension's stop-state transitions, plus 218 browser
and 230 diagnostic packaged checks. Fourteen browser checks cover progress,
permission navigation, cancellation, failure, interruption and explicit refresh
recovery. The exact hardened runtime and its isolated installed copy passed
startup/restart and inspection refusal; 827 installed runtime files were rehashed.
The frozen debugger startup, native dispatch and shared GUI launcher's bytecode
and constants match the reviewed source, as do the bundled extension bytes.
A real VS Code GUI opened with an empty isolated profile and the synthetic
workspace title, while the native job released in 0.026 seconds and the editor
remained alive; that owned window closed normally. This did not open the user's
workshop, touch their debugger, prove the original cold-profile failure's cause,
or qualify its resolution in their profile. The 0.18.0, 0.18.1 and 0.18.2
archives are retained unchanged. Existing user bridges are not hot-reloaded.

The 0.18.2 debugger-startup correction passed 258 unit tests, including eleven
Python cases covering launch policy, actual generated workspace settings,
reuse without overwriting an existing bridge workspace and unchanged timeout
failure behavior, together with 204 browser and 230 diagnostic packaged checks.
The exact hardened runtime and its isolated installed copy passed startup/restart
and inspection refusal; 827 installed runtime files were rehashed. The packaged
debugger startup implementation's bytecode and constants match the reviewed
source, as do the frozen agent policy and tool description. The 0.18.0 and
0.18.1 archives are retained unchanged. These automated checks do not include
a real cloud prompt or prove successful cold bridge activation and C++ launch
in the user's VS Code environment.

The 0.18.1 empty-study launch correction passed 258 unit tests, including a
regression exercising eight Python policy and launch-contract cases, together
with 204 browser checks and 230 diagnostic packaged checks. Both the exact
hardened runtime and its isolated installed copy passed startup/restart and
inspection refusal; all 827 installed runtime files were rehashed. The frozen
agent instructions and debugger tool description are checked against the source
constants inside the packaged executable. No model prompt, real profile,
original study or live debugger launch is part of that automated qualification.
The 0.18.0 archive is preserved unchanged. Real Assistant-controlled launch
acceptance remains separate, as does the native workshop-opening issue.

The 0.18.0 sign-in correction passed 257 unit tests, 204 browser checks and
230 diagnostic packaged checks. Both the exact hardened executable and its
temporary installed copy passed startup/restart and inspection-port refusal.
All 827 installed runtime files were rehashed, and the actual installed SDK/CLI
authentication-status path returned only a boolean without creating a model
session. The unchanged 0.17.0 archive remains available as a qualified fallback.
These checks do not establish acceptance of a real model request, compilation
or live debugger session.

The 0.17.0 delivery passed 243 unit tests, 195 browser checks and
225 diagnostic packaged checks. The separate hardened executable passed
black-box startup, close/restart, inspection-port refusal and empty-profile
checks, including refusal of the test-example opt-in. All 827 inventoried
installed hardened runtime files were rehashed; the installed engine and
black-box restart persistence were exercised without debugger injection. All
22 packaged application source and brand files match the source tree byte for byte;
package metadata is verified against the packager's deliberate development-field
pruning and runtime-policy field. Both packaged source sets are identical;
only generated policy metadata differs inside their ASARs. The complete default
ZIP contains exactly the hardened runtime files and their manifest.
The native executable contains the dedicated gold/slate icon, not the default
Electron icon. The preceding 0.16 independent visual review identified narrow-window resumption
priority; the correction was scored resolved from recaptured desktop and narrow
screenshots. The harness could not resume its synchronous reviewer, so a separate
verdict reviewer assessed that single correction. No approved generated composition
or quality-bar card was available; this is not visual or accessibility certification.
After replacement qualification, superseded 0.14/0.15 runtime copies, the old ZIP,
the rejected design-question state and obsolete duplicate test logs were removed.
Sources, regression fixtures, current evidence, frozen engine and dependencies
were retained; no user profile or installed legacy tool was removed.
No live profile transfer, account sign-in, cloud prompt, real compilation or
live C++ debugging was performed.
