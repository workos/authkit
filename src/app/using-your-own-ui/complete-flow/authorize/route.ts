import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { BASE_PATH, REDIRECT_URI, STATE_COOKIE, clientId, cookieOptions, workos } from '../flow';

// This is a Next.js Route Handler. It starts an OAuth or SSO sign-in:
// - `?provider=google|microsoft|github|apple` signs in with that OAuth provider
// - `?connection=conn_...` signs in with a specific SSO connection (used after `sso_required`)
//
// If your application is a single page app (SPA) with a separate backend, create a backend
// endpoint that does the same thing and link to it.

const PROVIDERS: Record<string, string> = {
  google: 'GoogleOAuth',
  microsoft: 'MicrosoftOAuth',
  github: 'GitHubOAuth',
  apple: 'AppleOAuth',
};

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const provider = PROVIDERS[params.get('provider') ?? ''];
  const connectionId = params.get('connection') ?? '';

  if (!provider && !connectionId.startsWith('conn_')) {
    return NextResponse.redirect(new URL(`${BASE_PATH}?error=unknown_provider`, request.url));
  }

  // A random `state` value, checked in the callback, ties the redirect back to this browser.
  const state = crypto.randomUUID();
  (await cookies()).set(STATE_COOKIE, state, cookieOptions);

  const authorizationUrl = workos.userManagement.getAuthorizationUrl({
    clientId,
    redirectUri: REDIRECT_URI,
    state,
    loginHint: params.get('email') || undefined,
    ...(provider ? { provider } : { connectionId }),
  });

  return NextResponse.redirect(authorizationUrl);
}
