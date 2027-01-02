# ProjectElumia — Design System: First Light

- **Status:** Approved
- **Scope:** Visual identity, tokens, typography, motion, components, and drawings for `apps/mobile/` (iOS, Android, Web).
- **Precedence:** Canonical visual reference for all frontend work. Any deviation needs explicit human approval.
- **Replaces:** the Observatory design system. Its text is in Git at commit `333d91e`.

---

## 1. Idea and Principles

**Light is what you have done. Shadow is what remains.** One signal means progress everywhere: something lights up.

| Element | What lights up | Value |
| :--- | :--- | :--- |
| Day planet | The lit part of the disc | Calories eaten, as a share of the daily target |
| Macro orbits | Three moons moving from left (0%) to right (100%) | Protein, carbohydrates, and fat against their targets |
| Set stars | One star for each completed set, joined to the previous one | Progress of a workout |
| Moon phases | One phase for each day | Daily alignment score, from new moon (0) to full moon (100) |

1. **Light is data.** Glows, gradients, and filled shapes appear only where they carry a value. Everything else is type, space, and `1px` lines.
   Two decorative exceptions exist: the crescent moon on `Sign in` (hidden from screen readers) and static line figures (line only, no color fill, no glow, and no motion; solid faces may match the surface behind them solely to hide lines behind them).
2. **One main thing per screen.** One large number or one main action. The rest is quieter.
3. **Plain words.** Labels say what the user sees or does. No section codes, coordinates, brackets, or command prefixes.
4. **Color never works alone.** A name, a number, a shape, or a position always repeats what a color says.
5. **Still at rest.** Nothing moves unless the user or a value has changed.

---

## 2. Space Themes

The API stores ten theme IDs. They all stay, with the same defaults (`umbra` dark, `aphelion` light). Themes change only the sky and the light. Shapes, type, spacing, spectrum, and behavior are the same in all ten.

Dark themes show deep space with a thin dawn below the horizon. Light themes show the sky at dawn with a daytime moon, whose shadow takes the color of the sky.

| Theme ID | Name | Scheme | Astronomical reference |
| :--- | :--- | :--- | :--- |
| **`umbra`** *(default)* | Umbra | Dark | Lunar eclipse shadow, neutral light |
| **`betelgeuse`** | Betelgeuse | Dark | Red supergiant in Orion |
| **`cassiopeia`** | Cassiopeia | Dark | Cas A supernova remnant |
| **`europa`** | Europa | Dark | Ice moon of Jupiter |
| **`kepler`** | Kepler | Dark | Habitable-zone planets |
| **`aphelion`** *(default)* | Aphelion | Light | Earth at its farthest from the Sun, clear dawn |
| **`solstice`** | Solstice | Light | Longest day, warm light |
| **`lyra`** | Lyra | Light | Vega at first light |
| **`aurora`** | Aurora | Light | Polar ionosphere |
| **`ares`** | Ares | Light | Daylight on Mars |

### 2.1 Sky, Surfaces, and Ink

| Theme ID | `zenith` | `sky` | `horizon` | `sheet` | `raised` | `ink` | `inkSecondary` | `controlBorder` | `cta` | `onCta` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`umbra`** | `#05060A` | `#0B0D13` | `#1C1614` | `#12141B` | `#171A22` | `#F4F0E6` | `#B4B4B8` | `#85868F` | `#F7F1E1` | `#0B0D13` |
| **`betelgeuse`** | `#090504` | `#130B09` | `#2E140C` | `#1A110F` | `#211714` | `#F7EDE7` | `#BFB0A9` | `#928079` | `#FCEADF` | `#130B09` |
| **`cassiopeia`** | `#070510` | `#0E0B1A` | `#25142C` | `#151122` | `#1B162B` | `#F1EDF9` | `#B6AFC6` | `#878099` | `#F2E9FC` | `#0E0B1A` |
| **`europa`** | `#04080D` | `#0A1118` | `#12242F` | `#101922` | `#15202B` | `#EEF4F8` | `#AAB8C3` | `#7B8A97` | `#E6F1F9` | `#0A1118` |
| **`kepler`** | `#040806` | `#0A110E` | `#13251A` | `#101815` | `#151F1B` | `#EDF4EE` | `#AABAB0` | `#7A8B81` | `#E7F4E6` | `#0A110E` |
| **`aphelion`** | `#A5C5EE` | `#D3E3F5` | `#FBE5D3` | `#FCFBFA` | `#FCFBFA` | `#0C1A30` | `#33435C` | `#5C6B82` | `#0C1A30` | `#FFFFFF` |
| **`solstice`** | `#E8CF9C` | `#F4E8CF` | `#FBDDC6` | `#FDFBF7` | `#FDFBF7` | `#231A0C` | `#51442D` | `#75674C` | `#231A0C` | `#FFFFFF` |
| **`lyra`** | `#C8BAEC` | `#E4DCF6` | `#FAE1E4` | `#FCFAFD` | `#FCFAFD` | `#1B1333` | `#463B63` | `#6A5F87` | `#1B1333` | `#FFFFFF` |
| **`aurora`** | `#9FD6C8` | `#D0EBE3` | `#F2ECCF` | `#FAFCFA` | `#FAFCFA` | `#0A201C` | `#2C4943` | `#53706A` | `#0A201C` | `#FFFFFF` |
| **`ares`** | `#EFBFA5` | `#F7DDCE` | `#FBEBD0` | `#FDFAF7` | `#FDFAF7` | `#2A140E` | `#583B31` | `#805F53` | `#2A140E` | `#FFFFFF` |

