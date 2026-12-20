# ProjectElumia — Frontend Design System & Space Theme Specification

- **Status:** Approved
- **Scope:** Frontend visual identity, color tokens, typography, brand mark, and component patterns for `apps/mobile/` (iOS, Android, Web).
- **Precedence:** Canonical visual design reference for all frontend UI work. Any deviation from these tokens, themes, or component styles requires explicit human approval.

---

## 1. Aesthetic Direction & Core Principles

- **Engineering & Observatory Precision:** Clean, linear, high-precision modular grid layout, ultra-thin `1px` hairline borders, subtle dot-matrix canvas (`20px × 20px`), tabular monospace telemetry, and technical section metadata (`SEC.02 // LOAD`, `DEC +42° // CYCLE 04`, `SYS.01 // ...`) used deliberately across panels and headers.
- **Cosmic & Celestial Motifs:** Subtle astronomical vocabulary—luminous star nodes, technical observatory telemetry, intra-session constellation workout maps on astrometric grids (`US-0004`), and *(Future / Deferred — not in current approved scope)* concentric orbital goal rings and multi-session astronomical telemetry charts.
- **Signature Brand Accent (`brandAmber`):** Stellar yellow/amber is the cross-theme signature color of Elumia. It powers the **Elumia 4-point diffraction star logo**, **primary CTAs**, **active navigation dock indicator**, **personal records (`PR★`)** (`US-0004`), and *(Future / Deferred — not in current approved scope)* multi-session **telemetry peaks**.

---

## 2. Typography

| Role | Typeface | Weights | Rules |
| :--- | :--- | :--- | :--- |
| **UI Display & Body** | `IBM Plex Sans` | `400`, `500`, `600` | Primary font for screen titles, headings, descriptions, and body copy. |
| **Telemetry, Code & Labels** | `JetBrains Mono` | `400`, `500`, `600` | Used for metrics, coordinates, status tags, technical headers, and CLI controls. Always enable tabular numerals (`tabular-nums`). |

---

## 3. Brand Mark — Elumia 4-Point Diffraction Star

- **Geometry (`viewBox="0 0 64 64"`):**
  - 4 diagonal diffraction sparks (`(18,18)->(24,24)`, `(46,18)->(40,24)`, `(18,46)->(24,40)`, `(46,46)->(40,40)`, `stroke-width: 2.6`, `stroke-linecap: round`, `opacity: 0.85`).
  - Sharp 4-point star cross (`M32 4 L36.5 27.5 L60 32 L36.5 36.5 L32 60 L27.5 36.5 L4 32 L27.5 27.5 Z`).
  - Rotated central diamond cutout (`x: 28.5, y: 28.5, size: 7×7, rotate 45°`, subtle `void` tint) with luminous center dot (`r: 2.2`, `#FFF8E7`).
- **Color:** Always rendered in the active theme's `brandAmber` token, with a subtle `brandAmberGlow` drop-shadow on dark surfaces.
- **Wordmark:** `Elumia` in `JetBrains Mono` (`600`, `letter-spacing: 0.02–0.03em`) set in `inkPrimary`.

---

## 4. Space Theme Catalog (5 Dark + 5 Light)

All theme names must be strictly astronomical (never named after colors) and chromatically coherent with the celestial phenomenon they reference.

### 4.1 Dark Observatory Mode (5 Themes)

- **Default Dark Theme:** **`umbra`** (`Umbra`)

