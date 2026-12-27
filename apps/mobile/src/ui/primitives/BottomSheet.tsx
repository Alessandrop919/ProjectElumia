// Bottom sheet: DESIGN_SYSTEM.md Section 7.
import { type ComponentRef, type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Dimensions,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/features/theme/ThemeProvider';
import { moveTo } from '@/ui/motion';
import { NO_OUTLINE } from '@/ui/primitives/states';
import { BREAKPOINTS, LAYOUT, LINE_WIDTH, MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/ui/tokens';

export interface BottomSheetProps {
  visible: boolean;
  /** Accessible name of the sheet. */
  label: string;
  /**
   * Called by a drag, the backdrop, Android Back, and Escape, once per opening: the parent must
   * then set `visible` to false.
   */
  onClose: () => void;
  /**
   * `false` blocks those four ways of closing, as while saving: `onClose` is not called, and a
   * drag returns to rest. The parent can still set `visible` to false.
   */
  dismissible?: boolean;
  children: ReactNode;
  testID?: string;
}

/** A downward drag closes the sheet beyond this distance, or beyond this speed (per second). */
const CLOSE_DISTANCE = 120;
const CLOSE_VELOCITY = 800;

const subscribeToViewport = (onChange: () => void) => {
  const viewport = Platform.OS === 'web' ? window.visualViewport : null;
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  return () => {
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
};

// Browsers lay the on-screen keyboard over the page, which `KeyboardAvoidingView` does not see.
// shortcut: ignored while the page is pinch-zoomed; revisit if a zoomed user loses a field.
const webKeyboardHeight = () => {
  const viewport = Platform.OS === 'web' ? window.visualViewport : null;
  if (!viewport || viewport.scale > 1) {
    return 0;
  }
  return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
};

type WebTextInputState = {
  currentlyFocusedField: () => ReturnType<typeof TextInput.State.currentlyFocusedInput> | null;
};

// Focus needs no code here: see `Dialog.tsx`.
export function BottomSheet({
  visible,
  label,
  onClose,
  dismissible = true,
  children,
  testID,
}: BottomSheetProps) {
  const { palette, derived } = useTheme().firstLight;
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const wide = width >= BREAKPOINTS.wide;
  const keyboardHeight = useSyncExternalStore(subscribeToViewport, webKeyboardHeight, () => 0);

  const translateY = useSharedValue(0);
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));

  const closed = useRef(false);
  useEffect(() => {
    if (visible) {
      closed.current = false;
      translateY.set(Dimensions.get('window').height);
      translateY.set(moveTo(0, 'selection'));
    }
  }, [visible, translateY]);

  const close = () => {
    if (dismissible && !closed.current) {
      closed.current = true;
      onClose();
    }
  };

  // Only the handle takes the drag, so the content scrolls freely.
  const drag = usePanGesture({
    testID: testID && `${testID}-drag`,
    runOnJS: true,
    onUpdate: (event) => {
      translateY.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event) => {
      const down = event.translationY;
      if (
        dismissible &&
        !event.canceled &&
        down > 0 &&
        (down > CLOSE_DISTANCE || event.velocityY > CLOSE_VELOCITY)
      ) {
        close();
      } else {
        translateY.set(moveTo(0, 'selection'));
      }
    },
  });

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const scrollOffset = useRef(0);

  // The keyboard shrinks the scroll area from below: bring the focused field back into it.
  const revealFocusedField = (event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout;
    // react-native-web only has the older name, which returns the focused DOM node.
    const input =
      Platform.OS === 'web'
        ? (TextInput.State as unknown as WebTextInputState).currentlyFocusedField()
        : TextInput.State.currentlyFocusedInput();
    if (!input || !contentRef.current) {
      return;
    }
    input.measureLayout(
      contentRef.current,
      (_x, y, _width, fieldHeight) => {
        const offset = y + fieldHeight + SPACING.lg - height;
        if (offset > scrollOffset.current) {
          scrollRef.current?.scrollTo({ y: offset });
        }
      },
      // The focused field is outside the sheet.
      () => {},
    );
  };

  return (
    <Modal
      testID={testID}
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      aria-label={label}
      onRequestClose={close}
    >
      {/* A modal is a separate window on Android, so gestures need their own root. */}
      <GestureHandlerRootView>
        <View
          testID={testID && `${testID}-root`}
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          style={[styles.root, { backgroundColor: derived.overlay }]}
        >
          <KeyboardAvoidingView
            testID={testID && `${testID}-position`}
            behavior={Platform.OS === 'web' ? undefined : 'padding'}
            style={[
              styles.position,
              wide && styles.centered,
              keyboardHeight > 0 && { paddingBottom: keyboardHeight },
            ]}
          >
            <Animated.View
              testID={testID && `${testID}-surface`}
              style={[
                styles.surface,
                wide && styles.surfaceWide,
                { backgroundColor: palette.sheet, borderColor: derived.line },
                slideStyle,
              ]}
            >
              <GestureDetector gesture={drag}>
                <View testID={testID && `${testID}-handle`} collapsable={false} style={styles.header}>
                  <View style={[styles.handle, { backgroundColor: derived.lineStrong }]} />
                </View>
              </GestureDetector>
              <ScrollView
                testID={testID && `${testID}-scroll`}
                ref={scrollRef}
                style={styles.scroll}
                keyboardShouldPersistTaps="handled"
                scrollEventThrottle={16}
                onScroll={(event) => {
                  scrollOffset.current = event.nativeEvent.contentOffset.y;
                }}
                onLayout={revealFocusedField}
              >
                <View ref={contentRef} collapsable={false}>
                  <SafeAreaView edges={['bottom']}>
                    <View style={styles.content}>{children}</View>
                  </SafeAreaView>
                </View>
              </ScrollView>
            </Animated.View>
          </KeyboardAvoidingView>
          {/* After the sheet, so that focus moves into the sheet and not here. */}
          <Pressable
            testID={testID && `${testID}-backdrop`}
            accessibilityRole="button"
            accessibilityLabel="Close"
            disabled={!dismissible}
            focusable={false}
            onPress={close}
            style={styles.backdrop}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  position: {
    flex: 1,
    zIndex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  centered: {
    justifyContent: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    ...NO_OUTLINE,
  },
  surface: {
    width: '100%',
    maxHeight: '90%',
    borderTopLeftRadius: RADIUS.sheet,
    borderTopRightRadius: RADIUS.sheet,
    borderWidth: LINE_WIDTH,
    overflow: 'hidden',
  },
  surfaceWide: {
    maxWidth: LAYOUT.phoneMaxWidth,
    borderBottomLeftRadius: RADIUS.sheet,
    borderBottomRightRadius: RADIUS.sheet,
  },
  header: {
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 36,
    height: SPACING.xs,
    borderRadius: RADIUS.pill,
  },
  scroll: {
    // Focus lands here when the content overflows: no browser ring around the whole sheet.
    ...NO_OUTLINE,
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    gap: SPACING.lg,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxl,
  },
});
