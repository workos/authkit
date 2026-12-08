import { CompleteFlow } from './complete-flow';

// This example uses Next.js with React Server Components. The page itself only reads the query
// string that the OAuth / SSO callback redirects back with; the flow runs in `complete-flow.tsx`.

const CALLBACK_ERRORS: Record<string, string> = {
  invalid_state: 'The sign-in link expired or was opened in another browser. Please try again.',
  unknown_provider: 'That sign-in method is not available.',
};

export default async function CompleteSignInFlow({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { resume, error } = await searchParams;
  const callbackError = typeof error === 'string' ? (CALLBACK_ERRORS[error] ?? error) : undefined;

  return <CompleteFlow resume={resume === '1'} callbackError={callbackError} />;
}
