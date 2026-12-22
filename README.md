# ClipPulse

ClipPulse tracks private clipping campaigns, published submissions, manual view-verification snapshots, and CPM earnings.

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
- View counts are entered manually by the owning creator. Every saved verification creates a timestamped snapshot; no platform metrics are guessed or scraped.
- PostgreSQL constraints enforce non-negative view/earning values and campaign budget bounds in addition to the application checks.
- CPM calculations use decimal strings and integer cents. Budget allocation and submission approval run in a serializable database transaction; an approval that exceeds the remaining budget is rejected.
- “Mark as paid” records an external payment as completed; it does not initiate a transfer.
- TikTok short links are kept distinct from their expanded video URLs until a platform resolver is configured.

## Release checks

Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run typecheck` and `npm run test:e2e` with Node 22. The build requires a DATABASE_URL value and can use `postgresql://localhost:5432/build_only` without connecting. Supply the real connection string at runtime.

The browser suite needs Chrome and the PostgreSQL server tools on PATH or in PG_BIN. On Windows set `$env:PG_BIN = 'C:\Program Files\PostgreSQL\17\bin'` in PowerShell. Run as an unprivileged user with ports 3219 and 55437 free. The suite uses the last production build, initializes a disposable PostgreSQL cluster, applies the migrations and checks the database. It replaces Google discovery, consent and token exchange only inside the test processes. Real Google credentials are unnecessary for CI.

## Vercel production

The production origin is https://clippulse-nine.vercel.app. Its Google web client uses the exact redirect URI `https://clippulse-nine.vercel.app/api/auth/callback/google`. The client belongs to the shared Google project `clipify-ca9bb`. Avoid changing project-wide branding or audience settings without checking the other clients.

Neon supplies the pooled DATABASE_URL for app traffic and DATABASE_URL_UNPOOLED for Prisma CLI operations. Both are production-only. The Vercel build runs migrations and database checks after compilation on production deployments. Review migration safety before deployment because the previous version can still serve traffic while migrations run. Use a separate database and OAuth credentials for any previews. Do not copy the production database credentials into a preview or local test environment.

## Production rollout

1. Provision PostgreSQL with verified TLS and automated backups. Test a restore, then review the migrations and take a backup before applying changes. Never seed production.
2. Set DATABASE_URL, AUTH_URL (the public HTTPS origin), AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and AUTH_SECRET in the deployment secret manager. Generate AUTH_SECRET with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Keep it stable across instances.
3. Register the exact public origin followed by `/api/auth/callback/google` as the Google redirect URI. Check the consent screen audience and publish status. Allow only the canonical host at the reverse proxy.
4. Run `npm run db:deploy` once per release with migration permissions. Run `npm run check:production` with runtime settings to validate configuration, database reads and migration status. This check cannot authenticate Google credentials.
5. Start with `npm start` behind HTTPS. With two verified Google accounts, check first login, both roles, private campaign access, sign-out and returning login. Confirm each account retains its role. Monitor callback failures, database errors and server failures. Keep the previous compatible build available for rollback.
