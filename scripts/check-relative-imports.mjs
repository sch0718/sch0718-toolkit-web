// 번들러 없이 dist를 복사해도 브라우저가 의존 파일을 찾을 수 있어야 합니다.
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const entries = [
  'packages/offline-pack/dist/index.js',
  'packages/offline-pack/dist/sw.js',
  'packages/sfx-synth/dist/index.js',
  'packages/sfx-synth/dist/presets.js',
  'packages/app-update/dist/index.js',
];
const seen = new Set();

async function check(file) {
  if (seen.has(file.href)) return;
  seen.add(file.href);
  const source = ts.createSourceFile(
    file.pathname,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const imports = [];
  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier)) imports.push(specifier.text);
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const specifier of imports) {
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
      throw new Error(file.pathname + '의 상대 경로가 아닌 import: ' + specifier);
    }
    await check(new URL(specifier, file));
  }
}

for (const entry of entries) await check(new URL('../' + entry, import.meta.url));
console.log('브라우저 진입점의 상대 경로 import 확인 완료');
