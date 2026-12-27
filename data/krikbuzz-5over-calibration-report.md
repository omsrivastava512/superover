# Krikbuzz Live 5-Over Cricket Simulator — Empirical Delivery Probability Calibration Report (Final Closure Pass)

## 1. Executive Summary & Audit Closure Matrix (G01–G12)

This consolidated supporting report closes findings **G01–G12** from the independent calibration audit of Krikbuzz Live's 5-over synthetic cricket simulator. It accompanies two retained artifacts:

* **Authoritative Probability Configuration:** `krikbuzz_5over_probabilities.json` (schema v1.1.0, SHA-256 `e5b6fd12a16c424fe00f705efffcd18626592c8c81f7278a96ca5f91a352d48a`)
* **Reproducible Analysis Script:** `calibrate_ipl_probabilities.py` (Python 3 stdlib only, includes 35 built-in classifier & rounding unit tests)

| ID | Severity | Finding | Closure Status | Resolution Summary |
| :--- | :--- | :--- | :--- | :--- |
| **G01** | P0 | Decision registry was not inspected | **Resolved (Approved 23 Dec 2026 IST)** | Entrant approved all 6 scope items in Section 9 against `S14`; JSON `registry_alignment_status` updated to `approved`. |
| **G02** | P0 | Unsupported outcome validation incomplete | **Resolved** | `classify_delivery()` hardened with strict integer/nonnegative checks, `total == batter + extras`, `sum(extras) == runs.extras`, striker-dismissal check (`player_out == batter`), countable-delivery identity checks, no silent zero-defaulting, and 35 passing unit tests. Zero malformed records found across 87,676 IPL deliveries. |
| **G03** | P1 | Full execution report missing | **Resolved (Consolidated)** | All diagnostic tables from `calibration_report.json` (SHA-256 `74181ebd...4b945`) are consolidated into this single report per your no-fragmented-reports directive; `--output-report` remains available to regenerate the full machine-readable JSON on demand. |
| **G04** | P1 | Terminal chase analysis overstates conclusions | **Resolved** | Broadened heuristic across all 188 successful chases (including winning wides, no-balls with/without batting runs, non-boundary 4/6s, and innings `penalty_runs` check). Corrected framing: 33 eligible deliveries match the observable truncation heuristic, while counterfactual unplayed runs remain unobservable. |
| **G05** | P1 | Boundary metadata does not establish physical running | **Resolved** | Renamed atomic/conditional states from `physical_running` to `non_boundary` (`legal_four__non_boundary`, `legal_six__non_boundary`) to match Cricsheet metadata faithfully, and documented the simulator-level approximation in JSON and Section 6. |
| **G06** | P1 | Recommended blend hardcoded | **Resolved** | Parameterized via CLI `--blend-early-weight` (default `0.50`) and explicitly documented in JSON (`selection_basis: "engineering_judgment_over_empirical_candidates"`) and Section 4 as an engineering judgment rather than a statistically optimized fit against an independent 5-over benchmark. |
| **G07** | P1 | Completed-season selection not enforced | **Resolved** | Replaced implicit last-5 selection with explicit `--seasons 2022,2023,2024,2025,2026` plus automated `verify_completed_seasons()` checking for a decided `Final` match and full-season match count (`>= 55`). |
| **G08** | P1 | Execution evidence incomplete | **Resolved** | Complete verbatim stdout from both `--run-tests` and the full calibration run (including all 5 candidate blends and all SHA-256 checksums) is preserved in Section 5. |
| **G09** | P2 | Rare-outcome uncertainty not quantified | **Resolved** | Added exact 95% Wilson score confidence intervals on A, L, and B plus disjoint-sample standard errors for the 50/50 blend across all 7 rarest atomic states (Section 6). Explicitly noted that 6-decimal storage preserves rare events computationally, not statistical accuracy. |
| **G10** | P2 | Early-over and overall samples overlap | **Resolved** | Derived exact disjoint decomposition: Distribution A constitutes `26.01%` (`22,305 / 85,747`) of Distribution B, so the 50/50 blend applies **`63.01%` effective weight to overs 1–5** and **`36.99%` to overs 6–20**. Recorded in JSON and Section 4. |
| **G11** | P2 | Expected innings metrics exclude chase termination | **Resolved** | Renamed JSON block to `expected_unconstrained_5_over_innings_metrics` with explicit assumption metadata clarifying these represent unconstrained (1st-innings) expectations without target-based early termination. |
| **G12** | P2 | Rounded probability authority not explicit | **Resolved** | Explicitly designated `atomic_joint_probabilities` as `authoritative_distribution` in JSON; moved `primary_probabilities` and `conditional_probabilities` under `derived_informational_views` and quantified max reconstruction drift (`6.62e-08`). |

