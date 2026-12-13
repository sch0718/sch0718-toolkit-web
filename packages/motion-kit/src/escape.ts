export const esc = (s: unknown): string =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 큰따옴표로 감싼 속성값용. `esc`에 더해 `"`도 바꾼다. */
export const escAttr = (s: unknown): string => esc(s).replace(/"/g, '&quot;');
