# ClipPulse

ClipPulse tracks private clipping campaigns, published submissions, manual view-verification snapshots, and CPM earnings.

### YouTube simulation on staging

Use only the protected `clippulse-staging` preview, its synthetic accounts, and its dedicated Neon database. The production site keeps manual reviews. Leave `YOUTUBE_API_KEY` unset for simulation.

1. Create and activate a $5 campaign at $2.50 CPM. Join it as the test Clipper in a separate browser session.
2. Submit `https://youtube.com/shorts/CPdemo01000`. The reserved prefix plus five digits encodes a synthetic count. Use another five-digit count if that URL already exists. These links do not point to test videos provided by YouTube.
3. Check the Creator estimate of $2.50 for 1,000 test views. Approval uses the stored video ID and the locked campaign rate, ignoring any browser-supplied count. The Clipper receives a simulated $2.50 balance and the campaign retains $2.50. No money moves.
4. Try `CPdemo02000` in the same campaign. Approval should fail because $5 exceeds the remaining $2.50.

Ordinary YouTube links never fall back to invented counts. The optional server-side API reader displays a public count on creator review and on retry. It does not establish ownership, validate Shorts format, detect fraudulent traffic, or feed the ledger. Review [YouTube's developer policies](https://developers.google.com/youtube/terms/developer-policies) before any use of live data. Keep demo credentials and simulated approvals out of production.

## Private beta access

New Google accounts need an invitation. An empty or missing `BETA_INVITED_EMAILS` blocks all new registrations. Already linked Google accounts keep access. Campaign codes only grant campaign membership after sign-in.

1. Ask each person privately for the exact Google email they will use.
2. In the ClipPulse Vercel project, set `BETA_INVITED_EMAILS` for **Production** to the full comma-separated list of pending invitations. Keep addresses out of Git and public posts. For local development use an ignored .env file.
3. Redeploy the release containing the invite check for changes to take effect. Share the sign-in link privately. Each invitee can choose either role at onboarding.

Matching ignores case and surrounding whitespace. There are no domain wildcards. Removing an unused address and redeploying cancels that invitation. Removing it after signup does not revoke the account.

## Project layout

```text
prisma/
  schema.prisma       PostgreSQL models, relations, indexes, and unique normalized links
  seed.ts             Opt-in local development data
src/
  app/
    actions.ts        Validated, role-checked server actions and budget transactions
    creator/          Campaign management and submission review
    clipper/          Campaign discovery and submission/payout history
    api/auth/          Auth.js route handlers
    onboarding/        First-login role selection
  components/          Shared dashboard UI
  lib/
    domain/            URL normalization and integer-cent CPM calculations
    prisma.ts          Prisma client singleton
  auth.ts              Auth.js database sessions and Google sign-in
```

## Local setup

1. Install Node.js 22.17 or later in the 22.x series and PostgreSQL.
2. Copy `.env.example` to `.env` and set `AUTH_URL`, `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET`.
3. Configure the Google OAuth consent screen and add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI.
4. Run `npm ci`.
5. Run `npm run db:migrate` to apply the checked-in initial migration.
6. Optionally set distinct `SEED_CREATOR_EMAIL` and `SEED_CLIPPER_EMAIL`, then run `npm run db:seed` for local test accounts/campaign data. The seed command refuses to run with `NODE_ENV=production`.
7. Run `npm run dev`.

For interactive demo accounts, sign in with each Google account before seeding. Auth.js blocks automatic linking to a pre-existing email. The local seed updates the roles of matching accounts.

## Product behavior in this phase

- Campaign creation and editing/deletion are limited to drafts; status changes follow draft → active → paused/completed transitions.
- Campaigns are invite-only. Creators share a generated invite code; clippers must join before they can submit links.
- Clip URLs are canonicalized and globally unique. Only YouTube Shorts, TikTok, and Instagram Reels links are accepted.
- View counts are entered manually by the owning creator. The first approval and each increase create a timestamped snapshot. Repeating the same approved count leaves the history unchanged.
- PostgreSQL constraints enforce non-negative view/earning values and campaign budget bounds in addition to the application checks.
- CPM calculations use decimal strings and integer cents. A transaction locks the submission and campaign before reading the balance. Reviews sharing a budget wait for each other. An approval that exceeds the remaining budget is rejected.
- “Mark as paid” records an external payment without moving money. The server checks ownership, status, verified views and amount in one conditional update. Duplicate requests for an identical paid snapshot are safe to repeat. Reconcile external payments separately before retrying any actual transfer.
- TikTok short links are kept distinct from their expanded video URLs until a platform resolver is configured.

## Release checks

Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run typecheck` and `npm run test:e2e` with Node 22. The build requires a DATABASE_URL value and can use `postgresql://localhost:5432/build_only` without connecting. Supply the real connection string at runtime.

The browser suite needs Chrome and the PostgreSQL server tools on PATH or in PG_BIN. On Windows set `$env:PG_BIN = 'C:\Program Files\PostgreSQL\17\bin'` in PowerShell. Run as an unprivileged user with ports 3219 and 55437 free. The suite uses the last production build, initializes a disposable PostgreSQL cluster, applies the migrations and checks the database. It replaces Google discovery, consent and token exchange only inside the test processes. Real Google credentials are unnecessary for CI.

Run `npm audit --omit=dev` for production dependency advisories. The local browser suite checks role redirects, private campaign visibility, session revocation, concurrent approvals, stale payment forms and five simultaneous payment requests. A test-only database trigger counts payment updates. The load check makes 120 signed-in dashboard requests across two accounts with 12 concurrent workers and 12 additional dashboard observers. All observers must display a campaign pause. Establish hosting capacity separately with representative account sizes and traffic in staging.

After the tests, the runner uses pg_dump, createdb, pg_restore and psql from the same PostgreSQL installation to restore the disposable fixture and compare the ledger. Production backups and provider recovery settings require separate verification.

## Vercel production

The production origin is https://clippulse-nine.vercel.app. Its Google web client uses the exact redirect URI `https://clippulse-nine.vercel.app/api/auth/callback/google`. The client belongs to the shared Google project `clipify-ca9bb`. Avoid changing project-wide branding or audience settings without checking the other clients.

Neon supplies the pooled DATABASE_URL for app traffic and DATABASE_URL_UNPOOLED for Prisma CLI operations. Both are production-only. The Vercel build runs migrations and database checks after compilation on production deployments. Review migration safety before deployment because the previous version can still serve traffic while migrations run. Use a separate database and OAuth credentials for any previews. Do not copy the production database credentials into a preview or local test environment.

## Production rollout

1. Provision PostgreSQL with verified TLS and automated backups. Test a restore, then review the migrations and take a backup before applying changes. Never seed production.
2. Set DATABASE_URL, AUTH_URL (the public HTTPS origin), AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and AUTH_SECRET in the deployment secret manager. Generate AUTH_SECRET with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Keep it stable across instances.
3. Register the exact public origin followed by `/api/auth/callback/google` as the Google redirect URI. Check the consent screen audience and publish status. Allow only the canonical host at the reverse proxy.
4. Run `npm run db:deploy` once per release with migration permissions. Run `npm run check:production` with runtime settings to validate configuration, database reads and migration status. This check cannot authenticate Google credentials.
5. Start with `npm start` behind HTTPS. With two verified Google accounts, check first login, both roles, private campaign access, sign-out and returning login. Confirm each account retains its role. Monitor callback failures, database errors and server failures. Keep the previous compatible build available for rollback.

## Live dashboard updates

The Creator and Clipper dashboards subscribe to the authenticated `/api/dashboard/events` stream. PostgreSQL triggers notify the affected accounts after each transaction commits. Before sending a fresh dashboard snapshot, the server checks the session, account and role again. It uses the same account-specific queries as the initial page. If the session is revoked the server requests a page refresh and closes the stream.

Use a direct PostgreSQL session for LISTEN. Set `DATABASE_URL_UNPOOLED` when `DATABASE_URL` uses a transaction pooler. Each active server instance shares one listener among connected tabs. Streams rotate after 90–105 seconds to recheck sessions. The browser reconnects automatically and refreshes on reconnect or tab return. During stream errors the dashboard falls back to a 10-second refresh interval.

Hidden or frozen dashboards close their streams and stop polling. Returning to the tab or refocusing a visible window requests fresh data immediately, bypassing the notification timer. The first stream message checks again for updates committed during reconnection.

The browser test checks that submissions, earnings changes, budget exhaustion and payment status propagate across two independent sessions without a manual refresh. It simulates returning to both dashboards and recording a payment while the Clipper tab is hidden. For deployments, verify both dashboards are running the new build before testing.

## Operations

The capacity runner defaults to HTTP/1.1 with 500 live streams open before the page burst. For the separate first-visit scenario, also set `CLIPPULSE_HTTP2=1` and `CLIPPULSE_SIGN_IN_FIRST=1`. Each simulated user gets a separate, unencrypted loopback HTTP/2 connection. Users visit the sign-in page in batches of 25 and receive synthetic database sessions. The runner then requests all 500 dashboards concurrently on those connections before opening the event streams. No dashboard is prefetched. The sign-in page, Google authentication, TLS, internet latency and client rendering are excluded from the dashboard response times.

Use `CLIPPULSE_HTTP2=1` alone to measure HTTP/2 with existing live streams. This comparison uses a local Next.js HTTP/2 adapter instead of `next start`, so report the scenarios separately. Neither HTTP/2 test changes the deployment's web server or contacts a hosted database. Unset these flags after testing.

After authentication, `/` renders the signed-in user's dashboard directly. The explicit `/creator` and `/clipper` routes still redirect accounts with the other role. To benchmark first visits to `/`, set `CLIPPULSE_LANDING=1` for a separate capacity run. Leave it unset for the direct dashboard benchmark. The test server marks when Node receives each request. Dispatch, time to response headers and body transfer are reported separately. Their percentiles cannot be added. Use the full dashboard response percentile to assess the latency goal.

GitHub Actions runs `.github/workflows/uptime.yml` twice an hour and supports manual runs. It checks production readiness and the sign-in page, retrying twice before failing. Verify failed-run notifications in GitHub. The probe does not complete an OAuth login. Readiness checks are shared for 15 seconds per instance and return only a status. On failure, check Vercel logs and Neon availability before rolling back a release.

For the capacity exercise, set `CLIPPULSE_CAPACITY=500` when running `npm run test:e2e` after building. The runner creates an isolated cluster with 100 creators, 400 clippers and 2,000 submissions. It opens 500 local streams and requests all dashboards concurrently three times. It checks account isolation, campaign state and session revocation. Report full HTML response times separately from live snapshot delivery. Neither includes browser rendering. The default is one server process. Set `CLIPPULSE_INSTANCES` to 2, 4, 6 or 8 to distribute requests across local processes sharing the same database. Unset both variables for regular tests. Repeat on representative infrastructure before committing to a traffic target.

For a recovery drill, use Neon Backup & Restore on main. Preview a known historical timestamp. Compare submission counts, earnings, paid statuses and remaining budgets with independent records. For a cutover, pause writes and reconcile external payments made after the recovery point before reopening. Do not overwrite main during a drill.
