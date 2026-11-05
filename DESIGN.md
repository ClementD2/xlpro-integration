---
name: XLPro Integration
description: A connected, light engineering workspace for tracking, investigation and reviewed return.
colors:
  canvas: "#f5f6f7"
  surface: "#fff"
  ink: "#243a52"
  secondary: "#586b7c"
  line: "#d7dfe4"
  line-soft: "#e9edf0"
  gold: "#dda318"
  accent: "#865900"
  accent-hover: "#edb632"
  accent-soft: "#fff5dc"
  slate-hover: "#354f69"
  slate-soft: "#edf2f6"
  green: "#236449"
  green-soft: "#eaf5ee"
  amber: "#805100"
  amber-soft: "#fff3d6"
  danger: "#983b2d"
  danger-soft: "#fff0ec"
typography:
  display:
    fontFamily: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif'
    fontSize: "clamp(28px, 2.5vw, 36px)"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-.025em"
  headline:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "18px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-.01em"
  title:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "16px"
    fontWeight: 650
    lineHeight: 1.5
  body:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "14px"
    lineHeight: 1.65
  label:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "13px"
  metadata:
    fontFamily: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
    fontSize: "12px"
  source:
    fontFamily: "Consolas, monospace"
    fontSize: "13px"
    lineHeight: 1.6
rounded:
  marker: "4px"
  control: "6px"
spacing:
  tight: "8px"
  compact: "12px"
  group: "16px"
  row: "20px"
  section: "24px"
  column: "32px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-assistant:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  button-assistant-hover:
    backgroundColor: "{colors.slate-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  badge:
    backgroundColor: "{colors.slate-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.marker}"
    padding: "4px 8px"
  badge-observed:
    backgroundColor: "{colors.green-soft}"
    textColor: "{colors.green}"
    rounded: "{rounded.marker}"
    padding: "4px 8px"
  badge-hypothesis:
    backgroundColor: "{colors.amber-soft}"
    textColor: "{colors.amber}"
    rounded: "{rounded.marker}"
    padding: "4px 8px"
---

# Design System: XLPro Integration

## Overview

**Creative North Star: "Connected engineering workspace"**

A light, task-first workspace connects a dossier, its investigation and a reviewed return. White working surfaces, a light resource rail and precise Windows system typography provide continuity without a decorative dashboard shell. Warm gold identifies tracking; slate identifies investigation. An original interlocking XL mark gives the tool its own identity.

This records the built replacement in `preview\index.html`, `preview\theme.css`, `preview\app.js`, `preview\assistant.js` and the two authored SVG assets. The user's pinned XLPro 400-inspired gold and XLPro 6300-inspired slate supersede seed da46015d and the discarded blue/midnight proposal. These are implementation colors, not certified corporate hexadecimal values. The mark is not an official Legrand logo or corporate endorsement. Design documentation does not qualify the unsigned evaluation for production or certify accessibility.

**Key Characteristics:**
- Light persistent resource rail and contextual, underlined workspace navigation.
- Gold tracking actions and slate investigation actions on white working surfaces.
- Unboxed registers, fine separators and a compact next-action panel.
- System typography with distinct operational, metadata and source-reading roles.
- Explicit permissions, keyboard focus, reduced motion and responsive window sizing.

## Colors

Warm gold supplies tracking emphasis; cool slate supplies investigation identity and readable structure.

### Primary
- **Tracking gold** (`gold`): the authored mark's L, Dashboard primary-button fill, current tracking underlines and next-action top rules.
- **Readable gold ink** (`accent`): Dashboard links and textual emphasis; it is deliberately darker than the gold fill.
- **Gold hover** (`accent-hover`) and **gold wash** (`accent-soft`): Dashboard primary hover and contextual next-step surfaces.

### Secondary
- **Investigation slate** (`ink`): shared text, the mark's X and Assistant primary fill. Assistant buttons use white text.
- **Slate hover** (`slate-hover`) and **slate wash** (`slate-soft`): Assistant hover, contextual selection and neutral evidence badges.

### Tertiary
- **Evidence green** (`green`, `green-soft`): completed work, observed evidence and positive return notices.
- **Verification amber** (`amber`, `amber-soft`): hypotheses, blocked states, deadlines and preview warnings.
- **Failure red** (`danger`, `danger-soft`): errors, destructive actions and the removed side of a comparison.

These are semantic state colors, not additional product identities.

### Neutral
- **Canvas** (`canvas`) and **white surface** (`surface`): outer background, fields and working plane.
- **Supporting slate** (`secondary`): explanatory copy and metadata.
- **Structural line** (`line`) and **quiet line** (`line-soft`): section boundaries and subordinate separators.
- The resource rail uses a light grey-blue field (`#edf1f3`), not a dark navigation plane.

