# Mobile (`apps/mobile`)

Expo / React Native client. Specializes [AGENTS.md](../../AGENTS.md) without overriding root rules; stop and ask on conflict.

## SDK & API Verification

Check installed versions in [package.json](./package.json) and types in `node_modules/` first. Fetch `https://docs.expo.dev/llms.txt` only for unfamiliar Expo SDK APIs or SDK mismatches—never blanket-fetch docs for routine edits.

## Commands

Root uses `pnpm` ([package.json](../../package.json)); never introduce `package-lock.json` or `yarn.lock`. On a fresh clone, build `@elumia/api-client` first (`pnpm --filter @elumia/api-client run build`). Run typecheck, lint, and tests before finishing (via `pnpm` or `npx --no-install` to fail without npm downloads):

```bash
pnpm run typecheck:mobile      # or in apps/mobile/: npx --no-install tsc --noEmit
pnpm run lint:mobile           # or in apps/mobile/: npx --no-install expo lint
pnpm --filter mobile run test  # or in apps/mobile/: npx --no-install jest
npx --no-install expo start    # dev server (in apps/mobile/)
```

- **Human approval required:** use `npx expo install <package>` (never `npm`/`yarn`/`pnpm add`) for approved dependencies. Obtain explicit human approval before `npx expo install <package>`, `npx expo install --fix`, `npx expo-doctor`, or `npx eas-cli@latest <command>` (`expo-doctor` and `eas-cli` are not in `package.json`).

## Navigation & Routing

- Use **Expo Router** (`src/app/`): files there are screens, `_layout.tsx` defines navigators; keep components, hooks, and utilities outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.

## Building with EAS

EAS is unconfigured (`eas.json` absent); never create `eas.json` or invoke `eas-cli` without explicit human approval.

## Design System & Visual Identity

Follow [DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md) (First Light), migrating screen by screen (Section 12):
- 10 Space Themes (**5 Dark**, default `umbra`; **5 Light**, default `aphelion`).
- **New code** lives in `src/ui/{tokens,primitives,celestial,shell}`: colors from `useTheme().firstLight`, type roles from `src/ui/tokens/typography.ts` (`Geologica`, `tabular-nums`). No literal colors in components.
- **Unmigrated screens** keep `src/components`, `src/features/theme/tokens.ts` (`useTheme().colors`, `brandAmber` accent), `IBM Plex Sans` + `JetBrains Mono`. Leave old components and tokens unchanged until the last screen using them has moved.
- New screens never use the old system, and old screens never mix the two.
- Routes, `testID` values, and API contracts do not change because of the design system.
- Zero ad-hoc hex colors, color-named themes, or unapproved themes/features outside [PRODUCT_BRIEF.md](../../docs/product/PRODUCT_BRIEF.md) and `DESIGN_SYSTEM.md`.

## Rules

- **CNG:** `ios/` and `android/` are CNG-generated when absent—never create or edit them manually; configure native behavior in `app.json` and config plugins.
- **Native modules:** Expo Go bundles fixed native modules; approved native libraries require a development build (`npx expo run:ios|android`, or `eas build --profile development` once EAS/`eas.json` are approved).
- Prefer recommended Expo modules over third-party libraries.
