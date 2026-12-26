// Who the account belongs to and which avatar they chose: US-0034 AC-1.
import { StyleSheet, Text, View } from 'react-native';

import { type DiceBearStyle, STUDIO_DICEBEAR_STYLES } from '@/features/profile/avatar';
import { FieldGroup } from '@/features/profile/FieldGroup';
import { useTheme } from '@/features/theme/ThemeProvider';
import { Avatar } from '@/ui/primitives/Avatar';
import { Button } from '@/ui/primitives/Button';
import { ChipGroup } from '@/ui/primitives/ChipGroup';
import { SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface AvatarSectionProps {
  avatarUrl: string;
  displayName: string;
  email?: string | null;
  /** A style outside the offered ones leaves every chip unchecked. */
  avatarStyle: DiceBearStyle;
  onSelectStyle: (style: DiceBearStyle) => void;
  onRegenerate: () => void;
  disabled?: boolean;
  /** A blank message means no error. */
  error?: string | null;
}

const PREVIEW_SIZE = 80;

const STYLE_OPTIONS = STUDIO_DICEBEAR_STYLES.map(({ id, label }) => ({ value: id, label }));

export function AvatarSection({
  avatarUrl,
  displayName,
  email,
  avatarStyle,
  onSelectStyle,
  onRegenerate,
  disabled = false,
  error,
}: AvatarSectionProps) {
  const { palette } = useTheme().firstLight;
  const name = displayName.trim();

  return (
    <View style={styles.section}>
      <View style={styles.identity}>
        <Avatar
          testID="profile-avatar-preview"
          uri={avatarUrl}
          name={displayName}
          size={PREVIEW_SIZE}
        />
        <View style={styles.texts}>
          {name ? (
            <Text accessibilityRole="header" style={[TYPE_ROLES.heading, { color: palette.ink }]}>
              {name}
            </Text>
          ) : null}
          {email ? (
            <Text testID="profile-email" style={[TYPE_ROLES.body, { color: palette.inkSecondary }]}>
              {email}
            </Text>
          ) : null}
          <Button
            testID="profile-avatar-regenerate"
            label="Regenerate"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onPress={onRegenerate}
            style={styles.regenerate}
          />
        </View>
      </View>

      <FieldGroup label="Avatar" error={error}>
        <ChipGroup
          testID="profile-avatar-style"
          label="Avatar style"
          options={STYLE_OPTIONS}
          value={avatarStyle}
          onChange={onSelectStyle}
          disabled={disabled}
        />
      </FieldGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: SPACING.md,
  },
  // Wraps at large text sizes, so the name never gets squeezed out.
  identity: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  texts: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
  },
  regenerate: {
    alignSelf: 'flex-start',
  },
});