**The Context Before Color Rule.** Pair semantic color with written state and an additional marker; observed evidence, hypotheses and proposals remain separately named.

## Typography

**Display Font:** Segoe UI Variable Display, with Segoe UI and system fallbacks.
**Body Font:** Segoe UI Variable Text, with Segoe UI and system fallbacks.
**Label/Mono Font:** Body family for labels; Consolas with monospace fallback for source references.

**Character:** Compact system headings and straightforward French operational copy. Evidence uses the ordinary reading scale rather than a separate decorative type system.

### Hierarchy
- **Display:** fluid page and dossier headings using the frontmatter metrics, normally bounded to 32ch; narrow windows use 28px and 22ch.
- **Headline:** section headings; next-step and resume titles have local larger treatments.
- **Title:** evidence and local section headings.
- **Body:** general reading copy, with paragraphs generally bounded to 72ch.
- **Label:** form labels, explanatory notes and secondary actions.
- **Metadata:** references, provenance, scope and state annotations; reference numbers use tabular figures.
- **Source:** wrapping inline references; technical preformatted content uses the same family and size with line-height 1.65.

Textareas inherit the body font and use line-height 1.7. The report editor is not a miniature monospace document.

## Layout

The desktop shell is a full-window grid: notice and white header above a persistent light resource rail and the working area. The rail is 244px wide, sticky beneath the 88px header, and its dossier list owns a bounded vertical scroll. Main content uses a white background with 24px top and 36px horizontal padding. There is no fixed global maximum width in the ordinary shell.

Registers and evidence are rows separated by rules, not floating cards. The Today
register and its 280px resume panel now precede weekly summaries, planning and the
status board. Dossier detail retains its supporting column.

The 0.19.0 Assistant uses a full-height desktop working plane: a 72px global header,
compact dossier identity and panel navigation, engine status, then the conversation
and composer. The dossier rail stretches within the window rather than extending
past it. The conversation owns its scroll; the composer is always accessible.
Atelier, Preuves and Retour au suivi occupy one optional side panel. Its nominal
width is 340px, bounded to 280–520px and at most 44% of the available working plane.
Keyboard, pointer and clickable resize controls expose the actual bounded value.
The panel can move left or right; these presentation choices are not stored records
or permissions. Closing/resetting restores focus to a visible panel trigger.

- At 1320px and below, header action labels hide, Today and Assistant supporting columns tighten, and the register moves environment details onto a second row.
- At 1080px and below, ordinary tracking columns stack. The Assistant remains a
  desktop workstation above 760px, with a narrower 184px rail up to 1100px.
- At 760px and below, the header stops sticking and wraps workspace navigation onto its own row. The rail becomes an expandable dossier strip, with a bounded list and filter revealed on expansion. Main padding becomes 20px 18px 0; forms and working columns stack.
- On the narrow Today view, the same resume panel is visually ordered after the heading and before the weekly summary, other overview sections and the register. It retains reference, title, next verification and both actions while hiding its secondary heading, prose, rule and context footer. This is the implemented Today composition, not a rule for every page.

The narrow Today ordering is a CSS presentation order; the source still places the summary before the register/resume layout. It is not evidence that keyboard or assistive reading order was reordered.

Focus mode hides the resource rail and dossier detail aside. Tracking retains its
existing content bounds; the Assistant uses the freed working plane. New messages
preserve the conversation reading position and expose an explicit return shortcut.
One side-panel scroll serves workshop commands or evidence/return content. Pending
decisions have a bounded region directly above the composer and never imply approval.
Below 761px, panels stack before the conversation with document scrolling retained.

## Elevation & Depth

Routine work surfaces are flat: tone, one-pixel borders, top rules and whitespace establish structure. The resource rail remains light. Buttons and selected dossiers do not receive decorative shadows.

### Shadow Vocabulary
- **Modal overlay** (`0 20px 70px #152b4540`): the quick-switch dialog, separated by a translucent slate backdrop (`#172f4a66`).

**The Structural Depth Rule.** Use borders and tone for routine grouping; the modal is visibly more elevated than ordinary working surfaces.

## Shapes

The recurring form is a precise rounded rectangle: controls and dossier rows use the control radius, while badges, reference markers and keycaps use the smaller marker radius. Status dots remain circular. Working sections usually remain unboxed and square-edged. The quick-switch dialog has a local 10px radius; it is not the radius for every container.

The original identity consists of interlocking angular X and L paths in slate and gold. `preview\assets\integration-logo.svg` adds the XLPro Integration wordmark; `preview\assets\integration-symbol.svg` carries the same symbol without lettering. Preserve these authored assets rather than substituting a corporate mark.

## Components

### Buttons

