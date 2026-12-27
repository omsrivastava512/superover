# Krikbuzz Live 5-Over Cricket Simulator — Empirical Delivery Probability Calibration Report (v2.0.0: Disjoint Opening + Death Blend)

## 1. Executive Summary

This report documents the v2.0.0 recalibration of Krikbuzz Live's 5-over synthetic cricket simulator, replacing the previous overlapping **50/50 Opening (overs 1–5) + Overall (overs 1–20)** blend (v1.1.0) with a strictly disjoint **50/50 Opening (overs 1–5) + Death (overs 16–20)** blend using the same Cricsheet IPL 2022–2026 archive, 18-state atomic taxonomy, exclusion rules, 6-decimal largest-remainder rounding, and rare-outcome preservation floors.

* **Authoritative Probability JSON:** `krikbuzz_5over_probabilities_final.json` (schema `2.0.0`, SHA-256 `73326267a312d5bdef7ec85f3a395bae896d45b73f74967deddc992e722db750`)
* **Reproducible Calibrator:** `calibrate_ipl_probabilities.py` (Python 3 stdlib only, 35 passing unit tests)
* **Key Change:** Eliminating middle-overs consolidation (overs 6–15) removes all sample overlap (`0%` overlap vs. prior `26.01%`), lowers dot balls (`-3.89 pp`), raises sixes (`+1.49 pp`), wickets (`+1.14 pp`), and wides (`+1.01 pp`), and shifts unconstrained 5-over scoring from `45.41` runs / `1.385` wickets (v1.1.0) to **`49.22` runs / `1.761` wickets** (v2.0.0).

## 2. Dataset Provenance, Season Verification, and Phase Sample Sizes

* **Source:** Cricsheet Indian Premier League (IPL) JSON archive (`https://cricsheet.org/downloads/ipl_json.zip`), schema version `1.3.0`, SHA-256 `46ff2f5e41147510a55502e52ea8761b216a319974cad907d6ff2d8c2d4be495`.
* **License & Attribution:** Open Data Commons Attribution License (**ODC-By 1.0**, `https://opendatacommons.org/licenses/by/1-0/`). Public use requires attribution: *"Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1-0/)."*
* **Super Overs Excluded:** `4` Super Over innings (`14` deliveries across 2 tied matches in 2025 and 2026).
* **Phase Definitions (0-indexed Cricsheet overs):**
  * **Opening:** overs `0–4` (overs 1–5) — `22,833` total regulation deliveries (`22,305` eligible / `97.69%`; `528` excluded / `2.31%`).
  * **Death:** overs `15–19` (overs 16–20) — `20,042` total regulation deliveries (`19,414` eligible / `96.87%`; `628` excluded / `3.13%`).
  * **Combined Disjoint Sample:** `42,875` total phase deliveries (`41,719` eligible; `1,156` excluded; `0` malformed records).

| Season | Matches | Final Verified | Reg. Innings | Opening Deliveries (1–5) | Death Deliveries (16–20) |
| :--- | ---: | :--- | ---: | ---: | ---: |
| 2022 | 74 | Yes (2022-05-29) | 148 | 4,613 | 4,180 |
| 2023 | 74 | Yes (2023-05-29) | 147 | 4,598 | 4,228 |
| 2024 | 71\* | Yes (2024-05-26) | 142 | 4,451 | 3,924 |
| 2025 | 74 | Yes (2025-06-03) | 146 | 4,548 | 3,825 |
| 2026 | 74 | Yes (2026-05-31) | 147 | 4,623 | 3,885 |
| **Total** | **367** | **5 / 5** | **730** | **22,833** | **20,042** |

*\*IPL 2024 contains 71 files because 3 scheduled fixtures were abandoned without a ball bowled. Death has fewer total deliveries than Opening because some 2nd-innings chases finish or innings end all-out before over 20.*

## 3. Raw Outcome Counts and Exclusion Accounting

### Eligible Atomic State Counts (18 States)

