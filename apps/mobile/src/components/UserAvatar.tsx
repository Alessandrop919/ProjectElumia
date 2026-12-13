import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { extractDisplayInitials } from '@/features/profile/avatar';
import { useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';

export interface UserAvatarProps {
  avatarUrl: string | null | undefined;
  displayName: string;
  size?: number;
  testID?: string;
}

export function UserAvatar({
  avatarUrl,
  displayName,
  size = 48,
  testID,
}: UserAvatarProps) {
  const { colors, resolvedScheme } = useTheme();
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const normalizedUri = avatarUrl?.trim() ?? '';
  const hasValidUri = normalizedUri.length > 0;
  const isFailed = !hasValidUri || failedUri === normalizedUri;
  const isLoaded = hasValidUri && !isFailed && loadedUri === normalizedUri;
  const initials = extractDisplayInitials(displayName);

  const label = displayName.trim()
    ? `${displayName.trim()} avatar`
    : 'User avatar';

  const initialsColor =
    resolvedScheme === 'dark' ? colors.brandAmber : colors.inkPrimary;

  return (
    <View
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.elevated,
          borderColor: colors.borderStrong,
        },
      ]}
    >
      {!isFailed ? (
        <Image
          testID={testID ? `${testID}-image` : undefined}
          source={{ uri: normalizedUri }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={() => {
            setLoadedUri(normalizedUri);
            setFailedUri(null);
          }}
          onError={() => {
            setFailedUri(normalizedUri);
          }}
          style={[StyleSheet.absoluteFill, { opacity: isLoaded ? 1 : 0 }]}
        />
      ) : null}
      {!isLoaded ? (
        <Text
          testID={testID ? (isFailed ? `${testID}-fallback` : `${testID}-initials`) : undefined}
          style={[
            styles.initials,
            {
              color: initialsColor,
              fontSize: Math.max(12, Math.round(size * 0.36)),
            },
          ]}
        >
          {initials}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
  },
  initials: {
    fontFamily: FONT_FAMILIES.monoSemiBold,
    includeFontPadding: false,
    ...TABULAR_NUMS,
  },
});