- **Sky:** vertical gradient `zenith` at `0`, `sky` at `0.48` and `0.70`, `horizon` at `1`. Dark themes add 64 fixed star points; light themes add none.
- **`sheet`:** bottom sheets and the active workout pill. **`raised`:** dock, dialogs, and toasts. Both are opaque.
- **`cta` / `onCta`:** primary button, selected chip, and lit control. There is no separate brand accent: full light is the accent.
- **`controlBorder`:** edge of a control that is recognized only by its border (text field, checkbox).

### 2.2 Light (Planet and Moons)

| Theme ID | `lit0` | `lit1` | `lit2` | `night0` | `night1` | `halo` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`umbra`** | `#FFFDF6` | `#F5ECD8` | `#BFAF98` | `#1B1D26` | `#0A0B10` | `#E9D9BC` |
| **`betelgeuse`** | `#FFF8F2` | `#F9DCC9` | `#C8967A` | `#2A1A16` | `#110A08` | `#F2B092` |
| **`cassiopeia`** | `#FDFAFF` | `#EBDDF8` | `#AC94C6` | `#211B33` | `#0C0916` | `#D2B6EE` |
| **`europa`** | `#FAFDFF` | `#DCEAF5` | `#8FA8BD` | `#182632` | `#080E14` | `#B5D5EE` |
| **`kepler`** | `#FBFFF9` | `#DFF0DC` | `#93AF94` | `#18261F` | `#080E0B` | `#BCE2BE` |
| **`aphelion`** | `#FFFFFF` | `#FFFCF6` | `#F3E3D2` | `#A3C1E8` | `#8FB2DF` | `#FFFFFF` |
| **`solstice`** | `#FFFFFF` | `#FFFBEF` | `#F6E2BC` | `#E3C993` | `#D5B87C` | `#FFFFFF` |
| **`lyra`** | `#FFFFFF` | `#FFFBFD` | `#F1DFEE` | `#C3B4E8` | `#AF9EDB` | `#FFFFFF` |
| **`aurora`** | `#FFFFFF` | `#FDFFF8` | `#E6EBD0` | `#9AD1C3` | `#84C1B1` | `#FFFFFF` |
| **`ares`** | `#FFFFFF` | `#FFFAF2` | `#F7DEC4` | `#EAB79B` | `#DDA385` | `#FFFFFF` |

`lit0`, `lit1`, `lit2` form the radial gradient of the lit side. `night0`, `night1` form the dark side. `halo` colors the glow around the planet and the target-reached ring.

### 2.3 Derived Tokens

| Token | Dark | Light | Use |
| :--- | :--- | :--- | :--- |
| `line` | `ink` at 14% | `ink` at 14% | Dividers, card borders |
| `lineStrong` | `ink` at 28% | `ink` at 28% | Outlines, tracks |
| `fill` | `ink` at 6% | `ink` at 6% | Quiet button |
| `pressed` | `ink` at 16% | `ink` at 12% | Pressed state |
| `skeleton` | `ink` at 16% | `ink` at 16% | Loading shapes |
| `glass` | `ink` at 4.3% | `#FFFFFF` at 55% | Cards placed on the sky |
| `rim` | `ink` at 20% | `#FFFFFF` at 80% | Edge of the planet, light edge of a card |
| `overlay` | `#030408` at 72% | `ink` at 40% | Behind sheets and dialogs |
| `gridDim` | `ink` at 11% | `#FFFFFF` at 40% | Planet grid on the dark side |
| `gridLit` | `#3A2E1E` at 20% | `#8A6A4A` at 18% | Planet grid on the lit side |
| `moonShade` | `zenith` at 42% | `ink` at 42% | Shaded part of a macro moon |
| `moonOutline` | `night1` | `lit0` | Edge of a macro moon over the planet |

