import { describe, expect, it, vi } from 'vitest';
import { resolveAppVersion } from './version.js';

describe('resolveAppVersion', () => {
  const noGit = () => {
    throw new Error('no git');
  };
  it('옵션 → 빌드 환경 커밋 → git → 빌드 시각 순서로 정한다', () => {
    expect(resolveAppVersion('v1', { GITHUB_SHA: 'g' }, noGit)).toBe('v1');
    expect(
      resolveAppVersion(undefined, { CF_PAGES_COMMIT_SHA: 'cf', GITHUB_SHA: 'g' }, noGit),
    ).toBe('cf');
    expect(resolveAppVersion(undefined, { WORKERS_CI_COMMIT_SHA: 'w' }, noGit)).toBe('w');
    expect(resolveAppVersion(undefined, {}, () => 'abc\n')).toBe('abc');
    expect(resolveAppVersion(undefined, {}, noGit)).toMatch(/^\d+$/);
  });

  it('dirty를 켰을 때 변경이 있으면 git id에만 시각을 붙인다', () => {
    const git = vi.fn((args: readonly string[]) =>
      args[0] === 'status' ? ' M src/a.ts\n' : 'abc\n',
    );
    const now = vi.spyOn(Date, 'now').mockReturnValue(1234);
    try {
      expect(resolveAppVersion(undefined, {}, git)).toBe('abc');
      expect(git.mock.calls).toEqual([[['rev-parse', 'HEAD']]]);
      expect(resolveAppVersion(undefined, {}, git, { dirty: true })).toBe('abc-1234');
      expect(git.mock.calls.at(-1)).toEqual([['status', '--porcelain']]);
      expect(resolveAppVersion(undefined, { GITHUB_SHA: 'g' }, noGit, { dirty: true })).toBe('g');
      expect(resolveAppVersion('v1', {}, noGit, { dirty: true })).toBe('v1');
    } finally {
      now.mockRestore();
    }
  });

  it('작업 트리가 깨끗하거나 status를 실행하지 못하면 git id를 그대로 쓴다', () => {
    expect(
      resolveAppVersion(undefined, {}, (args) => (args[0] === 'status' ? '  \n' : 'abc'), {
        dirty: true,
      }),
    ).toBe('abc');
    expect(
      resolveAppVersion(undefined, {}, (args) => (args[0] === 'status' ? noGit() : 'abc'), {
        dirty: true,
      }),
    ).toBe('abc');
  });
});
