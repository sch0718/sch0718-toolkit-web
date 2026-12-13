import { expect, it, vi } from 'vitest';
import { createTestD1 } from '../../test/d1.js';
import { certs, ME, PROJECT, T0, token } from '../../test/tokens.js';
import { CertsUnavailableError } from './certs.js';
import {
  defaultDeps,
  errorResponse,
  isAdmin,
  normalizeAccount,
  parseAdminAccounts,
  sessionAuthFromEnv,
} from './helpers.js';
import { HttpError } from './http.js';

it('알려진 오류는 상태와 오류 코드를 보내고 그 밖의 오류는 이름만 기록한다', async () => {
  const log = vi.fn();
  const cases = [
    [
      new HttpError(403, 'not-allowed', { detail: 'denied' }),
      403,
      { error: 'not-allowed', detail: 'denied' },
    ],
    [new CertsUnavailableError('cert fetch'), 503, { error: 'certs-unavailable' }],
    [new TypeError('요청 내용'), 500, { error: 'internal' }],
  ] as const;
  for (const [error, status, body] of cases) {
    const response = errorResponse(error, log);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(body);
  }
  expect(log.mock.calls).toEqual([['TypeError']]);
});

it('이메일은 소문자로 비교하고 소셜 계정 ID는 대소문자를 보존한다', () => {
  const raw = ' KaKao : dev-admin, Google:A@B.com, A@B.com, naver:AbC,, ';
  expect(normalizeAccount('KaKao : dev-admin')).toBe('kakao:dev-admin');
  expect(normalizeAccount('Google:A@B.com')).toBe('google:a@b.com');
  expect(normalizeAccount('A@B.com')).toBe('a@b.com');
  expect(normalizeAccount('naver:AbC')).toBe('naver:AbC');
  expect(parseAdminAccounts(raw)).toEqual(
    new Set(['kakao:dev-admin', 'google:a@b.com', 'a@b.com', 'naver:AbC']),
  );
  expect(isAdmin(raw, 'KAKAO:dev-admin')).toBe(true);
  expect(isAdmin(raw, 'google:A@B.COM')).toBe(true);
  expect(isAdmin(raw, 'naver:abc')).toBe(false);
  expect(isAdmin(undefined, ME)).toBe(false);
});

it('환경값의 공백을 정리하고 호출자가 허용한 경우에만 허용 목록 밖 계정을 받는다', async () => {
  const env = {
    DB: createTestD1(),
    FIREBASE_PROJECT_ID: ' ' + PROJECT + ' ',
    ALLOWED_EMAILS: '  ',
  };
  const deps = { ...defaultDeps(), now: () => T0, certs };
  const options = {
    sessionHeader: 'X-Test-Session',
    redirectUris: ['https://example.test/auth/callback'],
  };
  const req = new Request('https://example.test/v1/session', {
    headers: { Authorization: 'Bearer ' + (await token(T0)) },
  });
  await expect(sessionAuthFromEnv(env, deps, options).create(req, {})).rejects.toMatchObject({
    status: 403,
    code: 'not-allowed',
  });
  await expect(
    sessionAuthFromEnv(env, deps, { ...options, isAllowed: () => true }).create(req, {}),
  ).resolves.toMatchObject({
    sessionId: expect.any(String),
  });
});
