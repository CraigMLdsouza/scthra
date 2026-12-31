# SCTHRA

SCTHRA is a knowledge discovery archive and community focused on clear explanations, credible sources and ideas worth understanding.

**Ownership:** SCTHRA is owned and operated by **VAIIBU**, its parent business. VAIIBU is an India-registered sole proprietorship, not a separately incorporated company.

## Product

- Discovery stream covering science, culture, technology, history, research and art.
- Community knowledge cards with citations and optional remote image URLs.
- Human editorial review, contributor revision flow, reports and moderation.
- Member profiles, privacy settings, follows, likes, comments and notifications.
- Daily World Temperature Challenge as a secondary feature.
- Installable PWA shell with offline fallback for public static pages.

## Architecture and cost profile

- Static frontend: HTML, CSS and browser JavaScript.
- Website and serverless API hosting: Vercel.
- Database: Neon PostgreSQL through `@neondatabase/serverless`.
- Authentication: Supabase Auth with Google OAuth.
- Weather data: Open-Meteo.
- Remote card images are rendered from their existing HTTPS host; SCTHRA does not upload or store copies.
- Moderator application notifications use a native `mailto:` draft. The applicant reviews and sends it from their email application; no transactional email provider or API key is needed.

The project is intentionally dependency-light. It does not add a paid analytics service, email provider, object-storage bucket, image-transformation pipeline, queue or scheduled job. It can operate on provider free tiers while usage stays within their quotas. Provider limits and pricing can change, and the account billing tier must be checked in each provider dashboard.

## Environment

Set these values in Vercel:
- `DATABASE_URL`: encrypted Neon PostgreSQL connection string.
- `SUPABASE_URL`: Supabase project URL.
- `SUPABASE_ANON_KEY`: Supabase publishable/anon client key, not a service-role secret.
- `SCTHRA_MODERATOR_EMAILS`: comma-separated owner/admin email addresses.

Never expose `DATABASE_URL` or a service-role key in browser code. Google OAuth must be configured in Supabase with the production redirect URL allowlisted.

## Public policies

- `/about.html`
- `/terms.html`
- `/privacy.html`
- `/cookies.html`
- `/community-guidelines.html`
- `/acceptable-use.html`
- `/copyright.html`
- `/data-requests.html`
- `/security.html`
- `/contact.html`

The Privacy Notice describes Google/Supabase authentication, Neon records, Vercel hosting, public member content and external source/image requests. Data access, correction and deletion requests use the published contact process. The policies are operational disclosures, not a legal certification; the Operator should review them and its actual practices with India-qualified counsel.

## Deployment

The repository is connected to the existing Vercel project `scthra`. Commits to `main` trigger a production deployment. The project uses static delivery and Vercel serverless functions; no build step or additional framework is required.
