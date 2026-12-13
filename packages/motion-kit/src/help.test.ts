import { expect, it } from 'vitest';
import { helpDocs } from './index.js';

const page = {
  id: 'settings',
  title: '설정 "A&B" <도움말>',
  lead: ['한 문장.', '다음 문장.'],
  steps: [{ title: '`저장`을 누르기', sub: '변경 내용을 저장합니다.' }],
  tips: ['[자세히](../settings.md)', '[다른 앱](https://example.test/)'],
};

it('도움말 글과 목차에 명령을 넣고, 그림의 대체 텍스트를 이스케이프한다', () => {
  const docs = helpDocs({ appName: '랜드마크', cmd: 'yarn build:motion' });
  expect(docs.index([page])).toContain('# 랜드마크 도움말\n');
  expect(docs.index([page])).toContain('`yarn build:motion`');
  expect(docs.index([page])).toContain('](settings.md)');
  const markdown = docs.markdown(page);
  expect(markdown).toContain('이 파일은 yarn build:motion으로 생성합니다.');
  expect(markdown).toContain(
    'alt="설정 &quot;A&amp;B&quot; &lt;도움말&gt; 사용법: 1. ‘저장’을 누르기"',
  );
  expect(markdown).toContain('1. **`저장`을 누르기** — 변경 내용을 저장합니다.');
  expect(markdown).toContain('- [자세히](../settings.md)');
});

it('앱 도움말 모듈을 만들고 docsBase가 있으면 팁의 상대 링크를 바꾼다', () => {
  const options = { appName: '가즈아', cmd: 'corepack pnpm build:motion' };
  const content = helpDocs(options).content([page]);
  expect(content).toContain(
    'export const HELP_PAGES = ' + JSON.stringify([page], null, 2) + ' as const;',
  );
  expect(content).toContain("export type HelpPageId = (typeof HELP_PAGES)[number]['id'];");
  const absolute = helpDocs({ ...options, docsBase: 'https://example.test/docs/' }).content([page]);
  expect(absolute).toBe(
    content.replace('](../settings.md)', '](https://example.test/docs/settings.md)'),
  );
});
