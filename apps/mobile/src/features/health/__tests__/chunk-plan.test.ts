import { strToU8, zipSync } from 'fflate';

import {
  buildChunkPlan,
  MAX_CHUNK_FILES,
  CHUNK_MARGIN,
  MAX_CHUNK_BODY_BYTES,
  MAX_CHUNK_CSV_ROWS,
  materializeChunk,
  splitCsvRecords,
} from '../chunk-plan';

const EX = 'com.samsung.shealth.exercise';
const HR = 'com.samsung.shealth.tracker.heart_rate';
const SLEEP = 'com.samsung.health.sleep_stage';

function zip(files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

function csv(category: string, rows: string[]): string {
  return [`${category},7014003,${rows.length}`, 'a,b,c', ...rows].join('\n') + '\n';
}

function bodyBytes(body: unknown): number {
  return strToU8(JSON.stringify(body)).length;
}

describe('splitCsvRecords', () => {
  it('splits at newlines outside quotes only', () => {
    const text = 'h1,h2\n"a\nb",1\n"x ""q"" \n y",2\nplain,3\n';
    expect(splitCsvRecords(text)).toEqual([
      'h1,h2',
      '"a\nb",1',
      '"x ""q"" \n y",2',
      'plain,3',
    ]);
  });

  it('treats a quote as special only at the start of a field', () => {
    expect(splitCsvRecords('a,5"x\nb,2\n')).toEqual(['a,5"x', 'b,2']);
    expect(splitCsvRecords('a,"q""\n""",1\nz,2')).toEqual(['a,"q""\n""",1', 'z,2']);
  });

  it('handles CRLF and a missing trailing newline', () => {
    expect(splitCsvRecords('a,b\r\n"c\r\nd",e\r\nf,g')).toEqual(['a,b', '"c\r\nd",e', 'f,g']);
  });
});

describe('buildChunkPlan', () => {
  const files = {
    [`${HR}.20261217.csv`]: csv(HR, ['1,2,3', '4,5,6']),
    [`${EX}.20261217.csv`]: csv(EX, ['e1,x,y']),
    [`${SLEEP}.20261217.csv`]: csv(SLEEP, ['s1,x,y']),
    'com.samsung.shealth.badge.20261217.csv': csv('com.samsung.shealth.badge', ['b,b,b']),
    [`jsons/${EX}/a/aaa.live_data.json`]: '{"v":1}',
    [`jsons/${EX}/a/aaa.location.json`]: '{"v":2}',
    [`jsons/${EX}/b/bbb.live_data.json`]: '{"v":3}',
    'jsons/com.samsung.shealth.badge/z/zzz.x.json': '{}',
  };

  it('orders chunks: exercise CSV first, then categories by name, then files; skips excluded', () => {
    const plan = buildChunkPlan(zip(files));
    expect(plan.chunks.map((c) => [c.kind, c.category])).toEqual([
      ['csv', EX],
      ['csv', SLEEP],
      ['csv', HR],
      ['files', EX],
    ]);
    expect(plan.chunks.map((c) => c.number)).toEqual([1, 2, 3, 4]);
    expect(plan.fileTooLarge).toBe(0);
  });

  it('keeps all files of one record in the same chunk', () => {
    const plan = buildChunkPlan(zip(files));
    const chunk = plan.chunks.find((c) => c.kind === 'files');
    expect(chunk && chunk.kind === 'files' && chunk.entries).toHaveLength(3);
  });

  it('is deterministic regardless of ZIP entry order', () => {
    const reversed = Object.fromEntries(Object.entries(files).reverse());
    const a = buildChunkPlan(zip(files));
    const b = buildChunkPlan(zip(reversed));
    expect(buildChunkPlan(zip(files))).toEqual(a);
    expect(b).toEqual(a);
  });

  it('never exceeds the row cap or the body cap with margin, and covers every row once', () => {
    const rows = Array.from({ length: 500 }, (_, i) => `row${i},"v ${'x'.repeat(40)}",${i}`);
    const archive = zip({ [`${HR}.1.csv`]: csv(HR, rows) });
    const limits = { maxBodyBytes: 6000, maxRows: 120, maxFiles: 1000 };
    const plan = buildChunkPlan(archive, limits);
    expect(plan.chunks.length).toBeGreaterThan(2);

    const seen: string[] = [];
    for (const chunk of plan.chunks) {
      const m = materializeChunk(archive, chunk);
      if (m.kind !== 'csv') throw new Error('csv expected');
      expect(bodyBytes({ kind: 'csv', export_id: 'x', category: m.category, csv: m.csv })).toBeLessThanOrEqual(
        Math.floor(limits.maxBodyBytes * CHUNK_MARGIN),
      );
      const lines = splitCsvRecords(m.csv);
      expect(lines.length - 2).toBeLessThanOrEqual(limits.maxRows);
      expect(lines.slice(0, 2)).toEqual([`${HR},7014003,500`, 'a,b,c']);
      seen.push(...lines.slice(2));
    }
    expect(seen).toEqual(rows);
  });

  it('uses the documented defaults', () => {
    expect(MAX_CHUNK_BODY_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_CHUNK_CSV_ROWS).toBe(20000);
    expect(CHUNK_MARGIN).toBe(0.95);
    expect(MAX_CHUNK_FILES).toBe(1000);
  });

  it('never splits a quoted field across chunks', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `"line1 ${i}\nline2 ${'y'.repeat(30)}",${i}`);
    const archive = zip({ [`${HR}.1.csv`]: csv(HR, rows) });
    const plan = buildChunkPlan(archive, { maxBodyBytes: 4000, maxRows: 7, maxFiles: 1000 });
    const seen: string[] = [];
    for (const chunk of plan.chunks) {
      const m = materializeChunk(archive, chunk);
      if (m.kind !== 'csv') throw new Error('csv expected');
      seen.push(...splitCsvRecords(m.csv).slice(2));
    }
    expect(seen).toEqual(rows);
  });

  it('counts a file larger than the cap as file_too_large and does not plan it', () => {
    const big = JSON.stringify({ d: 'z'.repeat(20000) });
    const archive = zip({
      [`${EX}.1.csv`]: csv(EX, ['e1']),
      [`jsons/${EX}/a/aaa.big.json`]: big,
      [`jsons/${EX}/b/bbb.small.json`]: '{"v":1}',
    });
    const plan = buildChunkPlan(archive, { maxBodyBytes: 8000, maxRows: 100, maxFiles: 1000 });
    expect(plan.fileTooLarge).toBe(1);
    const planned = plan.chunks.flatMap((c) => (c.kind === 'files' ? c.entries : []));
    expect(planned).toEqual([`jsons/${EX}/b/bbb.small.json`]);
  });

  it('splits a record whose files exceed the cap by file', () => {
    const f = (n: number) => JSON.stringify({ d: String(n).repeat(1500) });
    const archive = zip({
      [`jsons/${EX}/a/aaa.f1.json`]: f(1),
      [`jsons/${EX}/a/aaa.f2.json`]: f(2),
      [`jsons/${EX}/a/aaa.f3.json`]: f(3),
    });
    const plan = buildChunkPlan(archive, { maxBodyBytes: 4800, maxRows: 100, maxFiles: 1000 });
    expect(plan.chunks.length).toBeGreaterThan(1);
    expect(plan.chunks.flatMap((c) => (c.kind === 'files' ? c.entries : []))).toHaveLength(3);
    expect(plan.fileTooLarge).toBe(0);
  });

  it('never puts more than maxFiles files in a chunk and plans each file once', () => {
    const names = Array.from({ length: 25 }, (_, i) => `jsons/${EX}/a/r${String(i).padStart(2, '0')}.f.json`);
    const archive = zip(Object.fromEntries(names.map((n) => [n, '{}'])));
    const plan = buildChunkPlan(archive, { maxBodyBytes: MAX_CHUNK_BODY_BYTES, maxRows: 100, maxFiles: 10 });
    const sizes = plan.chunks.map((c) => (c.kind === 'files' ? c.entries.length : 0));
    expect(sizes).toEqual([10, 10, 5]);
    expect(plan.chunks.flatMap((c) => (c.kind === 'files' ? c.entries : [])).sort()).toEqual(names);
  });

  it('splits a record with more files than maxFiles', () => {
    const names = Array.from({ length: 7 }, (_, i) => `jsons/${EX}/a/aaa.f${i}.json`);
    const archive = zip(Object.fromEntries(names.map((n) => [n, '{}'])));
    const plan = buildChunkPlan(archive, { maxBodyBytes: MAX_CHUNK_BODY_BYTES, maxRows: 100, maxFiles: 3 });
    expect(plan.chunks.map((c) => (c.kind === 'files' ? c.entries.length : 0))).toEqual([3, 3, 1]);
  });

  it('materializes a files chunk with parsed JSON content and the bare file name', () => {
    const archive = zip({ [`jsons/${EX}/a/aaa.live_data.json`]: '{"v":[1,2]}' });
    const plan = buildChunkPlan(archive);
    const m = materializeChunk(archive, plan.chunks[0]);
    expect(m).toEqual({
      kind: 'files',
      category: EX,
      files: [{ name: 'aaa.live_data.json', content: { v: [1, 2] } }],
      unreadable: 0,
    });
  });

  it('exposes the export stamp and entry count used for the resume key', () => {
    const plan = buildChunkPlan(zip(files));
    expect(plan.exportStamp).toBe('20261217');
    expect(plan.entryCount).toBe(Object.keys(files).length);
  });
});