---

## 3. Data Spectrum

One color for each meaning, taken from real stars and nebulae. The spectrum depends only on the scheme, so a macro keeps its color in every theme.

| Token | Meaning | Reference | Dark | Light |
| :--- | :--- | :--- | :--- | :--- |
| `protein` | Protein | Rigel, class B | `#9DB8FF` | `#2447B8` |
| `carbs` | Carbohydrates | Capella, class G | `#FFD98A` | `#7A5400` |
| `fat` | Fat | Arcturus, class K | `#FF9B73` | `#B03A12` |
| `effort` | Workout in progress, rest | Hydrogen alpha | `#FF6F7D` | `#B3243E` |
| `recovery` | Recovery | Oxygen III | `#6FDCC4` | `#0A6B5B` |

- **Graphics only, never text.** On light skies these colors reach only 3.4:1 to 5.2:1. That is enough for graphics (3:1) but not always for text (4.5:1). Names and numbers use `ink` or `inkSecondary`.
- Calories have no color of their own: they are light, so they use `ink` and the planet.

**Errors:** `danger` (`#FF6F7D` dark, `#B3243E` light) with `onDanger` (`#1A0508` dark, `#FFFFFF` light) for destructive buttons and error borders. `dangerText` (`#FF97A1` dark, `#8C1830` light) for error messages. Warnings use `ink` with an icon and have no color.

---

## 4. Typography

One family: **Geologica** (SIL Open Font License), loaded as static files in four weights. `400` replaces the variable weight `380` used in the preview.

| Role | Size / line | Weight | Letter spacing | Use |
| :--- | :--- | :--- | :--- | :--- |
| `hero` | `80 / 78` (`112 / 108` from `960px`) | ExtraLight `200` | `-0.045em` | The one main number |
| `display` | `34 / 40` | Light `300` | `-0.03em` | Screen title, chart reading |
| `title` | `28 / 33` | Regular `400` | `-0.03em` | Card or sheet title |
| `heading` | `21 / 27` | Medium `500` | `-0.015em` | Section title |
| `value` | `19 / 25` | Regular `400` | `0` | Numbers in rows and steppers |
| `body` | `16 / 23` | Regular `400` | `0` | Text, field input |
| `label` | `16 / 23` | Medium `500` | `0` | Buttons, row names |
| `caption` | `14 / 20` | Regular `400` | `0` | Secondary text |
| `micro` | `13 / 17` | Regular `400` | `0` | Dock labels, units beside a number |

- `13px` is the smallest size.
- Every number uses tabular figures (`fontVariant: ['tabular-nums']`).
- Text follows the system font size. Only `hero` and `micro` in the dock are capped, at `1.3` times.

---

## 5. Space, Shape, and Layout

| Token group | Values |
| :--- | :--- |
| Spacing | `4`, `8`, `12`, `16`, `20`, `24`, `32`, `44` |
| Screen margin | `20`; `48` from `960px` |
| Radius | `control` `14`, `sheet` `22`, `card` `26`, `pill` `999` |
| Control height | `sm` `36` (touch area `44`), `md` `44`, `lg` `52` |
| Lines | `1px` |

- Every touch target is at least `44 × 44`.
- **Phone:** one column, up to `560px` wide.
- **From `960px`:** two columns (`1.35 : 1`) up to `1240px`, with the dock as a vertical bar on the left.
- Signed-out and onboarding screens have one column and no dock. From `960px` that column is centered in both directions.

---

## 6. Motion

| Kind | Rule | Used for |
| :--- | :--- | :--- |
| How much | Spring: stiffness `100`, damping `18`, mass `1` | Planet, moons, counters, phases |
| Which one | `700ms`, `cubic-bezier(.32, .72, 0, 1)` | Dock light, selections, sheets, a star lighting up, exercises that change place |
| Touch | `260ms`, same curve | Pressed and selected fills |

