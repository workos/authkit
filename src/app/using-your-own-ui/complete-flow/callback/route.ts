import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import {
  BASE_PATH,
  STATE_COOKIE,
  clientId,
  errorData,
  messageFrom,
  signedIn,
  trimErrorData,
  workos,
  writePending,
} from '../flow';

// This is a Next.js Route Handler. WorkOS redirects here after an OAuth or SSO sign-in.
//
// The authorization code exchange can fail with the same authentication errors as any other
// method (for example `email_verification_required`, `mfa_challenge` or
// `organization_selection_required`). The result is stored with the pending sign-in and the page
// picks it up, so OAuth and SSO users go through exactly the same screens as everyone else.

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STATE_COOKIE)?.value;
  cookieStore.delete({ name: STATE_COOKIE, path: BASE_PATH });

  const flowUrl = new URL(BASE_PATH, request.url);

  // The user cancelled, or the provider returned an error.
  if (params.get('error')) {
    flowUrl.searchParams.set('error', params.get('error_description') || params.get('error')!);
    return NextResponse.redirect(flowUrl);
  }

  if (!expectedState || params.get('state') !== expectedState) {
    flowUrl.searchParams.set('error', 'invalid_state');
    return NextResponse.redirect(flowUrl);
  }

  try {
    const response = await workos.userManagement.authenticateWithCode({
      clientId,
      code: params.get('code') || '',
    });

    // In a real application, sign the user in here (set your session cookie) and redirect to
    // your app. This example hands the result to the page so it can display it.
    await writePending({ redirectResult: { signedIn: signedIn(response) } });
  } catch (error) {
    const data = errorData(error);
    await writePending({
      redirectResult: data ? { error: trimErrorData(data) } : { message: messageFrom(error) },
    });
  }

  flowUrl.searchParams.set('resume', '1');
  return NextResponse.redirect(flowUrl);
}
