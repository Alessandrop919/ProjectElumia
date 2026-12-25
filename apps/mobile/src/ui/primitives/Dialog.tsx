// Dialog, only for actions that lose data: DESIGN_SYSTEM.md Section 7.
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { LINE_WIDTH, RADIUS, SCREEN_MARGIN, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface DialogProps {
  visible: boolean;
  title: string;
  /** One sentence: what will be lost. */
  message: string;
  /** The safe action. */
  cancelLabel: string;
  /** The action that loses data. */
  confirmLabel: string;
  /** Also called by Android Back and Escape. */
  onCancel: () => void;
  onConfirm: () => void;
  testID?: string;
}

const MAX_WIDTH = 400;

// Focus needs no code here. On web, the React Native Web `Modal` focuses the first control (the
// safe action), keeps Tab inside, returns focus on close, and sends Escape to `onRequestClose`.
// On native, the modal window takes the screen reader focus.
export function Dialog({
  visible,
  title,
  message,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  testID,
}: DialogProps) {
  const { palette, derived } = useTheme().firstLight;
  const reduceMotion = useReducedMotion();

  return (
    <Modal
      testID={testID}
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      aria-label={title}
      onRequestClose={onCancel}
    >
      {/* The backdrop takes no press: only the two actions, Back, and Escape close. */}
      <View
        testID={testID && `${testID}-backdrop`}
        style={[styles.backdrop, { backgroundColor: derived.overlay }]}
      >
        <View
          testID={testID && `${testID}-surface`}
          accessibilityViewIsModal
          style={[styles.surface, { backgroundColor: palette.raised, borderColor: derived.line }]}
        >
          <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
            {title}
          </Text>
          <Text style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>{message}</Text>
          <View style={styles.actions}>
            <Button
              testID={testID && `${testID}-cancel`}
              variant="secondary"
              label={cancelLabel}
              onPress={onCancel}
            />
            <Button
              testID={testID && `${testID}-confirm`}
              variant="danger"
              label={confirmLabel}
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SCREEN_MARGIN.phone,
  },
  surface: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    gap: SPACING.sm,
    padding: SPACING.xxl,
    borderRadius: RADIUS.card,
    borderWidth: LINE_WIDTH,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
    paddingTop: SPACING.md,
  },
});
