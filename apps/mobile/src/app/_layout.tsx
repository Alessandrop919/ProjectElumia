import * as Linking from 'expo-linking';
import { Slot, usePathname, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/ErrorBanner';
import { ScreenContainer } from '@/components/ScreenContainer';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { parseAuthDeepLink } from '@/features/auth/deep-links';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';

function AppearanceProfileSync() {
  const { status, me } = useAuth();
  const { commitAppearance, resetAppearance } = useTheme();
  const profileThemeMode = me?.profile?.theme_mode;
  const profileAccentColor = me?.profile?.accent_color;
  const profileUpdatedAt = me?.profile?.updated_at;

  useEffect(() => {
    if (status === 'Bootstrapping' || status === 'NetworkError') {
      return;
    }

    if (status === 'Unauthenticated') {
      resetAppearance();
      return;
    }

    if (profileThemeMode && profileAccentColor) {
      commitAppearance({
        themeMode: profileThemeMode,
        accentColor: profileAccentColor,
      });
    }
  }, [
    commitAppearance,
    profileAccentColor,
    profileThemeMode,
    profileUpdatedAt,
    resetAppearance,
    status,
  ]);

  return null;
}

function RootNavigationGuard() {
  const { status, bootstrapError, enterPasswordRecovery, retryBootstrap, signOutLocal } =
    useAuth();
  const { colors } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const incomingUrl = Linking.useURL();
  const lastHandledUrlRef = useRef<string | null>(null);

  const firstSegment = segments[0];
  const secondSegment = segments[1];
  const isCallbackRoute =
    pathname === '/callback' || (firstSegment === '(auth)' && secondSegment === 'callback');
  const isResetPasswordRoute =
    pathname === '/reset-password' ||
    (firstSegment === '(auth)' && secondSegment === 'reset-password');
  const isExemptAuthRoute = isCallbackRoute || isResetPasswordRoute;
  const inAuthGroup = firstSegment === '(auth)';
  const inOnboardingGroup = firstSegment === '(onboarding)';
  const inAppGroup = firstSegment === '(app)';

  // Expo Router already routes native auth deep links (`elumia://callback`,
  // `elumia://reset-password`) to the matching `(auth)` screen with `code` as a
  // route param. Navigating again here would remount the screen and exchange the
  // same single-use PKCE code twice, so this effect only performs the side
  // effect of entering PasswordRecovery for reset-password links (CUJ 5).
  useEffect(() => {
    if (Platform.OS === 'web' || !incomingUrl || incomingUrl === lastHandledUrlRef.current) {
      return;
    }

    const parsed = parseAuthDeepLink(incomingUrl);
    if (!parsed.route) {
      return;
    }

    lastHandledUrlRef.current = incomingUrl;

    if (parsed.route === 'reset-password') {
      enterPasswordRecovery();
    }
  }, [enterPasswordRecovery, incomingUrl]);

  useEffect(() => {
    if (status === 'Bootstrapping' || status === 'NetworkError') {
      return;
    }

    if (status === 'PasswordRecovery') {
      if (!isResetPasswordRoute) {
        router.replace('/(auth)/reset-password');
      }
      return;
    }

    if (status === 'Unauthenticated') {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    // The reset-password screen enters PasswordRecovery on mount; never bounce
    // an authenticated user away from it before that state transition lands.
    if (isResetPasswordRoute) {
      return;
    }

    if (status === 'NeedsProfile') {
      if (!inOnboardingGroup) {
        router.replace('/(onboarding)/profile-setup');
      }
      return;
    }

    if (status === 'Completed') {
      if (!inAppGroup) {
        router.replace('/(app)/home');
      }
    }
  }, [
    inAppGroup,
    inAuthGroup,
    inOnboardingGroup,
    isResetPasswordRoute,
    router,
    status,
  ]);

  if (status === 'Bootstrapping' && !isExemptAuthRoute) {
    return (
      <View
        style={[styles.centered, { backgroundColor: colors.background }]}
        testID="bootstrap-loading"
      >
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading ProjectElumia...
        </Text>
      </View>
    );
  }

  if (status === 'NetworkError') {
    return (
      <ScreenContainer
        title="Unable to connect"
        subtitle="Your session is still saved on this device. Retry when your connection is restored."
        testID="bootstrap-network-error-screen"
      >
        <ErrorBanner
          message={
            bootstrapError ??
            'Unable to reach the server. Check your connection and try again.'
          }
          testID="bootstrap-error-banner"
        />
        <View style={styles.buttonGroup}>
          <Pressable
            accessibilityRole="button"
            testID="bootstrap-retry-button"
            style={[styles.primaryButton, { backgroundColor: colors.primary }]}
            onPress={() => void retryBootstrap()}
          >
            <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="bootstrap-signout-button"
            style={[
              styles.secondaryButton,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
              },
            ]}
            onPress={() => void signOutLocal()}
          >
            <Text style={[styles.secondaryButtonText, { color: colors.textPrimary }]}>
              Sign out
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  return <Slot />;
}

function ThemedRootContent() {
  const { resolvedScheme } = useTheme();

  return (
    <>
      <StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} />
      <AppearanceProfileSync />
      <RootNavigationGuard />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ThemedRootContent />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    fontSize: 15,
  },
  buttonGroup: {
    gap: 10,
  },
  primaryButton: {
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
