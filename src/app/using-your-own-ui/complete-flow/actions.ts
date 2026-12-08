'use server';

// These are Next.js server actions.
//
// If your application is a single page app (SPA) with a separate backend you will need to:
// - create a backend endpoint to handle each request
// - adapt the code below in each of those endpoints
//
// Every form in `complete-flow.tsx` posts to `continueFlow` with an `intent` field naming the
// step it completes. Each branch calls one WorkOS method and returns the next screen to show.

import {
  authenticate,
  clearPending,
  clientId,
  messageFrom,
  readPending,
  nextStep,
  workos,
  writePending,
  withError,
  type FlowState,
} from './flow';

// Remember the email address on the sign-in screen, so a wrong password does not clear it.
function keepEmail(state: FlowState, email: string): FlowState {
  return state.step === 'sign-in' ? { ...state, email } : state;
}

const expired: FlowState = {
  step: 'sign-in',
  error: 'Your sign-in attempt expired. Please sign in again.',
};

export async function continueFlow(state: FlowState, formData: FormData): Promise<FlowState> {
  const field = (name: string) => String(formData.get(name) ?? '');

  switch (field('intent')) {
    case 'password':
      return authenticate(keepEmail(state, field('email')), () =>
        workos.userManagement.authenticateWithPassword({
          clientId,
          email: field('email'),
          password: field('password'),
        }),
      );

    case 'sign-up': {
      try {
        await workos.userManagement.createUser({
          email: field('email'),
          password: field('password'),
        });
      } catch (error) {
        return withError(keepEmail(state, field('email')), messageFrom(error));
      }
      // A new user signs in straight away. Depending on your environment settings this usually
      // continues with email verification, and possibly MFA enrollment.
      return authenticate(keepEmail(state, field('email')), () =>
        workos.userManagement.authenticateWithPassword({
          clientId,
          email: field('email'),
          password: field('password'),
        }),
      );
    }

    case 'send-magic-auth': {
      try {
        // Never return the code from `createMagicAuth` to the browser: receiving the email is
        // what proves the person owns the address.
        await workos.userManagement.createMagicAuth({ email: field('email') });
      } catch (error) {
        // Logged server-side only, so the response does not reveal which addresses have accounts.
        console.error('[example] Could not create a Magic Auth code:', error);
      }
      return { step: 'magic-auth-code', email: field('email') };
    }

    case 'magic-auth':
      return authenticate(state, () =>
        workos.userManagement.authenticateWithMagicAuth({
          clientId,
          email: field('email'),
          code: field('code'),
        }),
      );

    case 'email-verification': {
      const { pendingAuthenticationToken } = await readPending();
      if (!pendingAuthenticationToken) return expired;
      return authenticate(state, () =>
        workos.userManagement.authenticateWithEmailVerification({
          clientId,
          code: field('code'),
          pendingAuthenticationToken,
        }),
      );
    }

    case 'totp': {
      const { pendingAuthenticationToken, authenticationChallengeId } = await readPending();
      if (!pendingAuthenticationToken || !authenticationChallengeId) return expired;
      return authenticate(state, () =>
        workos.userManagement.authenticateWithTotp({
          clientId,
          code: field('code'),
          authenticationChallengeId,
          pendingAuthenticationToken,
        }),
      );
    }

    case 'organization': {
      const { pendingAuthenticationToken } = await readPending();
      if (!pendingAuthenticationToken) return expired;
      return authenticate(state, () =>
        workos.userManagement.authenticateWithOrganizationSelection({
          clientId,
          organizationId: field('organizationId'),
          pendingAuthenticationToken,
        }),
      );
    }

    case 'radar-email': {
      const { pendingAuthenticationToken, radarChallengeId } = await readPending();
      if (!pendingAuthenticationToken || !radarChallengeId) return expired;
      return authenticate(state, () =>
        workos.userManagement.authenticateWithRadarEmailChallenge({
          clientId,
          code: field('code'),
          radarChallengeId,
          pendingAuthenticationToken,
        }),
      );
    }

    case 'radar-sms-send': {
      const pending = await readPending();
      if (!pending.pendingAuthenticationToken || !pending.userId) return expired;
      try {
        const { verificationId, phoneNumber } = await workos.userManagement.sendRadarSmsChallenge({
          userId: pending.userId,
          pendingAuthenticationToken: pending.pendingAuthenticationToken,
          phoneNumber: field('phoneNumber'),
        });
        await writePending({ ...pending, verificationId, phoneNumber });
        return { step: 'radar-sms-challenge', phoneNumber };
      } catch (error) {
        return withError(state, messageFrom(error));
      }
    }

    case 'radar-sms': {
      const { pendingAuthenticationToken, verificationId, phoneNumber } = await readPending();
      if (!pendingAuthenticationToken || !verificationId || !phoneNumber) return expired;
      return authenticate(state, () =>
        workos.userManagement.authenticateWithRadarSmsChallenge({
          clientId,
          code: field('code'),
          verificationId,
          phoneNumber,
          pendingAuthenticationToken,
        }),
      );
    }

    // After an OAuth or SSO redirect, the callback route stores its result with the pending
    // sign-in. The page submits this intent once to turn that result into the next screen.
    case 'resume': {
      const { redirectResult } = await readPending();
      if (!redirectResult) return state;
      if ('signedIn' in redirectResult) {
        await clearPending();
        return redirectResult.signedIn;
      }
      if ('error' in redirectResult) {
        const next = await nextStep(redirectResult.error, { step: 'sign-in' });
        if (next) return next;
        await clearPending();
        return {
          step: 'sign-in',
          error:
            redirectResult.error.message ??
            redirectResult.error.error_description ??
            'Sign-in failed. Please try again.',
        };
      }
      await clearPending();
      return { step: 'sign-in', error: redirectResult.message };
    }

    case 'start-over':
      await clearPending();
      return { step: 'sign-in' };

    default:
      return withError(state, 'Unknown action.');
  }
}