| Theme ID | Display Name | Astronomical Reference | `void` | `surface` | `elevated` | `recessed` | `hairline` | `borderStrong` | `brandAmber` | `accentPrimary` | `accentSecondary` | `inkPrimary` | `inkSecondary` | `inkMuted` | `inkOnAmber` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`umbra`** *(Default)* | **Umbra** | Lunar Eclipse Shadow · Neutral Graphite | `#121214` | `#1A1A1E` | `#232328` | `#0C0C0E` | `#2C2C32` | `#40404A` | `#F5B841` | `#F5B841` | `#93A8C4` | `#ECECEE` | `#9C9CA6` | `#686873` | `#141008` |
| **`betelgeuse`** | **Betelgeuse** | Orion Red Supergiant · Infrared | `#0E0A09` | `#17110F` | `#211815` | `#090605` | `#2F221E` | `#4A352E` | `#F5B841` | `#F06A42` | `#E8B25D` | `#F5ECE6` | `#A8958B` | `#6E5D55` | `#170905` |
| **`cassiopeia`** | **Cassiopeia** | Cas A Supernova Remnant | `#0A0812` | `#130F20` | `#1C1630` | `#06040C` | `#282042` | `#3E3266` | `#F6C14D` | `#C084FC` | `#F472B6` | `#EFEBF9` | `#9A90B8` | `#645B82` | `#140D05` |
| **`europa`** | **Europa** | Jovian Ice Moon · Cryo-Lineae | `#080E14` | `#101A24` | `#162432` | `#050A0E` | `#203445` | `#33516B` | `#F4B942` | `#93C5FD` | `#D99B66` | `#EDF4FA` | `#8CA3B5` | `#586F82` | `#0C1219` |
| **`kepler`** | **Kepler** | Habitable-Zone Transit Telemetry | `#070D0B` | `#0E1815` | `#14231E` | `#040807` | `#1E322B` | `#2E4D42` | `#F5B841` | `#4ADE80` | `#A3E635` | `#E8F3EE` | `#87A397` | `#546E63` | `#0A130D` |

### 4.2 Daylight Ephemeris Mode (5 Themes)

- **Default Light Theme:** **`aphelion`** (`Aphelion`)

| Theme ID | Display Name | Astronomical Reference | `void` | `surface` | `elevated` | `recessed` | `hairline` | `borderStrong` | `brandAmber` | `accentPrimary` | `accentSecondary` | `inkPrimary` | `inkSecondary` | `inkMuted` | `inkOnAmber` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`aphelion`** *(Default)* | **Aphelion** | Solar Ephemeris · Ice Blueprint | `#F5F7FA` | `#FFFFFF` | `#EEF2F7` | `#E9EFF6` | `#D4DCE8` | `#9EB0C7` | `#C97A0A` | `#1D4ED8` | `#2563EB` | `#0F172A` | `#475569` | `#6E7E95` | `#FFFFFF` |
| **`solstice`** | **Solstice** | Solar Observatory · Warm Alabaster | `#F7F6F2` | `#FFFFFF` | `#EFECE5` | `#EAE6DC` | `#DCD6C8` | `#B4AA96` | `#B86E06` | `#B86E06` | `#2B4C7E` | `#191714` | `#534E46` | `#7B7468` | `#FFFFFF` |
| **`lyra`** | **Lyra** | Vega Starlight · Lavender Mist | `#F5F3FA` | `#FFFFFF` | `#ECE8F6` | `#E7E2F3` | `#D9D1EC` | `#B2A3D6` | `#B86E06` | `#7C3AED` | `#A21CAF` | `#1A1529` | `#52486E` | `#7C7199` | `#FFFFFF` |
| **`aurora`** | **Aurora** | Polar Ionosphere · Glacial Mint | `#F1F7F5` | `#FFFFFF` | `#E6F1ED` | `#DFECE8` | `#C9DFD8` | `#93BEB1` | `#BA6E06` | `#0F766E` | `#0369A1` | `#0E1F1C` | `#3E5B55` | `#68857E` | `#FFFFFF` |
| **`ares`** | **Ares** | Martian Daylight · Iron Oxide | `#FAF4F1` | `#FFFFFF` | `#F3E9E4` | `#EDE1DB` | `#E2CFC6` | `#C5A697` | `#B86B05` | `#C2410C` | `#9A3412` | `#211512` | `#5E4943` | `#8A716A` | `#FFFFFF` |

### 4.3 Derived Opacity & Semantic Tokens

- **Amber Tint (`brandAmberTint`):** `brandAmber` at `11%` opacity (dark) / `10%` opacity (light).
- **Amber Glow (`brandAmberGlow`):** `brandAmber` at `28%` opacity (dark) / `22%` opacity (light).
- **Accent Tints:** `accentPrimary` / `accentSecondary` at `8–10%` opacity (`9%` in `tokens.ts`).
- **Dot-Matrix Grid (`dotMatrix`):** `inkSecondary` at `13.5%` opacity (dark) / `inkPrimary` at `9%` opacity (light), `1px` dot on `20px × 20px` pitch.
- **Semantic Status:** `warn` (`#F59E0B` dark / `#B45309` light), `danger` (`#F87171` dark / `#DC2626` light), `dangerText` (`#FCA5A5` dark / `#B91C1C` light), `onDanger` (`#0C0C0E` dark / `#FFFFFF` light).

