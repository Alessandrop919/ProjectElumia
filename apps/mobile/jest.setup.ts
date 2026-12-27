/// <reference types="jest" />

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

process.env.EXPO_PUBLIC_SUPABASE_URL ??= 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= 'test-publishable-key';
process.env.EXPO_PUBLIC_API_BASE_URL ??= 'http://127.0.0.1:8000';

jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  return {
    __esModule: true,
    ...actual,
    default: {
      ...(actual.default ?? {}),
      expoConfig: {
        ...(actual.default?.expoConfig ?? {}),
        scheme: 'elumia',
      },
      linkingUri: 'elumia://',
    },
  };
});

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn((key: string) => store.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

// In-memory files; a test that needs other behaviour overrides this mock.
jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  class File {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return files.has(this.uri);
    }
    create() {
      files.set(this.uri, '');
    }
    textSync() {
      return files.get(this.uri) ?? '';
    }
    writeSync(content: string) {
      files.set(this.uri, content);
    }
    delete() {
      files.delete(this.uri);
    }
  }
  return { File, Paths: { cache: 'cache', document: 'document' } };
});

jest.mock('expo-router', () => ({
  // Screens under test start focused: run the focus effect like a mount effect. A test that
  // needs blur and refocus overrides this mock.
  useFocusEffect: jest.fn((effect: () => void | (() => void)) =>
    require('react').useEffect(effect, [effect]),
  ),
  useNavigation: jest.fn(() => ({ getState: () => undefined, getParent: () => undefined })),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
  },
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
  })),
  useSegments: jest.fn(() => []),
  usePathname: jest.fn(() => '/'),
  useLocalSearchParams: jest.fn(() => ({})),
  Link: ({ children }: { children?: unknown }) => children ?? null,
  Slot: () => null,
  Stack: Object.assign(() => null, { Screen: () => null }),
  Tabs: Object.assign(({ children }: { children?: unknown }) => children ?? null, {
    Screen: () => null,
  }),
}));

jest.mock('expo-router/js-tabs', () => ({
  Tabs: Object.assign(({ children }: { children?: unknown }) => children ?? null, {
    Screen: () => null,
  }),
}));

jest.mock('expo-image', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Image: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

jest.mock('expo-symbols', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SymbolView: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

jest.mock('expo-status-bar', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    StatusBar: (props: Record<string, unknown>) => React.createElement(View, props),
  };
});

jest.mock('expo-font', () => ({
  useFonts: jest.fn(() => [true, null]),
  isLoaded: jest.fn(() => true),
  loadAsync: jest.fn(async () => {}),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => {}),
  hide: jest.fn(),
  setOptions: jest.fn(),
}));

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      signOut: jest.fn(async () => ({ error: null })),
      resend: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      updateUser: jest.fn(),
      exchangeCodeForSession: jest.fn(),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
  })),
}));

// shortcut: hand-kept list of the react-native exports src/ imports; add new ones here, or the
// first test of a file that renders them pays the cost again.
// React Native's index loads each export on first access. With a cold transform cache (every
// CI run), Babel then compiles those modules inside a file's first test, against its timeout.
// Reading them here moves that cost to suite setup.
const reactNative = require('react-native');
for (const name of [
  'ActivityIndicator',
  'AppState',
  'Appearance',
  'BackHandler',
  'Dimensions',
  'KeyboardAvoidingView',
  'Modal',
  'Platform',
  'Pressable',
  'ScrollView',
  'SectionList',
  'StyleSheet',
  'Text',
  'TextInput',
  'View',
  'useColorScheme',
  'useWindowDimensions',
]) {
  void reactNative[name];
}

// Gesture Handler, Worklets, and Reanimated: the Jest helpers shipped with the installed packages.
require('react-native-gesture-handler/jestSetup');
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
// The Reanimated mock still loads the library, whose native start-up registers a CSS event
// handler that its Jest module does not implement.
// shortcut: internal path, and animations are mocked; switch to the resolver
// `react-native-reanimated/jest/resolver` in jest.config.js when a test needs real frames.
jest.mock('react-native-reanimated/src/css/native/proxy', () => ({
  setCSSEventHandler: jest.fn(),
}));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
