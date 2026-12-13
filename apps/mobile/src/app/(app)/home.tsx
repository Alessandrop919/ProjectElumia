import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTheme } from '@/features/theme/ThemeProvider';
import { ACCENT_COLOR_PRESETS, THEME_MODES } from '@/features/theme/tokens';

export default function HomeScreen() {
  const router = useRouter();
  const { me, session } = useAuth();
  const { themeMode, accentColor, colors } = useTheme();

  const profile = me?.profile ?? null;
  const displayName = profile?.display_name?.trim() || 'there';
  const email = session?.user?.email ?? null;

  const themeLabel =
    THEME_MODES.find((option) => option.id === themeMode)?.label ?? 'System';
  const accentLabel =
    ACCENT_COLOR_PRESETS.find((preset) => preset.id === accentColor)?.label ?? 'Indigo';
  const unitSystemLabel = profile?.unit_system === 'imperial' ? 'Imperial' : 'Metric';

  return (
    <ScreenContainer testID="home-screen">
      <View style={styles.welcomeHeader}>
        <UserAvatar
          avatarUrl={profile?.avatar_url}
          displayName={profile?.display_name ?? ''}
          size={56}
          testID="home-avatar"
        />
        <View style={styles.welcomeTextGroup}>
          <Text
            accessibilityRole="header"
            testID="home-greeting"
            style={[styles.greetingText, { color: colors.textPrimary }]}
          >
            Welcome back, {displayName}
          </Text>
          {email ? (
            <Text testID="home-email" style={[styles.emailText, { color: colors.textSecondary }]}>
              {email}
            </Text>
          ) : null}
        </View>
      </View>

      <View
        testID="home-preferences-card"
        style={[
          styles.cardSection,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Account & preferences
        </Text>

        <View style={styles.summaryList}>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Locale</Text>
            <Text
              testID="home-pref-locale"
              style={[styles.summaryValue, { color: colors.textPrimary }]}
            >
              {profile?.locale ?? 'en'}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Timezone</Text>
            <Text
              testID="home-pref-timezone"
              style={[styles.summaryValue, { color: colors.textPrimary }]}
            >
              {profile?.timezone ?? 'UTC'}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Units</Text>
            <Text
              testID="home-pref-units"
              style={[styles.summaryValue, { color: colors.textPrimary }]}
            >
              {unitSystemLabel}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Theme</Text>
            <Text
              testID="home-pref-theme"
              style={[styles.summaryValue, { color: colors.textPrimary }]}
            >
              {themeLabel}
            </Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Accent</Text>
            <View style={styles.accentValueRow}>
              <View
                testID="home-pref-accent-dot"
                style={[styles.accentDot, { backgroundColor: colors.primary }]}
              />
              <Text
                testID="home-pref-accent"
                style={[styles.summaryValue, { color: colors.textPrimary }]}
              >
                {accentLabel}
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          testID="home-open-profile-button"
          style={[styles.primaryButton, { backgroundColor: colors.primary }]}
          onPress={() => router.navigate('/(app)/profile')}
        >
          <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
            Customize profile & appearance
          </Text>
        </Pressable>
      </View>

      <View
        testID="home-workspace-ready-card"
        style={[
          styles.cardSection,
          {
            backgroundColor: colors.surfaceMuted,
            borderColor: colors.borderSubtle,
          },
        ]}
      >
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: colors.accentSoftBg },
          ]}
        >
          <Text style={[styles.statusBadgeText, { color: colors.accentSoftText }]}>
            Workspace ready
          </Text>
        </View>
        <Text style={[styles.workspaceBody, { color: colors.textSecondary }]}>
          Your authenticated account, isolated preferences, and synced appearance are active and
          ready for upcoming ProjectElumia modules.
        </Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  welcomeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  welcomeTextGroup: {
    flex: 1,
    gap: 4,
  },
  greetingText: {
    fontSize: 22,
    fontWeight: '700',
  },
  emailText: {
    fontSize: 14,
  },
  cardSection: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  summaryList: {
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryLabel: {
    fontSize: 14,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  accentValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accentDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  primaryButton: {
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  statusBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusBadgeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  workspaceBody: {
    fontSize: 14,
    lineHeight: 20,
  },
});
