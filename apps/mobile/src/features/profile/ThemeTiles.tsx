// The themes of one scheme as radio tiles with a sky and light swatch: US-0034 AC-1, AC-9.
import { type ComponentRef, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { FieldGroup } from '@/features/profile/FieldGroup';
import { useTheme } from '@/features/theme/ThemeProvider';
import type { SpaceThemeId, SpaceThemeMeta } from '@/features/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { DISABLED_OPACITY, focusRing, NO_OUTLINE, useFocusVisible } from '@/ui/primitives/states';
import { LINE_WIDTH, MIN_TOUCH_TARGET, PALETTES, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

export interface ThemeTilesProps<T extends SpaceThemeId = SpaceThemeId> {
  /** Accessible name of the radio group. */
  label: string;
  themes: readonly SpaceThemeMeta<T>[];
  value: T;
  /** Not called when the selected theme is chosen again. */
  onChange: (value: T) => void;
  disabled?: boolean;
  /** A blank message means no error. */
  error?: string | null;
  /** Prefixes each tile as `<testID>-<id>`; the group is `<testID>-group`. */
  testID: string;
}

const SWATCH_SIZE = 28;
/** At the default text size; it grows with the text, up to one tile per row. */
const TILE_BASIS = 140;
const CHECK_SIZE = 18;

const ARROW_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

interface KeyEvent {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
}

export function ThemeTiles<T extends SpaceThemeId = SpaceThemeId>({
  label,
  themes,
  value,
  onChange,
  disabled = false,
  error,
  testID,
}: ThemeTilesProps<T>) {
  const tiles = useRef<(ComponentRef<typeof View> | null)[]>([]);
  // One tab stop: the selected tile, or the first when none is.
  const tabStop = Math.max(
    themes.findIndex((theme) => theme.id === value),
    0,
  );

  const select = (next: T) => {
    if (next !== value) {
      onChange(next);
    }
  };

  // react-native-web gives a radio neither arrow keys nor Space; Enter already presses it.
  const onKeyDown = (event: KeyEvent, index: number) => {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const step = ARROW_STEPS[event.key];
    if (step === undefined && event.key !== ' ') {
      return;
    }
    event.preventDefault();
    const next = (index + (step ?? 0) + themes.length) % themes.length;
    tiles.current[next]?.focus();
    select(themes[next].id);
  };

  return (
    <FieldGroup testID={`${testID}-group`} label={label} error={error}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        aria-disabled={disabled}
        style={[styles.group, disabled && styles.disabled]}
      >
        {themes.map((theme, index) => (
          <Tile
            key={theme.id}
            ref={(node) => {
              tiles.current[index] = node;
            }}
            testID={`${testID}-${theme.id}`}
            theme={theme}
            selected={theme.id === value}
            disabled={disabled}
            onPress={() => select(theme.id)}
            // Web only: on Android, a negative tabIndex would take it out of keyboard focus.
            webProps={
              Platform.OS === 'web'
                ? {
                    tabIndex: !disabled && index === tabStop ? 0 : -1,
                    onKeyDown: (event: KeyEvent) => onKeyDown(event, index),
                  }
                : undefined
            }
          />
        ))}
      </View>
    </FieldGroup>
  );
}

interface TileProps {
  ref: (node: ComponentRef<typeof View> | null) => void;
  testID: string;
  theme: SpaceThemeMeta;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  /** `tabIndex` and a DOM-shaped `onKeyDown`, which React Native types differently. */
  webProps?: object;
}

function Tile({ ref, testID, theme, selected, disabled, onPress, webProps }: TileProps) {
  const { palette, derived } = useTheme().firstLight;
  const { focusVisible, focusProps } = useFocusVisible();
  const { fontScale } = useWindowDimensions();
  // The tile's own theme, not the active one.
  const { sky, lit1 } = PALETTES[theme.id];

  return (
    <Pressable
      ref={ref}
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={`${theme.name}: ${theme.reference}`}
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      {...focusProps}
      {...webProps}
      style={({ pressed }) => [
        styles.tile,
        { flexBasis: TILE_BASIS * fontScale },
        { borderColor: selected ? palette.ink : derived.lineStrong },
        pressed && !disabled && { backgroundColor: derived.pressed },
        focusVisible && focusRing(palette.ink),
      ]}
    >
      <View
        testID={`${testID}-swatch`}
        aria-hidden
        style={[styles.swatch, { backgroundColor: sky, borderColor: derived.lineStrong }]}
      >
        <View style={[styles.light, { backgroundColor: lit1 }]} />
      </View>
      <Text style={[TYPE_ROLES.caption, styles.name, { color: palette.ink }]}>{theme.name}</Text>
      {/* The slot keeps its width, so choosing a theme moves no tile. */}
      <View style={styles.check}>
        {selected ? (
          <View testID={`${testID}-check`}>
            <Icon name="check" size={CHECK_SIZE} color={palette.ink} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  disabled: {
    opacity: DISABLED_OPACITY,
  },
  tile: {
    flexGrow: 1,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderWidth: LINE_WIDTH,
    borderRadius: RADIUS.control,
    ...NO_OUTLINE,
  },
  swatch: {
    width: SWATCH_SIZE,
    height: SWATCH_SIZE,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  light: {
    width: SWATCH_SIZE / 2,
    height: SWATCH_SIZE / 2,
    borderRadius: RADIUS.pill,
  },
  name: {
    flex: 1,
  },
  check: {
    width: CHECK_SIZE,
  },
});
