# SportyBet market ids

Read from `GET https://www.sportybet.com/api/ng/factsCenter/event?eventId=sr:match:72340120` on 29 Nov 2026 (Sheffield United v West Ham, Championship). These are the ids `POST /api/ng/orders/share` sends. A market with no specifier is JSON `null`.

| Group | Key | SportyBet name | marketId | specifier | Outcomes |
| --- | --- | --- | --- | --- | --- |
| Result | 1x2 | 1X2 | 1 | null | 1 Home, 2 Draw, 3 Away |
| Result | dc | Double Chance | 10 | null | 9 Home or Draw, 10 Home or Away, 11 Draw or Away |
| Result | dnb | Draw No Bet | 11 | null | 4 Home, 5 Away |
| Goals | ou | Over/Under | 18 | `total=0.5` `1.5` `2.5` `3.5` `4.5` | 12 Over, 13 Under |
| Goals | btts | Both teams to score (GG/NG) | 29 | null | 74 Yes, 76 No |
| Goals | team_home / team_away | Home / away team goals | 19 and 20 | `total=0.5` through `4.5` | 12 Over, 13 Under |
| Goals | exact | Exact Goals | 21 | `variant=sr:exact_goals:6+` | 68 0, 69 1, 70 2, 71 3, 72 4, 73 5, 74 6+ (id may be prefixed `sr:exact_goals:6+:`) |
| Handicap | euro_hcp | Handicap | 14 | `hcp=1:0` `hcp=0:1` (and other `hcp=N:M`) | 1711 Home, 1712 Draw, 1713 Away |
| Handicap | asian_hcp | Asian Handicap | 16 | `hcp=-1.5` `hcp=-0.5` `hcp=0.5` `hcp=1.5` | 1714 Home, 1715 Away |
| Corners | corners_ou | Corners - Over/Under | 166 | `total=9.5` `10.5` `11.5` on Tottenham v Fulham, 1 Dec 2026 | 12 Over, 13 Under |
| Corners | corners_1x2 | Corners - 1X2 | 162 | null | 1 Home, 2 Draw, 3 Away |
| Corners | corner_hcp | Corner Handicap | 165 | `hcp=-2.5` `-1.5` `-0.5` | 1714 Home, 1715 Away |
| Corners | first_corner | 1st Corner | 163 | `cornernr=1` | 6 Home, 7 None, 8 Away |
| Cards | cards | Bookings - Over/Under | 139 | `total=1.5` through `5.5` | 12 Over, 13 Under |
| Half | fh_1x2 | 1st Half - 1X2 | 60 | null | 1 Home, 2 Draw, 3 Away |
| Half | fh_dc | 1st Half - Double Chance | 63 | null | 9 Home or Draw, 10 Home or Away, 11 Draw or Away |
| Half | fh_ou | 1st Half - Over/Under | 68 | `total=0.5` `1.5` `2.5` | 12 Over, 13 Under |
| Half | fh_btts | 1st Half - GG/NG | 75 | null | 74 Yes, 76 No |
| Half | fh_dnb | 1st Half - Draw No Bet | 64 | null | 4 Home, 5 Away |
| Half | fh_corners_ou | 1st Half Corners - Over/Under | 177 | `total=3.5` `4.5` `5.5` | 12 Over, 13 Under |
| Half | fh_corners_1x2 | 1st Half - Corner 1X2 | 173 | null | 1 Home, 2 Draw, 3 Away |
| Half | htft | Half Time/Full Time | 47 | null | 418 Home/Home, 420 Home/Draw, 422 Home/Away, 424 Draw/Home, 426 Draw/Draw, 428 Draw/Away, 430 Away/Home, 432 Away/Draw, 434 Away/Away |

Read again on Chelsea v Crystal Palace (`sr:match:72221442`) on 1 Dec 2026. Asian handicap includes integer lines (`hcp=-1` is Home −1.0 and Away +1.0). Corner totals on that event start at 8.5, so the Corners tab has no 7.5. European −1 is Home on `hcp=0:1`. European +1 is Home on `hcp=1:0`.

The fixture list is `GET /api/ng/factsCenter/pcUpcomingEvents` with `marketId=1` and a `tournamentId`. Full prices come from `/factsCenter/event`, cached per event for ten minutes. A build reads at most 12 events, lower leagues first.

Half-time / full-time as its own market is id `47` (Half Time/Full Time) on the same Tottenham v Fulham event. It is not in the picker. 1st-half result is market `60`.

## What each source returned on a real fixture

Checked 1 Dec 2026. SportyBet rows are from `sr:match:72221454` (Tottenham v Fulham) and, where noted, `sr:match:72340120` (Sheffield United v West Ham, 29 Nov 2026). This environment has no Odds API key and no API-Football key, so those two columns were not called. An empty cell there means "not verified", not "the book does not list it".

Odds API cost, from the app's own request shape (two bookmakers in one region): a league call is 1 credit per market that comes back. `h2h` + `spreads` + `totals` is up to 3 credits. Each extra market on `GET /events/{id}/odds` is 1 credit when it returns prices, and an empty market is free. API-Football's free plan counts 1 request per HTTP call. Neither was spent on this check.

| Market | SportyBet | The Odds API | API-Football |
| --- | --- | --- | --- |
| 1X2 | Yes. Market 1. | Not called | Not called |
| Double chance | Yes. Market 10. | Not called | Not called |
| Over/Under goals | Yes. Market 18, lines 0.5 to 4.5. | Not called | Not called |
| Both teams to score | Yes. Market 29. | Not called | Not called |
| Team totals | Yes. Markets 19 and 20, lines 0.5 to 4.5. | Not called | Not called |
| Asian handicap | Yes. Market 16, lines -1.5, -0.5, 0.5, 1.5. | Not called | Not called |
| European handicap | Yes. Market 14, lines such as 1:0 and 0:1. | Not called | Not called |
| Draw no bet | Yes. Market 11. | Not called | Not called |
| Corners | Yes. Totals 166, 1X2 162, handicap 165, first corner 163. | Not called | Not called |
| Cards | Yes on the Premier League fixture. Bookings over/under is 139. Bookings 1X2 is 136. No cards group on the Championship fixture from 29 Nov. | Not called | Not called |
| Half-time / full-time | Yes. Market 47. | Not called | Not called |
| 1st half | Yes. 1X2 60, double chance 63, totals 68, both teams 75, draw no bet 64. | Not called | Not called |

Hit chance and EV are shown only for 1X2, double chance, and goal totals (market 18). Other markets show the decimal odds and the break-even chance.
