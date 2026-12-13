import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { writeOfflineList } from './build.js';

it('숨김 파일과 제외 폴더를 빼고 정렬된 목록과 버전을 쓴다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'offline-list-'));
  try {
    await mkdir(join(dir, 'skip'));
    for (const path of ['z', '.hidden', 'skip/file', 'a']) {
      await writeFile(join(dir, path), path);
    }
    const skip = /^(?:\.|skip\/|offline\.json$)/;
    const files = [
      ['a', '86f7e437faa5', 1],
      ['z', '395df8f7c51f', 1],
    ];
    const version = createHash('sha1')
      .update(files.map((row) => row.join(' ')).join('\n'))
      .digest('hex')
      .slice(0, 12);
    const summary = { version, files: 2, bytes: 2 };
    expect(await writeOfflineList({ dir, skip })).toEqual(summary);
    expect(JSON.parse(await readFile(join(dir, 'offline.json'), 'utf8'))).toEqual({
      version,
      files,
    });
    expect(await writeOfflineList({ dir, skip })).toEqual(summary);
    expect(await writeOfflineList({ dir, skip, version: 'commit' })).toEqual({
      ...summary,
      version: 'commit',
    });
    expect(JSON.parse(await readFile(join(dir, 'offline.json'), 'utf8'))).toEqual({
      version: 'commit',
      files,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