| Primary Category | Atomic State | Opening (1–5) | Death (16–20) |
| :--- | :--- | ---: | ---: |
| `legal_dot` | `legal_dot` | 8,810 | 3,921 |
| `legal_single` | `legal_single` | 5,594 | 7,058 |
| `legal_two` | `legal_two` | 927 | 1,439 |
| `legal_three` | `legal_three` | 89 | 38 |
| `legal_four` | `legal_four__boundary` | 3,824 | 2,353 |
| `legal_four` | `legal_four__non_boundary` | 4 | 2 |
| `legal_six` | `legal_six__boundary` | 1,284 | 1,968 |
| `legal_six` | `legal_six__non_boundary` | 0 | 1 |
| `legal_wicket` | `legal_wicket__bowled` | 142 | 191 |
| `legal_wicket` | `legal_wicket__caught`\* | 708 | 1,108 |
| `legal_wicket` | `legal_wicket__lbw` | 56 | 73 |
| `simple_wide` | `simple_wide` | 779 | 1,135 |
| `noball` | `noball__0` (total 1) | 41 | 54 |
| `noball` | `noball__1` (total 2) | 19 | 28 |
| `noball` | `noball__2` (total 3) | 3 | 7 |
| `noball` | `noball__3` (total 4) | 0 | 1 |
| `noball` | `noball__4__boundary` (total 5) | 17 | 21 |
| `noball` | `noball__6__boundary` (total 7) | 8 | 16 |
| **Total Eligible** | **All 18 atomic states** | **22,305** | **19,414** |

*\*`legal_wicket__caught` groups `caught` (`686` Opening, `1,075` Death) and `caught and bowled` (`22` Opening, `33` Death). All 18 atomic states have strictly positive empirical counts in Opening + Death.*

### Excluded Delivery Counts

| Exclusion Category | Opening (1–5) | % of Opening | Death (16–20) | % of Death |
| :--- | ---: | ---: | ---: | ---: |
| `legbyes_only` | 352 | 1.542% | 302 | 1.507% |
| `byes_only` | 41 | 0.180% | 70 | 0.349% |
| `wicket_with_batter_runs:run out` | 0 | 0.000% | 73 | 0.364% |
| `wicket_run_out_legal` (0 batter runs) | 25 | 0.109% | 71 | 0.354% |
| `complex_wide_multi_run:wides=2` | 25 | 0.109% | 45 | 0.225% |
| `complex_wide_multi_run:wides=5` | 65 | 0.285% | 19 | 0.095% |
| `wicket_stumped_legal` | 4 | 0.018% | 11 | 0.055% |
| `wicket_on_extra:run out+wides` | 0 | 0.000% | 7 | 0.035% |
| `complex_extras:byes+noballs` | 1 | 0.004% | 5 | 0.025% |
| `wicket_on_extra:run out+noballs` | 1 | 0.004% | 4 | 0.020% |
| `wicket_other_unsupported:hit wicket` | 1 | 0.004% | 4 | 0.020% |
| `wicket_with_batter_runs:retired out` | 0 | 0.000% | 4 | 0.020% |
| `legal_unsupported_batter_runs:5` | 6 | 0.026% | 2 | 0.010% |
| `complex_extras:legbyes+noballs` | 3 | 0.013% | 2 | 0.010% |
| `wicket_on_extra:stumped+wides` | 1 | 0.004% | 2 | 0.010% |
| `wicket_with_batter_runs:retired hurt` | 0 | 0.000% | 2 | 0.010% |
| `complex_wide_multi_run:wides=3` | 2 | 0.009% | 1 | 0.005% |
| `wicket_other_unsupported:obstructing the field` (0 / 1 runs) | 1 | 0.004% | 1 | 0.005% |
| `wicket_other_unsupported:retired hurt` | 0 | 0.000% | 1 | 0.005% |
| `wicket_other_unsupported:retired out` | 0 | 0.000% | 1 | 0.005% |
| `wicket_on_extra:run out+byes` | 0 | 0.000% | 1 | 0.005% |
| Malformed / non-striker guards | 0 | 0.000% | 0 | 0.000% |
| **Total Excluded** | **528** | **2.312%** | **628** | **3.133%** |