## 2. Dataset Provenance, Season Verification, and Sample Sizes

* **Source:** Cricsheet Indian Premier League (IPL) JSON archive (`https://cricsheet.org/downloads/ipl_json.zip`)
* **Archive Metadata:** `1,243` total IPL matches (`1,245` ZIP entries including `README.txt` and `LICENSE.txt`), Cricsheet JSON schema version `1.3.0`, size `5.0 MB`, SHA-256 `46ff2f5e41147510a55502e52ea8761b216a319974cad907d6ff2d8c2d4be495`.
* **License & Required Attribution:** Open Data Commons Attribution License (**ODC-By 1.0**, `https://opendatacommons.org/licenses/by/1-0/`). Under Section 4.3, public use of a Produced Work requires displaying:

  > *"Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1-0/)."*
* **Super Over Exclusion:** `4` Super Over innings (`14` deliveries across 2 tied matches in 2025 and 2026) were excluded prior to delivery classification.

| Season | Date Range | Matches | Final Verified | Final Date | Reg. Innings | Overs 1–5 Deliveries | Overall Deliveries |
| :--- | :--- | ---: | :--- | :--- | ---: | ---: | ---: |
| 2022 | 2022-03-26 to 2022-05-29 | 74 | Yes | 2022-05-29 | 148 | 4,613 | 17,912 |
| 2023 | 2023-03-31 to 2023-05-29 | 74 | Yes | 2023-05-29 | 147 | 4,598 | 17,863 |
| 2024 | 2024-03-22 to 2024-05-26 | 71\* | Yes | 2024-05-26 | 142 | 4,451 | 17,103 |
| 2025 | 2025-03-22 to 2025-06-03 | 74 | Yes | 2025-06-03 | 146 | 4,548 | 17,275 |
| 2026 | 2026-03-28 to 2026-05-31 | 74 | Yes | 2026-05-31 | 147 | 4,623 | 17,523 |
| **Total** | **2022-03-26 to 2026-05-31** | **367** | **5 / 5** | **2026-05-31** | **730** | **22,833** | **87,676** |

*\*IPL 2024 contains 71 files because 3 scheduled league fixtures were abandoned without a ball bowled.*

## 3. Raw Outcome Counts and Exclusion Accounting

Every regulation delivery passed all G02 structural, arithmetic, extras-sum, and striker-dismissal checks (`0` malformed records detected) and was assigned to exactly one mutually exclusive state:

* **Distribution A (Overs 1–5 / 0-indexed `0–4`):** `22,305` eligible (`97.69%`) + `528` excluded (`2.31%`) = `22,833` total.
* **Disjoint Later Overs (Overs 6–20 / 0-indexed `5–19`):** `63,442` eligible + `1,401` excluded = `64,843` total.
* **Distribution B (Entire regulation innings = A + Later):** `85,747` eligible (`97.80%`) + `1,929` excluded (`2.20%`) = `87,676` total.

### Eligible Atomic State Counts (18 States)

| Primary Category | Atomic State | Early-Over (A) | Later Overs (L) | Overall (B) |
| :--- | :--- | ---: | ---: | ---: |
| `legal_dot` | `legal_dot` | 8,810 | 15,186 | 23,996 |
| `legal_single` | `legal_single` | 5,594 | 26,154 | 31,748 |
| `legal_two` | `legal_two` | 927 | 4,098 | 5,025 |
| `legal_three` | `legal_three` | 89 | 103 | 192 |
| `legal_four` | `legal_four__boundary` | 3,824 | 7,073 | 10,897 |
| `legal_four` | `legal_four__non_boundary` | 4 | 5 | 9 |
| `legal_six` | `legal_six__boundary` | 1,284 | 4,849 | 6,133 |
| `legal_six` | `legal_six__non_boundary` | 0 | 2 | 2 |
| `legal_wicket` | `legal_wicket__bowled` | 142 | 496 | 638 |
| `legal_wicket` | `legal_wicket__caught`\* | 708 | 2,512 | 3,220 |
| `legal_wicket` | `legal_wicket__lbw` | 56 | 199 | 255 |
| `simple_wide` | `simple_wide` | 779 | 2,499 | 3,278 |
| `noball` | `noball__0` (total 1) | 41 | 103 | 144 |
| `noball` | `noball__1` (total 2) | 19 | 80 | 99 |
| `noball` | `noball__2` (total 3) | 3 | 13 | 16 |
| `noball` | `noball__3` (total 4) | 0 | 1 | 1 |
| `noball` | `noball__4__boundary` (total 5) | 17 | 40 | 57 |
| `noball` | `noball__6__boundary` (total 7) | 8 | 29 | 37 |
| **Total Eligible** | **All 18 atomic states** | **22,305** | **63,442** | **85,747** |

