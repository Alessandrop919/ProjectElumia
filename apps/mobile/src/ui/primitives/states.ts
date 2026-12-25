// States shared by all primitives: DESIGN_SYSTEM.md Section 7.
import { useState } from 'react';
import { type FocusEvent, Platform, type ViewStyle } from 'react-native';

/** Put it next to `disabled`/`aria-disabled`, so the state is also announced. */
export const DISABLED_OPACITY = 0.45;

export function focusRing(ink: string): ViewStyle {
  return { outlineStyle: 'solid', outlineColor: ink, outlineWidth: 2, outlineOffset: 3 };
}

/** For a focusable wrapper whose ring is drawn by a child: hides the browser's own ring. */
export const NO_OUTLINE: ViewStyle = { outlineStyle: 'solid', outlineWidth: 0 };

/** True while the control has focus that should be shown: on web, not after a mouse click. */
export function useFocusVisible() {
  const [focusVisible, setFocusVisible] = useState(false);

  return {
    focusVisible,
    focusProps: {
      onFocus: (event: FocusEvent) =>
        setFocusVisible(
          Platform.OS !== 'web' ||
            (event.target as unknown as Element).matches(':focus-visible'),
        ),
      onBlur: () => setFocusVisible(false),
    },
  };
}
