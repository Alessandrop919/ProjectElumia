# mobile

## Overview

Pacchetto workspace del client mobile (iOS, Android) e web di `ProjectElumia` (`apps/mobile/`), basato su Expo SDK 58, React Native 0.88, React 19.3 e TypeScript 6. Le directory `src/` e `scripts/` contengono attualmente lo scaffold dimostrativo temporaneo generato da `create-expo-app`, escluso dai contratti permanenti dei componenti fino al reset dello starter e alla definizione approvata del prodotto. Le istruzioni operative specifiche dell'area sono definite in [AGENTS.md](./AGENTS.md), in gerarchia con [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Identità pacchetto ed entrypoint:** `[package.json:name="mobile"]`, `[package.json:version="1.0.0"]`, `[package.json:private=true]`, entrypoint `[package.json:main="expo-router/entry"]`.
- **Runtime e dipendenze principali:** `[package.json:dependencies.expo="~58.1.0"]`, `[package.json:dependencies.expo-router="~58.0.33"]`, `[package.json:dependencies.expo-splash-screen="~58.0.15"]`, `[package.json:dependencies.react="19.3.0"]`, `[package.json:dependencies.react-dom="19.3.0"]`, `[package.json:dependencies.react-native="0.88.1"]`, `[package.json:dependencies.react-native-web="~0.21.4"]` (oltre ai moduli UI, navigazione e sistema predefiniti dello starter Expo SDK 58); dipendenze di sviluppo `[package.json:devDependencies.@types/react="~19.3.0"]` e `[package.json:devDependencies.typescript="~6.0.3"]`.
- **Script del pacchetto (`[package.json:scripts]`):** `start` (`"expo start"`), `android` (`"expo start --android"`), `ios` (`"expo start --ios"`), `web` (`"expo start --web"`), `lint` (`"expo lint"`), oltre allo script temporaneo dello starter `reset-project` (`"node ./scripts/reset-project.js"`).
- **Configurazione Expo (`app.json`):** `[app.json:expo.name="mobile"]`, `[app.json:expo.slug="mobile"]`, `[app.json:expo.scheme="mobile"]`, `[app.json:expo.orientation="portrait"]`, `[app.json:expo.userInterfaceStyle="automatic"]`, `[app.json:expo.android.predictiveBackGestureEnabled=false]`, output web `[app.json:expo.web.output="server"]`, plugin `[app.json:expo.plugins]` (`"expo-router"`, `"expo-splash-screen"`), flag sperimentali `[app.json:expo.experiments.typedRoutes=true]` e `[app.json:expo.experiments.reactCompiler=true]`.
- **Configurazione e alias TypeScript:** `[tsconfig.json:extends="expo/tsconfig.base"]`, `[tsconfig.json:compilerOptions.paths]` (`"@/*": ["./src/*"]`, `"@/assets/*": ["./assets/*"]`) e perimetro di inclusione del typecheck `[tsconfig.json:include]` (`["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"]`).
- **Regole operative locali:** [AGENTS.md](./AGENTS.md) (specializzazione locale di [../../AGENTS.md](../../AGENTS.md)).

## Invariants

- **Tipizzazione rigorosa:** modalità strict TypeScript attiva (`[tsconfig.json:compilerOptions.strict=true]`).
- **Continuous Native Generation (CNG):** le cartelle native sono generate ed escluse dal versionamento (`[.gitignore:/ios]`, `[.gitignore:/android]`); è vietato creare o modificare manualmente `ios/` o `android/`, configurando il comportamento nativo esclusivamente tramite `app.json` e config plugin (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Confine Expo Router:** tutte le route risiedono in `src/app/` (file schermata e navigator `_layout.tsx`), mentre componenti, hook e utility devono restare fuori da `src/app/` (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Allineamento versione SDK Expo:** prima di utilizzare API Expo, EAS o React Native occorre verificare la versione major in `[package.json:dependencies.expo="~58.1.0"]` e consultare la documentazione ufficiale corrispondente (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Governance delle dipendenze:** il monorepo è vincolato a `pnpm` alla root (`[../../package.json:packageManager="pnpm@12.23.0"]`, `[../../pnpm-workspace.yaml:packages]`); è vietato introdurre `package-lock.json` o `yarn.lock`, ed è obbligatorio installare pacchetti compatibili con l'SDK Expo tramite `npx expo install <package>` (mai `npm install`, `yarn add` o `pnpm add` diretti) solo previa approvazione umana esplicita (`[AGENTS.md]`, `[../../AGENTS.md]`).

## Side Effects

- `None` (è presente il solo scaffold iniziale temporaneo, senza integrazioni di rete applicative, storage persistente o mutazioni esterne; l'esecuzione manuale di `[package.json:scripts.start="expo start"]` avvia localmente il dev server Metro/Expo).

## Verification

- Eseguire il typecheck statico dalla directory `apps/mobile/`:
  ```bash
  npx tsc --noEmit
  ```
- **Debito tecnico aperto (Linting):** `[package.json:scripts.lint="expo lint"]` è presente nello starter, ma `eslint` non è installato in `[package.json:devDependencies]`. In conformità a `[AGENTS.md]` e `[../../AGENTS.md]`, **non** eseguire `npx expo lint` se il comando avvia un'installazione interattiva o automatica di dipendenze non approvate.
- **Debito tecnico aperto (Test):** nessuna suite di test unitari è ancora configurata in `[package.json:scripts]`.
