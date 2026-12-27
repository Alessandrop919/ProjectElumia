// Skeleton: DESIGN_SYSTEM.md Section 7. Static by design (Section 6): no shimmer.
import type { ReactNode } from 'react';
import { type DimensionValue, type StyleProp, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { RADIUS } from '@/ui/tokens';

type SkeletonProps = {
  width?: DimensionValue;
  height: number;
  radius?: keyof typeof RADIUS;
  testID?: string;
};

/** One shape of the coming content, hidden from screen readers. */
export function Skeleton({ width = '100%', height, radius = 'control', testID }: SkeletonProps) {
  const { derived } = useTheme().firstLight;

  return (
    <View
      testID={testID}
      aria-hidden
      style={{ width, height, borderRadius: RADIUS[radius], backgroundColor: derived.skeleton }}
    />
  );
}

type SkeletonGroupProps = {
  /** What is loading, for screen readers. */
  label: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Holds the shapes and is announced as busy. Render the content in its place once loaded. */
export function SkeletonGroup({ label, children, style, testID }: SkeletonGroupProps) {
  return (
    <View
      testID={testID}
      accessible
      role="progressbar"
      aria-label={label}
      aria-busy
      style={style}
    >
      {children}
    </View>
  );
}
