<p align="center">
    <img src="https://github.com/workos/authkit/assets/896475/9fa7a91e-f5a8-4922-96fb-20a7b478d075" width="72" />
    <h1 align="center">Using AuthKit with your own UI</h1>
    <p align="center">How to use AuthKit with your own frontend using headless User Management APIs</p>
    <p align="center"><strong><a href="#examples">View the examples</a></strong>&nbsp;&nbsp;·&nbsp;&nbsp;<strong><a href="https://workos.com/docs/user-management">Explore the docs ↗</a></strong></p>
    <br><br><br>
</p>

## Setup

First, ensure you have set up the [environment variables](/#environment-variables) and [redirects](/#redirects).

For each example, you will need to ensure the applicable authentication method is enabled in your WorkOS dashboard. To do so navigate to **Authentication** and edit the applicable authentication method and ensure it is set to **Enabled**.

For the Google OAuth and Microsoft OAuth examples, WorkOS provides demo app credentials to use in your WorkOS staging environment. This allows you to test these authentication flows without having to set up your own OAuth apps.

## Examples

### Complete sign-in flow

- [Complete sign-in flow](./complete-flow/complete-flow.tsx)

The examples below each show one API call. A real sign-in screen also has to handle the
[authentication errors](https://workos.com/docs/reference/authkit/authentication-errors) that any
of those calls can return, such as when the user must verify their email, enroll in or complete
MFA, pick an organization, or sign in through their organization's SSO connection.

The complete flow puts it all together: it signs users in with email + password, Magic Auth,
OAuth, or SSO, and handles every authentication error by moving to the right screen.

| Authentication error                           | Screen                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| `email_verification_required`                  | Enter the code WorkOS emailed to the user                           |
| `mfa_enrollment`                               | Scan a TOTP QR code, then enter a code from the authenticator app   |
| `mfa_challenge`                                | Enter a code from the authenticator app                             |
| `organization_selection_required`              | Choose one of the user's organizations                              |
| `sso_required`                                 | Continue with one of the organization's SSO connections             |
| `organization_authentication_methods_required` | Choose one of the sign-in methods the organization allows           |
| `radar_email_challenge`                        | Enter the code WorkOS emailed to the user                           |
| `radar_sms_challenge`                          | Enter a phone number, then the code sent to it                      |

The files are split so that you only need to restyle the screens:

- [`complete-flow.tsx`](./complete-flow/complete-flow.tsx) renders one screen per step. This is
  the file to skin.
- [`actions.ts`](./complete-flow/actions.ts) has one server action that completes each step.
- [`flow.ts`](./complete-flow/flow.ts) maps each authentication error to its screen. The pending
  authentication token from the error stays on the server and is never sent to the browser; the
  browser only gets a random ID for it in an HTTP-only cookie. The example keeps pending sign-ins
  in memory, so use your database or a shared cache in production.
- [`authorize`](./complete-flow/authorize/route.ts) and [`callback`](./complete-flow/callback/route.ts)
  start and finish OAuth and SSO sign-ins. Errors from the callback go through the same screens.

To try it, add this redirect in your WorkOS dashboard:

```bash
http://localhost:3000/using-your-own-ui/complete-flow/callback
```

Then turn on the features you want to see in your WorkOS dashboard. For example, require email
verification or MFA under **Authentication**, add the user to more than one organization to see
organization selection, or require SSO for an organization's domain. If your environment does not
send the email verification email for you, send the code yourself as described in the
[email verification error](https://workos.com/docs/reference/authkit/authentication-errors)
reference. Radar challenges only appear in environments that have Radar for User Management.

On success, the example shows the signed-in user. In your application, create the session at that
point instead; see the comment in `authenticate()` in [`flow.ts`](./complete-flow/flow.ts).

### Sign-up

- [Email + Password](./sign-up/email-password/page.tsx)
- [Magic Auth](./sign-up/magic-auth/page.tsx)

### Sign-in

- [Email + Password](./sign-in/email-password/page.tsx)
- [Magic Auth](./sign-in/magic-auth/page.tsx)
- [Google OAuth](./sign-in/google-oauth/page.tsx)
- [Microsoft OAuth](./sign-in/microsoft-oauth/page.tsx)
- [Single Sign-On](./sign-in/sso/page.tsx)

For the Single Sign-On example, you will need to create an organization in your WorkOS dashboard. Navigate to **Organizations** and then **Create organization**. Enter a name for this organization, and optionally add a domain that the members will use to sign in. You will also need to create a Single Sign-On connection in the WorkOS dashboard for this organization. On this organization's detail page, navigate to the authentication section, find **Single Sign-On**. For the purposes of this example, we will use the **Configure Manually** feature to create a new connection. This requires you to have access to an identity provider (IdP) for testing such as Entra ID (Azure AD), Google Workspace, or Okta.

You will also need to copy the **Organization ID** from the organization you created with the active Single Sign-On connection. This is located below the organization's name on its detail page (beginning with `org_`). Copy it and add it to your `.env.local` file.

```bash
SSO_ENABLED_ORGANIZATION_ID="<your Organization ID>"
```

### Other

- [Multi-Factor Auth](./mfa/page.tsx)
- [Verify email](./verify-email/page.tsx)
- [Reset password](./reset-password/page.tsx)
- [Users table](./users-table/page.tsx)
- [Update user](./update-user/page.tsx)

For the Reset password example, WorkOS sends the password reset email for you, and the link it
contains points at a URL you configure per environment rather than one passed in the API call.
In your WorkOS dashboard, open your environment's AuthKit authentication settings and set the
password reset URL to:

```bash
http://localhost:3000/using-your-own-ui/reset-password
```

Until that is set, the emailed link will not return to this example. The reset token is
deliberately never shown in the app — receiving the email is what proves the person owns the
address, so the token only ever travels that way.