## 4. Candidate Blends & Ratio Selection (Opening vs. Death)

Because Opening (`0–4`) and Death (`15–19`) are **100% disjoint**, a nominal blend weight $w$ directly equals the true effective phase weight (`0%` overlap).

| Blend (Open/Death) | RPO | Unconstrained 5-Ov Runs | Wickets | Legal Dots | Legal Singles | Legal Fours | Legal Sixes | Illegal |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100/0 (Opening) | 8.8830 | 44.42 | 1.268 | 12.33 | 7.83 | 5.36 | 1.80 | 1.213 |
| 75/25 | 9.3603 | 46.80 | 1.513 | 10.90 | 8.77 | 5.00 | 2.15 | 1.427 |
| **50/50 (Selected)** | **9.8442** | **49.22** | **1.761** | **9.44** | **9.72** | **4.63** | **2.52** | **1.643** |
| 25/75 | 10.3348 | 51.67 | 2.012 | 7.97 | 10.69 | 4.27 | 2.88 | 1.863 |
| 0/100 (Death) | 10.8322 | 54.16 | 2.268 | 6.48 | 11.66 | 3.89 | 3.25 | 2.086 |

**Ratio Decision — Retain 50/50:** The counts support keeping **50/50** as the engineering selection (no other ratio is clearly superior). `100/0` and `75/25` remain too Powerplay-heavy (`10.90–12.33` dots per 5 overs; `100/0` also has zero empirical observations for `noball__3` and `legal_six__non_boundary`). `0/100` and `25/75` over-index on death-over wide-yorker tactics (`1.86–2.09` illegals) and set-batter hitting (`51.67–54.16` runs, `2.01–2.27` wickets). **50/50** lands squarely at `49.22` runs (`9.84` RPO), `1.76` wickets, balanced dots (`9.44`) vs. singles (`9.72`), `4.63` legal fours, and `2.52` legal sixes.

## 5. Old (v1.1.0) vs. New (v2.0.0) Probabilities & Expected 5-Over Metrics

### Atomic Joint Probabilities (Authoritative Table)

| Atomic State | Old v1.1.0 (50/50 Open+All) | New v2.0.0 (50/50 Open+Death) | Delta (pp) |
| :--- | ---: | ---: | ---: |
| `legal_dot` | 0.337413 | 0.298473 | \-3.8940 |
| `legal_single` | 0.310524 | 0.307174 | \-0.3350 |
| `legal_two` | 0.050081 | 0.057841 | +0.7760 |
| `legal_three` | 0.003115 | 0.002974 | \-0.0141 |
| `legal_four__boundary` | 0.149262 | 0.146321 | \-0.2941 |
| `legal_four__non_boundary` | 0.000142 | 0.000141 | \-0.0001 |
| `legal_six__boundary` | 0.064545 | 0.079468 | +1.4923 |
| `legal_six__non_boundary` | 0.000012 | 0.000026 | +0.0014 |
| `legal_wicket__bowled` | 0.006903 | 0.008102 | +0.1199 |
| `legal_wicket__caught` | 0.034647 | 0.044407 | +0.9760 |
| `legal_wicket__lbw` | 0.002742 | 0.003135 | +0.0393 |
| `simple_wide` | 0.036577 | 0.046694 | +1.0117 |
| `noball__0` | 0.001759 | 0.002310 | +0.0551 |
| `noball__1` | 0.001003 | 0.001147 | +0.0144 |
| `noball__2` | 0.000161 | 0.000248 | +0.0087 |
| `noball__3` | 0.000006 | 0.000026 | +0.0020 |
| `noball__4__boundary` | 0.000713 | 0.000922 | +0.0209 |
| `noball__6__boundary` | 0.000395 | 0.000591 | +0.0196 |

### Expected Unconstrained 5-Over Innings Metrics (1st-Innings / No Chase Termination)

