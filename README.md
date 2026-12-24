# Boss of Earth

Round 1 history is available through **View Round 1 Results** during the final
and after completion. The responsive modal loads `/api/results?gameId=...` only
when opened and retains the result for subsequent opens. Successful public
results are browser-cached for five minutes and CDN-cached for one hour with
stale-while-revalidate; errors are non-cacheable. The read-only endpoint uses
existing Round 1 tallies and stored finalists, preserves the existing tie order,
and fills in zero-vote leaders in the same roster order used for qualification.
Final rankings include zero-vote finalists. No break, timing change, database
migration, or data rewrite is involved.

195 world leaders, one planet. A 12-hour world round, then the top 10 fight a 12-hour final.

## Run it on your computer

For local Turnstile testing use `npm run dev:local`. This binds to loopback and
forces `DATABASE_URL` empty in the child process before Next loads env files,
so database access uses local `.localdb` PGlite, never Neon. Use
`npm run build:local` for a production build with the same database isolation.
These commands do not edit your env files. Tests use isolated in-memory PGlite
and mocked Siteverify responses without loading project secrets.

Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in `.env.local`.
The secret is used only server-side. The widget loads only for an eligible
ballot after personal vote state is known. Each vote attempt needs verification;
expired tokens, provider errors, and rejected votes offer fresh verification.
Siteverify consumes real tokens once; responses are never cached.

