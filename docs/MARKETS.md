# SportyBet market ids

Read from `GET https://www.sportybet.com/api/ng/factsCenter/event?eventId=sr:match:72340120` on 29 Nov 2026 (Sheffield United v West Ham, Championship). These are the ids `POST /api/ng/orders/share` sends. A market with no specifier is JSON `null`.

| Group | Key | SportyBet name | marketId | specifier | Outcomes |
| --- | --- | --- | --- | --- | --- |
| Result | 1x2 | 1X2 | 1 | null | 1 Home, 2 Draw, 3 Away |
| Result | dc | Double Chance | 10 | null | 9 Home or Draw, 10 Home or Away, 11 Draw or Away |
| Result | dnb | Draw No Bet | 11 | null | 4 Home, 5 Away |
| Goals | ou | Over/Under | 18 | `total=0.5` `1.5` `2.5` `3.5` `4.5` | 12 Over, 13 Under |
| Goals | btts | GG/NG | 29 | null | 74 Yes, 76 No |
| Handicap | euro_hcp | Handicap | 14 | `hcp=1:0` `hcp=0:1` (and other `hcp=N:M`) | 1711 Home, 1712 Draw, 1713 Away |
| Handicap | asian_hcp | Asian Handicap | 16 | `hcp=-1.5` `hcp=-0.5` `hcp=0.5` `hcp=1.5` | 1714 Home, 1715 Away |
| Corners | corners_ou | Corners - Over/Under | 166 | `total=10.5` on this event; other totals appear when listed | 12 Over, 13 Under |
| Corners | corners_1x2 | Corners - 1X2 | 162 | null | 1 Home, 2 Draw, 3 Away |
| Half | fh_1x2 | 1st Half - 1X2 | 60 | null | 1 Home, 2 Draw, 3 Away |
| Half | fh_dc | 1st Half - Double Chance | 63 | null | 9 Home or Draw, 10 Home or Away, 11 Draw or Away |
| Half | fh_ou | 1st Half - Over/Under | 68 | `total=0.5` `1.5` `2.5` | 12 Over, 13 Under |
| Half | fh_btts | 1st Half - GG/NG | 75 | null | 74 Yes, 76 No |
| Half | fh_dnb | 1st Half - Draw No Bet | 64 | null | 4 Home, 5 Away |
| Half | fh_corners_ou | 1st Half Corners - Over/Under | 177 | `total=3.5` `4.5` `5.5` | 12 Over, 13 Under |
| Half | fh_corners_1x2 | 1st Half - Corner 1X2 | 173 | null | 1 Home, 2 Draw, 3 Away |

The fixture list is `GET /api/ng/factsCenter/pcUpcomingEvents` with `marketId=1` and a `tournamentId`. Full prices come from `/factsCenter/event`, cached per event for ten minutes. A build reads at most 12 events, lower leagues first.
