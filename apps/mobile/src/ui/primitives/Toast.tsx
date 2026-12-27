// Toast: DESIGN_SYSTEM.md Section 7.
import { useSegments } from 'expo-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { dockHidden, dockReservedSpace, useDockLayout } from '@/ui/shell/Dock';
import { usePillSpace } from '@/ui/shell/pill-space';
import {
  CONTROL_HEIGHT,
  LAYOUT,
  LINE_WIDTH,
  RADIUS,
  SCREEN_MARGIN,
  SPACING,
} from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface ToastOptions {
  message: string;
  /** Runs at most once, and closes the toast. */
  action?: { label: string; onPress: () => void };
}

const DURATION_MS = 4000;

// Without a provider, as in a screen rendered alone by a test, a toast is dropped.
const ToastContext = createContext<(options: ToastOptions) => void>(() => {});

/** Returns the function that shows a toast. A new toast replaces the one on screen. */
export function useToast() {
  return useContext(ToastContext);
}

// shortcut: drawn below an open `Modal` (Dialog, BottomSheet) while its 4s run, so close that
// first; give those primitives their own host when a flow must toast and stay open.
export function ToastProvider({ children }: { children: ReactNode }) {
  const { palette, derived } = useTheme().firstLight;
  const insets = useSafeAreaInsets();
  const layout = useDockLayout();
  const rawSegments: readonly string[] | undefined = useSegments();
  const segments = Array.isArray(rawSegments) ? rawSegments : [];
  const docked = segments[0] === '(app)' && !dockHidden(segments);
  const reserved = docked ? dockReservedSpace(layout, insets) : null;
  const measuredPill = usePillSpace();
  const pill = docked ? measuredPill : 0;
  // At the bottom the pill stacks on the dock; beside a left bar it already covers the inset.
  const paddingBottom =
    layout === 'bottom' && reserved ? reserved.bottom + pill : Math.max(insets.bottom, pill);
  const paddingLeft = layout === 'left' && reserved ? reserved.left : insets.left;
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const lastId = useRef(0);

  const show = useCallback((options: ToastOptions) => {
    lastId.current += 1;
    setToast({ ...options, id: lastId.current });
    // iOS has no live regions; web and Android announce the region below.
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(options.message, { queue: true });
    }
  }, []);

  const id = toast?.id;
  const focused = id !== undefined && id === focusedId;

  // Losing focus starts the whole duration again.
  useEffect(() => {
    if (id === undefined || focused) {
      return;
    }
    const timer = setTimeout(() => setToast(null), DURATION_MS);
    return () => clearTimeout(timer);
  }, [id, focused]);

  const runAction = () => {
    // The ref outlives this render, so a second press before the toast is gone does nothing.
    if (!toast?.action || lastId.current !== toast.id) {
      return;
    }
    lastId.current += 1;
    setToast(null);
    toast.action.onPress();
  };

  return (
    <ToastContext.Provider value={show}>
      {children}
      <View
        testID="toast-host"
        style={[
          styles.host,
          {
            paddingBottom,
            paddingLeft,
            paddingRight: insets.right,
          },
        ]}
      >
        {/* Always mounted: a live region announces only what is added to it later. */}
        <View testID="toast-region" role="status" aria-live="polite" style={styles.region}>
          {toast ? (
            <View
              key={toast.id}
              testID="toast"
              onFocus={() => setFocusedId(toast.id)}
              onBlur={() => setFocusedId(null)}
              style={[styles.pill, { backgroundColor: palette.raised, borderColor: derived.line }]}
            >
              <Text style={[TYPE_ROLES.body, styles.message, { color: palette.ink }]}>
                {toast.message}
              </Text>
              {toast.action ? (
                <Button
                  testID="toast-action"
                  variant="ghost"
                  size="sm"
                  label={toast.action.label}
                  onPress={runAction}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    // Only the pill takes touches.
    pointerEvents: 'box-none',
  },
  region: {
    alignItems: 'center',
    paddingHorizontal: SCREEN_MARGIN.phone,
    pointerEvents: 'box-none',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    maxWidth: LAYOUT.phoneMaxWidth,
    minHeight: CONTROL_HEIGHT.lg,
    marginBottom: SPACING.lg,
    paddingVertical: SPACING.xs,
    paddingLeft: SPACING.xl,
    paddingRight: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  message: {
    flexShrink: 1,
    // Keeps a plain toast symmetric with its left padding.
    paddingRight: SPACING.md,
  },
});
