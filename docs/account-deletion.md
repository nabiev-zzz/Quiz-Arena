# ZukkoLab account deletion

This document describes the account-deletion flow implemented for the mobile app and the external web resource.

## User entry points

- In the app: **Settings → Account & security → Delete account**.
- External web resource (also suitable for the Google Play Console account-deletion URL):  
  https://zukkolab.up.railway.app/delete-account.html
- Manual fallback for users who cannot access a verified email/phone: nabijonovfaxriyor007@gmail.com.

## API

Authenticated in-app flow:

- `POST /api/auth/account-deletion/code` — sends a one-time code to the account's verified email (preferred) or phone.
- `DELETE /api/auth/account` — requires the six-digit code in the request body.

External web flow (does not require reinstalling or logging into the app):

- `POST /api/auth/account-deletion/web-code` — accepts `{ "identifier": "verified email or phone" }`.
- `DELETE /api/auth/account-deletion/web` — accepts `{ "identifier": "...", "code": "123456" }`.

The external request endpoint returns the same generic response for unknown, blocked, unverified, or otherwise ineligible accounts to reduce account enumeration. Codes are sent only to the exact verified contact supplied. Email and SMS code services enforce expiry, attempt limits, and per-contact rate limits.

## Deletion safeguards

- Logging out only ends the device session; it does not request account deletion.
- Only a normal active user account can self-delete. An administrator account cannot be self-deleted through this endpoint.
- Deletion is blocked while an auto-renewing subscription remains active or a payment is pending. Users must cancel external Google Play subscriptions separately.
- The original user ID is replaced by a fresh non-login tombstone ID for minimal payment, wallet, subscription, and historical Battle references. The original user row is deleted, so old JWTs and delayed writes using the old ID cannot create new foreign-key records.
- Profile, contact details, authentication identifiers, push devices, learning history, AI tutor history, community content, comments, stories, direct messages, and account-owned media are removed.
- Battle matches are cancelled if still active; retained historical match rows use the pseudonymous tombstone identity and have the deleted user's score payload removed.
- Minimum financial/accounting records, ZC ledger and virtual entitlement records are retained under the tombstone identity until five full years after the latest relevant reporting year. A scheduled retention worker then removes those per-account records and replaces historical Battle references with one shared generic deleted-account identity.
- Account-owned object-storage files are queued for asynchronous deletion, including unattached files under the user's storage prefix. Failed deletions are retried.
- AI generation jobs are scrubbed and marked failed; AI tutor workers re-check account status under a database lock before writing a generated reply, preventing deleted chat history from being recreated.

## Deployment checklist

1. Apply the new TypeORM migration before exposing the API routes.
2. Confirm the API host in the website deletion page matches `EXPO_PUBLIC_API_URL` and that `https://zukkolab.up.railway.app` is included in the API CORS allowlist.
3. Deploy the API and website changes.
4. Open the external deletion page from a browser without the app installed; test email and SMS code paths with test accounts.
5. In Google Play Console, enter `https://zukkolab.up.railway.app/delete-account.html` as the account-deletion web resource and complete the Data safety deletion questions.
6. Keep the privacy policy and Data safety declarations aligned with the actual data collected and retained.

Automated tests are included for the service and CORS policy. Run the API test suite and the mobile TypeScript/build checks before merging this branch.
