---
name: AsoBeast
description: The signed in App Store Optimization app, set to the finish level of Vercel, Plausible, Linear and Adapty, in the brand's own orange.
colors:
  brand: "#f89820"
  brand-ink: "#1c1408"
  series: "#d2700a"
  series-tint: "#fbeedb"
  series-dark: "#f89820"
  series-tint-dark: "#2b2114"
  brand-text: "#a8520a"
  brand-text-dark: "#f89820"
  brand-mark: "#d2700a"
  brand-mark-dark: "#f89820"
  previous: "#cdc8c0"
  previous-dark: "#3d3933"
  info: "#1d4ed8"
  info-dark: "#60a5fa"
  series-2: "#2563eb"
  up: "#137a3a"
  up-tint: "#e4f5e9"
  up-dark: "#4ade80"
  up-tint-dark: "#0d2a18"
  down: "#c2272d"
  down-tint: "#fde6e6"
  down-dark: "#f87171"
  down-tint-dark: "#3b1414"
  warn: "#7c6200"
  warn-dark: "#e8c34a"
  page: "#faf9f7"
  surface: "#ffffff"
  surface-2: "#f4f2ee"
  line: "#e7e4df"
  line-2: "#eeebe6"
  ink: "#1c1917"
  ink-2: "#6b665f"
  ink-3: "#716b64"
  page-dark: "#0c0b0a"
  surface-dark: "#141311"
  surface-2-dark: "#1c1a17"
  line-dark: "#2a2724"
  line-2-dark: "#221f1c"
  ink-dark: "#efece7"
  ink-2-dark: "#a39d94"
  ink-3-dark: "#8a847b"
typography:
  hero:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.024em"
  title:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  metric:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  dialog:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.25
  heading:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.006em"
  body:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  dense:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  control:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0"
  caption:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.35
  tick:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.3
rounded:
  tag: "4px"
  control: "6px"
  panel: "8px"
  overlay: "12px"
  avatar: "5px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.brand-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 12px"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 12px"
  pill-up:
    backgroundColor: "{colors.up-tint}"
    textColor: "{colors.up}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "22px"
    padding: "0 7px"
  pill-down:
    backgroundColor: "{colors.down-tint}"
    textColor: "{colors.down}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "22px"
    padding: "0 7px"
  pill-brand:
    backgroundColor: "{colors.series-tint}"
    textColor: "{colors.brand-text}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "22px"
    padding: "0 7px"
  pill-flat:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "22px"
    padding: "0 7px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "0"
  panel-header:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.heading}"
    padding: "12px 16px"
  metric-tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.metric}"
    padding: "14px 20px 16px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.dense}"
    height: "44px"
    padding: "0 16px"
  list-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.dense}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 8px"
  nav-item:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    typography: "{typography.dense}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 8px"
  nav-item-active:
    backgroundColor: "{colors.series-tint}"
    textColor: "{colors.brand-text}"
    typography: "{typography.dense}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 8px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.dense}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 10px"
---

# Design System: AsoBeast

## Overview

**Creative North Star: "The Morning Standings"**

AsoBeast is opened once a day, after the daily run, to learn what moved. The system is built for that glance: one calm page of panels on a warm neutral ground, a single orange that belongs to the brand and to the data alike, numbers set in tabular figures that line up like a standings table, and change always written beside its value with a sign or an arrow in the direction colour. It sits at the finish level of Vercel, Plausible, Linear and Adapty, which the owner named as the bar, and it is the category standard played straight rather than a theme: a visitor who has used any of those products knows where everything is before they notice the colour.

The old look is the anti-reference. It boxed every section in the same card with a grey sentence under its title, repeated a pill for every attribute, put an icon beside every heading, spread text over two sizes and used the brand orange, blue, amber and a mono face at once. This system replaces that with a short type scale, panels only where a block is an object, pills only for a change or a state, icons only where a row needs a type glyph, and one accent family.

**Key Characteristics:**

- One sans face, Geist, with tabular figures everywhere a number can be compared.
- One hue family for the brand and the data: the brightest shade on the single primary button, a darker text shade for what is selected or yours, a deeper shade on chart lines and marks, the palest tint behind inline bars and a selected item.
- Green and red mean direction and nothing else, and never travel without a sign, an arrow or a word.
- Flat panels with a hairline border on a warm neutral ground; no shadow below an overlay.
- A metric strip that drives one chart, a sentence that says what moved, lists with inline bars, tables at 44 px.

## Colors

A warm neutral ground with one orange family and two signal hues, mirrored in a dark theme that is one step lighter per layer rather than a shadowed one.

### Primary