---

## 5. Approved Component Specifications

*(Note: `Group A/C`, `Style A/B`, and `Hybrid B + A` labels below are Elumia design-catalog variant identifiers.)*

| Component Family | Approved Style | Rules & Usage |
| :--- | :--- | :--- |
| **1. Buttons & Actions** | **Group A (Instrument Wireframe) + Group C (Terminal Command)** | **Group A:** `2px` radius, `1px` crisp border. Primary CTA uses `brandAmber` border + amber tint fill + subtle amber glow (`[ Action ]`). Secondary uses `accentSecondary` border + tint so it stays distinct from amber CTAs. Ghost uses dashed `borderStrong`. **Group C:** `0px` corners, `3px` left accent bar (`brandAmber` primary, `accentSecondary` secondary), `>` CLI prefix for drawers, sheets, and command lists. |
| **2. Status Tags & Telemetry Badges** | **Style A (Bracketed Syntax)** | Literal monospace key-value tags (`[status: active]`, `[streak: 14d]`, `[pr: ★ 102.5kg]`) inside `1px` bordered boxes (`surface` fill) with a `6px` luminous star-dot (`brandAmber` for priority/live states, `accentPrimary` for active metrics). |
| **3. Modular Cards & Containers** | **Hybrid B + A** | Structure from **B**: top technical header bar (`surface` background, `1px` bottom hairline) carrying section code (`SEC.02 // LOAD`) and technical telemetry/coordinates (`RA 14:22 · ORB 04`). Colors & accents from **A**: recessed card body (`recessed` background), `1px` `hairline` border, and `brandAmber` `+` ASCII corner registration marks (`top-left` and `bottom-right`). |
| **4. Inputs & Controls** | **Style B (Terminal Underline) + Style A (Engineering Grid)** | **Style B:** bottom `1px` `borderStrong` rule with `brandAmber` `>` prompt prefix for quick text/title inputs. **Style A:** `1px` bordered numeric input box with right-aligned unit cell (`kg`, `km`, `min`) in `brandAmber`, paired with a `1px` gridded segmented control (`brandAmber` active cell). |
| **5. Mobile Navigation** | **Style A (Precision Dock)** | Target: 5-column `1px` segmented bottom tab bar (`56px` height, `surface` background; centered up to `600px` max width on wide Web viewports) with a `2px` luminous `brandAmber` top-edge active indicator and amber-tinted active cell (`Home · Workouts · Nutrition · Habits · Profile`). **Approved scope:** `Home`, `Workouts` (`US-0004`), `Nutrition` (`US-0020`), and `Profile`; `Habits` remains reserved until `US-0006` is delivered per [PRODUCT_BRIEF.md](../product/PRODUCT_BRIEF.md). |
| **6. Constellation Workout Map** *(Intra-session in `US-0004`; multi-session deferred to `US-0005`)* | **Hybrid B + A** | Astrometric coordinate grid (`0.75px` `hairline`) and top technical caption (`CONSTELLATION // BY SET`) from **B**, combined with clean color-coded vector trajectory lines per exercise (normalized `0..100%` across strength/cardio modalities), filled/hollow circular star nodes, and monospace set labels (`S1`, `S2`, ...) from **A**. Highlight personal records (`PR★`) with a dashed `brandAmber` target ring and amber star fill. |
| **7. Orbital Goal Rings** *(Future / Deferred — not in current approved scope)* | **Style A (Hairline Concentric)** | Concentric `1px` `hairline` tracks with `2px` progress arcs, luminous satellite dots at arc heads, outermost priority ring in `brandAmber`, inner rings in `accentPrimary` and `accentSecondary`, paired with a right-aligned tabular monospace legend. |
| **8. Astronomical Telemetry Charts** *(Future / Deferred — not in current approved scope)* | **Full Suite (A + B + C by purpose)** | **A (Signal Waveform):** continuous progression trends (e.g., weekly volume, distance, estimated `1RM`), translucent fill, peak node in `brandAmber`. **B (Dot-Matrix Spectrogram):** daily streaks, consistency, and session `RPE` with `brandAmber` peak caps. **C (Step Telemetry Trace):** discrete intervals, `heart-rate zones`, and vertical dashed `brandAmber` peak cursor. |