- **No loop at rest.** Skeletons do not shimmer. The only repeating motion is the button spinner while a request is running.
- **Target reached:** one ring expands from the planet once, for `1400ms`, when calories cross 90% of the target.
- **Reduce motion:** when the system setting is on, every value and selection jumps to its final state and the ring is not shown.

---

## 7. Primitives (`src/ui/primitives/`)

All primitives share these states: rest, pressed, focused, disabled. Focus is a `2px` `ink` outline with a `3px` offset. Disabled is 45% opacity and is announced to screen readers.

| Primitive | Form | Behavior |
| :--- | :--- | :--- |
| **Button** | Pill. `primary` uses `cta`, `secondary` uses `fill`, `ghost` has no background and a `1px` `controlBorder` edge, `danger` uses `danger`. An optional icon goes before the label and is decorative | While loading it keeps its width, ignores presses, and is announced as busy |
| **Text field** | Label above, `14` radius, `controlBorder` edge | Optional clear button. The error message replaces the hint, uses `dangerText`, and is linked to the field |
| **Select field** | Label above, a trigger with the shape of a text field and a chevron | One value from a long list. Opens a bottom sheet with a text filter that ignores case and accents. Options are a radio group, and the current one has a mark as well as its color. Closing without a choice keeps the value |
| **Stepper** | Pill with minus, editable number and unit, plus | One tap moves one step. Holding for `420ms` repeats every `90ms`. The number can be typed, accepts a comma or a point, and is limited to its range on blur |
| **Chip group** | Row of pills, one selected | Single choice, exposed as a radio group |
| **Segmented control** | Equal segments in one pill | Two to four views of the same content. Options can be disabled |
| **Bottom sheet** | `sheet` surface, `22` top radius, drag handle | Closes by drag, backdrop, Android Back, or Escape. Focus moves in and returns on close. From `960px` it is centered, up to `560px` wide. While it saves, it cannot be closed |
| **Dialog** | `raised` surface, title, one sentence, two actions | Only for actions that lose data. The backdrop does not close it. The safe action comes first |
| **Toast** | `raised` pill above the dock, optional action | One at a time, `4s`, announced politely. Stays while it has focus. `Undo` is preferred to a confirmation dialog |
| **Skeleton** | Shapes of the coming content in `skeleton` | Static. Replaces full-screen spinners. The container is announced as busy |
| **Empty state** | Hairline line figure (Horizon Ring default), title, one sentence, one action | Says what is missing and how to add it |
| **Icon button** | Circle of `44`, `fill` background, one icon | Always has an accessible name that says the action and its object, such as `Add to dinner` |
| **Load error** | One sentence in `ink` with a `Try again` button, in place of the content that failed | Announced politely. Data already on screen stays, with the sentence above it |
| **Avatar** | Circle, image or initials on `fill` | Initials show while the image loads or when it fails |
| **Screen** | Sky, safe areas, scrolling content, margins and columns of Section 5 | The sky continues in the space reserved for the dock |
| **Form error** | One sentence in `dangerText` above the main action, with an optional `Dismiss` | For an error of the whole form. Announced when it appears. Field errors stay under their field |
| **Text link** | `label` type, underlined, `ink` | Moves to another screen. Target at least `44 × 44` |

**Default empty-state figure (Horizon Ring):** an isometric line drawing (azimuth `45°`) with `1px` lines and no color. A flat orbital ring (radius `34`) surrounds a low stepped circular plinth (radius `24`, recessed inner ring `14`) with a four-point Elumia star centered above it. Context-specific empty states may use a dedicated Hairline figure (such as an open logbook for empty history/logs, a resting barbell on a mat for no workouts, an empty plate for no foods, or an empty place setting for no meals). None of them move.

### 7.1 Icons, Figures, and Text

| Element | When to use | Form |
| :--- | :--- | :--- |
| **Icon** | Actions, navigation, metrics, and macros where a compact symbol replaces a repeated label | Stroked single-path SVG on a `24 × 24` grid (`1.6` stroke, round caps and joins, `fill="none"`), typically used at `16`, `22`, and `24` (default `22`) |
| **Figure** | Meals, muscle groups, empty states, and foods without a photo — where an object adds character and recognition at a glance | Static isometric line drawing (Hairline style), using theme tokens only: line only, no color fill, no glow, no motion |
| **Text** | Always kept for values, units, error messages, legal/disclaimer texts, and any action whose icon is not immediately obvious | Plain words per Section 1; icons and figures may replace redundant labels beside a clear value or familiar action, never critical information |

