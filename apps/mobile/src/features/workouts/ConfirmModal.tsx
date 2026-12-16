import { Modal, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';

export interface ConfirmModalProps {
  visible: boolean;
  code: string;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Card id; the buttons use `<testIDPrefix>-confirm` and `-cancel`. */
  testIDPrefix: string;
}

/** Two-choice guard shown before an action that drops unsaved workout input. */
export function ConfirmModal({
  visible,
  code,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  testIDPrefix,
}: ConfirmModalProps) {
  const { colors } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.recessed, opacity: 0.86 }]}
        />
        <View style={styles.cardWrapper}>
          <ObservatoryCard code={code} testID={`${testIDPrefix}-modal`}>
            <Text style={[styles.title, { color: colors.inkPrimary }]}>{title}</Text>
            <Text style={[styles.body, { color: colors.inkSecondary }]}>{body}</Text>
            <View style={styles.actions}>
              <Button
                label={cancelLabel}
                variant="ghost"
                size="sm"
                testID={`${testIDPrefix}-cancel`}
                onPress={onCancel}
                style={styles.button}
              />
              <Button
                label={confirmLabel}
                variant="danger"
                size="sm"
                testID={`${testIDPrefix}-confirm`}
                onPress={onConfirm}
                style={styles.button}
              />
            </View>
          </ObservatoryCard>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 17,
    lineHeight: 22,
  },
  body: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  button: {
    flex: 1,
  },
});
