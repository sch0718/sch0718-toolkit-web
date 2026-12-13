import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { OfflineFile } from './list.js';

const sha1 = (value: string | Uint8Array) =>
  createHash('sha1').update(value).digest('hex').slice(0, 12);

export async function writeOfflineList({
  dir,
  skip,
  version,
}: {
  dir: string;
  skip: RegExp;
  version?: string;
}): Promise<{ version: string; files: number; bytes: number }> {
  const paths: string[] = [];
  async function walk(parent: string) {
    for (const entry of await readdir(join(dir, parent), { withFileTypes: true })) {
      const path = parent + entry.name;
      skip.lastIndex = 0;
      if (entry.isDirectory()) {
        if (!skip.test(path + '/')) await walk(path + '/');
      } else if (entry.isFile() && !skip.test(path)) {
        paths.push(path);
      }
    }
  }
  await walk('');
  const files: OfflineFile[] = [];
  let bytes = 0;
  for (const path of paths.sort()) {
    const body = await readFile(join(dir, path));
    files.push([path, sha1(body), body.length]);
    bytes += body.length;
  }
  version ??= sha1(files.map((row) => row.join(' ')).join('\n'));
  await writeFile(join(dir, 'offline.json'), JSON.stringify({ version, files }) + '\n');
  return { version, files: files.length, bytes };
}