| Metric (30 Legal Balls) | Old v1.1.0 | New v2.0.0 | Delta |
| :--- | ---: | ---: | ---: |
| Legal-delivery probability $P(\text{legal})$ | 0.959386 | 0.948062 | \-0.011324 |
| Expected runs per legal over (RPO) | 9.0819 | 9.8442 | +0.7623 |
| Expected 5-over runs (uncapped / 10-wkt capped) | 45.41 / 45.41 | 49.22 / 49.22 | +3.81 |
| Expected 5-over wickets | 1.385 | 1.761 | +0.376 |
| Expected 5-over legal dots | 10.55 | 9.44 | \-1.11 |
| Expected 5-over legal singles | 9.71 | 9.72 | +0.01 |
| Expected 5-over legal fours (total incl. no-ball 4s) | 4.67 (4.69) | 4.63 (4.66) | \-0.04 (-0.03) |
| Expected 5-over legal sixes (total incl. no-ball 6s) | 2.02 (2.03) | 2.52 (2.53) | +0.50 (+0.50) |
| Expected 5-over illegal deliveries | 1.270 | 1.643 | +0.374 |

## 6. Complete Verbatim Execution Evidence

```bash
python3 calibrate_ipl_probabilities.py --run-tests

python3 calibrate_ipl_probabilities.py \
  --zip-path ipl_json.zip \
  --seasons 2022,2023,2024,2025,2026 \
  --blend-opening-weight 0.50 \
  --output-json krikbuzz_5over_probabilities_final.json \
  --output-report calibration_report.json
```

```text
All 35 classifier & rounding unit tests passed.
---
Calibration complete and all validation assertions passed.
Archive SHA-256: 46ff2f5e41147510a55502e52ea8761b216a319974cad907d6ff2d8c2d4be495
Seasons (verified completed=True): ['2022', '2023', '2024', '2025', '2026']
Matches: 367 | Reg Innings: 730 | Super Overs Excluded: 4 (14 deliveries)
Opening (overs 1-5):  22,305 eligible / 528 excluded (total 22,833)
Death   (overs 16-20): 19,414 eligible / 628 excluded (total 20,042)
Malformed/non-striker records rejected: 0 | Innings with penalty_runs: 0
Selected Disjoint Blend: opening=0.50, death=0.50 (0% sample overlap)
Derived-view max reconstruction drift: 4.29e-08
Death-Phase Terminal Chase Heuristic: 169 chases ended in overs 16-20 (of 188 total) | death eligible truncation candidates=30 (running=26, non_boundary_4/6=0, noball=1, wide=3)

Candidate Expected Unconstrained 5-Over Innings Metrics (Opening vs Death, no chase termination):
  100_0: RPO=8.8830 | Runs(uncap/cap)=44.42/44.42 | Wkts=1.268 | Dots=12.33 | 1s=7.83 | 4s=5.36 | 6s=1.80 | Illegal=1.213
  75_25: RPO=9.3603 | Runs(uncap/cap)=46.80/46.80 | Wkts=1.513 | Dots=10.90 | 1s=8.77 | 4s=5.00 | 6s=2.15 | Illegal=1.427
  50_50: RPO=9.8442 | Runs(uncap/cap)=49.22/49.22 | Wkts=1.761 | Dots=9.44 | 1s=9.72 | 4s=4.63 | 6s=2.52 | Illegal=1.643
  25_75: RPO=10.3348 | Runs(uncap/cap)=51.67/51.67 | Wkts=2.012 | Dots=7.97 | 1s=10.69 | 4s=4.27 | 6s=2.88 | Illegal=1.863
  0_100: RPO=10.8322 | Runs(uncap/cap)=54.16/54.16 | Wkts=2.268 | Dots=6.48 | 1s=11.66 | 4s=3.89 | 6s=3.25 | Illegal=2.086

Output JSON SHA-256:   5ee0694e928957b11571b0ccdc336a28cdff606d17835fb0f472b5ca15d708b8
Output Report SHA-256: ba47bd9a27bce2eb314a730ed4f7f8a0497f020f36540a22463af71736944d80
```

The calibration run wrote the provisional JSON with SHA-256 `5ee0694e...08b8`. After registry sign-off, `registry_alignment_status` was changed to `finalized`, and the live file SHA-256 is `73326267a312d5bdef7ec85f3a395bae896d45b73f74967deddc992e722db750`. The 18 weights themselves did not change.