*\*`legal_wicket__caught` combines `caught` (`686` in A, `3,108` in B) and `caught and bowled` (`22` in A, `112` in B). All 57 no-ball fours and 37 no-ball sixes had `non_boundary` absent/false (0 non-boundary no-ball 4s/6s).*

### Excluded Delivery Counts

| Exclusion Category | Early-Over (A) | % of A | Overall (B) | % of B |
| :--- | ---: | ---: | ---: | ---: |
| `legbyes_only` | 352 | 1.542% | 1,108 | 1.264% |
| `byes_only` | 41 | 0.180% | 187 | 0.213% |
| `wicket_run_out_legal` (0 batter runs) | 25 | 0.109% | 140 | 0.160% |
| `complex_wide_multi_run:wides=5` | 65 | 0.285% | 123 | 0.140% |
| `complex_wide_multi_run:wides=2` | 25 | 0.109% | 121 | 0.138% |
| `wicket_with_batter_runs:run out` | 0 | 0.000% | 93 | 0.106% |
| `wicket_stumped_legal` | 4 | 0.018% | 66 | 0.075% |
| `wicket_on_extra:stumped+wides` | 1 | 0.004% | 15 | 0.017% |
| `legal_unsupported_batter_runs:5` | 6 | 0.026% | 13 | 0.015% |
| `complex_extras:byes+noballs` | 1 | 0.004% | 10 | 0.011% |
| `complex_extras:legbyes+noballs` | 3 | 0.013% | 10 | 0.011% |
| `complex_wide_multi_run:wides=3` | 2 | 0.009% | 8 | 0.009% |
| `wicket_other_unsupported:hit wicket` | 1 | 0.004% | 7 | 0.008% |
| `wicket_on_extra:run out+wides` | 0 | 0.000% | 7 | 0.008% |
| `wicket_on_extra:run out+noballs` | 1 | 0.004% | 5 | 0.006% |
| `wicket_with_batter_runs:retired out` | 0 | 0.000% | 5 | 0.006% |
| `wicket_other_unsupported:retired hurt` | 0 | 0.000% | 4 | 0.005% |
| `wicket_with_batter_runs:retired hurt` | 0 | 0.000% | 3 | 0.003% |
| `wicket_on_extra:run out+byes` | 0 | 0.000% | 1 | 0.001% |
| `wicket_other_unsupported:retired out` | 0 | 0.000% | 1 | 0.001% |
| `wicket_other_unsupported:obstructing the field` (0 / 1 runs) | 1 | 0.004% | 2 | 0.002% |
| Malformed / non-striker dismissal guards (G02) | 0 | 0.000% | 0 | 0.000% |
| **Total Excluded** | **528** | **2.312%** | **1,929** | **2.200%** |

## 4. Empirical Distributions, Overlapping-Sample Weighting, and Candidate Blends

### Overlapping-Sample Decomposition (G10)

Because Distribution B (all regulation overs) contains Distribution A (overs 1–5), the two samples overlap. Let $N_A = 22{,}305$, $N_L = 63{,}442$ (overs 6–20), and $N_B = N_A + N_L = 85{,}747$, so $N_A / N_B = 0.260126$ (`26.01%`). Any linear blend $P_w = w P_A + (1 - w) P_B$ decomposes into disjoint phase weights:

$$
P_w = \underbrace{\left(w + (1 - w)\frac{N_A}{N_B}\right)}_{w_{\text{early}}^{\text{eff}}} P_A + \underbrace{\left((1 - w)\frac{N_L}{N_B}\right)}_{w_{\text{later}}^{\text{eff}}} P_L
$$

