# M1 backend authentication

Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `FRONTEND_ORIGIN` (exact origin without a trailing slash) alongside the existing verified TLS database settings. Missing Auth settings give 503 on auth routes. Public reads remain available.

POST `/api/auth/signup` with email, password and name, or `/api/auth/login` with email and password. Signup requires six characters. Both return only the Supabase access token and the user's id, email, name and role. Log in again after expiry. The backend does not return refresh tokens.

## Downstream integration

Import the guards from `./auth/index.js` in the HTTP handler. Run the guard after `handleAuth` binds the request and before any protected action. A null result means the guard already sent the response.

```ts
// M2 simulation
const admin = await requireAdmin(req, res);
if (!admin) return;
```

```ts
// M4 predictions, M5 chat, M6 Ask
const user = await requireAuth(req, res);
if (!user) return;
```

Use the returned `userId` for ownership. The owner's M1 override of I01 grants admins all fan capabilities. Simulation remains admin-only. Admin provisioning requires a separately authorized server-side Supabase action.

## Live schema and session checks

Read-only inspection of superover-db confirmed a UUID primary key on public.users referencing auth.users.id, unique required email, required name and a fan/admin role mirror defaulting to fan. Neither table has a custom signup/profile trigger. The postgres pooler role can insert profiles and read auth.users and auth.sessions. The owner confirmed email signup enabled, confirmation disabled and a six-character minimum.

After Supabase verifies the access token via /auth/v1/user, the backend checks the verified token's session_id against the same user's session and its not_after deadline. Missing sessions fail immediately. Admin requires exact admin in both returned app_metadata.role and current auth.users.raw_app_meta_data. Profile role never grants access.

Signup and login insert missing profiles from verified account data with ON CONFLICT (id) DO NOTHING, then confirm the profile. A failed write returns 503 without a token. Login can repair the missing profile. Duplicate signup never updates credentials or profiles.

## Limits

The body limit is 16 KiB and each provider request has a five-second timeout. Valid attempts count against separate 15-minute windows per process. Restart resets counters.

| Route | Per client | Per normalized email |
| --- | ---: | ---: |
| Signup | 5 | 3 |
| Login | 20 | 5 |

On Render, use the first valid client address supplied at the start of X-Forwarded-For under the [Render proxy contract](https://feedback.render.com/features/p/send-the-correct-x-forwarded-for). Otherwise use the socket address. Shared addresses share limits. Verify proxy behavior during deployment.

## Verification

Run `npm run typecheck`, `npm run build`, then `npm test` in packages/backend. The binary test requires a build. The offline suite uses synthetic accounts and a fake provider and profile adapter.

Live verification requires separate authorization. Use an isolated auth-only HTTP harness so the live simulator lease stays untouched. Check the working signup token and matching UUIDs, duplicate rejection, login and token reuse after restart, role changes and revocation. Record outcomes without credentials.
