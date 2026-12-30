// Shared static Hairline SVG renderer for isometric figures: DESIGN_SYSTEM.md Section 7.1.
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/features/theme/ThemeProvider';
import { type FigureShape, strokeWidthFor } from '@/ui/figures/projection';

export interface HairlineFigureProps {
  shapes: readonly FigureShape[];
  size?: number;
  frameWidth?: number;
  frameHeight?: number;
  /** Pass only when the figure carries meaning on its own; without it the figure is decorative. */
  label?: string;
  testID?: string;
}

export function HairlineFigure({
  shapes,
  size = 48,
  frameWidth = 120,
  frameHeight = frameWidth,
  label,
  testID,
}: HairlineFigureProps) {
  const { palette, derived } = useTheme().firstLight;
  const strokeWidth = strokeWidthFor(frameWidth, size);
  const height = frameHeight === frameWidth ? size : (size * frameHeight) / frameWidth;
  const hasLabel = Boolean(label);

  return (
    // The wrapper carries the accessibility props, which react-native-svg does not map on every platform.
    <View
      testID={testID}
      accessible={hasLabel}
      role={hasLabel ? 'img' : undefined}
      aria-label={hasLabel ? label : undefined}
      aria-hidden={!hasLabel}
    >
      <Svg width={size} height={height} viewBox={`0 0 ${frameWidth} ${frameHeight}`}>
        {shapes.map(({ d, kind }, index) => (
          <Path
            key={index}
            d={d}
            // Faces are filled with the sky, so they hide the lines behind them.
            fill={kind === 'edge' ? palette.sky : 'none'}
            stroke={kind === 'crease' ? derived.lineStrong : palette.inkSecondary}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    </View>
  );
}
