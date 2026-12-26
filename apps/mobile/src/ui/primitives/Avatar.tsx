// Circle with a picture or initials: DESIGN_SYSTEM.md Section 7.
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { extractDisplayInitials } from '@/features/profile/avatar';
import { useTheme } from '@/features/theme/ThemeProvider';
import { MIN_TOUCH_TARGET, RADIUS } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface AvatarProps {
  uri: string | null | undefined;
  /** Whose avatar it is: it gives the initials and the accessible name. */
  name: string;
  /** Diameter; the default is the smallest touch target. */
  size?: number;
  testID?: string;
}

export function Avatar({ uri, name, size = MIN_TOUCH_TARGET, testID }: AvatarProps) {
  const { derived } = useTheme().firstLight;
  const source = uri?.trim();
  const owner = name.trim();

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={owner ? `${owner} avatar` : 'User avatar'}
      style={[styles.circle, { width: size, height: size, backgroundColor: derived.fill }]}
    >
      {/* Keyed by the URL, so a new one starts loading afresh, also after a failure. */}
      <Picture
        key={source}
        uri={source}
        initials={extractDisplayInitials(owner)}
        large={size > MIN_TOUCH_TARGET}
        testID={testID}
      />
    </View>
  );
}

interface PictureProps {
  uri?: string;
  initials: string;
  large: boolean;
  testID?: string;
}

function Picture({ uri, initials, large, testID }: PictureProps) {
  const { palette } = useTheme().firstLight;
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
        <Text
          testID={testID && `${testID}-initials`}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[large ? TYPE_ROLES.title : TYPE_ROLES.label, { color: palette.ink }]}
        >
          {initials}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  circle: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: RADIUS.pill,
  },
  hidden: {
    opacity: 0,
  },
});