Production requires real keys and an HTTPS `NEXT_PUBLIC_SITE_URL` whose hostname
exactly matches the widget hostname. Action must be `vote`. Missing configuration
fails closed. Official Cloudflare dummy keys are accepted only in local
`NODE_ENV=development` (not on Vercel), and still go through Siteverify. Dummy
responses use `example.com` and omit action, so those checks are relaxed only
for that development mode. Dummy keys do not simulate real token replay semantics;
use Cloudflare's spent-token test secret to exercise the rejection flow. See
[Cloudflare testing keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
and [server verification](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

```bash
npm install
npm run dev
```

Open http://localhost:3000. No database setup needed: a local one is created and a game starts by itself.
At http://localhost:3000/admin (key: `admin`) you can add fake votes and skip to the end of a round to see the final and the winner screen.

## Put it live

1. Push this folder to GitHub and import it in Vercel.
2. Create a Postgres database (Neon or Supabase) and copy its pooled connection string.
3. Add the variables from `.env.example` in Vercel, then deploy. Tables are created on first load.
4. Go to `/admin` on your live site, enter your `ADMIN_KEY` and press **Start new game**. The 12 hours begin then, or at the time you set.

## Production traffic and cache verification

`GET /api/state` returns only `phase`, `gameId`, `now`, `endsAt`, `tallies`,
`totalVotes`, `finalists`, and `winner`. It does not read cookies or look up a
visitor's vote. The shared cache is Vercel's CDN, not process memory. Successful
responses use these headers (also verified against a local production build):

```text
Cache-Control: public, max-age=0, must-revalidate
CDN-Cache-Control: public, s-maxage=5, stale-while-revalidate=5
Vercel-CDN-Cache-Control: public, s-maxage=5, stale-while-revalidate=5
```

The public response has no `Set-Cookie`; its Next.js `Vary` header contains router
headers and `Accept-Encoding`, not `Cookie` or `*`. This makes successful GETs
eligible for Vercel caching: five seconds fresh, then up to five seconds stale
while revalidating. Vercel's targeted header takes precedence over ordinary
`Cache-Control` and is consumed by Vercel rather than sent to the browser. See
[Vercel cache headers](https://vercel.com/docs/caching/cache-control-headers) and
[cache eligibility](https://vercel.com/docs/caching/cdn-cache).

`GET /api/my-vote` establishes/reuses the existing signed cookie and returns
`gameId`, `phase`, and `myVote`. It, vote/admin responses, and handled API errors
use `Cache-Control: private, no-store` and both CDN headers set to `no-store`.
Never put personal responses or responses setting cookies in the shared cache.

Visible pages poll public state every 30 seconds; hidden pages skip polling.
Personal state loads initially, on visibility restoration and
when the round changes. Voting, visibility restoration, and countdown zero
trigger refreshes; overlapping requests are coalesced. Failures impose a
30-second then 60-second backoff, including event refreshes, with a 10-second
request timeout. The successful vote response updates the voter immediately;
older CDN snapshots cannot overwrite it. Votes are validated against live
database state, regardless of the displayed cached scores.

Run `npm.cmd test` and `npm.cmd run build` in PowerShell. From this project's
root, deploy the current working tree to the linked production project with:

```powershell
npx.cmd vercel deploy --prod --force
```

This uploads the local changes. The CLI must be logged in and the folder linked
to the intended Vercel project, with its production environment variables set.
See [Vercel deploy CLI](https://vercel.com/docs/cli/deploy).

After deploying, substitute the production domain and run this GET twice within
five seconds, using the same URL and no authorization or cache-bypass headers:

```powershell
curl.exe -sS -D - -o NUL https://YOUR-PRODUCTION-DOMAIN/api/state
curl.exe -sS -D - -o NUL https://YOUR-PRODUCTION-DOMAIN/api/state
```

Confirm HTTP 200, the forwarded `CDN-Cache-Control` policy, no `Set-Cookie`, and
`x-vercel-cache: HIT` on a warm request (`STALE` can appear during revalidation).
Local `next start` confirms the origin headers but cannot prove a Vercel edge
hit. If requests remain `MISS`, check deployment protection, authorization,
cookie-setting middleware, and any overrides to the cache or `Vary` headers.
Inspect `/api/my-vote` in browser DevTools: it must have the private/no-store
policy and must never be a shared cache hit. Do not copy cookie values into logs.

## Add leader photos

Put images in `public/leaders` named by country code (`in.jpg`, `us.webp`) and redeploy. Anyone without a photo shows their flag and initials.

## Change leaders

Edit `src/data/leaders.json`. The list was taken from Wikipedia's "List of current heads of state and government" on 21 December 2026. Leaders change, so check it before launch.
To add a country, add a row plus a flag at `public/flags/<code>.svg`. If the total changes, update the "195" in `Game.tsx` and `layout.tsx`.

## Rules in the code

- One vote per browser per round (signed cookie, enforced by the database), and at most `MAX_VOTES_PER_IP` per network.
- Votes reset for the final. On a tie, whoever reached the score first is ahead.
- If fewer than 10 countries get votes, the final is filled up from the list alphabetically.
- Clearing cookies or using a private window gives someone a new vote, up to the network limit. For stronger protection, add a CAPTCHA or login.

## Flag request optimization

`npm run flags` generates all 195 SVG symbols with namespaced IDs, original viewBoxes and geometry, a content-hashed sprite in `public/flag-sprites`, and `src/data/flag-sprite.json`. Both predev and prebuild run it. All flag rendering uses `Flag.tsx`; portraits with photos still load their photos. The sprite has a one-year immutable browser cache policy. Keep previously published hashed files available for older pages.

Periodic polling stops for finished games. Successful votes reuse personal state from the POST response and immediately refresh shared state. Public/private API cache policies are unchanged.

Expected cold-cache full-roster flag requests: 195 down to 1 (99.49% fewer); a warm unchanged sprite needs no network request. Active periodic state requests drop from 240 to 120 per hour (50% fewer), and finished games send none periodically. These are estimates, not measured production traffic.

Verification: production build and 13 tests passed; generated SVG parses with 195 symbols and unique IDs; source contains no individual flag URLs. Local production GET of the sprite returned HTTP 200 with `Cache-Control: public, max-age=31536000, immutable`. Browser network capture remains to be checked: with browser cache enabled, load the roster, scroll through it, and open ballots; filter Network by `flag` and confirm one sprite request and no `/flags/` requests.