## 7. Rare-Outcome Uncertainty, Terminal Chase Heuristic & Limitations

### Rare-Outcome Uncertainty (Disjoint Wilson 95% CIs)

Six-decimal representation preserves rare empirical outcomes computationally (`>= 0.000001`), not six-decimal statistical accuracy:

| Atomic State | Opening (1–5) Count & 95% Wilson CI | Death (16–20) Count & 95% Wilson CI | 50/50 Blend ± 1 SE |
| :--- | :--- | :--- | :--- |
| `noball__3` | 0 (`0.0000%`, \[0.0000%, 0.0172%\]) | 1 (`0.0052%`, \[0.0009%, 0.0292%\]) | `0.0026%` ± `0.0026%` |
| `legal_six__non_boundary` | 0 (`0.0000%`, \[0.0000%, 0.0172%\]) | 1 (`0.0052%`, \[0.0009%, 0.0292%\]) | `0.0026%` ± `0.0026%` |
| `legal_four__non_boundary` | 4 (`0.0179%`, \[0.0070%, 0.0461%\]) | 2 (`0.0103%`, \[0.0028%, 0.0376%\]) | `0.0141%` ± `0.0058%` |
| `noball__2` | 3 (`0.0134%`, \[0.0046%, 0.0395%\]) | 7 (`0.0361%`, \[0.0175%, 0.0744%\]) | `0.0248%` ± `0.0078%` |
| `noball__6__boundary` | 8 (`0.0359%`, \[0.0182%, 0.0708%\]) | 16 (`0.0824%`, \[0.0507%, 0.1338%\]) | `0.0591%` ± `0.0121%` |
| `noball__4__boundary` | 17 (`0.0762%`, \[0.0476%, 0.1220%\]) | 21 (`0.1082%`, \[0.0708%, 0.1653%\]) | `0.0922%` ± `0.0150%` |
| `legal_three` | 89 (`0.3990%`, \[0.3244%, 0.4907%\]) | 38 (`0.1957%`, \[0.1426%, 0.2685%\]) | `0.2974%` ± `0.0264%` |

### Terminal Chase Heuristic & Key Limitations

* **Death-phase terminal chases:** `169` of `188` successful chases ended in overs 16–20 (`0` in overs 1–5; `0` innings had `penalty_runs`). `30` death-phase eligible deliveries (`0.155%` of `19,414` death eligible deliveries) matched the observable truncation heuristic (`26` running-run singles/twos/threes, `0` non-boundary 4/6s, `1` no-ball, `3` wides). Counterfactual unplayed runs remain unobservable.
* **Boundary metadata:** `non_boundary` 4s/6s (`4` Opening, `2` Death for 4s; `0` Opening, `1` Death for 6s) may reflect all-run scores or overthrows; treating them as physical running runs is a simulator approximation.
* **Death-phase exclusion rate (`3.13%` vs. `2.31%`):** Higher run-out (`0.78%`) and bye (`0.35%`) frequencies in overs 16–20 mean the simulator slightly understates late-innings run-out dismissals and non-wide extras.
* **Unconstrained expectations & authoritative table:** Expected innings metrics reflect a 1st innings without target-chase termination. Sample exclusively from `atomic_joint_probabilities` (`derived_informational_views` carry `4.29e-08` max rounding drift).
* **T20-to-5-over format gap:** This v2.0.0 table is built from IPL opening overs 1–5 and death overs 16–20. Those phases are closer to a short innings than a whole T20 innings, but they are still not a true 5-over exhibition: death overs include chase tactics, set batters, and late bowling plans that a standalone 5-over match may not share.
* **IPL Impact Player era (2023–2026):** Four of the five included seasons used the Impact Player rule, deepening batting orders and raising scoring rates relative to older T20 norms.
* **Excluded event share:** Opening excluded `2.31%` of deliveries and death excluded `3.13%`. Combined, `1,156` of `42,875` phase deliveries (`2.696%`) were left out so the simulator stays inside Option A. That slightly understates real extras and fielding dismissals.
* **Static i.i.d. model:** The generator does not change by over number, free-hit state, batter fatigue, or chase pressure.

