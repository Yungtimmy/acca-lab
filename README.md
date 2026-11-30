# acca-lab

Private, single-user football accumulator lab. It compares a de-vigged Pinnacle and Betfair chance with the decimal price you type from SportyBet, Bet9ja, or another book, then shows the ticket hit rate, expected return, and a fractional Kelly stake. The Build page can also mint a SportyBet share code for a Double Chance slip. It does not place a stake or promise a result.

The screen is the v3 Betting Algo design: a dark matchday theme, IBM Plex Sans, Plex Sans Condensed, and Plex Mono, a paper slip, green when the model is past break-even, red when it is short, and an example-data note only while example data is on screen.

## What v1 does

- Password gate. One shared `APP_PASSWORD`, stored as an httpOnly cookie signed with `APP_SESSION_SECRET`. Next.js 16 calls this layer `src/proxy.ts` (the renamed middleware). It sits in front of every route except `/login` and the cron ingest. Each API route checks the session again.
- Build is the main screen: pick a kickoff-date window, pick SportyBet markets, set a target, and open a share code. The dates are filtered in Lagos time before the 12-fixture cap, so the default (today only) cannot drift into next week. The converter stays. Board, Log, and the slip page are gone.
- Convert turns a SportyBet share code into the same slip on another book: BetKing, Bet9ja, MSport, 1xBet, Bangbet, or Football.com. The SportyBet slip is read here first, so a bad code never spends a conversion. Betloy then matches the fixtures and mints the new code on its side, because the books block each other and block hosts outside Nigeria. The API key stays on the server. Its free tier is ten conversions a month. A leg the target book does not list is left off the new code, and the page lists every leg it read.
- Maths in `src/lib/math`, on `decimal.js`. Odds and naira are not computed with binary floats. De-vig is multiplicative (proportional). Same-match legs are flagged and are not multiplied into a hit rate or EV. A negative-EV slip stays on screen, with the stake suggestion at ₦0.
- Each ingest checks the free Odds API events list and requests odds only for leagues with a game in the next 48 hours. Lower leagues are pulled before the top four. Champions League, Europa League, and Conference League use the same match-day rule. Ligue 1 stays off. Three markets cost 3 credits per league; the pull stops near 450 credits so a few manual refreshes remain. The board shows the next 7 days. Extra markets are requested only when you open a fixture, and only if at least 4 credits remain.
- A manual Refresh that does nothing when the last successful pull is under 18 hours old. A 429 waits once, then the rest of that pull is skipped.
- If either API key is missing, the app shows the labelled example board and an amber **Example data** badge. No key is sent to the browser.

The Build page picks one Double Chance side per match from the derived sharp 1X2, prices it from SportyBet's public catalogue, and asks SportyBet for a share code. If that request fails, the slip stays on screen to copy. Nothing is staked.

Out of v1: payments, public pages, live in-play, and the Poisson model (`src/lib/model/poisson.ts` throws). Nigerian book prices on the board are still typed by hand.

## Setup

Node 22.

```bash
cp .env.example .env.local
npm install
```

Fill in at least:

| Variable | Purpose |
| --- | --- |
| `APP_PASSWORD` | The single shared password |
| `APP_SESSION_SECRET` | At least 16 characters, used to sign the cookie |
| `DATABASE_URL` | Neon Postgres connection string |
| `ODDS_API_KEY` | The Odds API free key |
| `API_FOOTBALL_KEY` | API-Football free key (`x-apisports-key`) |
| `CRON_SECRET` | Bearer token Vercel Cron sends to `/api/cron/ingest` |
| `BETLOY_API_KEY` | Betloy key for the Convert page. Free tier is ten conversions a month |
| `BANKROLL_NGN` | Optional starting bankroll when settings are empty |
| `API_FOOTBALL_SEASON` | Optional. Default follows the July–June season (November 2026 → `2026`) |

Without the two API keys the app still runs, on example data. Without `BETLOY_API_KEY` the Convert page still reads and lists the SportyBet slip, and says conversion is not set up. Without `DATABASE_URL` the board and the sample log still render, and a slip you save stays in this browser only.

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

`db:seed` inserts **example** fixtures and the six sample slips. Every one of those rows is marked `example`. It is not a record of real bets. Re-running the seed replaces those rows.

Open `http://localhost:3000` and enter `APP_PASSWORD`.

## Checks

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

The unit tests follow `build.py` from the design pack. Ten legs at 1.15 combine to 4.05, a ₦5,000 stake pays ₦20,228, and the break-even hit rate is 24.7%.

## Deploy

Vercel Hobby. Set the same env vars on the project. `vercel.json` schedules the ingest. Do not mark the deployment public. The password gate is the access control; you can also turn on Vercel Deployment Protection.

Free-tier notes:

- The Odds API budget assumed here is 500 credits a month. Confirm `x-requests-remaining` on the first pull. The header is stored on the settings row and shown on the board.
- API-Football free is 100 requests a day and 10 a minute, and it has warned about shared-IP hosts. v1 calls it from the daily cron only (four fixture requests), not from the browser.
- Historical odds are not on the free Odds API plan, and this app does not request them.

## Not advice

For one person. Not betting advice, and no result is guaranteed. 18+.
