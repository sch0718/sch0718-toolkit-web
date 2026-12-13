import { execFileSync } from 'node:child_process';

const COMMIT_ENV = ['CF_PAGES_COMMIT_SHA', 'WORKERS_CI_COMMIT_SHA', 'GITHUB_SHA'] as const;

/** 옵션 → 빌드 환경의 커밋 SHA → `git rev-parse HEAD` → 빌드 시각 순서로 정한다. */
export function resolveAppVersion(
  version?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
  git: (args: readonly string[]) => string = (args) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  { dirty }: { dirty?: boolean } = {},
): string {
  if (version) return version;
  for (const k of COMMIT_ENV) if (env[k]) return env[k];
  let sha: string;
  try {
    sha = git(['rev-parse', 'HEAD']).trim();
  } catch {
    // git을 실행할 수 없으면 빌드 시각을 씁니다.
    sha = '';
  }
  if (!sha) return String(Date.now());
  if (dirty) {
    try {
      if (git(['status', '--porcelain']).trim()) return sha + '-' + Date.now();
    } catch {
      // 변경 여부를 확인할 수 없으면 커밋 SHA를 그대로 씁니다.
    }
  }
  return sha;
}