For the **50/50 nominal blend**, the effective probability weight is **63.01% overs 1–5** (`0.630063`) and **36.99% overs 6–20** (`0.369937`).

### Primary Delivery Distributions (Unrounded Empirical Blends)

| Primary Category | 100/0 (100.0% A) | 75/25 (81.5% A) | **50/50 (63.0% A)** | 25/75 (44.5% A) | 0/100 (26.0% A) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `legal_dot` | 39.4979% | 36.6196% | **33.7413%** | 30.8630% | 27.9847% |
| `legal_single` | 25.0796% | 28.0660% | **31.0524%** | 34.0388% | 37.0252% |
| `legal_two` | 4.1560% | 4.5821% | **5.0081%** | 5.4342% | 5.8603% |
| `legal_three` | 0.3990% | 0.3552% | **0.3115%** | 0.2677% | 0.2239% |
| `legal_four` | 17.1621% | 16.0513% | **14.9404%** | 13.8296% | 12.7188% |
| `legal_six` | 5.7566% | 6.1061% | **6.4557%** | 6.8052% | 7.1548% |
| `legal_wicket` | 4.0619% | 4.2456% | **4.4293%** | 4.6130% | 4.7967% |
| `simple_wide` | 3.4925% | 3.5751% | **3.6577%** | 3.7403% | 3.8229% |
| `noball` | 0.3945% | 0.3991% | **0.4037%** | 0.4083% | 0.4128% |

### Conditional Distributions (Derived Directly from Blended Joint Probabilities)

| Conditional View | 100/0 | 75/25 | **50/50 (Selected)** | 25/75 | 0/100 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Wicket: `bowled` | 15.6733% | 15.6277% | **15.5858%** | 15.5473% | 15.5118% |
| Wicket: `caught` | 78.1457% | 78.1860% | **78.2229%** | 78.2570% | 78.2884% |
| Wicket: `lbw` | 6.1810% | 6.1863% | **6.1912%** | 6.1957% | 6.1999% |
| No-ball: `+0` batting runs | 46.5909% | 45.0618% | **43.5674%** | 42.1065% | 40.6780% |
| No-ball: `+1` batting run | 21.5909% | 23.2396% | **24.8508%** | 26.4259% | 27.9661% |
| No-ball: `+2` batting runs | 3.4091% | 3.6963% | **3.9770%** | 4.2514% | 4.5198% |
| No-ball: `+3` batting runs | 0.0000% | 0.0731% | **0.1444%** | 0.2142% | 0.2825% |
| No-ball: `+4` (boundary) | 19.3182% | 18.4864% | **17.6735%** | 16.8788% | 16.1017% |
| No-ball: `+6` (boundary) | 9.0909% | 9.4429% | **9.7869%** | 10.1232% | 10.4520% |
| Legal 4: `boundary` | 99.8955% | 99.8999% | **99.9049%** | 99.9107% | 99.9175% |
| Legal 4: `non_boundary` | 0.1045% | 0.1001% | **0.0951%** | 0.0893% | 0.0825% |
| Legal 6: `boundary` | 100.0000% | 99.9905% | **99.9819%** | 99.9743% | 99.9674% |
| Legal 6: `non_boundary` | 0.0000% | 0.0095% | **0.0181%** | 0.0257% | 0.0326% |

### Expected Unconstrained 5-Over Innings Metrics (G11)

*Assumption: These expectations apply to an **unconstrained 5-over (30-legal-ball) innings without target-based chase termination** (i.e., a 1st innings). In a simulated 2nd innings, early termination upon reaching the target strictly reduces mean runs, wickets, and illegal deliveries.*

| Blend | Eff. Early Wt | $P(\text{legal})$ | RPO | Unconstrained 5-Ov Runs | Unconstrained 5-Ov Wkts | Unconstrained 5-Ov Illegal |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100/0 | 100.00% | 0.961130 | 8.8830 | 44.42 | 1.268 | 1.213 |
| 75/25 | 81.50% | 0.960258 | 8.9823 | 44.91 | 1.326 | 1.242 |
| **50/50** | **63.01%** | **0.959386** | **9.0819** | **45.41** | **1.385** | **1.270** |
| 25/75 | 44.51% | 0.958515 | 9.1815 | 45.91 | 1.444 | 1.298 |
| 0/100 | 26.01% | 0.957643 | 9.2814 | 46.41 | 1.503 | 1.327 |

