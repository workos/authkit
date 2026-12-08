'use client';

import * as React from 'react';
import { startTransition, useActionState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { continueFlow } from './actions';
import type { AuthMethods, Connection, FlowState } from './flow';

// This is the only file you need to restyle. Each `step` returned by the server is one screen:
// skin the screens, and the server actions take care of which screen comes next.
//
// This example uses Next.js server actions to call functions on the server side.
// If your application is a single page app (SPA), you will need to:
// - handle the form submission in `<form onSubmit>`
// - make an API call to your backend (e.g using `fetch`) that returns the next step

const BASE_PATH = '/using-your-own-ui/complete-flow';

const OAUTH_PROVIDERS: { method: keyof AuthMethods; provider: string; label: string }[] = [
  { method: 'google_oauth', provider: 'google', label: 'Continue with Google' },
  { method: 'microsoft_oauth', provider: 'microsoft', label: 'Continue with Microsoft' },
  { method: 'github_oauth', provider: 'github', label: 'Continue with GitHub' },
  { method: 'apple_oauth', provider: 'apple', label: 'Continue with Apple' },
];

export function CompleteFlow({
  resume,
  callbackError,
}: {
  resume: boolean;
  callbackError?: string;
}) {
  const [state, dispatch, isPending] = useActionState(continueFlow, {
    step: 'sign-in',
    error: callbackError,
  } as FlowState);

  // Coming back from an OAuth or SSO redirect: ask the server what the callback found.
  const resumed = useRef(false);
  useEffect(() => {
    if (!resume || resumed.current) return;
    resumed.current = true;
    window.history.replaceState(null, '', BASE_PATH);
    const formData = new FormData();
    formData.set('intent', 'resume');
    startTransition(() => dispatch(formData));
  }, [resume, dispatch]);

  if (resume && isPending && state.step === 'sign-in') {
    return <Screen title="Signing you in…" />;
  }

  return (
    <Screen title={TITLES[state.step]} error={'error' in state ? state.error : undefined}>
      <Step state={state} dispatch={dispatch} isPending={isPending} />
    </Screen>
  );
}

const TITLES: Record<FlowState['step'], string> = {
  'sign-in': 'Sign in',
  'magic-auth-code': 'Check your email',
  'email-verification': 'Verify your email',
  'mfa-enrollment': 'Set up two-factor authentication',
  'mfa-challenge': 'Two-factor authentication',
  'organization-selection': 'Choose an organization',
  'sso-required': 'Single Sign-On required',
  'organization-authentication-required': 'Choose a sign-in method',
  'radar-email-challenge': 'Confirm it’s you',
  'radar-sms-challenge': 'Confirm it’s you',
  'signed-in': 'Signed in',
};

function Step({
  state,
  dispatch,
  isPending,
}: {
  state: FlowState;
  dispatch: (formData: FormData) => void;
  isPending: boolean;
}) {
  switch (state.step) {
    case 'sign-in':
      return (
        <>
          <PasswordForm email={state.email} dispatch={dispatch} isPending={isPending} />
          <MagicAuthForm dispatch={dispatch} isPending={isPending} />
          <OAuthLinks />
        </>
      );

    case 'magic-auth-code':
      return (
        <>
          <p>If {state.email} has an account, we sent a sign-in code to it.</p>
          <CodeForm
            intent="magic-auth"
            label="Enter the code from the email"
            dispatch={dispatch}
            isPending={isPending}
          >
            <input type="hidden" name="email" value={state.email} />
          </CodeForm>
          <StartOver dispatch={dispatch} />
        </>
      );

    // email_verification_required
    case 'email-verification':
      return (
        <>
          <p>We sent a verification code to {state.email ?? 'your email address'}.</p>
          <CodeForm
            intent="email-verification"
            label="Enter the code from the email"
            dispatch={dispatch}
            isPending={isPending}
          />
          <StartOver dispatch={dispatch} />
        </>
      );

    // mfa_enrollment
    case 'mfa-enrollment':
      return (
        <>
          <p>Scan this QR code with your authenticator app.</p>
          <Image
            src={state.qrCode}
            width={160}
            height={160}
            alt="QR code for your authenticator app"
          />
          <p>
            Or enter this key manually: <code>{state.secret}</code>
          </p>
          <CodeForm
            intent="totp"
            label="Enter the code from your app"
            dispatch={dispatch}
            isPending={isPending}
          />
          <StartOver dispatch={dispatch} />
        </>
      );

    // mfa_challenge
    case 'mfa-challenge':
      return (
        <>
          <CodeForm
            intent="totp"
            label="Enter the code from your authenticator app"
            dispatch={dispatch}
            isPending={isPending}
          />
          <StartOver dispatch={dispatch} />
        </>
      );

    // organization_selection_required
    case 'organization-selection':
      return (
        <>
          {state.organizations.map((organization) => (
            <form key={organization.id} action={dispatch}>
              <input type="hidden" name="intent" value="organization" />
              <input type="hidden" name="organizationId" value={organization.id} />
              <button type="submit" disabled={isPending}>
                {organization.name}
              </button>
            </form>
          ))}
          <StartOver dispatch={dispatch} />
        </>
      );

    // sso_required
    case 'sso-required':
      return (
        <>
          <p>Your organization requires you to sign in with Single Sign-On.</p>
          <SsoLinks connections={state.connections} email={state.email} />
          <StartOver dispatch={dispatch} />
        </>
      );

    // organization_authentication_methods_required
    case 'organization-authentication-required':
      return (
        <>
          <p>Your organization only allows the sign-in methods below.</p>
          {state.methods.password && (
            <PasswordForm email={state.email} dispatch={dispatch} isPending={isPending} />
          )}
          {state.methods.magic_auth && (
            <MagicAuthForm email={state.email} dispatch={dispatch} isPending={isPending} />
          )}
          <OAuthLinks methods={state.methods} email={state.email} />
          <SsoLinks connections={state.connections} email={state.email} />
          <StartOver dispatch={dispatch} />
        </>
      );

    // radar_email_challenge
    case 'radar-email-challenge':
      return (
        <>
          <p>We sent a one-time code to {state.email ?? 'your email address'}.</p>
          <CodeForm
            intent="radar-email"
            label="Enter the code from the email"
            dispatch={dispatch}
            isPending={isPending}
          />
          <StartOver dispatch={dispatch} />
        </>
      );

    // radar_sms_challenge
    case 'radar-sms-challenge':
      return (
        <>
          {state.phoneNumber ? (
            <>
              <p>We sent a one-time code to {state.phoneNumber}.</p>
              <CodeForm
                intent="radar-sms"
                label="Enter the code from the text message"
                dispatch={dispatch}
                isPending={isPending}
              />
            </>
          ) : (
            <form action={dispatch}>
              <input type="hidden" name="intent" value="radar-sms-send" />
              <div>
                <label htmlFor="phoneNumber">Phone number</label>
                <input
                  type="tel"
                  name="phoneNumber"
                  id="phoneNumber"
                  autoComplete="tel"
                  placeholder="+15555550123"
                  autoFocus
                  required
                />
              </div>
              <button type="submit" disabled={isPending}>
                Send code
              </button>
            </form>
          )}
          <StartOver dispatch={dispatch} />
        </>
      );

    case 'signed-in':
      return (
        <>
          <p>
            You are signed in as {state.user.email}
            {state.organizationId ? ` in organization ${state.organizationId}` : ''}.
          </p>
          <StartOver dispatch={dispatch} label="Sign in again" />
          <pre>{JSON.stringify(state, null, 2)}</pre>
        </>
      );
  }
}

function Screen({
  title,
  error,
  children,
}: {
  title: string;
  error?: string;
  children?: React.ReactNode;
}) {
  return (
    <main>
      <h1>{title}</h1>
      {error && <p role="alert">{error}</p>}
      {children}
    </main>
  );
}

function PasswordForm({
  email,
  dispatch,
  isPending,
}: {
  email?: string;
  dispatch: (formData: FormData) => void;
  isPending: boolean;
}) {
  return (
    <form action={dispatch}>
      <div>
        <label htmlFor="email">Email</label>
        <input
          type="email"
          name="email"
          id="email"
          defaultValue={email}
          autoCapitalize="off"
          autoComplete="username"
          autoFocus
          required
        />
      </div>

      <div>
        <label htmlFor="password">Password</label>
        <input
          type="password"
          name="password"
          id="password"
          autoCapitalize="off"
          autoComplete="current-password"
          required
        />
      </div>

      <button type="submit" name="intent" value="password" disabled={isPending}>
        Sign in
      </button>
      <button type="submit" name="intent" value="sign-up" disabled={isPending}>
        Create account
      </button>
    </form>
  );
}

function MagicAuthForm({
  email,
  dispatch,
  isPending,
}: {
  email?: string;
  dispatch: (formData: FormData) => void;
  isPending: boolean;
}) {
  return (
    <form action={dispatch}>
      <input type="hidden" name="intent" value="send-magic-auth" />
      <div>
        <label htmlFor="magic-auth-email">Get a sign-in code by email</label>
        <input
          type="email"
          name="email"
          id="magic-auth-email"
          defaultValue={email}
          autoCapitalize="off"
          autoComplete="username"
          required
        />
      </div>
      <button type="submit" disabled={isPending}>
        Email me a code
      </button>
    </form>
  );
}

function CodeForm({
  intent,
  label,
  dispatch,
  isPending,
  children,
}: {
  intent: string;
  label: string;
  dispatch: (formData: FormData) => void;
  isPending: boolean;
  children?: React.ReactNode;
}) {
  return (
    <form action={dispatch}>
      <input type="hidden" name="intent" value={intent} />
      <div>
        <label htmlFor="code">{label}</label>
        <input
          type="text"
          name="code"
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="^\d{6}$"
          autoFocus
          required
        />
      </div>
      {children}
      <button type="submit" disabled={isPending}>
        Continue
      </button>
    </form>
  );
}

function OAuthLinks({ methods, email }: { methods?: AuthMethods; email?: string }) {
  const providers = OAUTH_PROVIDERS.filter(({ method }) => !methods || methods[method]);
  if (providers.length === 0) return null;

  return (
    <ul>
      {providers.map(({ provider, label }) => (
        <li key={provider}>
          <a href={authorizeUrl({ provider, email })}>{label}</a>
        </li>
      ))}
    </ul>
  );
}

function SsoLinks({ connections, email }: { connections: Connection[]; email?: string }) {
  if (connections.length === 0) return null;

  return (
    <ul>
      {connections.map((connection) => (
        <li key={connection.id}>
          <a href={authorizeUrl({ connection: connection.id, email })}>
            Continue with {connection.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

function StartOver({
  dispatch,
  label = 'Start over',
}: {
  dispatch: (formData: FormData) => void;
  label?: string;
}) {
  return (
    <form action={dispatch}>
      <input type="hidden" name="intent" value="start-over" />
      <button type="submit">{label}</button>
    </form>
  );
}

function authorizeUrl(params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  return `${BASE_PATH}/authorize?${search}`;
}
