This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Monorepo Hierarchy

This file specializes the root [AGENTS.md](../../AGENTS.md) for `apps/mobile/` without overriding repository-wide rules (English-only repository standard, dependency governance, human approval gates, security, documentation boundaries, and Git constraints). If any conflict arises between instructions or documents, stop and ask the user for resolution before editing files.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

The monorepo uses `pnpm` at the workspace root ([package.json](../../package.json)); never introduce `package-lock.json` or `yarn.lock`. Inside `apps/mobile/`, use `npx expo install <package>` (only after explicit human approval for new or updated dependencies) so Expo resolves SDK-compatible versions.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm add — resolves SDK-compatible versions (requires human approval)
npx expo start              # start the dev server
npx expo lint               # run ESLint flat config check (eslint.config.js)
npx tsc --noEmit            # run TypeScript static typecheck
npx jest                    # run Jest (jest-expo + RNTL) unit/component tests (or `pnpm --filter mobile run test` from repo root)
npx expo-doctor             # diagnose dependency and config issues (requires human approval before any package download/install)
npx expo install --fix      # fix incompatible package versions (requires human approval)
```

Run typecheck (`npx tsc --noEmit` / `pnpm run typecheck:mobile`), lint (`npx expo lint` / `pnpm run lint:mobile`), and unit/component tests (`npx jest` / `pnpm --filter mobile run test`) before declaring any task done. On a fresh clone, build `@elumia/api-client` first (`pnpm --filter @elumia/api-client run build`) so `packages/api-client/dist/` exists. Neither `expo-doctor` nor `eas-cli` is currently installed in `package.json`: obtain explicit human approval per root [AGENTS.md](../../AGENTS.md) before running `npx expo-doctor` or `npx eas-cli@latest <command>` if doing so would download or install packages.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

EAS is **not yet configured** in this repository (`eas.json`, `expo.extra.eas`, and `expo.updates` are not present — do not assume `eas.json` exists or create it without explicit human approval). Once EAS is approved and configured, use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. When approved, run EAS CLI as `npx eas-cli@latest <command>` (requesting human approval before any CLI package download/install); substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Design System & Visual Identity

- All UI components, screens, typography, brand marks, and themes in `apps/mobile/` must follow the approved [Frontend Design System & Space Theme Specification](../../docs/designs/DESIGN_SYSTEM.md).
- Use the 10 approved space-themed palettes (**5 Dark**, default `umbra`; **5 Light**, default `aphelion`), the signature `brandAmber` accent (logo, primary CTAs, active dock indicator; `PR★` is approved by `US-0004`; multi-session peaks are *Future / Deferred until approved in `PRODUCT_BRIEF.md`*), `IBM Plex Sans` + `JetBrains Mono` (`tabular-nums`), and the approved component patterns (Wireframe A + Terminal C buttons, Bracketed A tags, Hybrid B+A technical cards, Prompt B + Grid A inputs, Precision Dock A navigation, intra-session Hybrid B+A constellation maps (`US-0004`); multi-session constellation maps, Hairline A orbital rings, and Telemetry Charts A/B/C are *Future / Deferred until approved in `PRODUCT_BRIEF.md`*).
- Do not introduce ad-hoc color hex values, color-named themes, or unapproved visual styles outside `docs/designs/DESIGN_SYSTEM.md` without explicit human approval.

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding an approved library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development` (only once EAS and `eas.json` have been approved and configured).
- Prefer recommended Expo modules over third-party libraries, check your available skills, and always obtain explicit human approval per root [AGENTS.md](../../AGENTS.md) before adding or updating dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
