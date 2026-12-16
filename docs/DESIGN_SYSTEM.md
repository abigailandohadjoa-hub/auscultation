# Shared interface design

The clinician, organization and platform apps share one system font, type scale, palette, spacing, control sizes and set of interaction rules. All 38 application pages load `packages/shared/src/styles.css` through their root layout. The platform app adds a few layouts of its own in `apps/platform/src/app/platform.css` and has its own shell, because platform staff are not members of an organization.

The visual direction is grouped surfaces in the style of Apple Health, in our own colours: flat white cards on a grouped grey background, bold titles, capsule controls, a sage header wash, a floating tab bar and bottom sheets on phones. The clinician app is designed first for the stethoscope's built-in screen and for phones.

## Styles

Files in `packages/shared/src/styles/`, in load order:

- `tokens.css`: palette, section tints, typography, spacing, radii, shadows, motion and control height. Change these shared values before adding one-off styles.
- `base.css`: shell, navigation, headings, cards, tables, dialogs and shared states.
- `workflows.css`: clinical and administrative page layouts, including print reports.
- `forms.css`: inputs, search, selects and password controls.
- `auth.css`: one frame for sign-in, registration and recovery.
- `interaction.css`: press, hover, keyboard, touch and accessibility preferences.
- `feedback.css`: read-only details, empty, error and recovery states.
- `grouped.css`: the grouped-surface layer, phone and device-screen layouts.
- `records.css`: recording quality, replaced clips, amendment and follow-up notices, policy enforcement labels, ticket and review history timelines, and service notices. Loaded last.

## Navigation and components

Files in `packages/shared/src/components/`:

- `tab-bar.tsx`: phone navigation with two tabs, Overview (heart icon) and Browse.
- `browse.tsx`: the Browse page (`/browse` in both apps). Every section is a card with a coloured icon tile, grouped by purpose, with a search field. Each card opens that section's page.
- `browse-sections.ts`: the Browse groups and each section's tint, defined once and shared by Browse and the sidebar.
- `sidebar.tsx`: larger-screen navigation that mirrors Browse: Overview, Browse with a disclosure, then each group under a collapsible heading. The sidebar can be hidden.
- `back-button.tsx`: a chevron-left button naming the page one level up. Sections go back to Browse, detail pages to their section, and Settings and Help to Overview. Overview and Browse have none. Forward and drill-in actions use chevron-right.
- `profile-sheet.tsx`: the account sheet opened from the top-right avatar. Settings and Help & support live here only, not in Browse or the sidebar.
- `forms/password-field.tsx`: show and hide with an accessible label and state, autocomplete, minimum-length guidance and Caps Lock feedback. The password is never stored or logged.
- `forms/submit-button.tsx`: consistent action icons and an explicit pending state.
- `forms/pending-invitations.tsx`: lets a signed-in account with no workspace join the organizations that invited it.
- `clip-quality.tsx`: the clinician's quality check for a recording (Usable, or Not usable with the problems found) and **Record again**. Unassessed clips say "Quality not assessed".
- `exam-relations.tsx`: amendment and follow-up actions on a signed examination, and the notices that link an examination to its original, amendments and follow-ups.
- `enforcement.tsx`: the label on every organization policy saying how it takes effect: enforced by the server, applied in the app, or recorded for review.
- `ticket-escalation.tsx`: escalation to the platform team and the ticket's shared history.
- `workspace-review.tsx`: the screen an organization sees while it is not active, including the platform team's message and the answer form, and open service notices.

## Design rules

Use the platform system font. On phones and larger screens keep body text near 14–16 pixels and supporting text at least 12 pixels. Build hierarchy from size, weight and spacing together. Shared buttons and icon controls have a minimum 44-pixel target; primary authentication actions are 48 pixels.

Use one primary action per task, filled secondary actions, text actions for lower emphasis, and a distinct destructive treatment. A waiting form shows a specific pending label and blocks duplicate submissions.

Use the neutral surface and line tokens (`--surface`, `--surface-muted`, `--surface-subtle`, `--surface-hover`, `--line`, `--line-strong`) for structure. Use the accent tints (`--sage`, `--sage-line`, `--green-soft`) only for selected, positive or brand states, and the `--tint-*` colours only for section icons. Do not add one-off hex colours.

Motion uses `--ease-out`, `--ease-drawer` and the `--duration-*` tokens. Pressable elements scale to 0.97 on pointer-down. Keyboard-triggered presses do not scale, and hover effects apply only to fine pointers. Reduced motion keeps short fades and removes movement. Reduced transparency and higher contrast switch to solid surfaces.

Input fields show no focus ring, glow or colour change when tapped or focused; the text cursor marks the active field. Buttons and links keep a visible keyboard focus outline.

Give letter-spacing in `em` and type sizes in `rem`. Write only the standard `backdrop-filter` property: the CSS build adds the `-webkit-` prefix, and declaring both drops the standard one in Chrome.

Keep wide tables inside their own scroll region on phones. Use the shared page headings, status badges, empty states, error states and form controls on new pages.

## Device screen (up to 260 pixels wide)

The stethoscope's built-in screen gets a glance view rather than a shrunken page. The rules are in the `@media (max-width: 260px)` blocks at the end of `grouped.css`:

- One column. Detailed panels such as charts, activity and device status are hidden but stay reachable from Browse.
- Three type sizes only: 17px for page titles and key numbers, 13px for all reading and tappable text (headings set apart by weight), and 12px for secondary notes.
- Fields, search and buttons are 36 pixels tall. Button icons are hidden so labels have room.
- Metrics form one grouped list, tables become stacked rows, and Browse cards become compact one-line rows.
- The tab bar shows icons only, and the back button is a round chevron.
- Dialogs fill the screen, with full-width stacked buttons.

The device screen runs the same web app in a browser; it is not a native watch or embedded app.

## Product language and identity

Show organization names and initials in the organization shell. A hospital or clinic owner account is shown as the organization ("Organization account"), not as a person, and is not counted as a team member. Keep the signed-in email in a labelled account section; do not use it as a person's name. Show read-only properties as definition lists rather than inputs.

Pages describe supported actions and current limitations. Keep provider names, environment configuration, implementation plans and internal review notes out of the interface. Translate failures through `errorMessage`; only deliberate `UserFacingError` messages are shown verbatim. Activity display and CSV exports use `activityLabel`.
