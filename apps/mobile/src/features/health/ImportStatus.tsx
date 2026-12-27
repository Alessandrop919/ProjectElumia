// First Light state of a Samsung Health import: US-0034 AC-5, AC-9. The import itself belongs to
// the screen that renders it.
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/features/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { LoadError } from '@/ui/primitives/LoadError';
import { LINE_WIDTH, RADIUS, SPACING } from '@/ui/tokens';
import { TYPE_ROLES } from '@/ui/tokens/typography';

import { categoryLabels } from './category-labels';
import { CONSENT_ERROR, type ImportState, SUPERSEDED_MESSAGE } from './useSamsungImport';

export interface ImportStatusProps {
  state: ImportState;
  onCancel: () => void;
  /** After an error; where consent is missing, the screen asks for it first. */
  onRetry: () => void;
}

const CANCELLED_MESSAGE = 'Progress is saved. Press Import to resume from the first missing chunk.';

/** The one sentence of a state that has one, with its ID. */
function noteOf(state: ImportState): { testID?: string; text: string } | null {
  switch (state.status) {
    case 'reading':
      return { text: 'Reading the export…' };
    case 'cancelled':
      return { testID: 'integrations-cancelled', text: CANCELLED_MESSAGE };
    case 'superseded':
      return { testID: 'integrations-superseded', text: SUPERSEDED_MESSAGE };
    default:
      return null;
  }
}

export function ImportStatus({ state, onCancel, onRetry }: ImportStatusProps) {
  const { palette, derived } = useTheme().firstLight;
  const primary = [TYPE_ROLES.body, { color: palette.ink }];
  const secondary = [TYPE_ROLES.caption, { color: palette.inkSecondary }];

  const note = noteOf(state);
  const progress =
    state.status === 'uploading' || state.status === 'cancelled' ? state.progress : null;
  const result = state.status === 'done' ? state.result : null;
  const labels = categoryLabels(
    (progress ?? result)?.categories.map((row) => row.category) ?? [],
  );

  return (
    // Out of the flow while idle, so it adds no gap. It stays mounted for the live regions.
    <View style={state.status === 'idle' ? styles.empty : styles.section}>
      {progress ? (
        <View testID="integrations-progress" style={styles.group}>
          <View style={styles.spread}>
            <Text testID="integrations-progress-overall" style={[...primary, styles.fill]}>
              {state.status === 'cancelled' ? 'Import cancelled' : 'Importing'}: {progress.committed}{' '}
              of {progress.total} chunks
            </Text>
            {state.status === 'uploading' ? (
              <Button
                testID="integrations-cancel"
                label="Cancel"
                variant="secondary"
                size="sm"
                accessibilityLabel="Cancel import"
                onPress={onCancel}
              />
            ) : null}
          </View>
          <View
            testID="integrations-progress-bar"
            accessible
            role="progressbar"
            aria-label={`Import progress: ${progress.committed} of ${progress.total} chunks`}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.committed}
            style={[
              styles.track,
              { backgroundColor: derived.fill, borderColor: palette.controlBorder },
            ]}
          >
            <View
              testID="integrations-progress-fill"
              style={[
                styles.bar,
                {
                  backgroundColor: palette.ink,
                  width: `${(progress.committed / Math.max(progress.total, 1)) * 100}%`,
                },
              ]}
            />
          </View>
          {progress.categories.map((row) => (
            <Text
              key={row.category}
              testID={`integrations-progress-${row.category}`}
              accessibilityLabel={`${labels[row.category]}: ${row.committed} of ${row.total} chunks`}
              style={secondary}
            >
              {labels[row.category]}: {row.committed}/{row.total}
            </Text>
          ))}
        </View>
      ) : null}

      {/* Mounted before its text, so that the text is announced. */}
      <View
        collapsable={false}
        role="status"
        aria-live="polite"
        style={!note && styles.empty}
      >
        {note ? (
          <Text testID={note.testID} style={secondary}>
            {note.text}
          </Text>
        ) : null}
      </View>

      <LoadError
        testID="integrations-import-error"
        message={
          state.status === 'error' ? (state.consentRequired ? CONSENT_ERROR : state.message) : null
        }
        onRetry={onRetry}
      />

      {result ? (
        <View testID="integrations-import-result" style={styles.group}>
          <Text accessibilityRole="header" style={[TYPE_ROLES.label, { color: palette.ink }]}>
            Import result
          </Text>
          {result.categories.map((row) => (
            <Text
              key={row.category}
              testID={`integrations-result-${row.category}`}
              style={primary}
            >
              {labels[row.category]} · Added: {row.added} · Updated: {row.updated} · Unchanged:{' '}
              {row.unchanged} · Skipped: {row.skipped}
            </Text>
          ))}
          {result.notSent > 0 ? (
            <Text testID="integrations-result-not-sent" style={secondary}>
              Too large to send: {result.notSent}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const TRACK_HEIGHT = 8;

const styles = StyleSheet.create({
  empty: {
    position: 'absolute',
  },
  section: {
    gap: SPACING.md,
  },
  group: {
    gap: SPACING.sm,
  },
  // Wraps at large text sizes instead of clipping.
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  fill: {
    flexShrink: 1,
  },
  track: {
    height: TRACK_HEIGHT,
    overflow: 'hidden',
    borderRadius: RADIUS.pill,
    borderWidth: LINE_WIDTH,
  },
  bar: {
    height: '100%',
  },
});
