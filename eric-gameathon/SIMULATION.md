# CampusWar match director simulation

Across 72 seeded runs per implementation, the share of observed samples in the 45–55% band rose from 39.8% at the shared base to 96.7% after both patches. The mean distance from an even score fell from 13.39 to 2.21 percentage points.

| Scenario | In-band samples, base → both patches | Mean error, base → both patches |
| --- | ---: | ---: |
| Active 1v1 | 70.2% → 96.9% | 4.88 → 2.24 pp |
| Idle opponent | 0.0% → 94.8% | 35.89 → 2.49 pp |
| Contested 1v1 | 32.7% → 97.0% | 9.60 → 2.32 pp |
| Pressure reversal | 8.8% → 94.9% | 20.34 → 2.29 pp |
| Outnumbered 8v2 | 27.1% → 96.4% | 8.34 → 2.23 pp |
| Spectators | 100.0% → 100.0% | 1.26 → 1.67 pp |
| **All scenarios** | 39.8% → 96.7% | 13.39 → 2.21 pp |

The patched Classic map spent 97.0% of sampled time in band, and Sunlit Quad spent 96.3%. The weakest patched run by this measure was Classic Active 1v1 at standard seed 17, with 84.4% in band and 39.2% Waterloo share at the final sample. In the idle-opponent runs, Waterloo averaged 57.2% at the final sample. Score shares can move outside the target during the player-only finish.

## Method

- The baseline was the actual shared base `e4323425fb53eb10ab811e38ca1590c8a55f63a6` with its legacy bots. The comparison used the files at integrated commit `556cde6704283aaf23001472eaf58e5ea6369667`. Both metrics use raw scored board ownership and landmark bonuses. The old scoreboard display floor is excluded from the baseline measurement.
- Each implementation used Classic (15,040 board cells) and Sunlit Quad (102,718 board cells), the map and terrain files shipped in the corresponding checkout. Each scenario used three standard seeds (17, 49, 731) and three holdout seeds (2027, 4093, 9001) per map.
- Each run used 180 one-second ticks ending one second before the event deadline. Metrics cover seconds 21–180 after a 20-second warmup. In-band measures the percentage of samples with team share between 45% and 55%. Mean error measures the absolute difference from 50%, in percentage points.
- Seeded human stand-ins issue commands through the normal game engine, with a presence heartbeat for idle participants. The director runs in the same engine with separate actor IDs and is excluded from human online counts. The runner submits deterministic action patterns with subsecond spacing and establishes the contested front through legal clicks before sampling.
- The runner checked save and reload, duplicate ticks, the deadline freeze, action resource costs, the one-third move allowance at 30 seconds, and zero director actions and clicks during the final 15 seconds. It checked that director clicks stayed outside a five-tile radius of opposing homes in both maps. The patched runs exercised joins, clicks, builds, upgrades, and recruits.

The results estimate how the director handles these six command patterns. Real player choices, timing, and request cadence can differ. See [the handoff README](README.md#re-run-the-balance-simulations) for rerun commands.