**Drawing rules for figures (same isometric projection across all figures):**
- **Viewpoint & projection:** isometric line drawing at azimuth `45°`, with ground circles squashed to half height (`0.5`), built as static `react-native-svg` paths in a rest pose (no animation, no filters, no blur, no bitmaps).
- **Frame & stroke:** empty-state figures use the `400 × 320` viewBox (drawn at `270 × 216`); smaller object figures (meals, muscle groups, food thumbnails) use proportional or square viewBoxes rendered at list (`24`–`32`), thumbnail/card (`40`–`48`), or showcase (`56`–`96`) sizes. Stroke scales to stay `1px` on screen (`strokeLinejoin="round"`), using `inkSecondary` for outer/primary edges and `lineStrong` for quieter inner creases. Solid faces may use the surface color behind them only to hide occluded lines.
- **Subjects & future features:** muscle groups are represented by training objects (such as a bench for chest), never by body silhouettes (`PRODUCT_BRIEF.md` Section 4). Future features may add new icons and figures as needed, provided they follow these icon and Hairline figure rules.

**Icon source & licence:**
- Icon paths are copied from **Lucide** (ISC licence), with the full licence text kept in `apps/mobile/assets/icons/Lucide-LICENSE.txt`. **Tabler Icons** (MIT licence, with its licence file) may be used only when Lucide lacks a subject.
- No icon package is installed. Multi-primitive icons are merged into a single SVG path in `src/ui/primitives/Icon.tsx`.

**Text equivalents:**
- Every icon or figure that carries meaning on its own must provide an accessible name (`label` / `aria-label` with `role="img"`).
- Decorative icons and figures — including empty-state drawings and symbols paired with adjacent text that already conveys the same meaning — are hidden from screen readers (`aria-hidden`). Nothing relies on an icon or a color alone.

---

## 8. Celestial Components (`src/ui/celestial/`)

Drawings use only paths, clip paths, and gradients in `react-native-svg`. No filters, blur, or bitmap images. Each drawing has a text equivalent that includes its value.

### 8.1 Day Planet

- **The lit area is exactly the share of the target**, not the width of the lit part. For a share `p` and radius `r`, the edge between light and shadow is a half ellipse with horizontal radius `|1 - 2p| · r`.
- `0%`: no lit path. `100%` and above: full disc. Above the target the planet stays full, and the number beside it says how much over.
- Drawing box `-200 -132 400 264`, planet radius `88`, halo radius `154`.
- Lit gradient (radial, center `0.72, 0.34`, radius `0.85`): `lit0` at `0`, `lit1` at `0.55`, `lit2` at `1`. Dark gradient (radial, center `0.7, 0.3`, radius `0.95`): `night0` at `0`, `night1` at `1`. Halo: `halo` at 50%, 15%, and 0% opacity at `0.5`, `0.66`, and `1`; the whole halo goes from 15% to 100% opacity with the share.
- The edge is softened by thin translucent bands on both sides. They do not change the main lit path.
- The whole drawing is tilted by `-17°`. A grid of meridians and parallels is always visible.
- Without a calorie target, the planet stays dark and the screen offers to set targets.

### 8.2 Macro Orbits

- Three ellipses around the planet, from inside to outside: protein (`122 × 31`), carbohydrates (`150 × 40`), fat (`178 × 49`), as half axes. Moon radius `6.5`, touch radius at least `22`.
- `0%` to `100%` covers only the front half, from left to right. Above `100%` the moon stays at the right end.
- Each moon has a `1.5` outline in `moonOutline`, so its edge stays visible over both sides of the planet.
- Selecting a macro, by moon or by name, dims the other two orbits and makes that macro the main number. Selecting it again restores calories.

### 8.3 Set Stars

- One node for each set, grouped by exercise. Height shows the volume of the set (weight × repetitions) compared with the other sets of the same exercise. Equal volumes, and sets without a volume, sit at mid height.
- Open sets are small circles joined by dotted lines. The current set has an `effort` outline. A completed set becomes a four-point star, joined to its completed neighbor by a solid line.
- In a list of sets, the button that completes a set shows the set number while open and a star when completed. The current set has an `effort` outline.

### 8.4 Exercise Trend

