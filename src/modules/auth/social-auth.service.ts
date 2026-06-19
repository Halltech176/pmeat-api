import { createPublicKey, createVerify, KeyObject } from 'crypto';
import { UnauthorizedError } from '../../common/errors/http.errors';
import { socialAuthConfig } from '../../config';

type SocialProvider = 'GOOGLE' | 'LINKEDIN';

type Jwk = {
  kid?: string;
  kty: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
};

type JwksResponse = {
  keys: Jwk[];
};

type VerifiedSocialProfile = {
  provider: SocialProvider;
  email: string;
  firstName?: string;
  lastName?: string;
};

type JwtHeader = {
  alg?: string;
  kid?: string;
  typ?: string;
};

type JwtPayload = {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  email?: string;
  email_verified?: boolean | string;
  given_name?: string;
  family_name?: string;
  name?: string;
};

const providerConfig: Record<
  SocialProvider,
  {
    issuer: string[];
    jwksUrl: string;
    audience?: string;
  }
> = {
  GOOGLE: {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    audience: socialAuthConfig.googleClientId,
  },
  LINKEDIN: {
  issuer: ['https://www.linkedin.com', 'https://www.linkedin.com/oauth'],
    jwksUrl: 'https://www.linkedin.com/oauth/openid/jwks',
    audience: socialAuthConfig.linkedInClientId,
  },
};

const jwksCache = new Map<string, { expiresAt: number; keys: Jwk[] }>();

function decodeBase64Url(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}

function decodeJson<T>(value: string): T {
  return JSON.parse(decodeBase64Url(value).toString('utf8')) as T;
}

function splitJwt(idToken: string): {
  header: JwtHeader;
  payload: JwtPayload;
  signingInput: string;
  signature: Buffer;
} {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw UnauthorizedError('Invalid social token');
  const [headerPart, payloadPart, signaturePart] = parts;
  return {
    header: decodeJson<JwtHeader>(headerPart),
    payload: decodeJson<JwtPayload>(payloadPart),
    signingInput: `${headerPart}.${payloadPart}`,
    signature: decodeBase64Url(signaturePart),
  };
}

async function fetchJwks(jwksUrl: string): Promise<Jwk[]> {
  const cached = jwksCache.get(jwksUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.keys;

  const response = await fetch(jwksUrl, {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw UnauthorizedError('Unable to verify social token');

  const body = (await response.json()) as JwksResponse;
  jwksCache.set(jwksUrl, {
    expiresAt: Date.now() + 60 * 60 * 1000,
    keys: body.keys,
  });
  return body.keys;
}

function publicKeyFromJwk(jwk: Jwk): KeyObject {
  return createPublicKey({ key: jwk, format: 'jwk' });
}

function verifySignature(
  token: {
    header: JwtHeader;
    signingInput: string;
    signature: Buffer;
  },
  keys: Jwk[],
): void {
  if (token.header.alg !== 'RS256') throw UnauthorizedError('Unsupported social token algorithm');
  const jwk = keys.find((key) => key.kid === token.header.kid && key.kty === 'RSA');
  if (!jwk) throw UnauthorizedError('Unable to verify social token');

  const verifier = createVerify('RSA-SHA256');
  verifier.update(token.signingInput);
  verifier.end();
  if (!verifier.verify(publicKeyFromJwk(jwk), token.signature)) {
    throw UnauthorizedError('Invalid social token signature');
  }
}

function assertPayload(provider: SocialProvider, payload: JwtPayload): void {
  console.log('SOCIAL TOKEN DEBUG', {
  provider,
  payload,
});
  const config = providerConfig[provider];
  if (!config.audience) throw UnauthorizedError(`${provider} social auth is not configured`);
  if (!payload.iss || !config.issuer.includes(payload.iss)) {
    throw UnauthorizedError('Invalid social token issuer');
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.audience)) {
    throw UnauthorizedError('Invalid social token audience');
  }
  if (!payload.exp || payload.exp * 1000 <= Date.now()) {
    throw UnauthorizedError('Social token has expired');
  }
  if (!payload.email) throw UnauthorizedError('Social token does not include an email');
  if (payload.email_verified !== true && payload.email_verified !== 'true') {
    throw UnauthorizedError('Social account email must be verified');
  }
}

function namesFromPayload(payload: JwtPayload): { firstName?: string; lastName?: string } {
  if (payload.given_name || payload.family_name) {
    return { firstName: payload.given_name, lastName: payload.family_name };
  }
  const [firstName, ...rest] = (payload.name ?? '').trim().split(/\s+/).filter(Boolean);
  return { firstName, lastName: rest.join(' ') || undefined };
}

export const SocialAuthService = {
  async verifyIdToken(provider: SocialProvider, idToken: string): Promise<VerifiedSocialProfile> {
    const config = providerConfig[provider];
    const token = splitJwt(idToken);
    const keys = await fetchJwks(config.jwksUrl);
    verifySignature(token, keys);
    assertPayload(provider, token.payload);
    return {
      provider,
      email: token.payload.email!.toLowerCase(),
      ...namesFromPayload(token.payload),
    };
  },

  verifyInviteToken(provider: SocialProvider, idToken: string): Promise<VerifiedSocialProfile> {
    return this.verifyIdToken(provider, idToken);
  },
};
