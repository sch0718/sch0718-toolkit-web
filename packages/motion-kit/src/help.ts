import { escAttr } from './escape.js';

export interface HelpPage {
  id: string;
  title: string;
  lead: string[];
  steps: { title: string; sub: string }[];
  tips: string[];
}

const plain = (s: string) => s.replace(/`([^`]+)`/g, '‘$1’');

const picture = (page: HelpPage, alt: string) => `<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../public/help/img/${page.id}-dark.svg">
    <img src="../../public/help/img/${page.id}-light.svg" width="960" alt="${escAttr(alt)}">
  </picture>
</p>`;

export function helpDocs({
  appName,
  cmd,
  docsBase,
}: {
  appName: string;
  cmd: string;
  docsBase?: string;
}) {
  /** 메뉴 하나의 도움말 글(docs/help/<id>.md). */
  function markdown(page: HelpPage) {
    const alt = plain(
      `${page.title} 사용법: ${page.steps.map((s, i) => `${i + 1}. ${s.title}`).join(', ')}`,
    );
    return `# ${page.title}

<!-- 이 파일은 ${cmd}으로 생성합니다. 문구는 scripts/motion/help-pages.mjs에서 고칩니다. -->

${picture(page, alt)}

${page.lead.join(' ')}

## 이렇게 써요

${page.steps.map((s, i) => `${i + 1}. **${s.title}** — ${s.sub}`).join('\n')}

## 알아 두면 좋아요

${page.tips.map((tip) => `- ${tip}`).join('\n')}

---

[도움말 모음](README.md) · [README](../../README.md)
`;
  }

  /** 도움말 모음(docs/help/README.md). */
  function index(pages: readonly HelpPage[]) {
    return `# ${appName} 도움말

<!-- 이 파일은 ${cmd}으로 생성합니다. 문구는 scripts/motion/help-pages.mjs에서 고칩니다. -->

메뉴마다 실제 화면 흐름을 움직이는 그림으로 보여 줍니다. 서비스 소개는 [README](../../README.md)에 있습니다.

| 메뉴 | 이렇게 써요 |
| --- | --- |
${pages.map((p) => `| [${p.title}](${p.id}.md) | ${p.steps.map((s) => s.title).join(' → ')} |`).join('\n')}

그림과 글, 앱 도움말 문구는 \`${cmd}\`이 \`scripts/motion/help-pages.mjs\`로 만듭니다. 화면 문구가 바뀌면 그 파일을 고치고 다시 만드세요.
`;
  }

  /** 앱 도움말이 쓰는 문구(src/lib/help/content.ts). docsBase를 주면 팁에서 문서 사이 상대 링크를 바꾼다. */
  function content(pages: readonly HelpPage[]) {
    const abs = (s: string) =>
      s.replace(/\]\(\.\.\/([^)]+)\)/g, (_, path) => `](${docsBase}${path})`);
    const data = pages.map(({ id, title, lead, steps, tips }) => ({
      id,
      title,
      lead,
      steps: steps.map(({ title, sub }) => ({ title, sub })),
      tips: docsBase ? tips.map(abs) : tips,
    }));
    return `// 이 파일은 ${cmd}으로 생성합니다. 직접 고치지 마세요.
// 도움말 문구는 scripts/motion/help-pages.mjs에서 고칩니다.

export const HELP_PAGES = ${JSON.stringify(data, null, 2)} as const;

export type HelpPageId = (typeof HELP_PAGES)[number]['id'];
export type HelpPage = (typeof HELP_PAGES)[number];
`;
  }

  return { markdown, index, content };
}