### Blend Selection Rationale (G06)

Selecting **50/50** (`--blend-early-weight 0.50`) is an **engineering judgment over the five empirical candidates**, not a statistically optimized fit against an independent 5-over cricket dataset (none exists in this calibration). The 50/50 blend (effectively 63% overs 1–5 and 37% overs 6–20) reflects a 5-over sprint's hybrid character—new-ball boundary fours (`14.94%`) tempered by middle/death six-hitting (`6.46%`) and wicket risk (`4.43%`)—while avoiding both the Powerplay's dot-ball inflation (`39.50%`) and full-innings strike-rotation dominance (`37.03%` singles), and preserving positive empirical mass on all 18 atomic states.

## 5. Complete Verbatim Execution Evidence (G08)

### Commands Executed

```bash
python3 calibrate_ipl_probabilities.py --run-tests

python3 calibrate_ipl_probabilities.py \
  --zip-path ipl_json.zip \
  --seasons 2022,2023,2024,2025,2026 \
  --blend-early-weight 0.50 \
  --output-json krikbuzz_5over_probabilities.json \
  --output-report calibration_report.json
```

### Complete Verbatim Output

```text
All 35 classifier & rounding unit tests passed.
---
Calibration complete and all validation assertions passed.
Archive SHA-256: 46ff2f5e41147510a55502e52ea8761b216a319974cad907d6ff2d8c2d4be495
Seasons (verified completed=True): ['2022', '2023', '2024', '2025', '2026']
Matches: 367 | Reg Innings: 730 | Super Overs Excluded: 4 (14 deliveries)
Early-over (overs 1-5): 22,305 eligible / 528 excluded (total 22,833)
Overall (all overs):    85,747 eligible / 1,929 excluded (total 87,676)
Malformed/non-striker records rejected: 0 | Innings with penalty_runs: 0
Selected Blend: early=0.50, overall=0.50 (Effective disjoint weights: overs 1-5=0.6301, overs 6-20=0.3699)
Derived-view max reconstruction drift: 6.62e-08
Terminal Chase Heuristic: 188 chases | eligible truncation candidates=33 (running=29, non_boundary_4/6=0, noball=1, wide=3)

Candidate Expected Unconstrained 5-Over Innings Metrics (no chase termination):
  100_0 (eff_early=100.00%): RPO=8.8830 | 5-ov Runs(uncap/cap)=44.42/44.42 | 5-ov Wkts=1.268 | 5-ov Illegal=1.213 | P(legal)=0.961130
  75_25 (eff_early=81.50%): RPO=8.9823 | 5-ov Runs(uncap/cap)=44.91/44.91 | 5-ov Wkts=1.326 | 5-ov Illegal=1.242 | P(legal)=0.960258
  50_50 (eff_early=63.01%): RPO=9.0819 | 5-ov Runs(uncap/cap)=45.41/45.41 | 5-ov Wkts=1.385 | 5-ov Illegal=1.270 | P(legal)=0.959386
  25_75 (eff_early=44.51%): RPO=9.1815 | 5-ov Runs(uncap/cap)=45.91/45.91 | 5-ov Wkts=1.444 | 5-ov Illegal=1.298 | P(legal)=0.958515
  0_100 (eff_early=26.01%): RPO=9.2814 | 5-ov Runs(uncap/cap)=46.41/46.41 | 5-ov Wkts=1.503 | 5-ov Illegal=1.327 | P(legal)=0.957643

Output JSON SHA-256:   e5b6fd12a16c424fe00f705efffcd18626592c8c81f7278a96ca5f91a352d48a
Output Report SHA-256: 74181ebdab60afb7e066d27c43764b28610174b0903e778cd87cc3b704f4b945
```

## 6. Terminal Chase Heuristic, Boundary Semantics & Rare-Outcome Uncertainty

### Broadened Terminal Chase Analysis (G04)

Across the 367 matches, **188 second-innings chases** reached their target (`0` occurred in overs 1–5; `0` innings contained pre- or post-innings `penalty_runs`):