### Engineering Recommendations

1. **Use `atomic_joint_probabilities` as the sole sampling table:** Draw once from the 18-state table. The derived views can drift by up to `4.29e-08`.
2. **Validate config on startup:** Require exactly the 18 keys, finite nonnegative values, sum near `1.0`, and a positive chance of a legal delivery.
3. **Display ODC-By 1.0 attribution:** Show `provenance.license.required_attribution_notice` in About/Credits or documentation.
4. **Pin seasons and checksums on recalibration:** Run `calibrate_ipl_probabilities.py --run-tests` first, then pass explicit completed `--seasons` and keep the archive/JSON SHA-256 values.

## 8. Decision Registry Summary (v2.0.0)

> **Decision: Krikbuzz Live 5-Over Delivery Probability Calibration (v2.0.0 — 50/50 Disjoint Opening + Death IPL Blend)**
>
> * **Status:** Finalized — Registry sign-off recorded 25 Dec 2026 IST (replaces v1.1.0 Opening + Overall blend)
> * **Authoritative Table:** `atomic_joint_probabilities` (18 states, exact sum `1.000000`, `0%` phase overlap, derived-view max drift `4.29e-08`).
> * **Data Source:** Cricsheet IPL JSON v1.3.0 (`ipl_json.zip`, SHA-256 `46ff2f5e...495`), verified completed seasons 2022–2026 (367 matches, 730 regulation innings; 4 Super Overs excluded). ODC-By 1.0 attribution required.
> * **Sample Sizes:** Opening (overs 1–5): `22,305` eligible / `528` excluded (`2.31%`). Death (overs 16–20): `19,414` eligible / `628` excluded (`3.13%`). Combined: `41,719` eligible, `0` malformed.
> * **Selected Blend:** Static i.i.d. **50/50 Opening + Death** (`--blend-opening-weight 0.50`), 6-decimal largest-remainder rounding with rare-outcome preservation (`noball__3 = 0.000026`, `legal_six__non_boundary = 0.000026`).
> * **Unconstrained 5-Over Benchmark:** `9.8442` RPO (`49.22` runs), `1.761` wickets, `9.44` legal dots, `9.72` legal singles, `4.63` legal fours (`4.66` incl. no-ball), `2.52` legal sixes (`2.53` incl. no-ball), `1.643` illegal deliveries, $P(\text{legal}) = 0.948062$.
> * **Artifacts:** `krikbuzz_5over_probabilities_final.json` (SHA-256 `73326267...b750`), `calibrate_ipl_probabilities.py`, `krikbuzz_5over_calibration_report.md`.

## 9. Registry Confirmation Checklist (v2.0.0)

Entrant confirmed all items on 25 Dec 2026 IST. `registry_alignment_status` is `finalized`.

1. **Non-boundary 4s and 6s (`legal_four__non_boundary`, `legal_six__non_boundary`):** Confirmed. Map Cricsheet `non_boundary=true` credits to simulator physical running runs (`4` opening / `2` death non-boundary fours; `0` opening / `1` death non-boundary six).
2. **Supported no-ball batting-run set:** Confirmed. `{0, 1, 2, 3, 4, 6}` is the approved no-ball batting-run taxonomy.
3. **Exclusion of non-boundary no-ball 4s and 6s:** Confirmed. Those stay excluded. The v2.0.0 eligible table has no such states.
4. **`caught and bowled` → `caught` mapping:** Confirmed. Group `caught and bowled` (`22` opening, `33` death) into `caught`.
5. **Authoritative flat atomic sampling:** Confirmed. `atomic_joint_probabilities` is the sole sampling table.
6. **Positive probability floor for rare supported outcomes:** Confirmed. Keep strictly positive 6-decimal floors (`noball__3 = 0.000026`, `legal_six__non_boundary = 0.000026`).
7. **Sample change from S14:** Confirmed. Replace the earlier first-five / whole-innings comparison with opening overs 1–5 + death overs 16–20.