// Stroked icon set on a 24x24 grid: DESIGN_SYSTEM.md Section 7. Paths come from the approved preview, except `close`.
import { type ColorValue, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';

export const ICON_PATHS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  back: 'M14.5 6l-6 6 6 6',
  next: 'M9.5 6l6 6-6 6',
  down: 'M6 9.5l6 6 6-6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20 20',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M13.5 9v6M16 9v6',
  today: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 4c-3.2 4-3.2 12 0 16',
  lift: 'M3 12h18M6.5 7v10M17.5 7v10M9 9v6M15 9v6',
  food: 'M4 11h16c0 4.6-3.2 8-8 8s-8-3.4-8-8M9 8c0-1.5 1.4-1.5 1.4-3M13.6 8c0-1.5 1.4-1.5 1.4-3',
  me: 'M12 4.5a3.6 3.6 0 1 0 0 7.2a3.6 3.6 0 0 0 0-7.2M5 19.5c.8-3.4 3.4-5 7-5s6.2 1.6 7 5',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5',
} as const;

export type IconName = keyof typeof ICON_PATHS;

type IconProps = {
  name: IconName;
  size?: number;
  color?: ColorValue;
  /** Pass only when the icon carries meaning on its own; without it the icon is decorative. */
  label?: string;
};

export function Icon({ name, size = 22, color, label }: IconProps) {
  const { palette } = useTheme().firstLight;

  return (
    // The wrapper carries the accessibility props, which react-native-svg does not map on every platform.
    <View
      accessible={Boolean(label)}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={!label}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d={ICON_PATHS[name]}
          fill="none"
          stroke={color ?? palette.ink}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
