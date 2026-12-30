// Photo of a food, or a drawing when there is none or it does not load (US-0040 AC-9).
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { EmptyFigure } from '@/ui/figures/EmptyFigure';
import { MIN_TOUCH_TARGET, RADIUS } from '@/ui/tokens';

export interface FoodThumbProps {
  uri: string | null | undefined;
  /** Side of the square frame. */
  size?: number;
  testID?: string;
}

/** Hidden from screen readers: the food name is always beside it. */
export function FoodThumb({ uri, size = MIN_TOUCH_TARGET, testID }: FoodThumbProps) {
  const { derived } = useTheme().firstLight;
  const source = uri?.trim();

  return (
    <View
      testID={testID}
      aria-hidden
      style={[styles.frame, { width: size, height: size, backgroundColor: derived.fill }]}
    >
      {/* Keyed by the address, so a reused row starts loading afresh, also after a failure. */}
      <Picture key={source} uri={source} size={size} testID={testID} />
    </View>
  );
}

function Picture({ uri, size, testID }: { uri?: string; size: number; testID?: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');

  return (
    <>
      {uri && status !== 'failed' ? (
        <Image
          testID={testID && `${testID}-image`}
          source={{ uri }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('failed')}
          style={[StyleSheet.absoluteFill, status !== 'loaded' && styles.hidden]}
        />
      ) : null}
      {status !== 'loaded' ? (
        <View testID={testID && `${testID}-drawing`}>
          <EmptyFigure kind="foods" size={Math.round(size * 0.78)} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  frame: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: RADIUS.control,
  },
  hidden: {
    opacity: 0,
  },
});
