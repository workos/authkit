// Shared server-side logic for the complete sign-in flow example.
//
// This module is only imported by server code (the server actions in `actions.ts` and the
// route handlers in `authorize/` and `callback/`), so it can safely use the API key.
//
// The important part is `stepFromError()`: every authentication method (password, Magic Auth,
// OAuth, SSO, and every follow-up step) can fail with one of the authentication errors documented
// at https://workos.com/docs/reference/authkit/authentication-errors. Each of those errors maps to
// exactly one screen in `complete-flow.tsx`, so your UI only has to render the screens.

import { cookies } from 'next/headers';
import {
  AuthenticationException,
  GenericServerException,
  OauthException,
  WorkOS,
} from '@workos-inc/node';
import type { AuthenticationResponse } from '@workos-inc/node';

export const workos = new WorkOS(process.env.WORKOS_API_KEY);
export const clientId = process.env.WORKOS_CLIENT_ID || '';

export const BASE_PATH = '/using-your-own-ui/complete-flow';
export const REDIRECT_URI = `http://localhost:3000${BASE_PATH}/callback`;

// The pending authentication token is effectively a half-finished sign-in, so it never goes to the
// browser. It is kept on the server, and the browser only gets a random ID for it in an HTTP-only
// cookie. Because the browser never supplies the data itself, a forged cookie cannot make the
// server act on someone else's behalf.
const PENDING_COOKIE = 'authkit-example-pending';
export const STATE_COOKIE = 'authkit-example-oauth-state';

// Pending authentication tokens expire after 10 minutes, so the cookie does not need to outlive them.
export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: BASE_PATH,
  maxAge: 60 * 10,
} as const;

export type AuthMethods = {
  password?: boolean;
  magic_auth?: boolean;
  google_oauth?: boolean;
  microsoft_oauth?: boolean;
  github_oauth?: boolean;
  apple_oauth?: boolean;
};

export type Connection = { id: string; name: string };

export type SignedInState = {
  step: 'signed-in';
  user: { id: string; email: string; firstName: string | null; lastName: string | null };
  organizationId?: string;
};

// Every screen the flow can show. `complete-flow.tsx` renders one screen per step.
export type FlowState =
  | { step: 'sign-in'; email?: string; error?: string }
  | { step: 'magic-auth-code'; email: string; error?: string }
  | { step: 'email-verification'; email?: string; error?: string }
  | { step: 'mfa-enrollment'; qrCode: string; secret: string; error?: string }
  | { step: 'mfa-challenge'; error?: string }
  | {
      step: 'organization-selection';
      organizations: { id: string; name: string }[];
      error?: string;
    }
  | { step: 'sso-required'; email?: string; connections: Connection[]; error?: string }
  | {
      step: 'organization-authentication-required';
      email?: string;
      methods: AuthMethods;
      connections: Connection[];
      error?: string;
    }
  | { step: 'radar-email-challenge'; email?: string; error?: string }
  | { step: 'radar-sms-challenge'; phoneNumber?: string; error?: string }
  | SignedInState;

// The subset of an authentication error response that the flow needs.
export type ErrorData = {
  code?: string;
  error?: string;
  message?: string;
  error_description?: string;
  pending_authentication_token?: string;
  email?: string;
  user?: { id: string; email: string };
  authentication_factors?: { id: string; type: string }[];
  organizations?: { id: string; name: string }[];
  connection_ids?: string[];
  sso_connection_ids?: string[];
  auth_methods?: AuthMethods;
  radar_challenge_id?: string;
};

type Pending = {
  pendingAuthenticationToken?: string;
  userId?: string;
  authenticationChallengeId?: string;
  radarChallengeId?: string;
  verificationId?: string;
  phoneNumber?: string;
  // Set by the OAuth / SSO callback so the page can continue where the redirect left off.
  redirectResult?: { error: ErrorData } | { signedIn: SignedInState } | { message: string };
};