Direct operational controls, not floating promotional calls to action. Shared buttons use a 44px minimum height, the control radius and frontmatter padding. Dashboard primary buttons use gold fill with slate text; Assistant primary buttons use slate fill with white text. Hover follows the respective workspace accent. Secondary buttons are white with a fine grey-blue border and a light cool hover field. The `quiet` class does not establish a separate visual variant in the stylesheet.

State transitions are background-color changes (140ms) using `cubic-bezier(.16, 1, .3, 1)`. Disabled controls show reduced opacity and a not-allowed cursor; the state does not explain the reason by itself.

### Chips

Static, compact labels with written state. Neutral/proposal badges use pale slate, observed/completed states green and hypotheses/blocked states amber. Evidence symbols add a check, question mark or directional marker. They are not interactive filters.

### Cards / Containers

Registers, steps, evidence and journal entries are unboxed lists with internal separators. Next-step blocks use a contextual accent wash and gold top rule; resume and report side sections use a gold top rule without enclosing shadows. Return notices use a green wash; errors use the failure wash. Outlined containers are retained where functional, including permission fieldsets and file comparison tables.

### Inputs / Fields

White fields have a one-pixel grey-blue border (`#9aabb7`), the control radius and frontmatter padding. Single-line controls have a 44px minimum height; textareas resize vertically. Read-only textareas and disabled inputs use the canvas background. The report textarea uses a slight cool tint (`#f8fafb`), a 180px minimum height in
the side panel and a 4000-character limit. The compact Assistant composer uses a
68px minimum height. Its eight independent per-send agreements are disclosed
above the input, with an actual selected count, an Escape-to-close path and automatic
opening for invalid required consent. No agreement survives an accepted send.

The shared visible keyboard focus is a three-pixel outline (`#28709b`) with a three-pixel offset, covering links, buttons, fields, disclosure summaries and focusable regions. A skip link exposes the main working area. Live status and error regions carry operational feedback.

### Navigation

The two exact product names remain XLPro DASHBOARD INTEGRATION and XLPro ASSISTANT INTEGRATION; compact workspace links read Dashboard and Assistant with French descriptions. The current workspace has a gold or slate underline, not a filled segmented pill. Tracking views and dossier tabs use text with a gold underline; investigation tabs use slate.

The light resource rail carries local status, dossier creation, filtering and reference-led dossier rows. A selected row has a white field, fine border and `aria-current`. Mobile uses an explicitly expandable strip; focus mode is an independent opt-in control.

Quick search uses a native modal dialog for dossiers and contextual actions. Ctrl K or Cmd K opens it; Up/Down move among results, Enter opens a result and Escape closes it. Search navigation grants no operational access.

### Dossier Continuity and Permissions

Reference, contour and environment link tracking to investigation. Local and shared/global environments remain distinct; unknown is not relabelled local. Evidence, hypotheses, proposals and executed results retain separate language. Technical maintenance and diagnostics sit behind disclosure controls; sending permissions are visible within the operational form.

Cloud, sources, catalogue, study and image permissions remain distinct and per-send. Local command approvals remain separate, with Windows confirmation where implemented. Selecting an attachment or switching workspace is not consent. The engine's conversation and local readings belong to the workshop, not automatically to a dossier; only an explicitly reviewed return enters its tracking.

The browser preview starts empty and uses temporary state; labelled examples require explicit qualification mode. Windows starts without demonstration records and has a local profile and save-status feedback; a displayed return is not proof of durable save until that feedback confirms it. Empty dossier and meeting views lead directly to creation without fabricated evidence. Some report helper copy still says temporary even in the shared desktop rendering; this is not a product-wide memory-only contract.

Reduced-motion preferences remove animations and transitions and prevent smooth report-jump scrolling. Forced-colors rules reinforce boundaries and current selection. These source-level provisions preserve accessibility requirements; no browser, keyboard, contrast or assistive-technology certification is implied by this record.

## Do's and Don'ts

### Do:
- **Do** retain the original interlocking XL assets and the pinned gold/slate workspace distinction.
- **Do** keep the desktop resource rail light and routine working surfaces flat.
- **Do** preserve dossier identity, environment and written evidence states across workspaces.
- **Do** retain explicit per-send permissions, distinct command approval and truthful save feedback.
- **Do** retain visible keyboard focus, reduced-motion handling, bounded scroll regions and narrow-window collapse.

### Don't:
- **Don't** restore the discarded blue/midnight identity or treat seed da46015d as the current direction.
- **Don't** describe the authored mark or implementation colors as official, certified or corporately approved.
- **Don't** imply that switching workspace, selecting a file or displaying a result grants access or proves durable success.
- **Don't** replace written evidence states with color alone.
- **Don't** turn fixture counts, incidental logo lettering metrics, helper-copy inconsistencies or unverified quality claims into system rules.
