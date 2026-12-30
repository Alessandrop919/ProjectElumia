// First Light Profile: US-0034 AC-1, AC-2, AC-8, AC-9.
import type { MeResponse } from '@elumia/api-client';
import { type Href, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/AuthProvider';
import { AvatarSection } from '@/features/profile/AvatarSection';
import { FieldGroup } from '@/features/profile/FieldGroup';
import { PreferencesSection } from '@/features/profile/PreferencesSection';
import { ThemeTiles } from '@/features/profile/ThemeTiles';
import { useProfileForm } from '@/features/profile/useProfileForm';
import { useTheme } from '@/features/theme/ThemeProvider';
import { DARK_THEMES, LIGHT_THEMES, THEME_MODES, type ThemeMode } from '@/features/theme/tokens';
import { Button } from '@/ui/primitives/Button';
import { Icon, type IconName } from '@/ui/primitives/Icon';
import { LoadError } from '@/ui/primitives/LoadError';
import {
  DISABLED_OPACITY,
  focusRing,
  NO_OUTLINE,
  useFocusVisible,
} from '@/ui/primitives/states';
import { SegmentedControl, type SegmentOptions } from '@/ui/primitives/SegmentedControl';
import { Screen } from '@/ui/shell/Screen';
import { LINE_WIDTH, MIN_TOUCH_TARGET, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

const MODE_OPTIONS = THEME_MODES.map(({ id, label }) => ({
  value: id,
  label,
})) as unknown as SegmentOptions<ThemeMode>;

const SAVED_MESSAGE = 'Profile updated.';

function ProfileLink({
  icon,
  label,
  href,
  testID,
  disabled,
  showTopBorder = false,
}: {
  icon: IconName;
  label: string;
  href: Href;
  testID: string;
  disabled: boolean;
  showTopBorder?: boolean;
}) {
  const router = useRouter();
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();

  return (
    <Pressable
      {...focusProps}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.link,
        { borderColor: derived.line },
        showTopBorder && styles.linkTopBorder,
        pressed && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
        disabled && styles.disabled,
      ]}
    >
      <Icon name={icon} color={palette.inkSecondary} />
      <Text style={[TYPE_ROLES.body, styles.fill, { color: palette.ink }]}>{label}</Text>
      <Icon name="next" size={18} color={palette.inkSecondary} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { me, session, setMeProfile, signOutLocal } = useAuth();
  const { commitAppearance, resolvedScheme, firstLight } = useTheme();
  const { palette } = firstLight;
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // iOS has no live regions; web and Android announce the region around the message.
  useEffect(() => {
    if (saveSuccess && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(saveSuccess, { queue: true });
    }
  }, [saveSuccess]);

  const handleSaved = (nextMe: MeResponse) => {
    setMeProfile(nextMe);
    if (nextMe.profile) {
      commitAppearance({
        themeMode: nextMe.profile.theme_mode,
        darkTheme: nextMe.profile.dark_theme,
        lightTheme: nextMe.profile.light_theme,
      });
    }
    setSaveSuccess(SAVED_MESSAGE);
  };

  const form = useProfileForm({
    savedProfile: me?.profile ?? null,
    onSaved: handleSaved,
    onClearSuccess: () => setSaveSuccess(null),
  });
  const { fieldErrors, saving, save } = form;

  const handleSignOut = () => {
    form.stopRestoring();
    void signOutLocal();
  };

  return (
    <Screen
      testID="profile-screen"
      side={
        <>
          <PreferencesSection {...form} disabled={saving} />
          <View>
            <ProfileLink
              icon="bodyData"
              label="Body Data"
              href={'/(app)/profile/body' as Href}
              testID="profile-body-data-button"
              disabled={saving}
              showTopBorder
            />
            <ProfileLink
              icon="integrations"
              label="Integrations"
              href={'/(app)/profile/integrations' as Href}
              testID="profile-integrations-button"
              disabled={saving}
            />
          </View>

          <LoadError
            message={form.bannerError}
            onRetry={() => void save()}
            testID="profile-error-banner"
          />
          {/* Mounted before its text, so that the message is announced. */}
          <View
            collapsable={false}
            role="status"
            aria-live="polite"
            style={!saveSuccess && styles.outOfFlow}
          >
            {saveSuccess ? (
              <Text testID="profile-save-success" style={[TYPE_ROLES.body, { color: palette.ink }]}>
                {saveSuccess}
              </Text>
            ) : null}
          </View>

          <Button
            testID="profile-save-button"
            label="Save changes"
            size="lg"
            loading={saving}
            onPress={() => void save()}
          />
          <Button
            testID="profile-signout-button"
            label="Sign out"
            variant="secondary"
            disabled={saving}
            onPress={handleSignOut}
          />
        </>
      }
    >
      <Text accessibilityRole="header" style={[TYPE_ROLES.title, { color: palette.ink }]}>
        Profile
      </Text>

      <AvatarSection
        avatarUrl={form.avatarUrl}
        displayName={form.displayName}
        email={session?.user?.email}
        avatarStyle={form.avatarStyle}
        onSelectStyle={form.selectAvatarStyle}
        onRegenerate={form.regenerateAvatar}
        disabled={saving}
        error={fieldErrors.avatar_url}
      />

      <View style={styles.appearance}>
        <View style={styles.heading}>
          <Icon name="sun" color={palette.inkSecondary} />
          <Text
            accessibilityRole="header"
            style={[TYPE_ROLES.heading, styles.shrink, { color: palette.ink }]}
          >
            Appearance
          </Text>
        </View>
        <FieldGroup label="Appearance" error={fieldErrors.theme_mode}>
          <SegmentedControl
            testID="profile-theme-mode"
            label="Theme mode"
            options={MODE_OPTIONS}
            value={form.themeMode}
            onChange={form.selectThemeMode}
            disabled={saving}
          />
        </FieldGroup>
        {resolvedScheme === 'dark' ? (
          <ThemeTiles
            testID="profile-dark-theme"
            label="Dark theme"
            themes={DARK_THEMES}
            value={form.darkTheme}
            onChange={form.selectDarkTheme}
            disabled={saving}
            error={fieldErrors.dark_theme}
          />
        ) : (
          <ThemeTiles
            testID="profile-light-theme"
            label="Light theme"
            themes={LIGHT_THEMES}
            value={form.lightTheme}
            onChange={form.selectLightTheme}
            disabled={saving}
            error={fieldErrors.light_theme}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  appearance: {
    gap: SPACING.md,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  shrink: {
    flexShrink: 1,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: SPACING.sm,
    borderBottomWidth: LINE_WIDTH,
    ...NO_OUTLINE,
  },
  linkTopBorder: {
    borderTopWidth: LINE_WIDTH,
  },
  fill: {
    flex: 1,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
  outOfFlow: {
    position: 'absolute',
  },
});