- One point for each session, oldest to newest. A personal record is a four-point star, any other session is a dot.
- Touching, dragging, or using the arrow keys selects a session and shows its value and date above the chart, with the rest of the best set: repetitions beside a weight, duration beside a distance. Screen readers can adjust it like a slider.
- One session shows a single centered point. No session shows an empty state.
- One chart draws one measure; a session without it has no point. The vertical range goes from the lowest to the highest value, plus a margin on both sides: `2` kg, `2` repetitions, `0.2` km, or `60` seconds. It is computed on the stored values, so the shape is the same in every unit system.

### 8.5 Moon Phases

- The lit area is the daily score out of 100, with the same geometry as the planet. Today has an outer ring. Future days are a dashed outline. A day without a score is an outline and reads "no score".
- The outline of a future day or of a day without a score is the only mark of that day, so it uses `controlBorder`.

---

## 9. Shell

### 9.1 Dock

- Four sections and one action in the center: `Today`, `Workouts`, quick log, `Nutrition`, `Profile`. The `Today` section is the existing `home` route.
- Pill `68` high, up to `440` wide, above the safe area. A short light on the top edge moves to the active section. The light is shorter than its slot and follows the edge only where it is straight, so it never leaves the shape of the dock, at the ends or when the layout changes.
- The center action opens a sheet to log food or start a workout. Food opens on the meal that fits the hour in `profiles.timezone`: breakfast `05–10`, lunch `11–15`, dinner `18–22`, snacks at any other hour. The user can change it. The food view offers search, barcode scan, one-tap Saved Meals, and copying yesterday's same meal when present.
- From `960px` the dock is a vertical bar on the left, and the light runs along its left edge.
- **Reserved space:** the dock never covers content. It reserves its height at the bottom, or its width on the left from `960px`, on every screen. The reserved area shows the screen background.
- Where the dock is hidden today, it stays hidden.
- `Habits` (`US-0006`) is not part of this layout. Its place is decided when that story is designed.

### 9.2 Active Workout Pill

- Sits above the dock while a workout is in progress. Shows the workout name, sets done, and the remaining rest or the elapsed time.
- From `960px`, where the dock is on the left, it sits at the bottom of the window, centered under the content.
- Like the dock, it reserves its space and never covers content. It is hidden where the dock is hidden. Toasts appear above it.
- The ring shows remaining rest in `effort`. Without a rest running, it shows the share of sets done.
- Pressing it returns to the workout.

### 9.3 Logo

A four-point star split by a curved edge: the lit side in `ink`, the shaded side in `controlBorder`, with a gap between them. Where only one color is available, both sides use it and the gap is wider. The wordmark `Elumia` is set in Geologica Medium. The app icon shows the `umbra` logo on the `umbra` sky. The splash screen shows the `umbra` logo on its `sky` in dark mode, and the `aphelion` logo on its `sky` in light mode.

---

## 10. Accessibility

- **Text:** at least `4.5:1` for `ink`, `inkSecondary`, `dangerText`, and button labels in all ten themes. It is measured on `sheet`, `raised`, the whole sky gradient, and `glass` over it, and for `ink` and `inkSecondary` also on `pressed`. A pressed `glass` surface shows `pressed` in place of `glass`, never on top of it, so `pressed` is measured on `sheet`, `raised`, and the sky gradient.
- **Graphics and control borders:** at least `3:1` on the same solid backgrounds. This includes every spectrum color, `controlBorder`, and meaningful icons or figures. Over the planet, the limit applies between a moon and its outline. Decorative lines and decorative figures are exempt.
- An automated test checks these limits for all ten themes. A palette change that breaks one fails the test.

---

## 11. Changes from the Approved Preview

| Preview | Here | Reason |
| :--- | :--- | :--- |
| Variable weight `380` for body text | Static `400` | Static files render the same on every platform |
| Translucent dock with blur | Opaque `raised` | Text stays readable over any content, with no blur filter |
| Dock floats over content | Dock reserves its space | The dock would cover content at the end of a screen |
| Moons without an outline | `moonOutline` | Some moons fell below `3:1` over the planet |
| Light error text `#9C1D35` | `#8C1830` | The original reached only `4.48:1` on the Aphelion zenith |

---

## 12. Code

- The design system lives in `src/ui/tokens`, `src/ui/primitives`, `src/ui/celestial`, and `src/ui/shell`. Screens and their sections use it and add no colors, fonts, or type styles of their own. No component contains a literal color.
- `src/features/theme` holds the theme IDs, names, and references of Section 2, the saved appearance, and `useTheme()`.
- Routes, `testID` values, and API contracts do not change because of this design system.