// This example keeps pending sign-ins in memory, which works for a single server process such as
// `next dev` or `next start`. In production, use your database or a shared cache (such as Redis)
// so every server instance can read them.
const PENDING_TTL_MS = cookieOptions.maxAge * 1000;
const MAX_PENDING = 10_000;
const globalStore = globalThis as typeof globalThis & {
  authkitExamplePending?: Map<string, { pending: Pending; expiresAt: number }>;
};
// Stored on `globalThis` so route handlers and server actions share one store in development.
const pendingStore = (globalStore.authkitExamplePending ??= new Map());

export async function readPending(): Promise<Pending> {
  const id = (await cookies()).get(PENDING_COOKIE)?.value;
  const entry = id ? pendingStore.get(id) : undefined;
  if (!entry || entry.expiresAt < Date.now()) return {};
  return entry.pending;
}

export async function writePending(pending: Pending) {
  const cookieStore = await cookies();
  const previousId = cookieStore.get(PENDING_COOKIE)?.value;
  if (previousId) pendingStore.delete(previousId);

  // Drop expired entries, and the oldest ones if the store is somehow still full.
  const now = Date.now();
  for (const [key, entry] of pendingStore) {
    if (entry.expiresAt < now || pendingStore.size >= MAX_PENDING) pendingStore.delete(key);
  }

  const id = crypto.randomUUID();
  pendingStore.set(id, { pending, expiresAt: now + PENDING_TTL_MS });
  cookieStore.set(PENDING_COOKIE, id, cookieOptions);
}

export async function clearPending() {
  const cookieStore = await cookies();
  const id = cookieStore.get(PENDING_COOKIE)?.value;
  if (id) pendingStore.delete(id);
  cookieStore.delete({ name: PENDING_COOKIE, path: BASE_PATH });
}

// Pull the error body out of whatever the SDK threw. Authentication errors that use `code`
// (and `sso_required`) are thrown as `AuthenticationException`; the ones that use the OAuth
// `error` / `error_description` shape are thrown as `OauthException`.
export function errorData(error: unknown): ErrorData | null {
  if (
    error instanceof AuthenticationException ||
    error instanceof OauthException ||
    error instanceof GenericServerException
  ) {
    return error.rawData as ErrorData;
  }
  return null;
}

// Keep only what `stepFromError` needs from a callback result.
export function trimErrorData(data: ErrorData): ErrorData {
  return {
    code: data.code,
    error: data.error,
    message: data.message,
    error_description: data.error_description,
    pending_authentication_token: data.pending_authentication_token,
    email: data.email ?? data.user?.email,
    user: data.user ? { id: data.user.id, email: data.user.email } : undefined,
    authentication_factors: data.authentication_factors?.map(({ id, type }) => ({ id, type })),
    organizations: data.organizations?.map(({ id, name }) => ({ id, name })),
    connection_ids: data.connection_ids,
    sso_connection_ids: data.sso_connection_ids,
    auth_methods: data.auth_methods,
    radar_challenge_id: data.radar_challenge_id,
  };
}

export function messageFrom(error: unknown): string {
  const data = errorData(error);
  return (
    data?.message ??
    data?.error_description ??
    (error instanceof Error ? error.message : 'Something went wrong. Please try again.')
  );
}

export function signedIn({ user, organizationId }: AuthenticationResponse): SignedInState {
  return {
    step: 'signed-in',
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    },
    organizationId,
  };
}

async function describeConnections(ids: string[] = []): Promise<Connection[]> {
  return Promise.all(
    ids.map(async (id) => {
      try {
        const connection = await workos.sso.getConnection(id);
        return { id, name: connection.name };
      } catch {
        return { id, name: id };
      }
    }),
  );
}