* **33 eligible deliveries** (`0.038%` of `85,747` overall eligible deliveries) matched the observable potential-truncation heuristic:
  * `29` legal running-run winning deliveries (`18` singles with 1 needed, `9` twos with 2 needed, `2` threes with 3 needed).
  * `0` winning non-boundary fours or sixes.
  * `1` winning no-ball (`batter = 0`, `needed = 1`; `0` winning no-balls had credited batting runs).
  * `3` winning wides (terminating play immediately).
* **151 boundary winning deliveries** (`85` sixes, `66` fours; `123` overshooting target, `28` exact) were credited in full under cricket Laws. The remaining `4` (`2` byes, `2` leg-byes) are excluded unsupported extras.
* **Methodological limitation:** These `33` deliveries represent only the count matching the observable heuristic—historical credited scores cannot reveal counterfactual outcomes had play continued (e.g., an outfield drive stopped by a winning single before crossing the rope, or an aggressive shot induced solely by needing 1–2 runs). No counterfactual imputation was invented.

### Boundary Metadata vs. Physical Running (G05)

Cricsheet's `runs.non_boundary: true` flag strictly distinguishes **observed non-boundary 4/6 outcomes** (`9` fours and `2` sixes in overall; `4` fours and `0` sixes in overs 1–5) from **observed boundary 4/6 outcomes** (`10,897` fours and `6,133` sixes). Non-boundary credits can arise from either all-run scores or overthrows; the data does not separate the two. Accordingly, the JSON and script label these states `non_boundary`, and treating them as physical running runs in Krikbuzz Live is an explicit simulator-level approximation.

### Rare-Outcome Statistical Uncertainty (G09)

Six-decimal representation preserves rare empirical outcomes computationally (`>= 0.000001`), but **does not imply six-decimal statistical accuracy**. Exact 95% Wilson score confidence intervals on A and B, plus disjoint-sample 1-SE estimates on the 50/50 blend, show wide relative uncertainty for the rarest states:

| Atomic State | Early (A) Count & 95% Wilson CI | Overall (B) Count & 95% Wilson CI | 50/50 Blend ± 1 SE (Disjoint) |
| :--- | :--- | :--- | :--- |
| `noball__3` | 0 (`0.0000%`, \[0.0000%, 0.0172%\]) | 1 (`0.0012%`, \[0.0002%, 0.0066%\]) | `0.0006%` ± `0.0006%` |
| `legal_six__non_boundary` | 0 (`0.0000%`, \[0.0000%, 0.0172%\]) | 2 (`0.0023%`, \[0.0006%, 0.0085%\]) | `0.0012%` ± `0.0008%` |
| `legal_four__non_boundary` | 4 (`0.0179%`, \[0.0070%, 0.0461%\]) | 9 (`0.0105%`, \[0.0055%, 0.0199%\]) | `0.0142%` ± `0.0058%` |
| `noball__2` | 3 (`0.0134%`, \[0.0046%, 0.0395%\]) | 16 (`0.0187%`, \[0.0115%, 0.0303%\]) | `0.0161%` ± `0.0053%` |
| `noball__6__boundary` | 8 (`0.0359%`, \[0.0182%, 0.0708%\]) | 37 (`0.0432%`, \[0.0313%, 0.0595%\]) | `0.0395%` ± `0.0086%` |
| `noball__4__boundary` | 17 (`0.0762%`, \[0.0476%, 0.1220%\]) | 57 (`0.0665%`, \[0.0513%, 0.0861%\]) | `0.0713%` ± `0.0122%` |
| `legal_three` | 89 (`0.3990%`, \[0.3244%, 0.4907%\]) | 192 (`0.2239%`, \[0.1944%, 0.2579%\]) | `0.3115%` ± `0.0272%` |

## 7. Statistical Limitations & Engineering Recommendations

### Statistical Limitations

* **T20-to-5-over format gap:** T20 matches contain a consolidation phase absent from 5-over sprints, so T20-calibrated probabilities likely understate early aggression and wicket variance relative to a true 5-over exhibition format.
* **IPL Impact Player era (2023–2026):** Four of the five included seasons featured the Impact Player rule, deepening batting orders and raising scoring rates relative to historical T20 norms.
* **Excluded event share (`2.20%` overall):** Removing leg-byes (`1.26%`), byes (`0.21%`), run-outs (`0.27%`), stumping (`0.09%`), and multi-run wides (`0.29%`) keeps the simulator strictly within its supported event taxonomy but slightly understates real-world extras and fielding dismissals.
* **Static i.i.d. model:** No phase progression, free-hit state after no-balls, batter fatigue, or chase pressure is modeled, by design.

