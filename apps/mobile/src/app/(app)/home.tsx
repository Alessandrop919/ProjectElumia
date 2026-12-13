import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ElumiaLogo } from '@/components/ElumiaLogo';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FormField } from '@/components/FormField';
import { ObservatoryCard } from '@/components/ObservatoryCard';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SelectField } from '@/components/SelectField';
import { TelemetryTag } from '@/components/TelemetryTag';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/features/auth/AuthProvider';
import type { SelectOption } from '@/features/profile/preferences';
import { useTheme } from '@/features/theme/ThemeProvider';
import {
  FONT_FAMILIES,
  getSpaceThemeMeta,
  TABULAR_NUMS,
  THEME_MODES,
} from '@/features/theme/tokens';

type SpecimenChannel = 'orbit' | 'transit' | 'zenith';

const SPECIMEN_SELECT_OPTIONS: readonly SelectOption[] = [
  { value: 'observatory', label: 'Observatory Core', code: 'OBS-01' },
  { value: 'ephemeris', label: 'Ephemeris Grid', code: 'EPH-02' },
  { value: 'telemetry', label: 'Telemetry Relay', code: 'TEL-03' },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { me, session } = useAuth();
  const { themeMode, darkTheme, lightTheme, activeThemeId, colors } = useTheme();

  const [specimenChannel, setSpecimenChannel] = useState<SpecimenChannel>('orbit');
  const [specimenCallsign, setSpecimenCallsign] = useState('ELUMIA-01');
  const [specimenAltitude, setSpecimenAltitude] = useState('408.5');
  const [specimenModule, setSpecimenModule] = useState('observatory');
  const [specimenLastAction, setSpecimenLastAction] = useState('idle');
  const [showSampleBanner, setShowSampleBanner] = useState(true);

  const profile = me?.profile ?? null;
  const displayName = profile?.display_name?.trim() || 'there';
  const email = session?.user?.email ?? null;

  const themeLabel =
    THEME_MODES.find((option) => option.id === themeMode)?.label ?? 'System';
  const activeThemeMeta = getSpaceThemeMeta(activeThemeId);
  const darkThemeMeta = getSpaceThemeMeta(darkTheme);
  const lightThemeMeta = getSpaceThemeMeta(lightTheme);
  const unitSystemLabel = profile?.unit_system === 'imperial' ? 'Imperial' : 'Metric';

  return (
    <ScreenContainer
      centered={false}
      header={<ElumiaLogo size={28} testID="home-logo" />}
      testID="home-screen"
    >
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
            style={[styles.greetingText, { color: colors.inkPrimary }]}
          >
            Welcome back, {displayName}
          </Text>
          {email ? (
            <Text testID="home-email" style={[styles.emailText, { color: colors.inkSecondary }]}>
              {email}
            </Text>
          ) : null}
        </View>
      </View>

      <ObservatoryCard
        code="SEC.01 // TELEMETRY"
        telemetry={activeThemeMeta.name.toUpperCase()}
        testID="home-preferences-card"
      >
        <View style={styles.summaryList}>
          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Locale</Text>
            <Text
              testID="home-pref-locale"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {profile?.locale ?? 'en'}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Timezone</Text>
            <Text
              testID="home-pref-timezone"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {profile?.timezone ?? 'UTC'}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Units</Text>
            <Text
              testID="home-pref-units"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {unitSystemLabel}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>Theme mode</Text>
            <Text
              testID="home-pref-theme"
              style={[styles.summaryValue, { color: colors.inkPrimary }]}
            >
              {themeLabel}
            </Text>
          </View>

          <View style={[styles.summaryRow, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>
              Dark observatory
            </Text>
            <View style={styles.themeValueRow}>
              <View
                testID="home-pref-dark-theme-dot"
                style={[
                  styles.themeSwatchDot,
                  {
                    backgroundColor: darkThemeMeta.colors.accentPrimary,
                    borderColor: colors.borderStrong,
                  },
                ]}
              />
              <Text
                testID="home-pref-dark-theme"
                style={[styles.summaryValue, { color: colors.inkPrimary }]}
              >
                {darkThemeMeta.name}
              </Text>
            </View>
          </View>

          <View style={[styles.summaryRow, styles.summaryRowLast]}>
            <Text style={[styles.summaryLabel, { color: colors.inkSecondary }]}>
              Light ephemeris
            </Text>
            <View style={styles.themeValueRow}>
              <View
                testID="home-pref-light-theme-dot"
                style={[
                  styles.themeSwatchDot,
                  {
                    backgroundColor: lightThemeMeta.colors.accentPrimary,
                    borderColor: colors.borderStrong,
                  },
                ]}
              />
              <Text
                testID="home-pref-light-theme"
                style={[styles.summaryValue, { color: colors.inkPrimary }]}
              >
                {lightThemeMeta.name}
              </Text>
            </View>
          </View>
        </View>

        <Button
          label="Customize profile & appearance"
          variant="primary"
          family="wireframe"
          testID="home-open-profile-button"
          onPress={() => router.navigate('/(app)/profile')}
        />
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.02 // WORKSPACE"
        telemetry="SYS.NOMINAL"
        testID="home-workspace-ready-card"
      >
        <TelemetryTag
          label="status"
          value="ready"
          tone="amber"
          testID="home-workspace-status-tag"
        />
        <Text style={[styles.workspaceBody, { color: colors.inkSecondary }]}>
          Your authenticated account, isolated preferences, and synced space appearance are active
          and ready for upcoming ProjectElumia modules.
        </Text>
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.03 // UI SPECIMEN · CONTROLS"
        telemetry={specimenLastAction.toUpperCase()}
        testID="home-specimen-controls-card"
      >
        <Text style={[styles.specimenSectionLabel, { color: colors.inkSecondary }]}>
          Group A · Instrument Wireframe Buttons
        </Text>
        <View style={styles.specimenWrapRow}>
          <Button
            label="Primary"
            variant="primary"
            family="wireframe"
            size="sm"
            testID="specimen-btn-wire-primary"
            onPress={() => setSpecimenLastAction('wire.primary')}
          />
          <Button
            label="Secondary"
            variant="secondary"
            family="wireframe"
            size="sm"
            testID="specimen-btn-wire-secondary"
            onPress={() => setSpecimenLastAction('wire.secondary')}
          />
          <Button
            label="Ghost"
            variant="ghost"
            family="wireframe"
            size="sm"
            testID="specimen-btn-wire-ghost"
            onPress={() => setSpecimenLastAction('wire.ghost')}
          />
          <Button
            label="Danger"
            variant="danger"
            family="wireframe"
            size="sm"
            testID="specimen-btn-wire-danger"
            onPress={() => setSpecimenLastAction('wire.danger')}
          />
          <Button
            label="Disabled"
            variant="primary"
            family="wireframe"
            size="sm"
            disabled
            testID="specimen-btn-wire-disabled"
            onPress={() => undefined}
          />
        </View>

        <Text style={[styles.specimenSectionLabel, { color: colors.inkSecondary }]}>
          Group C · Terminal Command Buttons
        </Text>
        <View style={styles.specimenStack}>
          <Button
            label="Execute primary command"
            variant="primary"
            family="terminal"
            size="sm"
            testID="specimen-btn-term-primary"
            onPress={() => setSpecimenLastAction('term.primary')}
          />
          <Button
            label="Inspect secondary channel"
            variant="secondary"
            family="terminal"
            size="sm"
            testID="specimen-btn-term-secondary"
            onPress={() => setSpecimenLastAction('term.secondary')}
          />
          <Button
            label="Neutral ghost action"
            variant="ghost"
            family="terminal"
            size="sm"
            testID="specimen-btn-term-ghost"
            onPress={() => setSpecimenLastAction('term.ghost')}
          />
          <Button
            label="Abort sequence"
            variant="danger"
            family="terminal"
            size="sm"
            testID="specimen-btn-term-danger"
            onPress={() => setSpecimenLastAction('term.danger')}
          />
        </View>

        <Text style={[styles.specimenSectionLabel, { color: colors.inkSecondary }]}>
          Telemetry Tags (Style A · Bracketed Syntax)
        </Text>
        <View style={styles.specimenWrapRow} testID="home-specimen-tags">
          <TelemetryTag label="brand" value="amber" tone="amber" />
          <TelemetryTag label="sync" value="accent" tone="accent" />
          <TelemetryTag label="link" value="secondary" tone="secondary" />
          <TelemetryTag label="log" value="muted" tone="muted" />
          <TelemetryTag label="drift" value="warn" tone="warn" />
          <TelemetryTag label="alert" value="danger" tone="danger" />
        </View>

        <SegmentedControl<SpecimenChannel>
          label="Segmented Control (Style A · Engineering Grid)"
          value={specimenChannel}
          onChange={(next) => {
            setSpecimenChannel(next);
            setSpecimenLastAction(`seg.${next}`);
          }}
          testID="specimen-segmented-control"
          options={[
            { value: 'orbit', label: 'Orbit', testID: 'specimen-seg-orbit' },
            { value: 'transit', label: 'Transit', testID: 'specimen-seg-transit' },
            { value: 'zenith', label: 'Zenith', testID: 'specimen-seg-zenith' },
          ]}
        />
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.04 // UI SPECIMEN · INPUTS & ALERTS"
        telemetry="INTERACTIVE"
        testID="home-specimen-inputs-card"
      >
        <FormField
          label="Terminal Input (Style B · Underline)"
          value={specimenCallsign}
          onChangeText={setSpecimenCallsign}
          placeholder="ELUMIA-01"
          monospace
          helperText="Monospace terminal prompt with brandAmber focus rule."
          testID="specimen-input-terminal"
        />

        <FormField
          label="Boxed Telemetry Input (Style A · Unit Cell)"
          value={specimenAltitude}
          onChangeText={setSpecimenAltitude}
          variant="boxed"
          unit="KM"
          keyboardType="numeric"
          placeholder="408.5"
          helperText="Boxed input frame with dedicated unit suffix cell."
          testID="specimen-input-boxed"
        />

        <FormField
          label="Validation Error State"
          value="INVALID::TOKEN"
          onChangeText={() => undefined}
          editable={false}
          monospace
          error="Example validation error message rendered in dangerText."
          testID="specimen-input-error"
        />

        <SelectField
          label="Select Field (Observatory Picker)"
          value={specimenModule}
          options={SPECIMEN_SELECT_OPTIONS}
          onChange={(next) => {
            setSpecimenModule(next);
            setSpecimenLastAction(`sel.${next}`);
          }}
          helperText="Tap to open inline selectable presets."
          testID="specimen-select-field"
        />

        {showSampleBanner ? (
          <ErrorBanner
            message="Sample ErrorBanner: service timeout preview with retry control."
            onRetry={() => {
              setShowSampleBanner(false);
              setSpecimenLastAction('banner.retried');
            }}
            testID="specimen-error-banner"
          />
        ) : (
          <Button
            label="Show sample ErrorBanner"
            variant="ghost"
            family="terminal"
            size="sm"
            testID="specimen-restore-banner"
            onPress={() => setShowSampleBanner(true)}
          />
        )}
      </ObservatoryCard>

      <ObservatoryCard
        code="SEC.05 // UI SPECIMEN · BRAND & PALETTE"
        telemetry={activeThemeMeta.name.toUpperCase()}
        testID="home-specimen-brand-card"
      >
        <View style={styles.specimenBrandRow}>
          <View style={styles.specimenBrandItem}>
            <Text style={[styles.specimenMetaLabel, { color: colors.inkMuted }]}>WORDMARK</Text>
            <ElumiaLogo size={28} />
          </View>
          <View style={styles.specimenBrandItem}>
            <Text style={[styles.specimenMetaLabel, { color: colors.inkMuted }]}>ICON MARK</Text>
            <ElumiaLogo size={28} showWordmark={false} />
          </View>
          <View style={styles.specimenBrandItem}>
            <Text style={[styles.specimenMetaLabel, { color: colors.inkMuted }]}>FALLBACK</Text>
            <UserAvatar avatarUrl={null} displayName={displayName} size={36} />
          </View>
        </View>

        <View style={[styles.specimenDivider, { backgroundColor: colors.hairline }]} />

        <View style={styles.specimenTypeGroup}>
          <Text style={[styles.specimenTypeHeading, { color: colors.inkPrimary }]}>
            IBM Plex Sans · SemiBold Display
          </Text>
          <Text style={[styles.specimenTypeBody, { color: colors.inkSecondary }]}>
            IBM Plex Sans Regular for clear human-readable labels, captions, and body copy.
          </Text>
          <Text style={[styles.specimenTypeMono, { color: colors.brandAmber }]}>
            JetBrains Mono · 2026-12-13 · 14:30:00 UTC · TABULAR-NUMS
          </Text>
        </View>

        <View style={[styles.specimenDivider, { backgroundColor: colors.hairline }]} />

        <Text style={[styles.specimenSectionLabel, { color: colors.inkSecondary }]}>
          Active Theme Tokens ({activeThemeMeta.name} · {activeThemeMeta.reference})
        </Text>
        <View style={styles.paletteGrid} testID="home-specimen-palette">
          {(
            [
              { name: 'void', hex: colors.void },
              { name: 'surface', hex: colors.surface },
              { name: 'recessed', hex: colors.recessed },
              { name: 'elevated', hex: colors.elevated },
              { name: 'brandAmber', hex: colors.brandAmber },
              { name: 'accentPrimary', hex: colors.accentPrimary },
              { name: 'accentSecondary', hex: colors.accentSecondary },
              { name: 'warn', hex: colors.warn },
              { name: 'danger', hex: colors.danger },
            ] as const
          ).map((token) => (
            <View
              key={token.name}
              style={[
                styles.paletteSwatchCard,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <View
                style={[
                  styles.paletteColorChip,
                  {
                    backgroundColor: token.hex,
                    borderColor: colors.borderStrong,
                  },
                ]}
              />
              <Text style={[styles.paletteTokenName, { color: colors.inkPrimary }]} numberOfLines={1}>
                {token.name}
              </Text>
              <Text style={[styles.paletteTokenHex, { color: colors.inkMuted }]} numberOfLines={1}>
                {token.hex}
              </Text>
            </View>
          ))}
        </View>
      </ObservatoryCard>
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
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
  emailText: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  summaryList: {
    gap: 0,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  summaryRowLast: {
    borderBottomWidth: 0,
  },
  summaryLabel: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  summaryValue: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 13,
    lineHeight: 18,
    ...TABULAR_NUMS,
  },
  themeValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  themeSwatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
  },
  workspaceBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  specimenSectionLabel: {
    fontFamily: FONT_FAMILIES.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  specimenMetaLabel: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    ...TABULAR_NUMS,
  },
  specimenWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  specimenStack: {
    gap: 8,
  },
  specimenBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  specimenBrandItem: {
    gap: 6,
    alignItems: 'flex-start',
  },
  specimenDivider: {
    height: 1,
    width: '100%',
  },
  specimenTypeGroup: {
    gap: 6,
  },
  specimenTypeHeading: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  specimenTypeBody: {
    fontFamily: FONT_FAMILIES.sansRegular,
    fontSize: 13,
    lineHeight: 18,
  },
  specimenTypeMono: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 12,
    lineHeight: 16,
    ...TABULAR_NUMS,
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  paletteSwatchCard: {
    width: '31%',
    minWidth: 104,
    borderWidth: 1,
    borderRadius: 2,
    padding: 8,
    gap: 4,
  },
  paletteColorChip: {
    height: 20,
    borderRadius: 2,
    borderWidth: 1,
  },
  paletteTokenName: {
    fontFamily: FONT_FAMILIES.monoMedium,
    fontSize: 11,
    lineHeight: 14,
    ...TABULAR_NUMS,
  },
  paletteTokenHex: {
    fontFamily: FONT_FAMILIES.monoRegular,
    fontSize: 10,
    lineHeight: 13,
    ...TABULAR_NUMS,
  },
});
