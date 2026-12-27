import { parseApiError } from '@/lib/api-error';

describe('parseApiError', () => {
  it('reads the message and the field errors of an API error', () => {
    const parsed = parseApiError(
      {
        error: {
          code: 'validation_error',
          message: 'Invalid request',
          details: [{ loc: ['body', 'dark_theme'], msg: 'Must be a valid dark space theme' }],
        },
      },
      'Fallback error',
    );

    expect(parsed).toEqual({
      message: 'Invalid request',
      fieldErrors: { dark_theme: 'Must be a valid dark space theme' },
    });
  });
});
