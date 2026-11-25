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

1. Install Node.js 20.19 or later and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET`.
3. Configure the Google OAuth consent screen and add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI.
4. Run `npm install`.
5. Run `npm run db:migrate` to apply the checked-in initial migration.
6. Optionally set distinct `SEED_CREATOR_EMAIL` and `SEED_CLIPPER_EMAIL`, then run `npm run db:seed` for local test accounts/campaign data. The seed command refuses to run with `NODE_ENV=production`.
7. Run `npm run dev`.

The seeded users sign in through Google using the matching email addresses. No passwords or provider credentials are stored by the seed.

## Product behavior in this phase

- Campaign creation and editing/deletion are limited to drafts; status changes follow draft → active → paused/completed transitions.
- Campaigns are invite-only. Creators share a generated invite code; clippers must join before they can submit links.
- Clip URLs are canonicalized and globally unique. Only YouTube Shorts, TikTok, and Instagram Reels links are accepted.
- View counts are entered manually by the owning creator. Every saved verification creates a timestamped snapshot; no platform metrics are guessed or scraped.
- PostgreSQL constraints enforce non-negative view/earning values and campaign budget bounds in addition to the application checks.
- CPM calculations use decimal strings and integer cents. Budget allocation and submission approval run in a serializable database transaction; an approval that exceeds the remaining budget is rejected.
- “Mark as paid” records an external payment as completed; it does not initiate a transfer.
- TikTok short links are kept distinct from their expanded video URLs until a platform resolver is configured.

Before deploying, create a production migration, provision OAuth credentials and a managed PostgreSQL database, set a strong `AUTH_SECRET`, and add operational alerting and backups.
