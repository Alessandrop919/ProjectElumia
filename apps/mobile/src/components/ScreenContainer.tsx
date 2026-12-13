import { type ReactNode, useId } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES } from '@/features/theme/tokens';

export interface ScreenContainerProps {
  title?: string;
  subtitle?: string;
  header?: ReactNode;
  centered?: boolean;
  children: ReactNode;
  testID?: string;
  contentStyle?: ViewStyle;
}

export function ScreenContainer({
  title,
  subtitle,
  header,
  centered = true,
  children,
  testID,
  contentStyle,
}: ScreenContainerProps) {
  const { colors } = useTheme();
  const rawPatternId = useId();
  const patternId = `elumia-dot-grid-${rawPatternId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.void }]}
      testID={testID}
    >
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        testID={testID ? `${testID}-dot-matrix` : 'screen-dot-matrix'}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern
              id={patternId}
              width={20}
              height={20}
              patternUnits="userSpaceOnUse"
            >
              <Circle cx={10} cy={10} r={0.85} fill={colors.dotMatrix} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </Svg>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            centered && styles.scrollContentCentered,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.contentColumn, contentStyle]}>
            {header}
            {title ? (
              <View style={styles.header}>
                <Text
                  accessibilityRole="header"
                  style={[styles.title, { color: colors.inkPrimary }]}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text style={[styles.subtitle, { color: colors.inkSecondary }]}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    position: 'relative',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  scrollContentCentered: {
    justifyContent: 'center',
  },
  contentColumn: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 16,
  },
  header: {
    gap: 6,
  },
  title: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 24,
    lineHeight: 30,
  },
  subtitle: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
});
