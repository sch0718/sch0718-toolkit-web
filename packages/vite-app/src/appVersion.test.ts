import { describe, expect, it } from 'vitest';
import { appVersion } from './appVersion.js';

describe('appVersion', () => {
  type Hook = (this: {
    emitFile: (f: unknown) => void;
    environment: { config: { consumer: string } };
  }) => void;
  const run = (command: 'build' | 'serve', consumer = 'client') => {
    const p = appVersion({ version: 'abc' });
    const config = (p.config as (c: object, e: { command: string }) => { define: object })(
      {},
      { command },
    );
    const files: unknown[] = [];
    (p.generateBundle as unknown as Hook).call({
      emitFile: (f) => files.push(f),
      environment: { config: { consumer } },
    });
    return { config, files };
  };

  it('빌드에서는 id를 앱 코드에 넣고 version.json을 낸다', () => {
    const { config, files } = run('build');
    expect(config.define).toEqual({ 'import.meta.env.APP_VERSION': '"abc"' });
    expect(files).toEqual([
      { type: 'asset', fileName: 'version.json', source: '{"version":"abc"}\n' },
    ]);
  });

  it('SSR·Worker 출력에는 version.json을 내지 않는다', () => {
    expect(run('build', 'server').files).toEqual([]);
  });

  it('개발 서버에서는 dev로 두고 version.json을 내지 않는다', () => {
    const { config, files } = run('serve');
    expect(config.define).toEqual({ 'import.meta.env.APP_VERSION': '"dev"' });
    expect(files).toEqual([]);
  });
});
