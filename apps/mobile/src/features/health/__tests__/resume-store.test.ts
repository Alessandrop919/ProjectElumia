import {
  createResumeStore,
  fileBackend,
  newResumeState,
  recordCommitted,
  resumeKey,
  webBackend,
  type ResumeBackend,
} from '../resume-store';

const mockFile = { exists: false, text: jest.fn(), create: jest.fn(), write: jest.fn(), delete: jest.fn() };

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///doc/' },
  File: function File() {
    return mockFile;
  },
}));

function memoryBackend(): ResumeBackend & { raw: () => string | null } {
  let value: string | null = null;
  return {
    read: async () => value,
    write: async (s) => {
      value = s;
    },
    remove: async () => {
      value = null;
    },
    raw: () => value,
  };
}

const KEY = resumeKey({ zipSize: 1234, entryCount: 7, exportStamp: '20261217' });

describe('resumeKey', () => {
  it('is built from ZIP size, entry count and export stamp only', () => {
    expect(KEY).toBe('1234:7:20261217');
    expect(resumeKey({ zipSize: 1, entryCount: 7, exportStamp: '20261217' })).not.toBe(KEY);
    expect(resumeKey({ zipSize: 1234, entryCount: 8, exportStamp: '20261217' })).not.toBe(KEY);
    expect(resumeKey({ zipSize: 1234, entryCount: 7, exportStamp: '20261218' })).not.toBe(KEY);
  });
});

describe('recordCommitted', () => {
  it('adds chunk numbers once, sorted, and accumulates category counts', () => {
    let s = newResumeState(KEY, 'gen-1', 1);
    s = recordCommitted(s, 3, 'cat.a', { added: 2, skipped: 1 });
    s = recordCommitted(s, 1, 'cat.a', { added: 5 });
    s = recordCommitted(s, 3, 'cat.a', { added: 99 });
    expect(s.committed).toEqual([1, 3]);
    expect(s.counts['cat.a']).toEqual({ added: 7, skipped: 1 });
  });
});

describe('createResumeStore', () => {
  it('round-trips state for the same key', async () => {
    const store = createResumeStore(memoryBackend());
    const state = recordCommitted(newResumeState(KEY, 'gen-1', 1), 2, 'cat.a', { added: 4 });
    await store.save(state);
    expect(await store.load(KEY, 1)).toEqual(state);
  });

  it('ignores state saved for another ZIP or another limits version', async () => {
    const store = createResumeStore(memoryBackend());
    await store.save(newResumeState(KEY, 'gen-1', 1));
    expect(await store.load('999:7:20261217', 1)).toBeNull();
    expect(await store.load(KEY, 2)).toBeNull();
  });

  it('ignores corrupt or malformed stored content', async () => {
    for (const bad of ['{nope', '{"key":1}', JSON.stringify({ ...newResumeState(KEY, 'g', 1), committed: ['a'] }), JSON.stringify({ ...newResumeState(KEY, 'g', 1), counts: { c: { added: 'secret' } } })]) {
      const backend = memoryBackend();
      await backend.write(bad);
      expect(await createResumeStore(backend).load(KEY, 1)).toBeNull();
    }
  });

  it('clears the state', async () => {
    const backend = memoryBackend();
    const store = createResumeStore(backend);
    await store.save(newResumeState(KEY, 'gen-1', 1));
    await store.clear();
    expect(backend.raw()).toBeNull();
    expect(await store.load(KEY, 1)).toBeNull();
  });

  it('stores only identifiers and numbers, never health values or file names', async () => {
    const backend = memoryBackend();
    const store = createResumeStore(backend);
    const state = recordCommitted(newResumeState(KEY, 'gen-1', 1), 1, 'com.samsung.shealth.exercise', { added: 3 });
    await store.save(state);
    expect(Object.keys(JSON.parse(backend.raw() as string)).sort()).toEqual([
      'committed',
      'counts',
      'generation',
      'key',
      'limitsVersion',
    ]);
    const saved = JSON.parse(backend.raw() as string);
    expect(saved.committed.every(Number.isInteger)).toBe(true);
    expect(Object.values(saved.counts).flatMap((c) => Object.values(c as object)).every((n) => typeof n === 'number')).toBe(true);
  });
});

describe('webBackend', () => {
  it('uses the provided Storage under a fixed key', async () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const backend = webBackend(storage);
    await backend.write('x');
    expect(await backend.read()).toBe('x');
    expect(data.size).toBe(1);
    await backend.remove();
    expect(await backend.read()).toBeNull();
  });
});

describe('fileBackend', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockFile.exists = false;
  });

  it('reads null when missing, creates then writes, reads and deletes', async () => {
    const backend = fileBackend();
    expect(await backend.read()).toBeNull();
    await backend.write('x');
    expect(mockFile.create).toHaveBeenCalledTimes(1);
    expect(mockFile.write).toHaveBeenCalledWith('x');

    mockFile.exists = true;
    mockFile.text.mockReturnValue('saved');
    expect(await backend.read()).toBe('saved');
    await backend.write('y');
    expect(mockFile.create).toHaveBeenCalledTimes(1);
    await backend.remove();
    expect(mockFile.delete).toHaveBeenCalledTimes(1);
  });
});
