import { fireEvent, render, screen } from '@testing-library/react-native';
import { type ReactNode } from 'react';

import { categoryLabels } from '@/features/health/category-labels';
import { ImportStatus } from '@/features/health/ImportStatus';
import {
  CONSENT_ERROR,
  type ImportState,
  SUPERSEDED_MESSAGE,
} from '@/features/health/useSamsungImport';
import { ThemeProvider } from '@/features/theme/ThemeProvider';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

const EXERCISE = 'com.samsung.shealth.exercise';
const HEART = 'com.samsung.health.heart_rate';
const PROGRESS = {
  committed: 1,
  total: 4,
  categories: [{ category: EXERCISE, committed: 1, total: 4 }],
};

const onCancel = jest.fn();
const onRetry = jest.fn();

const renderState = (state: ImportState) =>
  render(<ImportStatus state={state} onCancel={onCancel} onRetry={onRetry} />, {
    wrapper: ({ children }: { children: ReactNode }) => <ThemeProvider>{children}</ThemeProvider>,
  });

describe('categoryLabels', () => {
  it('reads the last segment of each category', () => {
    expect(categoryLabels([EXERCISE, HEART])).toEqual({
      [EXERCISE]: 'Exercise',
      [HEART]: 'Heart rate',
    });
  });

  it('adds the segment before it only to the names that would be equal', () => {
    const other = 'com.samsung.health.exercise';
    expect(categoryLabels([EXERCISE, other, HEART])).toEqual({
      [EXERCISE]: 'Shealth exercise',
      [other]: 'Health exercise',
      [HEART]: 'Heart rate',
    });
  });
});

describe('ImportStatus', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows nothing while idle', async () => {
    await renderState({ status: 'idle' });

    expect(screen.queryByText(/./)).toBeNull();
  });

  it('says that the export is being read', async () => {
    await renderState({ status: 'reading' });

    expect(screen.getByText('Reading the export…')).toBeOnTheScreen();
  });

  it('shows progress as a bar with a text value, and cancels', async () => {
    await renderState({ status: 'uploading', progress: PROGRESS });

    expect(screen.getByTestId('integrations-progress-overall')).toHaveTextContent(
      'Importing: 1 of 4 chunks',
    );
    const bar = screen.getByTestId('integrations-progress-bar');
    expect(bar).toHaveProp('aria-label', 'Import progress: 1 of 4 chunks');
    expect(bar).toHaveProp('aria-valuenow', 1);
    expect(bar).toHaveProp('aria-valuemax', 4);
    expect(screen.getByTestId('integrations-progress-fill')).toHaveStyle({ width: '25%' });
    expect(screen.getByTestId(`integrations-progress-${EXERCISE}`)).toHaveTextContent(
      'Exercise: 1/4',
    );

    await fireEvent.press(screen.getByTestId('integrations-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('keeps the progress of a cancelled import, without Cancel', async () => {
    await renderState({ status: 'cancelled', progress: PROGRESS });

    expect(screen.getByTestId('integrations-progress-overall')).toHaveTextContent(
      'Import cancelled: 1 of 4 chunks',
    );
    expect(screen.getByTestId('integrations-cancelled')).toBeOnTheScreen();
    expect(screen.queryByTestId('integrations-cancel')).toBeNull();
  });

  it('says that the import was superseded', async () => {
    await renderState({ status: 'superseded' });

    expect(screen.getByTestId('integrations-superseded')).toHaveTextContent(SUPERSEDED_MESSAGE);
  });

  it('offers retry on an error, and names a missing consent', async () => {
    await renderState({ status: 'error', message: 'Consent first.', consentRequired: true });

    expect(screen.getByTestId('integrations-import-error')).toHaveTextContent(CONSENT_ERROR, {
      exact: false,
    });
    await fireEvent.press(screen.getByTestId('integrations-import-error-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the result counts with readable names', async () => {
    await renderState({
      status: 'done',
      result: {
        categories: [{ category: HEART, added: 2, updated: 1, unchanged: 3, skipped: 4 }],
        notSent: 5,
      },
    });

    expect(screen.getByTestId(`integrations-result-${HEART}`)).toHaveTextContent(
      'Heart rate · Added: 2 · Updated: 1 · Unchanged: 3 · Skipped: 4',
    );
    expect(screen.getByTestId('integrations-result-not-sent')).toHaveTextContent(
      'Too large to send: 5',
    );
  });
});
