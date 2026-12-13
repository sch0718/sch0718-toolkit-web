import { CertsUnavailableError, googleCerts } from './certs.js';
import type { D1Database } from './d1.js';
import { errorBody, HttpError, json } from './http.js';
import { createSessionAuth } from './session.js';
import type { SessionAuth, SessionAuthOptions } from './session.js';
import { socialKeys, socialLoginOptions } from './social.js';
import type { SocialLoginOptions, SocialProvider } from './social.js';

export interface SessionEnv {
  DB: D1Database;
  FIREBASE_PROJECT_ID?: string | undefined;
  ALLOWED_EMAILS?: string | undefined;
  ALLOWED_ACCOUNTS?: string | undefined;
  KAKAO_CLIENT_ID?: string | undefined;
  KAKAO_CLIENT_SECRET?: string | undefined;
  NAVER_CLIENT_ID?: string | undefined;
  NAVER_CLIENT_SECRET?: string | undefined;
}

export interface SessionDeps extends Pick<SessionAuthOptions, 'now' | 'random' | 'uuid' | 'certs'> {
  fetch: typeof fetch;
  socialKeys: SocialLoginOptions['keys'];
  log: (name: string) => void;
}

export interface SessionAuthFromEnvOptions extends Pick<
  SessionAuthOptions,
  'sessionHeader' | 'defaultLabel' | 'socialProfile' | 'googleSessionOnly' | 'isAllowed'
> {
  redirectUris: string | readonly string[] | undefined;
  fake?: {
    keys: SocialLoginOptions['keys'];
    fetch: typeof fetch;
    clientIds: Readonly<Record<SocialProvider, string>>;
    clientSecret: string;
  };
}

/** 공개키 캐시를 재사용하도록 isolate의 모듈 최상위에서 한 번 호출합니다. */
export function defaultDeps(fetchImpl = fetch): SessionDeps {
  return {
    now: Date.now,
    // workerd는 전역 fetch를 객체 메서드로 부르면 Illegal invocation을 내므로 감쌉니다.
    fetch: (input, init) => fetchImpl(input, init),
    random: (length) => crypto.getRandomValues(new Uint8Array(length)),
    uuid: () => crypto.randomUUID(),
    certs: googleCerts(fetchImpl),
    socialKeys: socialKeys(fetchImpl),
    log: (name) => console.log(name),
  };
}

export function errorResponse(err: unknown, log?: SessionDeps['log']): Response {
  if (err instanceof HttpError) return json(err.status, errorBody(err.code, err.extra));
  if (err instanceof CertsUnavailableError) return json(503, errorBody('certs-unavailable'));
  log?.(err instanceof Error ? err.name : 'UnknownError');
  return json(500, errorBody('internal'));
}

export function normalizeAccount(raw: string): string {
  const colon = raw.indexOf(':');
  if (colon < 0) return raw.trim().toLowerCase();
  const provider = raw.slice(0, colon).trim().toLowerCase();
  const account = raw.slice(colon + 1).trim();
  return provider + ':' + (provider === 'google' ? account.toLowerCase() : account);
}

export function parseAdminAccounts(raw?: string): Set<string> {
  return new Set((raw ?? '').split(',').map(normalizeAccount).filter(Boolean));
}

export function isAdmin(raw: string | undefined, account: string): boolean {
  return parseAdminAccounts(raw).has(normalizeAccount(account));
}

export function sessionAuthFromEnv(
  env: SessionEnv,
  deps: SessionDeps,
  { redirectUris, fake, ...options }: SessionAuthFromEnvOptions,
): SessionAuth {
  return createSessionAuth({
    db: env.DB,
    projectId: env.FIREBASE_PROJECT_ID?.trim() ?? '',
    allowedEmails: env.ALLOWED_EMAILS?.trim() || undefined,
    certs: deps.certs,
    now: deps.now,
    random: deps.random,
    uuid: deps.uuid,
    social: socialLoginOptions({
      allowedAccounts: env.ALLOWED_ACCOUNTS,
      kakao: {
        clientId: fake ? fake.clientIds.kakao : env.KAKAO_CLIENT_ID,
        clientSecret: fake ? fake.clientSecret : env.KAKAO_CLIENT_SECRET,
      },
      naver: {
        clientId: fake ? fake.clientIds.naver : env.NAVER_CLIENT_ID,
        clientSecret: fake ? fake.clientSecret : env.NAVER_CLIENT_SECRET,
      },
      redirectUris,
      keys: fake?.keys ?? deps.socialKeys,
      fetch: fake?.fetch ?? deps.fetch,
    }),
    ...options,
  });
}
