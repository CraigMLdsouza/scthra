# SCTHRA

SCTHRA is a swipe-first discovery app exploring science, culture, technology, history, research and art.

## Product features

- Live editorial discovery from public sources including NASA, Wikimedia, arXiv, Hacker News, museums, research publishers and open cultural collections.
- Swipe/scroll reading stream with progressive content loading.
- On-device recommendation affinity, source controls and topic presets.
- Saved/recommended reading archive with optional cloud sync.
- Shareable editorial cards.
- Procedural, content-driven audio.
- Scientific data visualisations.
- Daily World Temperature Challenge with a server-verified score and shared daily leaderboard.
- Installable PWA shell with offline access to the app pages.

## Architecture

- Static frontend: `index.html` and `temperature.html`.
- Vercel Functions: `api/game.js` and `api/profile.js`.
- PostgreSQL: Neon, accessed through `@neondatabase/serverless`.
- Weather: Open-Meteo forecast API.
- PWA: `manifest.webmanifest`, `icon.svg`, `sw.js`.

## Environment

Set `DATABASE_URL` in Vercel for Production, Preview and Development. It must be an encrypted Neon PostgreSQL connection string. Do not expose it to client-side code.

Install dependencies with `npm install`. Vercel automatically builds the `api/` serverless functions.

## Database

The Neon database contains:

- `profiles`: anonymous player IDs and public display names.
- `daily_challenges`: one UTC challenge and frozen forecast high per day.
- `daily_scores`: one verified score per player per UTC day.
- `saved_items`: cloud-synced saved reading items.
- `user_preferences`: recommendation weights and disabled source preferences.

The canonical schema is versioned in `database/schema.sql`; all statements use `CREATE TABLE IF NOT EXISTS` so they can be safely reapplied.

## API

- `GET /api/health`: database connectivity and application health check.
- `GET /api/game`: today's location and top-10 leaderboard.
- `GET /api/game?playerId=<uuid>`: today's challenge plus the current player's result.
- `POST /api/game`: submit a temperature guess; the server calculates and stores the score.
- `GET /api/profile?playerId=<uuid>`: profile, saved items, preferences and score history.
- `POST /api/profile`: update a profile, save/remove an item, or sync recommendation preferences.

## Guest profiles and privacy

The current profile system is guest-based. A random UUID is stored in the browser and is used to sync a profile across requests. It is not an authenticated account or a secure account-recovery system. Display names and daily leaderboard scores are public. Saved items and preferences are private to the unguessable guest ID but are not protected by email/OAuth authentication. Do not store sensitive personal information in a guest profile.

## Data and attribution

Weather challenge data is provided by Open-Meteo. Its API is used under the applicable free/non-commercial terms and attribution is shown in the game. The discovery stream uses third-party public APIs and feeds; each card links to its source.

## Deployment

The repository is connected to the existing Vercel project `scthra`. Merging to `main` triggers the configured production deployment.