// Map an authentication error to the next screen, doing any server-side work that screen needs
// (enrolling a TOTP factor, starting an MFA challenge, storing the pending authentication token).
// Returns `null` for errors that are not part of the flow, such as an incorrect password.
export async function stepFromError(data: ErrorData): Promise<FlowState | null> {
  const pendingAuthenticationToken = data.pending_authentication_token;

  switch (data.code ?? data.error) {
    // WorkOS emails a one-time code to the user (when the email verification email is enabled in
    // the dashboard). Authenticate with that code and the pending authentication token.
    case 'email_verification_required': {
      await writePending({ pendingAuthenticationToken });
      return { step: 'email-verification', email: data.email ?? data.user?.email };
    }

    // MFA is required but the user has no factor yet: enroll a TOTP factor, show its QR code,
    // then authenticate with a code from the authenticator app.
    case 'mfa_enrollment': {
      if (!data.user) return null;
      const { authenticationFactor, authenticationChallenge } =
        await workos.multiFactorAuth.createUserAuthFactor({
          userId: data.user.id,
          type: 'totp',
          totpIssuer: 'AuthKit example',
          totpUser: data.user.email,
        });
      await writePending({
        pendingAuthenticationToken,
        authenticationChallengeId: authenticationChallenge.id,
      });
      return {
        step: 'mfa-enrollment',
        qrCode: authenticationFactor.totp.qrCode,
        secret: authenticationFactor.totp.secret,
      };
    }

    // The user already has a factor: challenge it, then authenticate with a code from the app.
    case 'mfa_challenge': {
      const factor =
        data.authentication_factors?.find(({ type }) => type === 'totp') ??
        data.authentication_factors?.[0];
      if (!factor) return null;
      const challenge = await workos.multiFactorAuth.challengeFactor({
        authenticationFactorId: factor.id,
      });
      await writePending({ pendingAuthenticationToken, authenticationChallengeId: challenge.id });
      return { step: 'mfa-challenge' };
    }

    // The user belongs to several organizations: let them pick one.
    case 'organization_selection_required': {
      await writePending({ pendingAuthenticationToken });
      return { step: 'organization-selection', organizations: data.organizations ?? [] };
    }

    // The organization requires SSO: send the user to one of its connections.
    case 'sso_required': {
      await clearPending();
      return {
        step: 'sso-required',
        email: data.email,
        connections: await describeConnections(data.connection_ids),
      };
    }

    // The organization's domain policy only allows some methods: offer just those.
    case 'organization_authentication_methods_required': {
      await clearPending();
      return {
        step: 'organization-authentication-required',
        email: data.email,
        methods: data.auth_methods ?? {},
        connections: await describeConnections(data.sso_connection_ids),
      };
    }

    // Radar wants to confirm the attempt: WorkOS has emailed the user a one-time code.
    case 'radar_email_challenge': {
      await writePending({ pendingAuthenticationToken, radarChallengeId: data.radar_challenge_id });
      return { step: 'radar-email-challenge', email: data.user?.email };
    }

    // Radar wants to confirm the attempt by SMS: ask for a phone number, then send the code.
    case 'radar_sms_challenge': {
      await writePending({ pendingAuthenticationToken, userId: data.user?.id });
      return { step: 'radar-sms-challenge' };
    }

    default:
      return null;
  }
}

// Run one authentication attempt. Success ends the flow; an authentication error moves to its
// screen; any other error (such as a wrong password or code) stays on the current screen.
export async function authenticate(
  current: FlowState,
  attempt: () => Promise<AuthenticationResponse>,
): Promise<FlowState> {
  try {
    const response = await attempt();
    await clearPending();

    // This is where your application signs the user in. For example, store the session in a
    // cookie as shown in the `using-hosted-authkit/with-session` example, or request a sealed
    // session with the `session` option of the authenticate methods.
    return signedIn(response);
  } catch (error) {
    const data = errorData(error);
    return (data && (await nextStep(data, current))) ?? withError(current, messageFrom(error));
  }
}

// `stepFromError` can call WorkOS itself (to enroll or challenge an MFA factor). If that call
// fails, for example because of a network error or a rate limit, stay on the current screen with
// an error so the user can try again instead of the action failing.
export async function nextStep(data: ErrorData, current: FlowState): Promise<FlowState | null> {
  try {
    return await stepFromError(data);
  } catch (error) {
    console.error('[example] Could not prepare the next sign-in step:', error);
    return withError(current, messageFrom(error));
  }
}

export function withError(state: FlowState, error: string): FlowState {
  return state.step === 'signed-in' ? state : { ...state, error };
}
