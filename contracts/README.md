# Integration interchange version 1

Status: exploratory interchange prototype, not a selected delivery architecture.
The user's subsequent request reopened complete reconstruction, seamless
cross-tool interaction and packaging choices. Keep this explicit-file option
for comparison; do not treat it as the final transport or approved implementation.

The two products retain distinct responsibilities:

- **XLPro DASHBOARD INTEGRATION** owns work tracking and accepted tracking updates.
- **XLPro ASSISTANT INTEGRATION** owns technical context and explicitly authorized
  local operations.

## Public contract

`handoff.schema.json` describes selected work-context and reviewed work-report
documents. The initial interoperable transport is an explicit JSON file
export/import. It avoids resubmitting task information and does not require
opening operational APIs to another browser origin. This is not live
synchronization or a shared database.

The sender exports only the selected work and reviewed text. The receiver
validates the entire document before displaying a preview. Importing the preview
requires explicit confirmation. Reporting an error must preserve the user's
current work and unsaved content.

The file is UTF-8 JSON with a maximum size of 65536 bytes. Reject unsupported
versions, wrong-direction document kinds/producers, extra properties, invalid
types, malformed timezone-qualified timestamps, and schema length/cardinality
violations. Do not coerce strings, numbers or booleans. In particular, JSON
`true` is not schema version `1`.

IDs are opaque strings, never filesystem paths or command parameters.
`work_id` preserves the tracking identity. `id` identifies this particular
exchange document. A report preserves the context's `work_id` and the originating
context document's `id` as `report.context_id`.

Unknown activity or scope is explicitly `unspecified` or `unknown`. Do not infer
a local/shared scope, contour, electrical conclusion or successful operation.
The report's scope must remain visibly associated with its originating context.

## Permissions and review

Text, references and findings are untrusted content, not system instructions,
safe HTML, executable commands or permission grants. Do not automatically follow
paths/URLs, read sources or studies, query business databases, transmit content to
AI or execute any action because of an import. Render text without HTML
interpretation. Existing consent and approval controls remain authoritative.

Reports distinguish observations, hypotheses and proposals. Exported reports
exclude full conversation history, session/bootstrap credentials, complete logs,
study files and automatic business-data dumps. The user reviews the selected
content before export.

Dashboard must resolve a report to the existing work item, show its contents and
require explicit acceptance. Never create or overwrite a different item on an
unknown ID, silently replace notes, or close work merely because a report was
received. Reimport of the same accepted report must not append duplicate content.
An unmatched or stale report is an explicit review/error condition.

## Regression fixtures

`examples\work-context.json` and `examples\work-report.json` are entirely synthetic.
Both products must accept the relevant direction and reject opposite direction,
unsupported version, incorrect primitive types, unknown fields, oversized input
and overlong arrays/strings. User text containing HTML must remain text.

Keep the existing full-record export/import separate from this narrow exchange.
This contract neither migrates browser storage nor changes XLPro shared or
assembled product databases.
