import { createClient, createConfig, importSamsungHealthExercises } from '@elumia/api-client';

describe('importSamsungHealthExercises request serialization', () => {
  it('sends the raw unquoted CSV text with Content-Type text/csv', async () => {
    const csv = 'exercise_type,start_time\r\n1002,2026-01-01 10:00:00.000\r\n"a ""q""",b\n';
    const fetchMock = jest.fn(async (_request: Request) =>
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const client = createClient(
      createConfig({
        baseUrl: 'http://api.test',
        fetch: fetchMock as unknown as typeof fetch,
      }),
    );

    await importSamsungHealthExercises({ client, body: csv });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][0];
    expect(request.method).toBe('POST');
    expect(request.url).toBe('http://api.test/v1/health/samsung-health/exercise-imports');
    expect(request.headers.get('Content-Type')).toBe('text/csv');
    // Exact body: no JSON quoting, no escaped newlines.
    expect(await request.text()).toBe(csv);
  });
});
