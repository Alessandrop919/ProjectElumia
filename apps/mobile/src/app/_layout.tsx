import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { Slot, usePathname, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { parseAuthDeepLink } from '@/features/auth/deep-links';
import { ThemeProvider, useTheme } from '@/features/theme/ThemeProvider';
import { FONT_FAMILIES, TABULAR_NUMS } from '@/features/theme/tokens';
import { ToastProvider } from '@/ui/primitives/Toast';
import { GEOLOGICA } from '@/ui/tokens/typography';

SplashScreen.preventAutoHideAsync().catch(() => {});

const FONT_ASSETS = {
  [FONT_FAMILIES.sansRegular]: require('../../assets/fonts/IBMPlexSans-Regular.ttf'),
  [FONT_FAMILIES.sansMedium]: require('../../assets/fonts/IBMPlexSans-Medium.ttf'),
  [FONT_FAMILIES.sansSemiBold]: require('../../assets/fonts/IBMPlexSans-SemiBold.ttf'),
  [FONT_FAMILIES.monoRegular]: require('../../assets/fonts/JetBrainsMono-Regular.ttf'),
  [FONT_FAMILIES.monoMedium]: require('../../assets/fonts/JetBrainsMono-Medium.ttf'),
  [FONT_FAMILIES.monoSemiBold]: require('../../assets/fonts/JetBrainsMono-SemiBold.ttf'),
  [GEOLOGICA.extraLight]: require('../../assets/fonts/Geologica-ExtraLight.ttf'),
  [GEOLOGICA.light]: require('../../assets/fonts/Geologica-Light.ttf'),
  [GEOLOGICA.regular]: require('../../assets/fonts/Geologica-Regular.ttf'),
  [GEOLOGICA.medium]: require('../../assets/fonts/Geologica-Medium.ttf'),
} as const;

function AppearanceProfileSync() {
  const { status, me } = useAuth();
  const { commitAppearance, resetAppearance } = useTheme();
  const profileThemeMode = me?.profile?.theme_mode;
  const profileDarkTheme = me?.profile?.dark_theme;
  const profileLightTheme = me?.profile?.light_theme;
  const profileUpdatedAt = me?.profile?.updated_at;

  useEffect(() => {
    if (status === 'Bootstrapping' || status === 'NetworkError') {
      return;
    }

    if (status === 'Unauthenticated') {
      resetAppearance();
      return;
    }

    if (profileThemeMode && profileDarkTheme && profileLightTheme) {
      commitAppearance({
        themeMode: profileThemeMode,
        darkTheme: profileDarkTheme,
        lightTheme: profileLightTheme,
      });
    }
  }, [
    commitAppearance,
    profileDarkTheme,
    profileLightTheme,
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
  const segments: string[] = useSegments();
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
        style={[styles.centered, { backgroundColor: colors.void }]}
        testID="bootstrap-loading"
      >
        <ElumiaLogo size={40} testID="bootstrap-logo" />
        <ActivityIndicator size="small" color={colors.brandAmber} />
        <Text style={[styles.loadingText, { color: colors.inkSecondary }]}>
          SYS.00 // INITIALIZING TELEMETRY
        </Text>
      </View>
    );
  }

  if (status === 'NetworkError') {
    return (
      <ScreenContainer
        header={<ElumiaLogo size={32} testID="bootstrap-error-logo" />}
        testID="bootstrap-network-error-screen"
      >
        <ObservatoryCard
          code="SYS.ERR // LINK OFFLINE"
          telemetry="SESSION CACHED"
          testID="bootstrap-network-error-card"
        >
          <View style={styles.errorHeader}>
            <Text accessibilityRole="header" style={[styles.errorTitle, { color: colors.inkPrimary }]}>
              Unable to connect
            </Text>
            <Text style={[styles.errorSubtitle, { color: colors.inkSecondary }]}>
              Your session is still saved on this device. Retry when your connection is restored.
            </Text>
          </View>
          <ErrorBanner
            message={
              bootstrapError ??
              'Unable to reach the server. Check your connection and try again.'
            }
            testID="bootstrap-error-banner"
          />
          <View style={styles.buttonGroup}>
            <Button
              label="Retry"
              variant="primary"
              family="wireframe"
              testID="bootstrap-retry-button"
              onPress={() => void retryBootstrap()}
            />
            <Button
              label="Sign out"
              variant="ghost"
              family="wireframe"
              testID="bootstrap-signout-button"
              onPress={() => void signOutLocal()}
            />
          </View>
        </ObservatoryCard>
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
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    // Its default style is `flex: 1`, so the layout below it does not change.
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <ThemedRootContent />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  loadingText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 12,
    letterSpacing: 0.7,
    ...TABULAR_NUMS,
  },
  errorHeader: {
    gap: 6,
  },
  errorTitle: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 20,
    lineHeight: 26,
  },
  errorSubtitle: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  buttonGroup: {
    gap: 10,
  },
});
