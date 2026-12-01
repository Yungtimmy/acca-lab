# Build backtest

Source: [football-data.co.uk](https://www.football-data.co.uk/) closing prices for 2024/25, 2025/26, and 2026/27 through the file published when this was run. 2026/27 is a partial season. Fair chances are the multiplicative de-vig of Pinnacle closing 1X2 (`PSCH`/`PSCD`/`PSCA`, or `PPCH`/`PPCD`/`PPCA` once Pinnacle's column name changed). Over 2.5 uses Pinnacle closing `PC>2.5` / `PC<2.5`.

Double chance is not a column. Its price is the reciprocal sum of the two Bet365 closing 1X2 prices, and its fair chance is the sum of the two de-vigged Pinnacle outcomes. Over 1.5 is not in this free file, so it is not scored.

Files read: 39. Double-chance matches: 9162.

The model column is every side. Rules means the draw, high-draw league, and under-heavy checks, with the value test held open. The Bet365 value column is a side whose Bet365 closing price times the Pinnacle fair chance is at least 1.00, and that also clears the short-price and away-favourite margin of 1.03. Trust weights are the actual hit rate divided by the predicted hit rate of the highest-fair double-chance side in that league, clipped to 0.80–1.00. They shrink that league's fair chance in the builder.

## By market

| Market | Model n | Predicted | Actual | Rules n | Rules predicted | Rules actual | Bet365 value n | Bet365 value actual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1X | 9162 | 69.5% | 69.6% | 9162 | 69.5% | 69.6% | 58 | 53.4% |
| X2 | 9162 | 56.7% | 57.1% | 9162 | 56.7% | 57.1% | 101 | 42.6% |
| 12 | 9162 | 73.7% | 73.3% | 1209 | 81.7% | 80.7% | 0 | 0.0% |
| O2.5 | 7265 | 49.5% | 50.2% | 7265 | 49.5% | 50.2% | 168 | 49.4% |
| O1.5 | — | — | — | — | — | — | — | not in the file |

## By league

One double-chance side per match: the highest fair chance, which is what the builder used to pick.

| League | n | Predicted | Actual | Gap | Trust | Rules n | Rules predicted | Rules actual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Premier League | 710 | 78.8% | 79.2% | -0.4% | 1.000 | 459 | 82.1% | 82.8% |
| Championship | 1038 | 75.9% | 77.5% | -1.6% | 1.000 | 645 | 78.5% | 79.8% |
| League One | 908 | 76.2% | 76.2% | 0.0% | 1.000 | 524 | 79.0% | 78.8% |
| League Two | 919 | 75.2% | 73.9% | 1.4% | 0.982 | 510 | 77.8% | 76.1% |
| Bundesliga | 554 | 78.9% | 78.7% | 0.2% | 0.998 | 338 | 82.4% | 82.5% |
| 2. Bundesliga | 513 | 75.9% | 74.5% | 1.4% | 0.982 | 211 | 78.9% | 77.7% |
| Serie A | 708 | 79.1% | 81.8% | -2.7% | 1.000 | 623 | 80.3% | 83.1% |
| Serie B | 610 | 75.1% | 76.1% | -1.0% | 1.000 | 530 | 75.9% | 78.3% |
| La Liga | 707 | 79.0% | 81.6% | -2.6% | 1.000 | 598 | 80.5% | 83.8% |
| La Liga 2 | 833 | 76.1% | 76.1% | -0.0% | 1.000 | 684 | 77.1% | 77.2% |
| Ligue 2 | 522 | 75.8% | 76.6% | -0.9% | 1.000 | 370 | 77.6% | 77.3% |
| Eredivisie | 574 | 80.3% | 81.0% | -0.7% | 1.000 | 385 | 83.6% | 85.7% |
| Primeira Liga | 566 | 80.2% | 81.8% | -1.6% | 1.000 | 488 | 81.8% | 83.6% |

## Calibration

Every double-chance side, binned by its fair chance.

| Fair chance | n | Predicted | Actual |
| --- | ---: | ---: | ---: |
| 50.0%–60.0% | 3494 | 55.4% | 54.7% |
| 60.0%–70.0% | 5952 | 66.1% | 66.0% |
| 70.0%–80.0% | 10704 | 74.1% | 74.2% |
| 80.0%–90.0% | 3030 | 83.9% | 84.4% |
| 90.0%–101.0% | 567 | 92.6% | 95.2% |

## Gates plus trust

Same markets after the league trust weight multiplies the fair chance.

| Market | Gated n | Predicted | Actual |
| --- | ---: | ---: | ---: |
| 1X | 52 | 59.5% | 53.8% |
| X2 | 99 | 46.3% | 43.4% |
| 12 | 0 | 0.0% | 0.0% |
| O2.5 | 162 | 47.7% | 48.8% |