### Engineering Recommendations

1. **Use `atomic_joint_probabilities` as the sole authoritative sampling table (G12):** Single-draw sampling over the 18-state table eliminates the `6.62e-08` max reconstruction drift present in independently rounded `derived_informational_views`.
2. **Validate config on startup:** Enforce exact 18-key membership, finite nonnegative values, `abs(sum - 1.0) <= 1e-6`, and `P(legal) > 0`.
3. **Display ODC-By 1.0 attribution:** Surface `provenance.license.required_attribution_notice` in Krikbuzz Live's About/Credits section or documentation.
4. **Pin seasons & checksums on recalibration:** Run `calibrate_ipl_probabilities.py --run-tests` before any future recalibration and pass explicit completed `--seasons` rather than inferring seasons dynamically.

## 8. Concise Decision Registry Summary

> **Decision: Krikbuzz Live 5-Over Delivery Probability Calibration (50/50 Empirical IPL Blend, v1.1.0)**
>
> * **Status:** Approved (entrant sign-off, 23 Dec 2026 IST; G01 / all 6 confirmation items approved in Section 9 and recorded under `S14`)
> * **Authoritative Representation:** `atomic_joint_probabilities` (18 mutually exclusive states summing to `1.000000`; `primary_probabilities` and `conditional_probabilities` are non-authoritative derived views with max rounding drift `6.62e-08`).
> * **Data Provenance:** Cricsheet IPL JSON v1.3.0 (`ipl_json.zip`, SHA-256 `46ff2f5e...495`), 5 verified completed seasons (2022–2026; 367 matches, 730 regulation innings; 4 Super Overs / 14 deliveries excluded). Licensed under ODC-By 1.0 (attribution required).
> * **Sample Sizes:** Overs 1–5: `22,305` eligible / `528` excluded (`2.31%`). Overall: `85,747` eligible / `1,929` excluded (`2.20%`). Malformed records: `0`.
> * **Selected Model:** Static i.i.d. **50/50 engineering blend** of Early-Over + Overall distributions (effective disjoint weights: **63.01% overs 1–5**, **36.99% overs 6–20**), 6-decimal largest-remainder rounding preserving all rare empirical states (`noball__3 = 0.000006`, `legal_six__non_boundary = 0.000012`).
> * **Unconstrained 5-Over Benchmark (1st-Innings / No Chase Termination):** `9.0819` RPO (`45.41` runs), `1.385` wickets, `1.270` illegal deliveries, $P(\text{legal}) = 0.959386$.
> * **Retained Artifacts:** `krikbuzz_5over_probabilities.json` (SHA-256 `e5b6fd12...d48a`), `calibrate_ipl_probabilities.py`, `krikbuzz_5over_calibration_report.md`.

## 9. G01 Registry Confirmation Checklist (6 Scope Items)

Because the project decision registry was not attached during the calibration run, these 6 items were presented for explicit confirmation and **approved by the entrant on 23 Dec 2026 IST** (`registry_alignment_status` updated to `approved` and recorded under `S14`):

1. **Non-boundary 4s & 6s (`legal_four__non_boundary`, `legal_six__non_boundary`):** Confirm mapping Cricsheet `non_boundary=true` credits to simulator physical running runs (or confirm whether they should instead be folded into boundary 4/6 or excluded).
2. **Supported no-ball batting-run set:** Confirm `{0, 1, 2, 3, 4, 6}` is the approved no-ball batting-run taxonomy.
3. **Exclusion of non-boundary no-ball 4s & 6s:** Confirm exclusion (0 empirical occurrences in 2022–2026, so zero numerical impact on current data).
4. **`caught and bowled` → `caught` mapping:** Confirm grouping `caught and bowled` (`112` overall) into `caught` per Law 33.
5. **Authoritative flat atomic sampling:** Confirm `atomic_joint_probabilities` as the sole authoritative sampling table (with primary/conditional views informational only).
6. **Positive probability floor for rare supported outcomes:** Confirm retaining strictly positive 6-decimal floors (`0.000006` for `noball__3`, `0.000012` for `legal_six__non_boundary`).