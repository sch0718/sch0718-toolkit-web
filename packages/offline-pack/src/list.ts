export type OfflineFile = [path: string, hash: string, bytes: number];

export function parseList(value: unknown): { version: string; files: OfflineFile[] } {
  if (value && typeof value === 'object' && 'version' in value && 'files' in value) {
    const { version, files } = value;
    if (
      typeof version === 'string' &&
      version &&
      Array.isArray(files) &&
      files.length &&
      files.every(isFile)
    ) {
      return { version, files };
    }
  }
  throw new Error('오프라인 목록 형식이 올바르지 않습니다.');
}

function isFile(row: unknown): row is OfflineFile {
  if (!Array.isArray(row) || row.length !== 3) return false;
  const [path, hash, bytes] = row;
  return (
    typeof path === 'string' &&
    !/[:\\?#]/.test(path) &&
    path.split('/').every((part) => part && part !== '.' && part !== '..') &&
    typeof hash === 'string' &&
    /^[a-f\d]{12}$/i.test(hash) &&
    Number.isSafeInteger(bytes) &&
    bytes >= 0
  );
}