- **Brand Orange** (#f89820): the fill of the one primary button in a view and of a checked checkbox or switch (with a near black check or thumb), and in the dark theme the brand text, the brand mark and the chart series. In the light theme it is never text on a surface (2.1:1 on white).
- **Brand Text** (#a8520a light, 5.4:1 on white and 4.7:1 on the brand tint; #f89820 dark, `--brand-text`): text and icons that mean selected or yours: the active sidebar item, a `brand` pill, the chosen day of the captured day picker and the current sign up step, each on the brand tint. Orange text is only ever this shade.
- **Brand Mark** (#d2700a light, 3.5:1 on white; #f89820 dark, `--brand-mark`): marks of 2 px or more that need 3:1, not 4.5:1: the active metric tab and line tab underline, an unread or new dot (Alerts, the Discovered tab, What's New, the latest release), a progress bar or ring, and a link's underline on hover. It is also the chart series, sparklines and the end dot in the light theme, where the brand shade is too light to read as a line.
- **Brand Tint** (#fbeedb light, #2b2114 dark, `--brand-subtle`): the background of the active sidebar item and of a `brand` pill (the own app's row in the search results carries a 3 px brand mark start bar instead, so its You pill stays visible); inline bars behind list rows use the same tint (`--chart-tint`).
- **Previous Period** (#cdc8c0 light, #3d3933 dark): the comparison line under the series; always thinner and never filled.

### Secondary

- **Information Blue** (#1d4ed8 light, #60a5fa dark, `--info`): reserved for the chart system and the subtitle match mark (`MatchedText`), never a tag, a dot or text. The second series of a multi series chart is the brighter #2563eb (#60a5fa dark). An informational pill (`info`, the Essential tag) is ink on surface 2, not blue.

### Signals

- **Up** (#137a3a on #e4f5e9; dark #4ade80 on #0d2a18) and **Down** (#c2272d on #fde6e6; dark #f87171 on #3b1414): the direction of a change, as a pill or as coloured text with a sign. Up means better, so a position that fell from 14 to 6 is up.
- **Warn** (#7c6200 light, 5.8:1; #e8c34a dark, 10.9:1): a yellow amber, never orange, so a warning never reads as the brand: the word "High" in a priority column, a stale check and the weak grade; never a fill. **Critical** uses the down red.

### Neutral

- **Page** (#faf9f7 light, #0c0b0a dark): the ground every panel sits on.
- **Surface** (#ffffff light, #141311 dark): panels, the sidebar, the top bar, table rows.
- **Surface 2** (#f4f2ee light, #1c1a17 dark): the segmented control track, a hover row or sidebar item, a flat pill and an informational pill.
- **Line** (#e7e4df light, #2a2724 dark) and **Line 2** (#eeebe6 light, #221f1c dark): panel borders and header rules, then the lighter divider between rows.
- **Ink** (#1c1917 light, #efece7 dark), **Ink 2** (#6b665f light, #a39d94 dark) and **Ink 3** (#716b64 light, #8a847b dark): text, secondary text, and labels, captions and axis ticks. Every pair passes 4.5:1 on its surface in both themes.

### Named Rules

**The One Family Rule.** The brand orange and the data orange are shades of one hue, and the one accent of a screen: spent on action (the primary button, a checked control), selection (the active sidebar item, the active metric or line tab), ownership (a `brand` pill: Default, You, Yours, Latest, Next), unread dots and progress. Everything else is neutral, and status keeps its own hues: a warning is yellow amber, never orange, and a spinner turns in ink 2.

**The Direction Only Rule.** Green and red appear on a change, a signal or a critical word, and on nothing that is merely a category. Grades are words with a quiet marker, never a painted column.

**The No Blue By Default Rule.** Blue is held in reserve for a second chart series, chart markers and the subtitle match mark. It is never a tag, a dot or text, so it never competes with the orange (`styles/utility-classes.test.ts`).

## Typography

**Display Font:** Geist (with -apple-system, Segoe UI, sans-serif)
**Body Font:** Geist (same face)
**Label/Mono Font:** none; identifiers that need a monospace use the system monospace stack, and a number never does.

**Character:** one neutral grotesk at a short scale, with weight doing the small steps and size doing the two big ones. Numbers use the face's tabular, lining figures (`font-variant-numeric: tabular-nums`) wherever they can be compared. Geist is the face of one of the products set as the bar; it is widely used, which is accepted here as a brand commitment.

### Hierarchy

- **Hero** (600, 36px, 1.1, -0.024em): the billing wall's heading and plan prices from `sm` only; no signed in screen uses it.
- **Title** (600, 24px, 1.2, -0.02em): the page title, once per page.
- **Metric** (600, 28px, 1.1, -0.02em): the value of a metric tab or a headline figure, with its delta pill beside it; at most one strip of them per page.
- **Dialog** (500, 17px, 1.25): the title of a dialog, sheet or confirmation, one step above the panels under it so the overlay reads first; the keyword in the keyword sheet's header included.
- **Heading** (600, 15px, 1.4, -0.006em): a panel or section heading, every section, one size.
- **Body** (400, 15px, 1.45): the lede sentence, action titles, dialog text; prose keeps to 70ch.
- **Dense** (400, 14px, 1.45): table cells, list rows, navigation, controls; the size a daily session reads for minutes at a time, so it never drops below 14 px. Names in a row take 500.
- **Label** (500, 13px, sentence case, no tracking): column headers, metric tab labels, pill text. The line under a page title is label size at the step's default weight in ink 2 (`META_LINE`).
- **Caption** (400, 13px): metadata lines and notes under a figure.
- **Tick** (400, 12px): chart axis ticks, sidebar group labels and the priority words.

### Named Rules

**The Five Sizes Rule.** A screen uses title, heading, body or dense, label or caption and tick, plus the metric size in one strip and the dialog size in an overlay's title. Every size is a named step: no raw `text-xs`, `text-sm` or `text-base` anywhere, except the 16 px of an input and a text area below `md`, so a phone does not zoom (`styles/utility-classes.test.ts`).

**The Sentence Case Rule.** Labels and column headers are sentence case with no letter spacing; the old tracked uppercase label is retired.

**The Tabular Rule.** A number that sits in a column or beside another number is tabular, right aligned with its header, with one count of decimals per column and the unit in the header; dates and ids stay left.

## Layout

The shell is a 232 px sidebar on the surface colour with a hairline right border and a 52 px top bar that carries the breadcrumb, the run status and the command key. Page content sits on the page colour with 32 px side padding at desktop and the density gutter below `sm`, inside the existing width utilities (`page-wide` at 1600 px for the dashboard and overview, `page-full` for the keywords table).

Vertical rhythm is a 4 px scale: 24 px between the page header and the first panel and between panels, 12 px between a panel header and its rows, 8 px inside a list, 16 px of horizontal padding in a table cell and a panel header. A panel header is at least 47 px tall with its 15 px heading centred and a hairline below; a panel footer is 12 px over and under in caption size and ink 3.

Sections are separated by space and panel edges, never by a tinted band. Two column areas split a 12 column grid 7 to 5 once the content box reaches 64 rem and stack below; the dashboard and the overview size their grids by container queries (`@container/dashboard`, `@container/overview`) so the sidebar's width is not a proxy for the content box. At 375 px the metric strip becomes a two by two grid, the page header's controls wrap under the title, the Apps table drops to app, visibility and 7d, lists keep their bars, and the top bar keeps only the breadcrumb, search, the health dot, the theme toggle and the account.

### Named Rules

**The Object Rule.** A panel exists only around a block that is an object: a metric strip with its chart, a list, a table, the action queue. Headings, sentences and a lone figure sit on the page.

**The Two Densities Rule.** Lists are 36 px rows, tables 44 px with a 36 px compact option, navigation and controls 36 px. Nothing in the shell is taller than 44 px except a chart.

## Elevation & Depth

Flat by default. A panel is a surface with a 1 px line on the page colour; the dark theme conveys the same hierarchy with a surface one step lighter than the page and a lighter line, never a shadow. Hover is a surface step, selection is the surface 2 tint plus a 2 px inline start bar in ink, so a selected row can be told from a hovered one.

### Shadow Vocabulary

- **Segment** (`0 1px 2px rgba(0,0,0,0.06)`): the raised pill of a segmented control, the one shadow in the shell.
- **Overlay** (`0 8px 24px rgba(0,0,0,0.12)` light; `0 1px 0 rgba(255,255,255,0.06) inset, 0 12px 32px rgba(0,0,0,0.6)` dark): menus, popovers, dialogs and sheets.

### Named Rules

**The Flat Page Rule.** No shadow below an overlay. A flat container carries a line or a tint, never both plus a shadow.

## Shapes

A restrained radius scale by role: 4 px on tags and checkboxes, 6 px on buttons, inputs, pills, segmented controls and list row hover, 8 px on panels and the table frame, 12 px on menus, popovers and dialogs. A child radius never exceeds its parent, and nothing in the shell is rounder than 8 px except an overlay; `rounded-xl` and `rounded-2xl` live only in `components/ui` and on the billing wall (`styles/utility-classes.test.ts`). App icons are the exception by design: their radius is 22.5 percent of their size with a 4 px floor (4 px at 16, 5 px at 24, 7 px at 32), so they read as store icons. Borders are 1 px hairlines in the line colour; the metric strip divides its tabs with vertical hairlines and marks the active tab with a 2 px brand mark underline on the panel edge.

## Components

### Buttons

- **Shape:** gently rounded (6 px), 36 px tall with 12 px side padding, dense size (14 px) at 500; `lg` is 40 px, `sm` 28 px in label size, `xs` 24 px, an icon button 36 px from `md` and 32 px below.
- **Primary:** brand orange fill with near black ink (#1c1408), one per independent task in a view; hover darkens the fill one step. A trigger that only opens a dialog is outline, never primary.
- **Outline:** surface fill with a hairline border, hover to surface 2; **Ghost:** no border, ink 2 text, hover to surface 2 and ink; **Link:** see Links. A control that starts a request stays focusable with `aria-disabled` and dims; it is never `disabled`. The one exception is the submit button of an auth form, which is `disabled` and dimmed until the page is ready.
- **Focus:** a solid 2 px ink ring everywhere, offset by 2 px from a filled control (the primary button, a checked box, a switch); nothing translucent. An orange ring is about 2:1 on the page, so the ring is never orange.

### Pills

- **Style:** 22 px tall, 6 px radius, label size at 500, tinted fill with its own text colour. Variants: up (green), down (red), flat (surface 2 with ink 2), and the state words Paused and Checking in flat.
- **Use:** a change (the delta beside a metric, the 7d column, the Change column, an alert's kind of move), a count that is a state (`1 critical`), a state that changes, an insight (Beatable, Dropping), or ownership in a change feed (yours, competitor). Ownership of a state is the `brand` pill (brand tint, brand text): a localization's Default role, You in the search results, Yours in top charts, the Latest release and the Next checklist step. Further variants carry status tints: success, warning and destructive; `info` is ink on surface 2 (the Essential alert tag). Never a source, a store, a market, a tag or a category, which are text; never a pill that would appear on every row of a list. A localization's read role is a pill on every screen (`ReadRoleBadge`): Default in `brand` and Also flat, prefixed with the market where several markets read one localization (`US · Default`). A new entrant in a search results or chart list is the word New in the up colour, as the delta beside it is coloured text.

### Change and delta

Four forms exist, each in `components/ui/delta-chip.tsx` or beside its list, and each pairs the direction colour with a glyph, so colour is never the only signal.

- **Trend chip** (`TrendChip`): a signed figure with an up or down arrow and its period, `+5 7d`, `-0.05 7d`, `+3 30d`. As a pill (22 px, tinted) it sits beside a metric value and in the Apps table's 7d column, where the period moves into hidden text; as text it is the metric tab's second period note (`-3 30d`). Higher is better; zero is ink 2 with a flat mark.
- **Delta chip** (`DeltaChip`): an arrow and an unsigned magnitude, for positions, where the arrow already says the way and lower is better. The keywords table's Change column draws it as a pill (`↑ 2`), with the words Lost and New; its accessible name is `up 2 since yesterday`.
- **Position delta** (`PositionDeltaChip`): the same arrow and unsigned magnitude as label size text without a pill, beside the Last 7 days line, or the Last 30 days line when that window is chosen.
- **One arrow:** every change uses the same up and down arrow (`DirectionArrow`, the glyph of the chips above), lifted 0.07 em so it centres on the digits beside it rather than on the line box. Movers lists write it before the magnitude in the direction colour, `↑ 8`, `↓ lost`, `↑ new`; the dashboard's Moved tab carries it in up and down pills, and the Apps table's Moved column as coloured arrows before plain counts, `↑3 ↓1`. The arrow is hidden from assistive tech and the change is named in words.

### Links

- A link is ink text with a 1 px underline in ink 3 offset 4 px, which turns to the brand mark on hover, all held by the `link-underline` utility (`FOOTER_LINK` and the `link` button variant use it too). The text is never orange and never blue. A panel's footer link sits at its right.
- A link to a section, or to a panel or field inside one, opens there on every page, below the top bar, however late the page streams in. The section keeps its place while the panels around it load, until the person scrolls, clicks or types. It never moves someone who has already scrolled, and a reload or the back button keeps the browser's own position.

### Page header

- A page opens with its title; an app page sets the 32 px store icon beside it with store, home storefront and the store page link on one label size line under it. The line of facts under a title (`META_LINE`, label size in ink 2) joins its parts with a middle dot: counts and run state on the dashboard, version, price and snapshot day on the overview. A daily page adds the lede (`LEDE`, body size in ink 2, 70ch) with its figures at 500 in ink.
- `PageHeader` (`components/layout/PageHeader.tsx`) draws it: the title, the controls at the right with the one primary last, then the lede and the facts line. A page under the app band passes `titleHidden`, which keeps its name as a visually hidden `h2` under the band's `h1`, and opens with its control row instead of a second visible heading.

### Collapsible sections

- A section the viewer can fold (`CollapsibleCard`, or `SECTION_TOGGLE` with `SECTION_CHEVRON`) is a panel whose `h2` title is the trigger: the title, then a 16 px chevron in ink 2 beside it that points right while closed and down while open, turning in 150 ms. Hover underlines the title in ink. Header controls stay visible while closed, so a closed section is one line: its description is the first line of its open content, and an info tip sits at the right of the header. Closed content is not mounted.

### Priority words

- `PriorityWord` (`components/actions/PriorityWord.tsx`): Critical in the down red, High in warn, Medium and Low in ink 2, as 12 px uppercase words at 600 with wide tracking in a 64 px column (`PRIORITY_COLUMNS`) before the action title, with the app named on a caption line under the title on the dashboard. They are the one uppercase label in the system, because a priority is read as a mark, not a word.

### Panels

- **Corner Style:** 8 px.
- **Background:** surface, with a hairline border; the header is at least 47 px tall with 16 px side padding, the heading at the left and a count in label size and ink 3, a segmented control or a range control at the right; a footer line in caption size and ink 3 says what the panel reads or over which window, with its link at the right. No sentence sits under a panel's title: what a panel reads goes in its footer. `CardDescription` stays in the card primitive and no screen uses it.
- **Shadow Strategy:** none (see Elevation).
- **Internal Padding:** 16 px in headers and table cells, 8 px around a list so its 36 px rows can carry a hover and a bar.
- **Full bleed:** a table or list that runs edge to edge in a panel sits in `CardContent` with `PANEL_BLEED`, which cancels the panel's side and vertical padding, and draws no frame of its own: never a bordered table inside a bordered panel.

### Metric strip

- The first panel of a page: four metric tabs divided by hairlines, each a pressable button with a label, a 28 px value with its trend or count pills on the same line, then a one line note in caption size and ink 3. The active tab carries a 2 px brand mark underline and decides, through the URL, what the chart in the same panel shows; the chart's own title and range control sit on a row above the plot. On a phone the strip is a two by two grid.
- `MetricStrip` (`ui/stat-tile.tsx`) draws every strip and lays out by its own width: four columns from 768 px of strip width (two by two below), three from 512 px (one below), or two. Unframed (`framed={false}`) it heads the panel that holds its chart; framed, the default, it is a bordered panel of its own. A tile is a tab (`onSelect`) only where it drives the chart below or a URL filter, otherwise a static figure, and its `delta` (a trend pill or a state badge) sits beside the value. `MetricStripSkeleton` draws the same geometry while it loads.

### Charts

- One area or line chart per panel, 268 px tall at desktop and 200 px below `md`, drawn through the chart system in `components/charts/theme.ts`; the keywords map is 360 px (300 px below `md`). The series is the data orange at 2 px; the previous period is the previous grey at 1.5 px; the fill is a 16 percent to 0 vertical fade of the series; the grid is horizontal hairlines in the line 2 colour with 12 px ticks in ink 3; the axis has no line. A day whose checks are still running is a dashed segment that ends in a hollow dot; a listing change is a dashed vertical line in ink 3, with its shape at the foot where the chart types it (diamond a release, ring screenshots or icon, triangle any other change); a competitor's release is an outlined diamond in a lane above the plot, and a store funnel spike a four pointed star in the same lane. The key (`ChartKey`) is label size in ink 2 with a short swatch per series, right aligned above the plot, or in a row under it beside a footer link when the chart carries change markers; never inside the plot. Lines are monotone; integer counts use step interpolation. Rank charts keep the reversed square root axis and draw rank bands as one orange ramp of five tints with unranked in surface 2; a multi series chart uses the eight colour series palette (orange, blue #2563eb, teal #0f766e, violet #7c3aed, rose #db2777, grey #6b7280, umber #8a5a2b, olive #5f6b1f) with eight dash patterns in the same order, and a legend in band or rank order. The overview's peer chart is the one chart with two comparable lines: the app in the data orange solid and its peers in the second series blue with the second dash pattern, a search source change as a dashed day line in ink 3, and a sentence under it stating the reading. A sparkline in a table is 72 by 22 px, the series colour at 1.5 px, no fill, no axis. The trend on a dashboard app card is the one exception: 48 px tall across the card, a 2 px line in the direction colour (up green, down red, flat ink 2) over a 12 percent fill of the same colour, with an end dot.

### Breakdown lists

- A panel of 36 px rows (40 px below `sm`) under label size column heads in ink 3: a 16 px app icon, the keyword at 500, a market code in ink 3, on the overview a 30 day sparkline, then the position move as `14 → 6` with the new position at 500, and the change. Behind the name a bar in the series tint whose width is the size of the move, capped at 20 positions and reaching at most 60 percent of the row, so the eye reads magnitude before the number. The change is the arrow and magnitude in the direction colour; new and lost are words after their arrow. All, Climbers and Fallers sit in the panel header as a segmented control.

### Tables

- The table kit, 44 px rows with 16 px cell padding from `md` (8 px below), 36 px header rows with 13 px sentence case headers in ink 3 over a hairline, 14 px cells, no zebra, a lighter line between rows, hover to surface 2. Numeric columns and their headers are right aligned and tabular; a name cell holds a 24 px app icon, the name at 500 and a 12 px ink 3 line under it. The keyword table keeps 44 px rows, right aligns its score columns, shows change beside position, fits its default columns inside its frame from 1280 px (its cell padding steps from 12 to 10, 8 and 6 px as the frame narrows) and keeps a slim meter under each score. A totals footer repeats the header style and counts: keywords, ranked, not ranking, in the top 10, moved up, moved down.
- Facets sit behind one **Filters** control (`data-table/FiltersControl.tsx`): a popover from `md` and a bottom sheet below it, both a dialog named Filters, with the active count as a flat pill on the outline button. A renderer reads a column's numeric flag with `numericProps(column)`.

### Navigation

- The sidebar: the mark and the product name at 14 px 600, a workspace switcher as an outlined 6 px control, then 36 px items at 14 px in ink 2 with an 18 px lucide icon, hover on surface 2 in ink, the active item on the brand tint with its text and icon in brand text; a count sits at the right. Workspace and App are 12 px group labels; What's New, Documentation and the version sit at the foot. The top bar is 52 px on the surface with the sidebar toggle and breadcrumb at the left; on an app page the run status, Refresh and Run daily sit at the right, then search, the API health dot with its word, the theme toggle and the account. The health badge keeps only its mark below `sm`.

### Account bars, system notices and toasts

- **One notice line** (`NoticeLine`, `components/layout/notice-line.tsx`): the surface, a hairline, a 16 px glyph in the tone's hue and the sentence in ink at dense size, held to 110ch, with its link in `link-underline` right after the sentence, never at the far edge. The tone is the glyph alone: neutral in ink 2, warning in warn, critical in the down red. No tinted fill, and no red or amber text.
- **Account bars** (`AccountNotice`) sit under the top bar across the content column and cannot be dismissed, because they state a condition of the account: a trial (a clock, ink 2 until three days are left, then warn), a paused workspace (a pause mark in warn) and a suspended one (a crossed octagon in the down red), the most severe first. The sentences come from `lib/plan-choice.ts` unchanged.
- **The system notice** (`SystemBanner`) is about today's data, so it stays in the page above the title as a flat 8 px panel on the same line: a triangle in the down red for a store breakage or a scheduled deletion (an alert), a clock in warn for a delayed run (a status), the title at 500 and the detail in ink 2.
- **Toasts** (`ui/sonner.tsx`) are overlays: the popover surface, the 12 px radius, the overlay shadow, a 16 px glyph in the status hue (green success, red error, warn warning, ink 2 for information and loading), the title at 500 in ink and a description in caption size and ink 2. An action is a 28 px outline button. Only an error toast carries a close button, named Dismiss. While the checklist pill or the reviews bulk bar shows, the stack sits above it.
- **The checklist pill** is the one round control in the shell, by the owner's choice on 2026-11-18: 40 px tall on the popover surface with the overlay shadow, the progress ring in the brand mark and the count in ink at label size; hover is surface 2 and focus the ink ring.
- **The account menu** opens with the email at dense size in ink, truncated when long, and the plan in force under it as caption text in ink 2 (`Indie plan`), never a pill; the Admin group label is tick size in ink 3.

### Inputs and selects

- 36 px tall, 6 px radius, hairline border, surface fill, 14 px text (16 px below `md`, so a phone does not zoom; a field set smaller, such as a monospace key, shrinks from `md` only); a select shows a 16 px calendar or chevron icon and opens a 12 px radius menu. Focus is a 2 px ink ring. The segmented control is a surface 2 track with a raised surface pill for the active option; it carries counts (`Tracked 5`, `Moved 2`) in ink 2 after the word.

### Local times and UTC days

- **Local time:** an instant reads in the viewer's zone with its UTC equivalent in the `title` and in screen reader text (`LocalTime`), inside a sentence too; a day stays the UTC day.
- **Days in UTC:** a UTC day shown beside a local time carries the note Days in UTC in label size and ink 3, the place a panel header's count takes (`UtcDaysNote`), with no icon, pill or tooltip.

### App icons

- The store's own icon at 32 px beside an app page title, 24 px in a table and 16 px in a list, with the radius ratio under Shapes. The fallback is a neutral silhouette on surface 2, never a letter tile.

### States

- **Loading:** skeleton blocks in surface 2 at the real geometry; the pulse stops under reduced motion; a loading region announces itself. A read of an app page that runs past ten seconds, or that waits out a busy server, says so in one status pill at the bottom of the viewport (`SlowReadNote` over `PendingPill`), raised above the checklist pill while that shows; it never offers a button, because pressing one would send the slow read again.
- **Empty:** one sentence saying what is missing and the one action that fills it, centred inside the panel, no icon and no box (`EmptyState`); a list panel with nothing to list (movers, Do next, alerts, listing changes, trending) says so the same way. The overview's Competitors since yesterday panel is the exception: it is absent instead of saying it is empty, because a quiet day needs no panel. A chart's empty and insufficient states (`ChartNotice`, `ChartStat`, `RankingStates`) are the same sentence and action, centred at the chart's real height; the dashboard's first run and a page that is not found centre their title, sentence and action in the page column.
- **Error:** the shared error state (`ErrorState`): inside the signed in shell it is a flat panel with its title at 500, the sentence in ink 2 and an outline **Try again**; a secondary section uses the inline query error. A section of the overview that fails draws the panel in its own place and the rest of the page stays; inside a card (a chart, the store preview) the same title, sentence and button are centred without a panel, a chart's at its real height. A page that fails outside the shell, on a signed out page or under the wall header, draws the same state in its `page` layout: the title at title size as the `h1`, the sentence and the button centred in the signed out column (360 px, 400 px under the wall header), with no panel. The status page line, where an operator set one, is caption size with a `link-underline` link.
- **Not found:** the root not found page is the signed out header over the centred title, one sentence and **Back to AsoBeast**; inside the shell the same block sits in the page column.
- **Global error:** shown when the root layout itself failed, so it ships its own styles and no stylesheet: the token values of both themes written by hand (the stored theme first, then the system scheme), the 40 px mark, the title, one sentence, an outline **Try again** and, when the server stamped one, the error's reference in caption size and ink 3.
- **Stale and checking:** a 16 px clock with the day of the last check in label size; **Checking…** with a 14 px spinner; a found nothing position reads ">200" in ink 2 with "was #14" in tick size under it; a search the store lists no apps for reads "No apps" in the same ink 2 with "The store lists no apps for this search" as its title, and a check without a recorded count keeps the bound.

### Motion

- 150 ms ease out on hover, focus and segmented changes; 200 ms on overlays; no entrance animation, no chart draw in on a data refresh, no pulsing dot. Reduced motion stops everything but a spinner.

## Do's and Don'ts

### Do:

- **Do** open every page with a page title and, where the page is daily, one sentence that says what moved since the last run.
- **Do** put the metric strip first and let its active tab drive the one chart below it.
- **Do** write every delta with a sign or an arrow and colour, never colour alone, and keep green for better and red for worse.
- **Do** right align every number that can be compared, with its header, in tabular figures.
- **Do** keep one primary button per view and make dialog triggers outline.
- **Do** use the store's own app icon everywhere an app is named in a row.
- **Do** separate sections with space and panel edges, and say in a footer line when and how deep the data was read.

### Don't:

- **Don't** put a muted sentence under a heading, an eyebrow above it, or an icon beside it.
- **Don't** box a heading, a sentence or a lone figure in a panel, and never nest a panel in a panel.
- **Don't** use a pill for a source, a store, a market, a tag or a category, or on every row of a list.
- **Don't** use orange for a warning, a data bar on another page or a resting link underline, or the bright brand shade for text on a light surface.
- **Don't** colour a position or a score by grade; show the grade word with a quiet marker: a filled dot for strong, a half filled one for weak, a ring for poor, none for fair.
- **Don't** draw a sparkline fill (the dashboard app card's trend aside) or a shadow below an overlay. A meter under a number belongs to the keywords table only, where the owner asked for it.
- **Don't** use uppercase tracked labels, a second typeface, or a monospace face for numbers.
- **Don't** render a letter tile where an app icon belongs.

## Screens

The per screen intent for each signed in page; the components above supply the parts. Each page's subsection describes it as shipped.

### Dashboard

Page title "Dashboard" with the range select (a calendar icon, `Last 30 days`) and the primary "Import app" at the right. Under the title the lede sentence reads the last run first, `In the last run 3 keywords climbed and 5 fell, most in Focus Timer (DE). Over the last 30 days visibility is up 3.`, with the facts at 500 in ink; it names an app only when one moved more than every other, and falls back to the range sentence until a run can be compared with the day before. Then the status line: apps, keywords and competitors counted, when the data was collected, the run state and the share of the daily request budget used. Metric strip: Visibility (its note, `weighted across 4 apps`, says the figure is pooled, not averaged), Keywords in top 10, Moved in the range (its total with up and down arrow pills), Open actions (with a critical pill), each tab choosing through `?metric=` what the chart in the same panel draws. With two or more checked apps the panel under the strip splits from 64 rem of content box: the chart at the left and the **By app** breakdown list at the right, 24 rem wide behind a hairline, stacked under the chart below that. The breakdown is a list of 36 px rows that are pressable buttons: the 16 px app icon, the name at 500, store and storefront in ink 2, the figure now and its signed change over the range, with the series tint bar behind the name sized by the change; it follows the active tab (Moved lists arrows and counts, Open actions the open count with the critical count in the down red) and sorts by the size of the change. A pressed row is selection (surface 2 with the 2 px ink start bar) and draws the chart for that app alone through `?scope=`, with the app named in an outline chip beside the chart title that clears it; **Apps** and **Stores** in the list header pool by store when the portfolio has both. More than seven rows show six and a footer link to the Apps table. The visibility chart keeps the previous period under it; the top 10 tab draws every keyword of each day as rank bands in the orange ramp with an ink line on the top 10 edge; listing changes of the viewer's own apps are dashed vertical marks on both, with `Listing change` in the key. A chart tooltip adds, under a hairline, the three apps that moved most that day and the fields a listing changed. The Moved chart carries one caption line under the plot saying its bars count daily moves. Then Keyword movers beside Do next: the movers header holds a small period select (`Last run`, the default, or the range) before All, Climbers and Fallers, each with its count; a row names its storefront and app after the keyword, and the footer says when the list holds only the largest of the changes. Do next is five priority rows each naming its app, store and market under the title and an Action Center link in the footer. Then the Apps panel: a table by default (app with store, market and keyword count, trend sparkline, visibility, the change pill, in top 10 with a 56 px rank band bar from 64 rem of content box, moved, rating, open actions, a row menu), whose Trend, change and Moved columns cover the range and name it in their headers (`Trend 30d`, `30d`, `Moved 30d`), with a footer line saying so; a store switch (All, App Store, Google Play, with counts) sits in the header when the portfolio has both stores, beside Columns and the table or cards toggle. The card view lays the same apps out as cards and keeps its seven day figures, each labelled 7d. An app with no history reads "Not enough history" in the trend cell, and a moved cell without a move reads 0 in ink 2 and draws an arrow only before a count above zero. Then Listing changes (All, Yours, Competitors; a version run collapsed to one row) beside Alerts for the last 7 days, feed rows dated by the viewer's own day that end with the Alerts page's size pill where the event measures a move (`↓ 8` positions, `↓ 0.2` stars) and with nothing otherwise. The Listing changes panel labels its rows by the UTC day of the change, which is a day, and the Alerts panel by the viewer's day of the alert, which is a moment, so between the viewer's midnight and UTC midnight the two panels can call the same day Today on one and Yesterday on the other; this is intended, and Days in UTC beside the Listing changes heading says so.

### App overview

The app header: the 32 px icon, the name as the title, store, home storefront and the store page link on a label line, and "Link store listing" at the right. Then the facts line (version, price, snapshot day) at the left and the Market select (with All markets) and the Print report outline button at the right. Metric strip: Visibility, Share of voice, Keywords in top 10, Rating, each with its trend pill and note; the selected tab is held in `?visView=` and draws its own chart in the same panel, with the chart's title, an info tip and the range picker (30d, 90d) on a row inside the panel, with the Competitor releases toggle beside the range on the visibility chart, change markers for listing changes, and the key with "See what each change did" under the plot. The rating chart is the home listing's and ignores the market. Then Keyword movers, with a Closest to the top 10 list and a footer naming the winnable gaps, beside a column of Do next and Metadata coverage (per field bars in the series tint, the strongest keyword missing from the metadata, a link to the discoveries). Then the **Competitors since yesterday** panel at full width: dated feed rows (the day label, a 16 px app icon, the competitor's name at 500 and the sentence, the keyword at 500, wrapping rather than cut so a position is never lost on a phone), no pill, the move count in the header, and a footer naming the source and, past eight rows, a **Show all** toggle that opens the rest in place; it is absent on a quiet day and for a competitor. Then the Store funnel as a second figure strip (impressions, product page views, get taps, conversion) with 28d pills, 7d notes and sparklines, a dot on the sparkline at each spike day, one row of at most two sentences naming the newest spikes when there are any, and a footer naming the source and window. Then Category ranks (7d, 30d, 90d) beside Ratings by market, a collapsible table; with a single listing the category chart takes the full width. **In the store** sits in the narrow column under Metadata coverage, folds like Ratings by market and is absent for a competitor: the live listing of the market on screen drawn as a search result or a product page on a 6.1 or 6.7 inch iPhone (a smaller or larger phone on Google Play), a flat 8 px screen in the page theme with no orange or blue, then the cut sentences and the Estimate tip under it.

### Keywords

The app header as on the overview, then one row: the Tracked and Discovered segmented control with counts (an orange dot marks unseen discoveries), the market select with the keyword count of each market and an outline icon button to add a market; at the right the Map toggle (Tracked only), Import CSV as an outline button and the primary "Add keywords". Under it one sentence: how many keywords are tracked and active, and how many climbed and fell since yesterday. Then the table's own row: search, one Filters control (a popover from `md`, a bottom sheet below it) with its active chips under it, the All, Moved, Fell and Lost switch with counts, the shown count, Columns and Export CSV. The table keeps 44 px rows with Keyword (listing marks as tinted underlines, the class as a 4 px tag, Paused as a flat pill), Position as a chip (tinted for the top 3, outlined for the top 10), Change as a delta pill with the words Lost and New, Last 7 days as a position line with its position delta (Columns also holds a Trend window choice of 7 or 30 days, kept in `?trend=`; the 30 day window reads the market's ranking history for the 30 days ending today, the column then reads Last 30 days, a day without a ranked check breaks the line, and a row with fewer than two ranked checks says Not enough checks in words), then Opportunity, Popularity and Difficulty each as a number over a slim meter in the grade colour, up to two Insight badges and the Top apps column of three overlapping store icons in one button with a bar under the own app; Tags, Source, Volatility, Added, Competitors in top 10 and Reveal are hidden by default, one row menu stays pinned at the right edge, and the default columns fit the table frame from 1280 px: a narrower frame shortens the keyword and folds the second insight into a count, then drops the 7 day line, shortens Last 30 days to 30 days and tightens the cell padding, then hides the sort arrows of unsorted headers. A lost ranking stacks `was #14` in tick size under `>200`, so the Position column keeps one width. The totals footer counts keywords, ranked and not found, the average position and the top 10, the moves of the day and of 7 days, beside the three averages. Under the table the market's search read is a collapsible panel of localizations, notes and a closed line for localizations not shipped. The Discovered tab puts its search first, then the All, Ranked and Opportunities tabs with counts, then the Auto-track ranked switch and the Refresh discoveries, Track recommended and Track all ranked outline buttons, then the discovered table (keyword with its recommendation, source, position chip, the three scores and relevance over meters, a Track button and a dismiss icon per row) with a footer naming the last check and the weekly budget. Suggestions and Keyword combinations sit under it as collapsible panels, one title line while closed, opening on their one sentence description; the combinations info tip sits at the right of its header. The cross store note lives in the Popularity header's info tip.

### Action Center

Page title "Action Center" with Generate now as an outline button at the right, because the primary of the page is the next step of the top action. The lede says what the day of the last run opened and closed, `On the day of the last run 1 action opened and 1 was closed by you`, and the facts line names when the queue was generated and how many findings the per app cap withheld. On an app's page the app header stands in for the title and the same lede opens the page. Then a framed strip of four static figures: Open, New this week with its change against the week before as a flat pill, Confirmed fixed and Snoozed; flow counts are never green or red, because more work arriving is not a direction, and Open carries no change, because snoozing and waking move it without an event to count. Beside the rail, **Start here** is a panel of the highest impact open action in the to do list: its priority word, headline, the app and its evidence sentence, the impact figure, the numbered steps with the confirmation step in ink 2, and the primary "Fix it in Metadata" beside Done, Snooze and "See the evidence". The toolbar sits on the page above the queue: search, one Filters control (rule, category, app, market, store), Group and Sort, then the four priority toggles and the shown count. The **Queue** panel carries the status switch in its header, a column head (Priority, Action, Impact), group sub-headers with their checkbox on a hairline, and two line rows: checkbox, the priority word in its 64 px column, the headline at 500 as the link that opens the sheet, then the app icon, name and market code with the reason in short form and its leading figures at 500, the state at the end (Snoozed until, Reopened and Verifying as flat pills, Confirmed fixed in the success tint, Evidence unavailable and Still detected as a word in warn), the impact figure, Done and one row menu. The row open in the sheet takes surface 2 and the 2 px ink start bar, a checked row surface 2, and keyboard focus the ring. Below 672 px of queue width a row is one 44 px control line (checkbox, priority, impact, Done, menu) over the headline and a wrapping reason. The footer counts what is loaded, names the keys and links Shortcuts and the guide. The rail holds **Progress**, the dashboard's diverging bars of opened above and closed below with the key in the header and the 30 day totals in the footer, and **Where the work is**, a breakdown list switched between App (Market on an app's page) and Type, each row a link that filters the queue, with a series tint bar sized by its share of the open work and the critical and high counts as priority words. The first visit replaces the queue with three numbered sentences on how it is made and Generate now as the one primary.

### Alerts

Page title "Alerts" with "Alert settings" as a text link at the right and no primary. Under it the lede counts the loaded events after the viewer's last visit, `3 new since your last visit`, with the count at 500 in ink; it reads "Nothing new since your last visit" when all were seen, "50 or more new" when the whole first page is new and another page exists, and the count of the window on a first visit. No metric strip: the feed carries no totals. Then the toolbar on the page: search, the App and Event type facets and the shown count at the right, with the active chips under it. Then one panel for every event of the last 30 days. Each of the viewer's days is a region whose heading is a 36 px sub-header on a hairline, the day in ink and its count in ink 3. A row is a bare 16 px type glyph in its tone (red for a loss, green for a gain, ink 2 otherwise), the sentence at dense size and 500 as the link, which takes the hover and the click of the whole row, **New** as the information pill after the sentence, then the 16 px app icon with the app, store and market in caption size, a size pill and the viewer's time in label size and ink 3, its full date with the offset from UTC in the title and for screen readers, as aligned columns. The size pill appears only where the event measures a move: the positions a keyword or a chart rank moved (`↓ 8`, `↑ 13`) and the stars a rating fell (`↓ 0.2`). It is one width (52 px, its content centred, `AlertSizePill`) here and on the dashboard's Alerts panel, so the pills line up down the column. The row lays out by the width of the page column (`@container/alerts`): one line of 36 px from 56 rem, the app caption under the sentence below that, and under 42 rem the sentence on up to three lines over the app, the storefront code and the time, with New and the size at the right of that line. The footer says what the panel reads, links "How alerts work" and holds Load more as a small outline button; a failed page and the end of the window are said there. Empty states sit centred in the panel: nothing recorded yet with Open Settings, no match with Clear filters.

### Rankings

The app header, then one row: the Report markets select with the keyword count of each market and an All markets item, and the Print report outline button at the right; no primary on the page. Under it the lede: how many keywords the market tracks, what climbed and fell since yesterday, and how many apps entered a top 10 in the entrants window. No metric strip: the chart plots a chosen set of keywords, not one figure. Then the Keyword positions panel beside a side column, 8 to 4 once the content box reaches 64 rem (`@container/rankings`). Its header holds the keyword picker (`5 selected`), the Chart and By day switch (`?view=days`), the Competitor releases toggle (chart view only, and only with a competitor tracked) and the 7d, 30d, 90d range; the controls stay mounted while a new range or selection loads and only the body shows its skeleton. Chart view: the marks key (only the kinds drawn: Release, Screenshots or icon, Listing change, Competitor release, Store funnel spike, Annotation) right aligned above the plot, the rank chart at the hero height with the band ramp, then the key as a compact table that replaces the legend: each row is the line pattern swatch, the keyword with its market code in ink 3, the newest position (`>200` in ink 2, `No apps` when the store lists no apps for the search, a clock and the day when its checks stopped earlier), the change across the range as a delta chip or the words New, Lost and Not ranked, the best and the average position, and a ghost remove button that hands focus to the next row. By day view: the same keywords as rows over one column per checked day, newest first, each position in a cell tinted by rank band from the same ramp, `>200` on surface 2 and a dash for a day without a check, with the band key above the grid and the keyword column pinned while it scrolls sideways. Compare view (`?view=compare`): the header swaps the keyword picker and range for a From and a To captured day picker, each in a group with its label, and Before my last update as a small outline button. The body opens with the line of days it compares, a note in ink 3 when a day asked for had no check, then the two days' rank band bars, each labelled with its day and its keyword count in ink 3 (unchecked and new counts only when above 0), the band key once under them, then four figures in one row, two columns on a phone: Ranked, Top 10, Visibility and Average position (graded), each with its earlier value in ink 3 and its change as a delta pill. Under them, 8 to 4 from 64 rem of panel (`@container/compare`): the four lists as a segmented control with counts that scrolls sideways on a phone (Entered top 10, Left top 10, Started ranking, Stopped ranking) over mover rows of the keyword, `14 → 6` and the change, a new keyword reading New; and Between these days, the own listing changes and annotations as dated rows. Its footer says the app's last check and holds Export CSV. Both days on one check day read one sentence in place of the lists. In the other two views the footer says the depth and the last check and holds Export CSV, Copy image and Download PNG as small outline buttons. The side column: New in your top 10 (7d, 14d, 30d; each day a sub-header with its count; rows of the app name at 500, the keyword and position in ink 2, Competitor or You as an ink 3 word, Track as a small outline button; the footer names the market and the window; the empty state offers the 30 day window) and Annotations (rows of the date, the label at 500, tag and market as ink 3 text and a ghost delete; Add annotation is an outline button that opens the form in a popover). Printed, the controls drop out, the range prints as words and the key table prints under the chart.

### Competitors

The app header, then the lede with no controls: how many competitors are tracked, with the count at 500 in ink, and the newest listing change one of them made in the last 7 days, `1 competitor tracked. Rival Focus changed its subtitle on Nov 10.` Every block is a collapsible panel. From 64 rem of page column the first two sit 7 to 5 (`@container/competitors`). **Track the apps you rank against** holds the add field with the page's one primary, Add competitor, then 44 px rows: the 24 px icon, the name at 500, a caption line in ink 3 (`★ 4.5 (12,000) · Free · v2.1.0`), Delisted as the warning pill and a ghost remove; the header carries the count (`1 tracked`) and Export CSV, the footer says when a new competitor gets positions. **How you compare** is a breakdown list of the own app (a `brand` You pill) and every competitor by visibility, each with its rating and a series tint bar the length of its visibility inside the name column; its header switches it to Listing text, each app's title and subtitle with their character counts against the store's limit, red when over. **Where competitors beat you** keeps the info tip at the right of its header; its lists are a segmented control with counts beside the market select, then search, the shown count, Columns and Export CSV, then the table full bleed with right aligned figures, their and your position as the keywords position chip, the three scores with their grade markers and a footer naming how many keywords were compared in how many markets. **Apps you don’t track yet** has the window segment in its header, the 24 px icon with the name and developer, the keyword count as a button that opens the keywords in a named popover, the best position as a chip, and a footer naming the store and the window. **Your position against every competitor** has the Only gaps switch in its header; a gap row carries a flat Gap pill and no tint, the You column sits on surface 2, the best position of a row is underlined, a competitor's header is its icon beside its name up to three competitors and over it from four, and a totals row counts the keywords shown, those of the own app in the top 10 and, under each competitor, the keywords led and trailed. On a phone the gap table shows keyword, their position and your position, the lists scroll sideways and Add competitor sits under its field. Empty panels centre one sentence and its action.

### Reviews

The app header, then the lede with no control row above it: how many reviews arrived since yesterday (and how many of those at two stars or less), how many need a reply and the rating with its move over 7 days, the counts at 500 in ink; it reads "50 or more" when the whole first page is new and another page exists. Then a main column beside a side column, 8 to 4 once the content box reaches 64 rem (`@container/reviews`); below that the side column follows the main one, so the page reads ratings, reviews, distribution, versions, mentions in the order of its markup. The ratings panel is an unframed strip of two tabs, Rating (the average, its 7 day pill, the count it averages) and Ratings (the count, the ratings gained in 7 days, the gain since the first day of the range), held in `?ratingsView=`, over one single axis chart with its title and the 30d, 90d, 180d range on a row above the plot: the average as the overview's rating line on a fitted axis, the ratings as bars of the ratings gained between daily reads, never below zero. With fewer than four reads either chart shows its latest figure instead. The **Reviews** panel carries the reply status switch with counts in its header (All, Needs reply, Draft, Replied, and Updated when a review changed after its reply) with the info tip beside it, then a toolbar inside the panel: the five star toggles as one joined outline group pressed to the accent tint, the version, date and sort selects, the search, and Reply guidelines and Export CSV at the right. Under the toolbar a row with a hairline below it holds **Reply rate** and **Usual time to reply**, each a caption label with its info tip, the figure in the heading step and a caption note, then the rate of each star as a caption list, in ink without a grade; it is no metric strip, because a page has one at most, and it is absent for a competitor and for a period without reviews. A review is a row, not a card: the stars as an ink glyph run with empty stars in ink 3, the title at 500 and the reply state at the right as caption text with a quiet marker (a ring and 500 ink for Needs reply, a half filled dot for a draft, a filled dot for replied, the word in warn when the review or the reply changed afterwards, a dashed ring while a post is pending); the text at body size, clamped to four lines; a caption line of author, day and version with Translate and the outline Reply at its end. No red stars, no red rule and no version pill. A **Select all shown** row opens the list and a checkbox leads each review; a selected row takes the surface 2 tint and the 2 px ink start bar, and the selection raises a floating bar at the bottom of the list with the count, **Mark as replied** as its primary and a ghost **Clear**. The open composer sits in its row, which takes surface 2 and the 2 px ink start bar, with no box of its own. When the store holds a reply AsoBeast did not know, a second dialog shows it over **Yours**, each text in its own bordered quote under a caption label, with **Keep it** as outline and **Replace it** as the primary; closing it keeps the reply in the store and returns focus to the text. Over its text field an outline **Templates** button opens a menu of the workspace's reply templates for this store, the name in ink over the start of the text in ink 2, and a template asks "Replace your text?" before it takes the place of text already written. The footer says how many are shown of how many and in which order, or how many match the search, with Show all at the right. The switch moves by arrow keys and filters on Enter or Space, because Needs reply also changes the sort. The side column holds three breakdown lists with series tint bars capped at 60 percent of the row and one calculator: **Ratings distribution** (stars, ratings, share; the footer names the total, the day it was read and the share at two stars or less; hidden when the store gives no histogram), **Ratings goal** (Target rating and Days as two number fields side by side, then one sentence in a polite live region that names the five-star ratings it takes and their pace, a number a day or one every few days, or says the store already shows the target; an invalid field names its range in that region instead, linked to the field; the footer states the five-star assumption, calls Google Play a rough guide and warns below 20 ratings; absent for a competitor and for an app with no stored rating), **Rating by version** (the count and the graded average of the loaded reviews per app version, each row a pressed button that filters the list by that version; the footer says when it reads only the newest reviews) and **What people mention** (complaints and praise under their own sub-headers, each row a pressed button that searches the list for the phrase, the info tip at the right of the header; with a period chosen, a phrase that is new, rising or fading has a caption line in ink 2 with the word, the share now and, unless the phrase is new, the share before, without colour because the same word is good for praise and bad for a complaint, **Faded** is a last group of static rows without bars, and the footer names both periods or says there are too few reviews). A pressed row takes surface 2 and the ink start bar. With nothing stored the side column is absent and the main column takes the full width.

### Reviews of every app

One queue over the reviews of every tracked app, at `/reviews`, on the wide page column. The title, then the lede: how many reviews need an answer with the count at 500 in ink, or "No review needs an answer.", then the period in words. Then one panel built like the Reviews panel of an app: the reply status switch in its header with counts (To answer, Drafts, Replied, All), the toolbar with the five star toggles, the period and sort selects, then the App facet (two apps or more), Store (both stores tracked) and Folder (a folder exists), with a removable chip for each app, store and folder. It opens on To answer, the lowest stars first, from the last 90 days, and the address keeps every choice. The reply rate row of an app's reviews sits under the toolbar here too, follows the app, store, folder and period and keeps its numbers when the tab, stars or order change. A row is the review row of an app with one line above its stars: the 16 px app icon, the app name in caption as a link to the app's own reviews, then the store and storefront in ink 3. An answered review keeps its place while a composer is open and leaves when the composer closes; focus then goes to the Reply of the next row. Switching a tab keeps the old rows until the new ones arrive. The footer says how many are shown of how many and in which order, with Load more at the right. Each empty state says which of five things is true: no app, no review stored, nothing in the period, no match for the filters, or nothing left to answer.

### Top charts

Page title "Top charts" with Followed charts as an outline button and the primary "Follow category" at the right; in the table view Capture today sits between them. The lede says where the own app stands and what moved, `Word Garden holds #3 in Free, unchanged since Nov 11. Across the three charts 18 apps climbed, 8 fell and 2 entered.`, counted over every captured place; with no own app listed it says so, and an uncaptured category says that instead. Then the toolbar on the page, unchanged: store, country, category, the captured day, the comparison window and the layout switch on one row, or the day and a Filters sheet on a phone, with Days in UTC before the captured day, or under the controls at the right when the row has no room for it, because the captured day is a UTC day and the footers say the capture time in the viewer's zone. **Your apps and competitors in** the category is a table panel shown only when a tracked app is listed: the 24 px icon and the name as the link to the app, Yours as the `brand` pill with the 3 px brand mark start bar or "Competitor of" the own app in ink 3, then its place in Free, Paid and Grossing with the change before it (`>` and the capture depth in ink 2 when the capture does not list it, `>100` on the App Store and `>200` on Google Play), and for an own app on its home storefront the 30 day line of its stored category rank; the footer says the places are read from the whole capture. Then three panels, one per chart, each a region: the heading with the count at the right (`10 apps`, `Top 25 of 100`), a movement bar under the header (a 6 px bar split into climbed in the up colour, new in a lighter green, held in the line colour and fell in the down colour, with the four counts as words under it), then 36 px rows of the position in ink 2, the 16 px icon, the name at 500 and the change as an arrow and a figure, New as the up word. The own app's row carries the Yours pill and the start bar; a competitor's the word Competitor in ink 3 (its link is named in full). Add as competitor and Open in the store sit before the change and appear on row hover or focus from `md`; they are always visible on touch and below `md`. The footer names when the chart was captured and holds Capture today as a small outline button and Open table. **Trending since** the comparison day follows as one panel: the chart kind switch in its header, the Climbers, New, Fallers and Dropped out switch with counts (Dropped out reads Out where the panel is narrow), 36 px rows with a series tint bar sized by the move and capped at 20 places, the move as `12 → 8` and the change. The table view puts one chart in a panel beside the sticky Trending panel: the Table and History switch in its header (`?tableView=`), the search, shown count and Columns inside the panel, the table full bleed with right aligned # and Change, a 24 px icon with the developer under the name, Price as text and the start bar on the own app's row, and a footer naming the count, the capture time and the comparison day. History draws the top ten of the shown day across the last seven captured days as a rank chart on the reversed square root axis from 1 to 10: the own app as the solid series line, the others as the previous period line in the chart system's dash patterns, each with a hollow dot per captured day and its name at the end of its line, a break on a day the app was outside the top ten; with fewer than four captured days it says so. An uncaptured chart centres one sentence and Capture today in its panel.

### Metadata

A workbench, so it has no lede about movement, no metric strip and no chart. The app header, then one row: the status line at the left, which counts the work left at body size with its figures at 500 in ink, joined by middle dots (`2 fields with issues · 1 keyword not covered · 2 of 4 screenshots with a caption · 30 of 400 keyword field characters used`), and the Listing market and Localization selects at the right. "Keywords not covered" is a link that turns the coverage table's Uncovered only filter on and scrolls to it. Then the listing fields beside **Coverage by field**, 8 to 4 once the page column reaches 64 rem (`@container/metadata`) and stacked below. A field is a flat 8 px card on the page: its name at heading size, the count at the right in label size and ink 3 (the down red with the overshoot when over), a field the store does not search saying so in caption text beside its name, the text area, then each lint issue as its severity word (Error in the down red, Warning in warn, Info in ink 2), the rule in ink 3 and the sentence; a clean field shows nothing under the text area. The fields are a scratch pad, and the caption line under the grid says so, names the snapshot day and links the localizations panel, where the keyword field is saved. Coverage by field counts the tracked keywords each field carries (`1 of 3`) beside a hairline track filled with the series tint, as the overview's Metadata coverage panel draws it, with screenshot text as a muted last row; under it the keywords missing from the listing with their bucket as text, and a footer with the tracked count and "Show uncovered". Then **Keyword coverage**: the covered count in the header, the search, the Uncovered only switch and the shown count on a toolbar row, and the table full bleed with the bucket as text, Uncovered as a word in warn after the keyword and no row tint, a covered field as a bare ink check, a missing one as an ink 3 dash and an unread subtitle or unread screenshots as a dashed circle; the localization that covers a keyword is in the mark's name. The footer carries the screenshot text note. Then **App Store localizations**, one panel with nothing boxed inside: Find, Add and Import or Stop as small outline buttons and the info tip in the header; the matrix of which markets read each localization, full bleed, with the read role as a pill and the origin (Home, Detected) as ink 3 text after the name; a **Keyword fields** sub-header with the count and the characters used across all of them; one 44 px row per localization (name, origin, a series tint track of how full its keyword field is, `20/100`, the readers as pills), the open row on surface 2 with the 2 px ink start bar holding the editor and the page's primary, Save keyword field; the suggested keyword field with what it adds, Copy and "Edit this keyword field"; then **Not listed yet** in two columns from 48 rem with a small outline Add per row, and the footer with the per localization limits and Apple's table. **AI drafts** follows on the home market when a model is configured: sentence case labels, checkboxes, Generate drafts as its primary with the calls left, drafts as rows of body text with Copy, and the footer saying nothing is written to the store. **Screenshot captions** is last: the count of screenshots with a caption in the header once every screenshot is read, uncropped 224 px thumbs in store order with the caption at 500 and the status as caption text under it, and the footer with the summary sentence and the capture day. Without tracked keywords Coverage by field is absent and the coverage panel centres one sentence with Open Keywords. On a phone everything stacks, the coverage table drops the bucket column, the matrix scrolls sideways in its named region and a localization row puts its readers on a second line.

The page has two modes, **Live listing** and **Draft**, as a segmented control after the Localization select, absent for a competitor. Live listing is everything above. Draft puts one **Draft listing** panel of inputs on the left, prefilled from the live listing, its header counting the changed fields (`2 fields changed`, or Matches the live listing) in ink 2; each input carries its count, a ghost Copy icon, its lint once the preview answers (the severity word and the sentence, no rule id, the per word repeats of one field folded into one line) and, once it differs from the live listing, a caption line of Live in ink 3, the live text in ink 2 and a **Revert** text button. Under an input come the Live caption, the lint, then the word tags. The description folds under its own button, which shows its count and Changed while closed. In Draft the status line's coverage part reads `1 keyword not covered in the live listing`, so it never contradicts the draft verdict. The footer carries **Copy for App Store Connect** (or Play Console), the primary once a field differs and outline before, and **Reset to live listing** as an outline button only once a field differs; Reset, Revert and **Remove repeats** each answer with a toast that offers Undo. The keyword field adds **Remove repeats** as a small outline button while its lint names a repeat, and **Review in the keyword field editor**, and turns read only while App Store Connect imports it. On the App Store a full width **Targets** panel opens Draft mode, with one info tip in its header. Saved targets read as one row, each slot's label (Title, Subtitle 1, Subtitle 2) in label size ink 2 before its phrase at 500, an empty one as Not set in ink 3 and the extra targets as `and 4 more`, with **Edit targets** as a small outline button in the header. Editing, and any state that needs a decision (nothing saved yet, unsaved slots, a market that does not track a target, a limit notice), shows the title slot and the two subtitle slots in one untinted row, each a picker with the keyword's popularity and position under it, the seven more slots folded behind **Show more slots**, **Use top 3** and **Apply suggestions** as small outline buttons in the header, and a footer naming the markets that read the localization with **Save targets** as the panel's primary beside **Discard changes** only once a slot changed, or **Done** before, and no footer at all while nothing is saved or changed; a save closes the slots. A keyword the plan's limit left out is a warning line under the slots. The inputs sit beside one right column, 7 to 5 from 56 rem of page column, that holds **Draft coverage** and then **In the store** and sticks under the header while the inputs are taller; below 56 rem the column follows the inputs. **Draft coverage** opens with the verdict at body size, Covers and the graded `2 of 3` at 500 in ink and tracked keywords, with the change from the live listing as a delta in the up green or down red only when it differs, then **Targets**, each with its slot and Covered or Not covered as a word with a mark, or Subtitle not read in ink 2 with a dashed circle when the live subtitle could not be read, then the lists ordered by risk, No longer covered with a down arrow in the down red, Newly covered with an up arrow in the up green, Still not covered folded past eight rows, Subtitle not read in ink folded past eight rows for keywords still missing that the unread subtitle could hold, and Still covered folded, then Wasted words with their reason as caption text, and a footer naming the markets it judged. **In the store** follows every keystroke. Under each field the store searches, the words search reads are 4 px tags in caption size, a word search already reads from an earlier field (title, then subtitle, then keyword field) carrying the word repeat in warn; a field the store does not search, promotional text included, shows none. Below 56 rem the verdict also rides in a link pinned under the header, on the popover surface like the bulk bars, which jumps to Draft coverage. The live panels follow the draft under one Live listing heading at heading size over a hairline.

### Changes

The app header, then one control row with no primary: the 30d, 90d, 365d window, which drives every panel, the Market select of the keyword market the effects are measured in (absent with one market) and the Listing market select. Under it the lede names the newest day of changes, what you and your competitors changed on it, when your newest change becomes measurable and the visibility move after your last measured one, `On Nov 11, you changed the title and description. Your icon change of Oct 31 was followed by visibility up 3.7 after 7 days.`; more than three fields read as a count. No metric strip: changes are events, and a strip would invent totals. **Visibility and listing changes** is the one chart: the market's visibility line at the compact height on a fitted axis, a dashed marker on each day the own listing changed, the key right aligned above the plot, and under the plot one 36 px lane per app on the same day scale, the own app first with the You pill, then competitors by their count. A lane holds one mark per day and kind of change, a square for text, a ring for screenshots and the icon, a diamond for a release or a price, in the brand mark for the own app and ink 2 for a competitor; on the year window a mark covers a week and sits at its middle. A mark is a button named by its day, app and fields that clears the list's filters and moves to that day in the list. Below 48 rem of panel width a lane's name sits over its track. The panel is absent when the window holds no change. **Change impact** is a ruled grid, never tiles: a column head (Change, After 7 days, After 14 days, After 28 days), one row per change with its date at 500, its fields as text and the rank check it is compared with, then three cells divided by hairlines. A measured cell is label and value pairs: visibility before and after with its delta pill, a 6 px bar split into improved, started ranking, unchanged, stopped ranking and declined keywords over the sentence that counts them, the median position pill, Get taps or acquisitions with its pill and conversion, then a caption with the day it was measured and the keywords checked on both days. In a cell with under 16 rem inside its padding each label sits above its value, so the visibility figures and their pill stay on one row. A cell that cannot be read yet says when it can; an overlapping change is the word Overlap in warn before its sentence. A change without a rank check before it says so under its date and keeps only its funnel cells. Below 48 rem of panel width the cells stack under their change with their own headings. The footer counts the changes of the window and says which keywords the visibility covers. **Listing changes** sits beside **What changed**, 8 to 4 once the page column reaches 64 rem (`@container/changes`). The list's header holds the All, Yours and Competitors switch with counts when both exist, names the market when it is not the home listing, and says Days in UTC beside the heading. Each UTC day is a 36 px sub-header on a hairline with its count, the conversion change of a day the own home listing changed, and beside the heading its measured effect as a link to its impact row (`Visibility ↑ 3.7 after 7 days`), or when it becomes measurable. A row is 44 px: the 24 px icon, the app at 500, the field as ink 2 text, then the value, before struck through in ink 2 and after at 500, and ownership as the flat pill at the right. What's new keeps its lines under its label, screenshots keep their summary and uncropped before and after strips with the replaced one ringed, captions read Removed and Added as text. Several versions of one competitor fold into one row on the day of the newest, `3 versions · latest 2.6.0`, with a small outline button that lists them; your own versions stay on their days, because each has an effect to read. No rule beside a row, no tint behind a value and no pill for a field. Below 42 rem of panel width a row stacks the field and the value under the app. The footer says when the listing was read, the market, the window and the count, names an active field filter and holds Clear filter. **What changed** is a breakdown list of the fields that changed, the three screenshot fields as one, with the own count beside the competitors' and a series tint bar sized by their sum; a row is a pressed button that filters the list. An empty window centres one sentence in each panel and offers the 365 day window.

### Audit

The app header, then the lede with Copy report as an outline button at its right: the score, its move since last week and what the top fixes are worth, `Score 74, up 9 since last week. 3 fixes are worth +9.7 points.`, the figures at 500 in ink; the week is left out when no score is a week old. The page is the one named exception to three rules, by the owner's choice on 2026-11-14: it keeps a ring, colours it and its meters by level, and draws meters outside the keywords table, because the score is the point of the page and must read at a glance. The level is one scale everywhere on the page: green from 70 percent, the warning amber from 40, red below, and it names the status word beside it (Pass, Needs work, Fail), so colour is never the only signal. From 64 rem of page column (`@container/audit`) the score panel sits beside a side column, 8 to 4. The score panel opens with the 132 px ring holding the score, with the letter grade and its word, the 7 day trend pill, the measured share (or Provisional in warn with the share) and the score the plan leads to beside it; then Search visibility, Conversion and Measured as figures over a 6 px line, the first two in the level colour with the status icon beside the figure and its word for screen readers, Measured neutral, the three figures and lines on shared rows so a wrapped label or caption never moves them, each with a caption (`3 of 4 factors scored`, `of the rubric`). Under them the unlock links as one caption line of links, then Score history with the 30d and 90d range at its right: the key right aligned above the plot (ASO score, Reachable with the figure, Rubric change), the series over its fade on the fixed 0 to 100 axis, a dashed vertical line with its label at each rubric change and a dashed horizontal line at the score the plan leads to; the footer says a rubric change can move the score. The side column opens with **Featuring readiness**, a checklist for App Store apps that sits apart from the score and carries no ring or grade: one row each for the preview video, in-app events, accessibility and the four factors the score already grades, every row the status word beside its mark, a one line detail under it and a link to Apple's guidance or to the factor that scores it where one applies, with the pass count in the header and the editorial line (the featured stories, the Editors' Choice badge and the day the page was read) in the footer; a row nothing can answer yet reads Not measured. Then **Top fixes**, the three highest lifts across the plan as rows of the priority word (High in warn, Medium and Low in ink 2), the fix at 500 over a series tint bar sized by its lift, the effort in ink 3 and the lift, each row a link to where the change is made, with the total in the header and View the full plan in the footer; and **Checks**, one 6 px bar split into pass, need work, fail and not scored with the four counts under it and the total in the footer. **Action plan** is one panel with the Quick wins, High impact and Strategic tabs with counts in its header and rows under column heads: the priority word, the fix at body size and 500 with its evidence and what to change as captions, the effort, the link to where, and the lift right aligned; below 48 rem of panel the effort and the link fall under the fix. **Search visibility** and **Conversion** are two panels side by side, each row an article named by its factor: the name at 500 over its first issue or its unlock link, the status word with its 16 px icon (below 32 rem of panel the icon alone, its word kept for screen readers), the points the factor carries (from 32 rem), the level line beside the score out of ten, and a ghost chevron named with the factor that opens the checks in the row, which then takes surface 2 and the 2 px ink start bar. **AI creative analysis** is one panel: the state as text beside the heading (a filled dot and Up to date, Outdated in warn), the analysis line, the page's one primary (Analyze creative, Analyze again or Try again) with the calls left, progress as an ink bar, then the icon at 120, 60 and 40 px with what was read on it, and the screenshots uncropped at 224 px with the caption at 500, the message and language, and the tracked keywords as text, under a sub-header that sums them up in one sentence. **Competitor comparison** is a full bleed table with right aligned figures, You at 500, the difference from the competitor median in ink 2 and Ahead or Behind as an arrow and a word in the direction colour; it scrolls sideways in its named region on a phone. The page ends with one caption line (computed day, rubric version, measured share) and What this audit cannot see as a plain disclosure. Empty states: no history centres its sentence at the chart's height, an empty bucket centres one sentence, no competitors centres a sentence and Add competitors.

### App report

A page to read once and hand over, so it is one column of the reading width with no strip, no toolbar and no primary. The app header, then a line that names the day of the report and "Days in UTC" with the Print report outline button at the right, which waits until every section has answered. Then one h2 section per question: Summary (the score ring, the main problems and what to do first), Keywords (the visibility line, where the keywords rank, the climbers and fallers, the most popular keywords), Opportunities (keywords the listing misses, keywords a competitor ranks for), Competitors (visibility and rating with you always listed, titles and subtitles, the median competitor, threats), Listing (characters used and problems per field), Ratings and reviews (the average, the split by stars, complaints and praise), Next steps (the open actions of high and critical priority) and How to read this. The overview opens it with the outline link Full report beside Print report, and the command palette lists it for an own app; the sidebar has no entry for it. A section holds blocks named at heading size, a position from an older check says `last checked Dec 28` in tick size under it, one sentence above the visibility line says so when every check of the market is old, and a keyword table and a competitor, threat, review or action list the page shortens says so at the right of its heading, `10 of 48 keywords`. Tables are read only: no sort, no selection, no link in a header. An empty block is one sentence. On paper the summary fits the first page of A4 and US Letter, a row never splits, a heading stays with what it names, and each grade prints its word.

### Settings

A page people come to through a deep link, so it has no lede and no strip. Page title "Settings" with nothing beside it. From 59 rem of page column (`@container/settings`) a sticky **On this page** index sits at the left of the 720 px reading column: one 32 px link per section that is shown (Plan only with billing, Capacity only for the operator), the one in view on surface 2 with the 2 px ink start bar; a section opened from the index or a link stays marked while its start is on screen. Every block has one heading: a section that holds one panel (Plan, Capacity, Getting started, Reply templates, Time zone and clock, Team, Workspace) names the panel's header, and Alerts keeps its heading over three panels. An action sits at the right of its panel header, and every trigger is outline. **Plan** shows the plan name in its header, one row per allowance with the count at the right over a neutral level meter, and a footer with the status line, Manage billing and the upgrade action, the page's only primary. **Daily request budget** carries its state as a word with a marker in the header (`Healthy · 0%`), then one split bar of where the daily requests go (keywords, categories, apps, reviews, in four tints of the series) over its key, the notes, a By store sub-header and one row per store with its count over a level meter in the status hues; the footer says when the next run starts. These two panels are the named exception to the meter rule: they report usage against a limit, not a grade. **Time zone and clock** holds two labelled rows: a zone picker (an outline combobox trigger opening a searchable list, Automatic and UTC pinned first, each row the zone name with its offset in ink 3) and a clock select (Automatic, 12 hour, 24 hour). A preview line reads a local time, and a label size line in ink 3 says which emails follow the same settings and which show UTC days. Each control saves on change and stays focusable while it saves. **Getting started** asks the goal as three pressable rows, the chosen one on surface 2 with the ink start bar, then the checklist switch with its count and a progress line. **Delivery** says how events are sent, lists mode, trigger and the pipeline start as text, and counts the last flush, pending and claimed in its footer. **Webhooks** and **Email** are rows in their panel: the address at 500 with the switch, Send test or Resend confirmation and delete at the right; one caption line of the channel, Signed, Confirmed drops and the rules it sends by name with their thresholds; then Edit rules and Recent deliveries. The Essential tag stays the information pill. Recent deliveries opens in the row: how many of the last were delivered with a mark per delivery, then each delivery as a glyph and a word, its rule, attempt and detail, and its time. **Reply templates** is one row per template: the name at 500 with its store in ink 3, its text under it on at most two lines, and ghost Edit and Delete icons at the right for the owner; with none, the owner gets four examples as outline buttons under one centred sentence, and the count is in the footer. **Team** is the members table with You as the `brand` pill, an Invitations sub-header and the invitations on the same columns, and the counts in the footer. **Delete workspace** holds its destructive outline trigger in the header. An empty channel list centres one sentence in its panel.

### Integrations

Page title "Integrations" with a status line under it, `2 of 2 stores connected · 2 of 3 apps reporting · store data through Oct 12, 2026`, the figures at 500 in ink and a store that needs attention named in warn, then the link to the integrations overview. **Store connections** is one panel per store. Not connected, the header holds Connect as an outline button for the owner and the body the one sentence and the Before you start list. Connected, the header says the state as a word with a marker (a filled dot for Connected, a ring for Waiting for data, a half dot in warn for Key refused or Needs an Admin key), the body lists the facts with identifiers in the system monospace, one status line (when it last synced as a caption, or the warning sentence in warn) and the actions; then a sub-header naming the apps the connection reports with their count, and one 44 px row per app: the name at 500 over its state as caption text (warn when it needs action), a bar on one day scale from the first report day to the last sync that shows how much store data is on hand and how far the newest report day lags, and the days with the newest day at the right; the scale's ends are written under the rows. The footer says when the key was verified, with the Setup guide link at its right; guide links carry no icon. **API tokens** has New token in its header and the table full bleed: the name over its prefix, scope as text, the expiry (Expired as the down pill), last used over the created day, and the requests right aligned over a series tint bar sized by the token's share of the busiest one; the footer counts the tokens. **MCP server** has Connect an agent in its header, one paragraph, the endpoint in a monospace field with a Copy button, and the setup guide in its footer. The Google Play return page is one panel on the reading column.

### Setup

A page visited a few times after an import, so it has no lede about movement, no metric strip and no chart. Under the app header the goal question sits first, then the progress sentence at heading size, `Set up Focus Timer · 1 of 3 · next: track keywords`, over the progress bar. The content is a 720 px column at the band's left edge. From 56 rem of page column (`@container/setup`) the step list and the actions sit in a sticky rail beside it; below that the step list wraps under the bar and the actions close the page. The step list is three 36 px rows: a check in ink for a done step, a dash for a skipped one and a ring for an open one, the step as a link to its panel, then Done or Skipped as ink 3 text and Next as the `brand` pill. **Complete setup** is the one primary of the page; while it cannot be pressed a caption beside it names the steps still open (`Finish or skip track keywords and add countries first.`), and Dismiss setup is a ghost button. Each step is a panel: the title with no step number over it, at the right the state as a flat pill (Done, Skipped, never green) and Skip this step or Undo skip as a small ghost button; the body opens with one sentence saying what the step asks, or what skipping it means, then the count line in caption size, the pickers and an outline submit; the footer says what the step changes and holds its link. **Pick competitors** has the add field, `1 tracked: Rival Focus` and the suggested competitors as 44 px rows on a hairline (checkbox, 24 px icon, the name at 500 over developer and source in tick size). **Track keywords** has `4 of 10 tracked in United States`, the first results as plain rows with See all discoveries, and the From your listing and Store autocomplete picker. **Add countries** lists the suggested countries per language under label size sub-headers (checkbox, country, the read role pill, Tracked as ink 3 text and the daily cost right aligned), then **Selected countries** as one list: the country at 500 with Home in ink 3 on the home storefront, its active keywords, Review keywords as a link and a ghost remove; on a phone the count and the link fall under the country. Its footer carries the cost sentence and its info tip. An app that has not started, dismissed or completed its setup shows one panel under the goal question: a sentence, the primary and an outline. Not started lists the three steps with what already counts for the app; completed counts the competitors, keywords and countries and names the day it was completed. The skeleton draws the goal question, the bar, three panels and the rail.

### Keyword inspector

A research tool opened in bursts, so it has no lede about movement and no page strip. Page title "Keyword inspector" with the form at the right: the keyword, the store, the country and Inspect, the page's one primary, with labels visible below the wide layout; under the form one caption line says what an inspection costs, with the plan's daily figure when the plan counts on demand scores. From 64 rem of page column (`@container/inspect`) the page is two columns, the right one 30 rem: the **Keyword map** with **All inspections** under it at the left, the inspection at the right; below that they stack as map, inspection, list. The map panel has its heading, the count in this storefront and Thresholds in the header, the scatter at the hero height with the selected dot in the chart orange, the next store suggestions as 28 px outline buttons under the plot (a running one dims and keeps focus; on a phone they scroll sideways in one row), and a footer naming the storefront and the latest inspection; with nothing inspected the plot is replaced by a centred sentence at its height. The inspection is one panel: the keyword as its heading with the storefront code at the right, then three figures, Popularity, Difficulty and Opportunity, each the 28 px value over the slim line in its grade colour that the keywords table draws, with the grade word and the value of the previous inspection in caption size (`was 42`). The figure lines are the second named exception to the meter rule, by the owner's choice on 2026-11-15, because the three scores are what the panel is for. Under them the verdict names the keyword's zone on the viewer's thresholds and what it means, a caption line gives the day of the previous inspection and names, at 500, the apps that entered or left the top 10 (the signed changes are read out to assistive tech), and a caption line says how autocomplete suggests the keyword and links the same keyword in the other storefronts inspected. **Competition in the top 10** follows as label and value rows in two columns, Newcomers among them, then **Search results** at 44 px: the position in ink 3, the 24 px icon, the title with its match marks, New as the up word, on Google Play the short description with its marks and the day it was read (the search results sheet's own line, wrapped), the developer and how long ago the app was updated on a caption line, the title match as text and the ratings right aligned, with Show all as a ghost button past ten. The footer names the storefront and the time and says where the scores come from with its info tip. Pending is a status line with a spinner over the skeleton, with Check again once the polling stops, failed is one sentence, the store's reason and Try again in the panel. **All inspections** lists every inspection in 36 px rows under a visible column row: the keyword at 500, the storefront code, the three scores right aligned, the day and a delete button; the selected row is surface 2 with the 2 px ink start bar, Running carries a spinner and Failed is a word in the down red. Below 38 rem of panel width (`@container/log`) a row is the keyword over its storefront, zone and day. The footer counts the inspections and storefronts and says the newest 50 are kept.

### What's new

A page read once per release, set as prose on the page with no panels in the reading column. Page title "What's New" with the technical release notes as a plain link at the right. The releases are one list on a hairline. A release the viewer has not read yet opens by itself, the newest always: its version, date and the Latest `brand` pill sit in a sticky 8 rem column at the left (stacked above on a phone), with an orange dot beside the version while it is unread; at the right the release title at heading size, its summary in ink, then New, Improved and Fixed as label words over a hairline. Each change is one line, its title at 500 and the first sentence of its text in ink 2, clamped to one line (two on a phone); pressing a line opens the rest of its text. A group shows its first five new or three improved or fixed changes and a ghost Show all. Every other release folds to one 40 px row: the version, the title, the date and how many changes it holds, opened by a press; a link to a release opens it and scrolls to it. The version is the button that opens and closes a release, inside its heading.

### Admin

Page title "Admin" with the facts line `8 workspaces · 2 on trial · 2 paying · read 2:21 PM UTC` (accounts instead of the billing counts on a self hosted instance), then the tab row, which fades at whichever edge hides a tab on a phone. Overview: a metric strip of Paying (with the count canceling at period end), On trial (with the count ending within 3 days), Trial to paid (the rate, a points pill against the window before and `4 of 11 trials ended in 30 days`) and Sign ups; self hosted it reads Workspaces, Accounts, Sign ups and Activation with its info tip. Under it two columns. Left: the Funnel, one breakdown row per step in the order people meet them (signed up, confirmed, trial, first app, ranked within a day, paid) with a series tint bar sized against the first step, the share of the step before in ink 2 and the count at 500, a 30d · 90d segment in its header (`?days=`) and the median days on its footer, with a note naming the day departures were first recorded while that day sits inside the window; Sign ups, last 30 days as one bar series of accounts; Left in the last 30 days, the reasons as breakdown rows and the stages in the footer with a link to every departure. Right: Needs a look, each row a link to the Workspaces table filtered to that stage or flag; Workspaces by stage, each row a link; Paying by plan and interval, one row per paid plan and renewal (`Indie · monthly`) with a series tint bar sized against every paying workspace and a row for an unrecorded interval only when one exists, left out on a self hosted instance; Instance, the tracked apps, both stores, keyword markets, searched keywords, AI calls and, with billing, activation. Conversion: Weekly cohorts and Departures, each a table full bleed in its panel with a footer that says what it counts. Workspaces, Users and Apps: the search, one Filters control (Workspaces: Stage and Needs a look, kept in `?stage=` and `?flag=`) and Columns, then the table full bleed in a panel whose footer counts the rows and says each read is written to the support audit trail. The Workspaces Stage column writes the stage and the plan held as text and adds pills only for states that change: Trial until, Canceling, Payment failed, Suspended and Deletes with who asked under it. The workspace name opens its details in a sheet at the right (`?workspace=`): the name as the title with the id and stage under it, the plan and dates as a definition list with a suspension's reason quoted under it, then usage and limits as a compact table with the on demand allowances in a second one, then keyword checks per day, failed store jobs and the access log (the outcome as a word, Failed in the destructive text colour), each with a one line footer saying what it lists. The last section, Support actions, holds outline buttons (Suspend in destructive text); each opens a confirmation with a Reason field of 8 to 200 characters, a live count and a sentence saying who will see the reason, and its confirm button is the only filled one. Users shows the stage of each account's workspace and, on a phone, only the mark of the email confirmation. Capacity keeps its level meters.

### Signed out pages

Sign in, create account, the password recovery pair, the invitation and the link landings (confirm email, confirm alert emails, unsubscribe) are one centred column of 360 px under a header that holds the wordmark and the theme toggle, which is the only brand mark on the page. The title sits on the page at title size, centred, with one ink 2 sentence under it only where it says something the title does not. A page that asks for input puts its fields in one flat panel (`AuthPanel`: 8 px radius, hairline, 24 px padding, no header) with labels above the fields, a full width 40 px primary button and, on the hosted instance, the legal line under it; the line that switches between sign in and create account sits centred under the panel. A page that only asks for a press or reports an outcome has no panel: title, sentence and one button that hugs its text. A password field carries a show and hide control at its right end, and its hint ("At least 10 characters.") gives way to the error when the password is refused, so one message sits under the field at a time. A form level error sits above the button in dense red, and the notice that the browser dropped the session cookie is a destructive `Alert` between the title and the panel. On a hosted instance, Create account carries the sign up steps centred above its title, with Create account as the current step; a self hosted instance shows the form alone. All of it is `AuthCard` and its parts in `components/auth/AuthCard.tsx`, with `PasswordField` beside it.

The pages under the wall header use the same column at 400 px: Confirm your email, with the sign up steps centred above its title, and the note a team member sees in place of the plans. The billing wall itself is the one screen outside this system: it keeps the hero step, its plan cards with the 12 px radius and the `--primary` ring, and is restyled only where it meets a shared rule (its links are `link-underline`).

### Emails

Account, billing and alert emails are the signed out pages carried into the inbox, in `apps/api/src/mail` with one theme (`email-theme.ts`). The page ground holds a 28 px mark and the wordmark at heading size, then one flat panel (8 px radius, hairline, 32 px padding, 20 px on a phone) with the title at title size, paragraphs in ink at body size on a 24 px line and report rows in ink at dense size on a 22 px line, notes, notices and fact labels in ink 2 and the footer in ink 3 under the panel. The one orange is the button: 6 px radius, 44 px tall so it stays a touch target, near black text at 600, because a mail client without a 500 weight would draw it regular. A link in the panel is ink with an underline and a footer link takes the footer's ink 3; none is orange. The font stack asks for Geist and falls back to the system face; nothing is downloaded, so most readers see the fallback. The dark scheme follows `prefers-color-scheme` with the dark neutrals, in the clients that honour it. Layout stays tables with inline styles.

## Where it lives

- **Tokens:** `src/styles/primitives.css` (raw values, both themes), `src/styles/semantic.css` (roles: background, card, muted, border, ink steps, signals, grades, chart series, elevation), `src/app/globals.css` (Tailwind theme mapping, radius scale, focus ring, reduced motion), `components/tokens/token-groups.ts` with `src/styles/tokens.test.ts` (the contrast pairs).
- **Type and width:** `src/styles/typography.css` (the steps, known to `cn` through `TYPE_STEPS` in `lib/utils.ts`, and the `numeric` and `link-underline` utilities); `src/styles/layout.css` (page widths, gutters, the keywords table width tiers).
- **Primitives:** `components/ui/` (button, badge, card, table, tabs, input, select, stat-tile, delta-chip, graded, meter, empty-state, skeleton, info-tip, sidebar).
- **Shared classes:** `components/layout/panel-classes.ts` (`LEDE`, `META_LINE`, `PANEL_HEADER`, `PANEL_BLEED`, `PANEL_COUNT`, `LIST_ROW`, `LIST_HEAD`, `FOOTER_LINK`, `SECTION_TOGGLE`, `SECTION_CHEVRON`), `components/layout/PageHeader.tsx`, `CollapsibleCard.tsx` and `feed-row.tsx` (the dated feed row).
- **Shell:** `components/layout/AppSidebar.tsx`, `SidebarNav.tsx`, `InsetHeader.tsx`; `components/AppIcon.tsx` with `app-icon-radius.ts`.
- **Charts:** `components/charts/theme.ts`, `ChartKey.tsx`, `ChartStates.tsx`, `SeriesFade.tsx`, `rank-layers.tsx`, `Sparkline.tsx`, `DivergingBars.tsx` with `diverging-trend.ts` and `trend-axis.ts`.
- **Lists and tables:** `components/rankings/MoversPanel.tsx` and `MoverList.tsx`, `components/actions/DoNextPanel.tsx` with `PriorityWord.tsx`, `components/data-table/` with `FiltersControl.tsx`, `lib/grade.ts`.
- **Screens:** one folder per screen under `components/` (`dashboard/`, `overview/` with `app-detail/AppHeader.tsx`, `keywords/` with `keywords/discovery/`, `actions/`, `alerts/`, `rankings/`, `competitors/`, `reviews/`, `top-charts/`, `metadata/` with `localizations/`, `changes/`, `audit/`, `settings/`, `integrations/`, `onboarding/` with `checklist/`, `keyword-inspections/`, `whats-new/`).
