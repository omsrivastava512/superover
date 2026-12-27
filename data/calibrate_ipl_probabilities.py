#!/usr/bin/env python3
"""
Empirical Cricket Delivery Probability Calibration for Krikbuzz Live (5-Over Simulator)

Reproducible analysis of Cricsheet's Indian Premier League (IPL) ball-by-ball JSON dataset
across explicitly verified completed seasons (default: 2022, 2023, 2024, 2025, 2026),
blending disjoint Opening (overs 1–5) and Death (overs 16–20) phases.

Data Source:
    Cricsheet (https://cricsheet.org/downloads/ipl_json.zip)
    License: Open Data Commons Attribution License (ODC-By 1.0)
             https://opendatacommons.org/licenses/by/1-0/

Usage:
    # Run built-in classifier & validation unit tests:
    python3 calibrate_ipl_probabilities.py --run-tests

    # Run full Opening (overs 1-5) + Death (overs 16-20) calibration:
    python3 calibrate_ipl_probabilities.py \
        --zip-path ipl_json.zip \
        --seasons 2022,2023,2024,2025,2026 \
        --blend-opening-weight 0.50 \
        --output-json krikbuzz_5over_probabilities_final.json \
        --output-report calibration_report.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any

CRICSHEET_IPL_URL = "https://cricsheet.org/downloads/ipl_json.zip"
USER_AGENT = (
    "Mozilla/5.0 (compatible; Google-Agent; "
    "+https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
)
DEFAULT_COMPLETED_SEASONS = ["2022", "2023", "2024", "2025", "2026"]

# Phase definitions (0-indexed Cricsheet over numbers)
OPENING_OVERS = range(0, 5)   # Overs 1–5
DEATH_OVERS = range(15, 20)   # Overs 16–20

SUPPORTED_LEGAL_WICKET_MAP = {
    "bowled": "bowled",
    "caught": "caught",
    "caught and bowled": "caught",
    "lbw": "lbw",
}

SUPPORTED_BATTER_RUNS = {0, 1, 2, 3, 4, 6}

# Canonical ordering of mutually exclusive atomic joint states (18 states)
ATOMIC_STATES = [
    "legal_dot",
    "legal_single",
    "legal_two",
    "legal_three",
    "legal_four__boundary",
    "legal_four__non_boundary",
    "legal_six__boundary",
    "legal_six__non_boundary",
    "legal_wicket__bowled",
    "legal_wicket__caught",
    "legal_wicket__lbw",
    "simple_wide",
    "noball__0",
    "noball__1",
    "noball__2",
    "noball__3",
    "noball__4__boundary",
    "noball__6__boundary",
]

PRIMARY_GROUPS = {
    "legal_dot": ["legal_dot"],
    "legal_single": ["legal_single"],
    "legal_two": ["legal_two"],
    "legal_three": ["legal_three"],
    "legal_four": ["legal_four__boundary", "legal_four__non_boundary"],
    "legal_six": ["legal_six__boundary", "legal_six__non_boundary"],
    "legal_wicket": [
        "legal_wicket__bowled",
        "legal_wicket__caught",
        "legal_wicket__lbw",
    ],
    "simple_wide": ["simple_wide"],
    "noball": [
        "noball__0",
        "noball__1",
        "noball__2",
        "noball__3",
        "noball__4__boundary",
        "noball__6__boundary",
    ],
}

STATE_RUNS = {
    "legal_dot": 0,
    "legal_single": 1,
    "legal_two": 2,
    "legal_three": 3,
    "legal_four__boundary": 4,
    "legal_four__non_boundary": 4,
    "legal_six__boundary": 6,
    "legal_six__non_boundary": 6,
    "legal_wicket__bowled": 0,
    "legal_wicket__caught": 0,
    "legal_wicket__lbw": 0,
    "simple_wide": 1,
    "noball__0": 1,
    "noball__1": 2,
    "noball__2": 3,
    "noball__3": 4,
    "noball__4__boundary": 5,
    "noball__6__boundary": 7,
}

STATE_IS_LEGAL = {
    s: (not s.startswith("simple_wide") and not s.startswith("noball"))
    for s in ATOMIC_STATES
}
STATE_IS_WICKET = {s: s.startswith("legal_wicket__") for s in ATOMIC_STATES}

RARE_STATES_FOR_UNCERTAINTY = [
    "noball__3",
    "legal_six__non_boundary",
    "legal_four__non_boundary",
    "noball__2",
    "noball__6__boundary",
    "noball__4__boundary",
    "legal_three",
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download_dataset(dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(CRICSHEET_IPL_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp, dest.open("wb") as out:
        out.write(resp.read())


def is_strict_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def wilson_ci(k: int, n: int, z: float = 1.959963984540054) -> tuple[float, float]:
    """Compute exact 95% Wilson score confidence interval for binomial proportion k/n."""
    if n <= 0:
        return (0.0, 0.0)
    p = k / n
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    return (max(0.0, center - half), min(1.0, center + half))


def classify_delivery(delivery: dict[str, Any]) -> tuple[str, str]:
    """
    Validate and classify a single Cricsheet delivery into either:
      ("eligible", atomic_state_name)
    or:
      ("excluded", exclusion_reason)
    """
    if not isinstance(delivery, dict):
        return ("excluded", "malformed_non_dict_delivery")

    for req_field in ("batter", "bowler", "non_striker"):
        val = delivery.get(req_field)
        if not isinstance(val, str) or not val.strip():
            return ("excluded", f"malformed_missing_{req_field}")

    runs = delivery.get("runs")
    if not isinstance(runs, dict):
        return ("excluded", "malformed_missing_runs_object")
    for rk in ("batter", "extras", "total"):
        if rk not in runs or not is_strict_int(runs[rk]):
            return ("excluded", f"malformed_runs_field:{rk}")

    batter_runs = runs["batter"]
    extras_runs = runs["extras"]
    total_runs = runs["total"]

    if batter_runs < 0 or extras_runs < 0 or total_runs < 0:
        return ("excluded", "malformed_negative_runs")
    if total_runs != batter_runs + extras_runs:
        return ("excluded", "malformed_runs_sum_mismatch")

    nb_raw = runs.get("non_boundary", False)
    if not isinstance(nb_raw, bool):
        return ("excluded", "malformed_non_boundary_type")
    non_boundary = nb_raw

    extras = delivery.get("extras")
    if extras is None:
        extras = {}
    if not isinstance(extras, dict):
        return ("excluded", "malformed_extras_type")
    for ek, ev in extras.items():
        if not isinstance(ek, str) or not is_strict_int(ev) or ev <= 0:
            return ("excluded", f"malformed_extra_component:{ek}")
    if sum(extras.values()) != extras_runs:
        return ("excluded", "malformed_extras_sum_mismatch")
    if extras_runs == 0 and len(extras) > 0:
        return ("excluded", "malformed_extras_present_with_zero_runs")
    if extras_runs > 0 and len(extras) == 0:
        return ("excluded", "malformed_extras_missing_with_positive_runs")

    wickets = delivery.get("wickets")
    if wickets is None:
        wickets = []
    if not isinstance(wickets, list):
        return ("excluded", "malformed_wickets_type")

    extra_keys = tuple(sorted(extras.keys()))

    # 1. Deliveries with wickets
    if wickets:
        if len(wickets) > 1:
            return ("excluded", "multi_wicket_delivery")
        w0 = wickets[0]
        if not isinstance(w0, dict) or not isinstance(w0.get("kind"), str):
            return ("excluded", "malformed_wicket_entry")
        w_kind = w0["kind"]
        player_out = w0.get("player_out")
        if not isinstance(player_out, str) or not player_out.strip():
            return ("excluded", "malformed_wicket_missing_player_out")

        if extra_keys:
            return ("excluded", f"wicket_on_extra:{w_kind}+{'+'.join(extra_keys)}")
        if batter_runs > 0:
            return ("excluded", f"wicket_with_batter_runs:{w_kind}")
        if w_kind in SUPPORTED_LEGAL_WICKET_MAP:
            if player_out != delivery["batter"]:
                return ("excluded", f"wicket_non_striker_dismissal:{w_kind}")
            mapped = SUPPORTED_LEGAL_WICKET_MAP[w_kind]
            return ("eligible", f"legal_wicket__{mapped}")
        if w_kind == "run out":
            return ("excluded", "wicket_run_out_legal")
        if w_kind == "stumped":
            return ("excluded", "wicket_stumped_legal")
        return ("excluded", f"wicket_other_unsupported:{w_kind}")

    # 2. Deliveries with extras (and no wickets)
    if extra_keys:
        if extra_keys == ("wides",):
            wide_runs = extras["wides"]
            if wide_runs == 1 and batter_runs == 0:
                return ("eligible", "simple_wide")
            return ("excluded", f"complex_wide_multi_run:wides={wide_runs}")
        if extra_keys == ("noballs",):
            nb_runs = extras["noballs"]
            if nb_runs != 1:
                return ("excluded", f"complex_noball:noballs={nb_runs}")
            if batter_runs not in SUPPORTED_BATTER_RUNS:
                return ("excluded", f"noball_unsupported_batter_runs:{batter_runs}")
            if batter_runs in (4, 6):
                if non_boundary:
                    return ("excluded", f"noball_non_boundary_{batter_runs}")
                return ("eligible", f"noball__{batter_runs}__boundary")
            return ("eligible", f"noball__{batter_runs}")
        if extra_keys == ("legbyes",):
            return ("excluded", "legbyes_only")
        if extra_keys == ("byes",):
            return ("excluded", "byes_only")
        return ("excluded", f"complex_extras:{'+'.join(extra_keys)}")

    # 3. Clean legal deliveries (no extras, no wickets)
    if batter_runs == 0:
        return ("eligible", "legal_dot")
    if batter_runs == 1:
        return ("eligible", "legal_single")
    if batter_runs == 2:
        return ("eligible", "legal_two")
    if batter_runs == 3:
        return ("eligible", "legal_three")
    if batter_runs == 4:
        return (
            "eligible",
            "legal_four__non_boundary" if non_boundary else "legal_four__boundary",
        )
    if batter_runs == 6:
        return (
            "eligible",
            "legal_six__non_boundary" if non_boundary else "legal_six__boundary",
        )
    return ("excluded", f"legal_unsupported_batter_runs:{batter_runs}")


def round_simplex(
    probs: dict[str, float],
    decimals: int = 6,
    preserve_positive: bool = True,
) -> dict[str, float]:
    """Largest-remainder simplex rounding with exact Decimal sum == 1.0 and positive floor."""
    scale = 10**decimals
    keys = list(probs.keys())
    raw_scaled = {k: probs[k] * scale for k in keys}
    floors = {k: math.floor(raw_scaled[k]) for k in keys}

    if preserve_positive:
        for k in keys:
            if probs[k] > 0.0 and floors[k] == 0:
                floors[k] = 1

    current_sum = sum(floors.values())
    diff = scale - current_sum

    if diff > 0:
        remainders = sorted(
            keys,
            key=lambda k: (raw_scaled[k] - floors[k], probs[k]),
            reverse=True,
        )
        for k in remainders[:diff]:
            floors[k] += 1
    elif diff < 0:
        adjustable = sorted(
            [k for k in keys if floors[k] > 1],
            key=lambda k: (raw_scaled[k] - floors[k], -probs[k]),
        )
        for k in adjustable[: (-diff)]:
            floors[k] -= 1

    quant = Decimal(10) ** (-decimals)
    result = {
        k: float((Decimal(floors[k]) * quant).quantize(quant, rounding=ROUND_HALF_UP))
        for k in keys
    }
    assert sum(Decimal(str(v)) for v in result.values()) == Decimal("1"), (
        f"Rounded simplex failed normalization: {sum(result.values())}"
    )
    return result


def compute_expected_metrics(
    joint_probs: dict[str, float],
    overs: int = 5,
    max_wickets: int = 10,
) -> dict[str, float]:
    """
    Compute expected runs, wickets, illegal deliveries, and outcome counts
    (dots, singles, twos, threes, fours, sixes) for an unconstrained
    (1st-innings / no target-chase early termination) 5-over innings.
    """
    p_legal = sum(p for s, p in joint_probs.items() if STATE_IS_LEGAL[s])
    p_illegal = 1.0 - p_legal
    p_wicket = sum(p for s, p in joint_probs.items() if STATE_IS_WICKET[s])
    e_runs_per_delivery = sum(STATE_RUNS[s] * p for s, p in joint_probs.items())

    e_deliveries_per_legal_ball = 1.0 / p_legal
    e_illegal_per_legal_ball = p_illegal / p_legal
    e_runs_per_legal_ball = e_runs_per_delivery / p_legal
    e_wickets_per_legal_ball = p_wicket / p_legal

    total_legal_balls = overs * 6
    e_total_deliveries_uncapped = total_legal_balls * e_deliveries_per_legal_ball

    # Absorbing Markov chain for 30 legal balls capped at 10 wickets
    p_w_given_legal = e_wickets_per_legal_ball
    dp = [[0.0] * (max_wickets + 1) for _ in range(total_legal_balls + 1)]
    dp[0][0] = 1.0
    capped_expected_legal_balls = 0.0
    for b in range(total_legal_balls):
        for w in range(max_wickets):
            prob = dp[b][w]
            if prob == 0.0:
                continue
            capped_expected_legal_balls += prob
            dp[b + 1][w + 1] += prob * p_w_given_legal
            dp[b + 1][w] += prob * (1.0 - p_w_given_legal)

    prob_all_out = sum(dp[b][max_wickets] for b in range(1, total_legal_balls + 1))
    e_total_deliveries_capped = capped_expected_legal_balls * e_deliveries_per_legal_ball

    p_dot = joint_probs["legal_dot"]
    p_single = joint_probs["legal_single"]
    p_two = joint_probs["legal_two"]
    p_three = joint_probs["legal_three"]
    p_four_legal = joint_probs["legal_four__boundary"] + joint_probs["legal_four__non_boundary"]
    p_four_total = p_four_legal + joint_probs["noball__4__boundary"]
    p_six_legal = joint_probs["legal_six__boundary"] + joint_probs["legal_six__non_boundary"]
    p_six_total = p_six_legal + joint_probs["noball__6__boundary"]

    return {
        "p_legal": p_legal,
        "p_illegal": p_illegal,
        "expected_runs_per_delivery": e_runs_per_delivery,
        "expected_deliveries_per_legal_over": 6.0 * e_deliveries_per_legal_ball,
        "expected_runs_per_legal_over": 6.0 * e_runs_per_legal_ball,
        "expected_wickets_per_legal_over": 6.0 * e_wickets_per_legal_ball,
        "expected_illegal_per_legal_over": 6.0 * e_illegal_per_legal_ball,
        "five_over_unconstrained_uncapped_runs": total_legal_balls * e_runs_per_legal_ball,
        "five_over_unconstrained_uncapped_wickets": total_legal_balls * e_wickets_per_legal_ball,
        "five_over_unconstrained_uncapped_illegal": total_legal_balls * e_illegal_per_legal_ball,
        "five_over_unconstrained_uncapped_total_deliveries": e_total_deliveries_uncapped,
        "five_over_unconstrained_uncapped_legal_dots": e_total_deliveries_uncapped * p_dot,
        "five_over_unconstrained_uncapped_legal_singles": e_total_deliveries_uncapped * p_single,
        "five_over_unconstrained_uncapped_legal_twos": e_total_deliveries_uncapped * p_two,
        "five_over_unconstrained_uncapped_legal_threes": e_total_deliveries_uncapped * p_three,
        "five_over_unconstrained_uncapped_legal_fours": e_total_deliveries_uncapped * p_four_legal,
        "five_over_unconstrained_uncapped_total_fours_incl_noball": e_total_deliveries_uncapped * p_four_total,
        "five_over_unconstrained_uncapped_legal_sixes": e_total_deliveries_uncapped * p_six_legal,
        "five_over_unconstrained_uncapped_total_sixes_incl_noball": e_total_deliveries_uncapped * p_six_total,
        "five_over_unconstrained_capped_expected_legal_balls": capped_expected_legal_balls,
        "five_over_unconstrained_10wkt_capped_runs": capped_expected_legal_balls * e_runs_per_legal_ball,
        "five_over_unconstrained_10wkt_capped_wickets": capped_expected_legal_balls * e_wickets_per_legal_ball,
        "five_over_unconstrained_10wkt_capped_illegal": capped_expected_legal_balls * e_illegal_per_legal_ball,
        "five_over_unconstrained_10wkt_capped_legal_dots": e_total_deliveries_capped * p_dot,
        "five_over_unconstrained_10wkt_capped_legal_singles": e_total_deliveries_capped * p_single,
        "five_over_unconstrained_10wkt_capped_legal_fours": e_total_deliveries_capped * p_four_legal,
        "five_over_unconstrained_10wkt_capped_total_fours_incl_noball": e_total_deliveries_capped * p_four_total,
        "five_over_unconstrained_10wkt_capped_legal_sixes": e_total_deliveries_capped * p_six_legal,
        "five_over_unconstrained_10wkt_capped_total_sixes_incl_noball": e_total_deliveries_capped * p_six_total,
        "five_over_unconstrained_prob_all_out": prob_all_out,
    }


def derive_distributions(joint_probs: dict[str, float]) -> dict[str, Any]:
    """Derive primary and conditional distributions directly from joint probabilities."""
    primary = {
        cat: sum(joint_probs[s] for s in states)
        for cat, states in PRIMARY_GROUPS.items()
    }

    p_w = primary["legal_wicket"]
    cond_wicket = {
        "bowled": joint_probs["legal_wicket__bowled"] / p_w,
        "caught": joint_probs["legal_wicket__caught"] / p_w,
        "lbw": joint_probs["legal_wicket__lbw"] / p_w,
    }

    p_nb = primary["noball"]
    cond_noball = {
        "0": joint_probs["noball__0"] / p_nb,
        "1": joint_probs["noball__1"] / p_nb,
        "2": joint_probs["noball__2"] / p_nb,
        "3": joint_probs["noball__3"] / p_nb,
        "4": joint_probs["noball__4__boundary"] / p_nb,
        "6": joint_probs["noball__6__boundary"] / p_nb,
    }

    p_4 = primary["legal_four"]
    cond_four = {
        "boundary": joint_probs["legal_four__boundary"] / p_4,
        "non_boundary": joint_probs["legal_four__non_boundary"] / p_4,
    }

    p_6 = primary["legal_six"]
    cond_six = {
        "boundary": joint_probs["legal_six__boundary"] / p_6,
        "non_boundary": joint_probs["legal_six__non_boundary"] / p_6,
    }

    return {
        "joint": joint_probs,
        "primary": primary,
        "conditional_wicket_mode": cond_wicket,
        "conditional_noball_batter_runs": cond_noball,
        "conditional_legal_four_type": cond_four,
        "conditional_legal_six_type": cond_six,
    }


def validate_distribution(label: str, dist: dict[str, Any], tol: float = 1e-12) -> None:
    joint = dist["joint"]
    primary = dist["primary"]
    assert set(joint.keys()) == set(ATOMIC_STATES), f"{label}: unexpected joint keys"
    assert all(math.isfinite(v) and v >= 0.0 for v in joint.values()), f"{label}: invalid joint prob"
    assert abs(sum(joint.values()) - 1.0) < tol, f"{label}: joint sum != 1"
    assert abs(sum(primary.values()) - 1.0) < tol, f"{label}: primary sum != 1"

    p_legal = sum(v for s, v in joint.items() if STATE_IS_LEGAL[s])
    assert p_legal > 0.0, f"{label}: non-positive legal probability"

    for cond_name in (
        "conditional_wicket_mode",
        "conditional_noball_batter_runs",
        "conditional_legal_four_type",
        "conditional_legal_six_type",
    ):
        cond = dist[cond_name]
        assert all(math.isfinite(v) and v >= 0.0 for v in cond.values()), f"{label}: invalid {cond_name}"
        assert abs(sum(cond.values()) - 1.0) < tol, f"{label}: {cond_name} sum != 1"

    assert abs(primary["legal_wicket"] * dist["conditional_wicket_mode"]["bowled"] - joint["legal_wicket__bowled"]) < tol
    assert abs(primary["legal_wicket"] * dist["conditional_wicket_mode"]["caught"] - joint["legal_wicket__caught"]) < tol
    assert abs(primary["legal_wicket"] * dist["conditional_wicket_mode"]["lbw"] - joint["legal_wicket__lbw"]) < tol
    assert abs(primary["legal_four"] * dist["conditional_legal_four_type"]["boundary"] - joint["legal_four__boundary"]) < tol
    assert abs(primary["legal_four"] * dist["conditional_legal_four_type"]["non_boundary"] - joint["legal_four__non_boundary"]) < tol
    assert abs(primary["legal_six"] * dist["conditional_legal_six_type"]["boundary"] - joint["legal_six__boundary"]) < tol
    assert abs(primary["legal_six"] * dist["conditional_legal_six_type"]["non_boundary"] - joint["legal_six__non_boundary"]) < tol
    for r_key, s_key in [
        ("0", "noball__0"),
        ("1", "noball__1"),
        ("2", "noball__2"),
        ("3", "noball__3"),
        ("4", "noball__4__boundary"),
        ("6", "noball__6__boundary"),
    ]:
        assert abs(primary["noball"] * dist["conditional_noball_batter_runs"][r_key] - joint[s_key]) < tol


def verify_completed_seasons(
    selected_seasons: list[str],
    matches_by_season: dict[str, list[dict[str, Any]]],
    allow_incomplete: bool = False,
) -> dict[str, dict[str, Any]]:
    """Verify each selected season has a decided Final and full-season match count (>= 55)."""
    verification: dict[str, dict[str, Any]] = {}
    for s in selected_seasons:
        mlist = matches_by_season.get(s, [])
        finals = [
            m for m in mlist
            if str(m.get("info", {}).get("event", {}).get("stage", "")).strip().lower() == "final"
        ]
        decided_finals = [
            m for m in finals
            if "winner" in m.get("info", {}).get("outcome", {})
            or "eliminator" in m.get("info", {}).get("outcome", {})
        ]
        final_dates = sorted(
            d for m in decided_finals for d in m.get("info", {}).get("dates", [])
        )
        is_completed = len(decided_finals) >= 1 and len(mlist) >= 55
        verification[s] = {
            "matches_found": len(mlist),
            "decided_final_found": len(decided_finals) >= 1,
            "final_date": final_dates[-1] if final_dates else None,
            "verified_completed": is_completed,
        }
        if not is_completed and not allow_incomplete:
            raise ValueError(
                f"Season '{s}' failed completion verification: {verification[s]}. "
                "Pass --allow-incomplete-seasons to override."
            )
    return verification


def compute_max_rounding_drift(
    rounded_joint: dict[str, float],
    rounded_primary: dict[str, float],
    rounded_conds: dict[str, dict[str, float]],
) -> float:
    """Quantify max |primary * conditional - atomic_joint| across independently rounded tables."""
    diffs = [
        abs(rounded_primary["legal_wicket"] * rounded_conds["legal_wicket_mode"]["bowled"] - rounded_joint["legal_wicket__bowled"]),
        abs(rounded_primary["legal_wicket"] * rounded_conds["legal_wicket_mode"]["caught"] - rounded_joint["legal_wicket__caught"]),
        abs(rounded_primary["legal_wicket"] * rounded_conds["legal_wicket_mode"]["lbw"] - rounded_joint["legal_wicket__lbw"]),
        abs(rounded_primary["legal_four"] * rounded_conds["legal_four_type"]["boundary"] - rounded_joint["legal_four__boundary"]),
        abs(rounded_primary["legal_four"] * rounded_conds["legal_four_type"]["non_boundary"] - rounded_joint["legal_four__non_boundary"]),
        abs(rounded_primary["legal_six"] * rounded_conds["legal_six_type"]["boundary"] - rounded_joint["legal_six__boundary"]),
        abs(rounded_primary["legal_six"] * rounded_conds["legal_six_type"]["non_boundary"] - rounded_joint["legal_six__non_boundary"]),
    ]
    for r_key, s_key in [
        ("0", "noball__0"),
        ("1", "noball__1"),
        ("2", "noball__2"),
        ("3", "noball__3"),
        ("4", "noball__4__boundary"),
        ("6", "noball__6__boundary"),
    ]:
        diffs.append(abs(rounded_primary["noball"] * rounded_conds["noball_batter_runs"][r_key] - rounded_joint[s_key]))
    return max(diffs)


def run_classifier_tests() -> None:
    """Targeted unit tests for classify_delivery() and round_simplex()."""
    base = {"batter": "A", "bowler": "B", "non_striker": "C"}

    eligible_cases = [
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}}, "legal_dot"),
        ({**base, "runs": {"batter": 1, "extras": 0, "total": 1}}, "legal_single"),
        ({**base, "runs": {"batter": 2, "extras": 0, "total": 2}}, "legal_two"),
        ({**base, "runs": {"batter": 3, "extras": 0, "total": 3}}, "legal_three"),
        ({**base, "runs": {"batter": 4, "extras": 0, "total": 4}}, "legal_four__boundary"),
        ({**base, "runs": {"batter": 4, "extras": 0, "total": 4, "non_boundary": True}}, "legal_four__non_boundary"),
        ({**base, "runs": {"batter": 6, "extras": 0, "total": 6}}, "legal_six__boundary"),
        ({**base, "runs": {"batter": 6, "extras": 0, "total": 6, "non_boundary": True}}, "legal_six__non_boundary"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "bowled", "player_out": "A"}]}, "legal_wicket__bowled"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "caught", "player_out": "A"}]}, "legal_wicket__caught"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "caught and bowled", "player_out": "A"}]}, "legal_wicket__caught"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "lbw", "player_out": "A"}]}, "legal_wicket__lbw"),
        ({**base, "runs": {"batter": 0, "extras": 1, "total": 1}, "extras": {"wides": 1}}, "simple_wide"),
        ({**base, "runs": {"batter": 0, "extras": 1, "total": 1}, "extras": {"noballs": 1}}, "noball__0"),
        ({**base, "runs": {"batter": 1, "extras": 1, "total": 2}, "extras": {"noballs": 1}}, "noball__1"),
        ({**base, "runs": {"batter": 2, "extras": 1, "total": 3}, "extras": {"noballs": 1}}, "noball__2"),
        ({**base, "runs": {"batter": 3, "extras": 1, "total": 4}, "extras": {"noballs": 1}}, "noball__3"),
        ({**base, "runs": {"batter": 4, "extras": 1, "total": 5}, "extras": {"noballs": 1}}, "noball__4__boundary"),
        ({**base, "runs": {"batter": 6, "extras": 1, "total": 7}, "extras": {"noballs": 1}}, "noball__6__boundary"),
    ]
    for deliv, expected in eligible_cases:
        st, lbl = classify_delivery(deliv)
        assert (st, lbl) == ("eligible", expected), f"Expected eligible:{expected}, got {st}:{lbl}"

    excluded_cases = [
        ({**base, "runs": {"extras": 0, "total": 0}}, "malformed_runs_field:batter"),
        ({**base, "runs": {"batter": 0, "extras": 0}}, "malformed_runs_field:total"),
        ({**base, "runs": {"batter": 1, "extras": 0, "total": 2}}, "malformed_runs_sum_mismatch"),
        ({**base, "runs": {"batter": 0, "extras": 2, "total": 2}, "extras": {"wides": 1}}, "malformed_extras_sum_mismatch"),
        ({**base, "runs": {"batter": -1, "extras": 1, "total": 0}, "extras": {"wides": 1}}, "malformed_negative_runs"),
        ({"bowler": "B", "non_striker": "C", "runs": {"batter": 0, "extras": 0, "total": 0}}, "malformed_missing_batter"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "caught", "player_out": "C"}]}, "wicket_non_striker_dismissal:caught"),
        ({**base, "runs": {"batter": 0, "extras": 5, "total": 5}, "extras": {"wides": 5}}, "complex_wide_multi_run:wides=5"),
        ({**base, "runs": {"batter": 4, "extras": 1, "total": 5, "non_boundary": True}, "extras": {"noballs": 1}}, "noball_non_boundary_4"),
        ({**base, "runs": {"batter": 0, "extras": 1, "total": 1}, "extras": {"legbyes": 1}}, "legbyes_only"),
        ({**base, "runs": {"batter": 0, "extras": 1, "total": 1}, "extras": {"byes": 1}}, "byes_only"),
        ({**base, "runs": {"batter": 5, "extras": 0, "total": 5}}, "legal_unsupported_batter_runs:5"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "run out", "player_out": "C"}]}, "wicket_run_out_legal"),
        ({**base, "runs": {"batter": 0, "extras": 0, "total": 0}, "wickets": [{"kind": "stumped", "player_out": "A"}]}, "wicket_stumped_legal"),
        ({**base, "runs": {"batter": 0, "extras": 1, "total": 1}, "extras": {"wides": 1}, "wickets": [{"kind": "stumped", "player_out": "A"}]}, "wicket_on_extra:stumped+wides"),
    ]
    for deliv, expected in excluded_cases:
        st, lbl = classify_delivery(deliv)
        assert (st, lbl) == ("excluded", expected), f"Expected excluded:{expected}, got {st}:{lbl}"

    tiny = {"a": 0.9999996, "b": 0.0000004}
    r = round_simplex(tiny, decimals=6, preserve_positive=True)
    assert r["b"] == 0.000001 and r["a"] == 0.999999

    print(f"All {len(eligible_cases) + len(excluded_cases) + 1} classifier & rounding unit tests passed.")


def run_analysis(
    zip_path: Path,
    selected_seasons: list[str],
    blend_opening_weight: float = 0.50,
    allow_incomplete_seasons: bool = False,
) -> dict[str, Any]:
    if not (0.0 <= blend_opening_weight <= 1.0):
        raise ValueError(f"--blend-opening-weight must be in [0, 1], got {blend_opening_weight}")
    if not zip_path.exists():
        download_dataset(zip_path)

    zip_sha256 = sha256_file(zip_path)
    zf = zipfile.ZipFile(zip_path)

    all_matches: list[tuple[str, dict[str, Any]]] = []
    matches_by_season: dict[str, list[dict[str, Any]]] = defaultdict(list)
    season_dates: dict[str, list[str]] = defaultdict(list)
    data_versions: Counter[str] = Counter()

    for name in zf.namelist():
        if not name.endswith(".json"):
            continue
        data = json.loads(zf.read(name))
        data_versions[data.get("meta", {}).get("data_version", "unknown")] += 1
        season = str(data.get("info", {}).get("season", "unknown"))
        matches_by_season[season].append(data)
        season_dates[season].extend(data.get("info", {}).get("dates", []))
        all_matches.append((name, data))

    completion_verification = verify_completed_seasons(
        selected_seasons, matches_by_season, allow_incomplete=allow_incomplete_seasons
    )
    selected_set = set(selected_seasons)

    # Disjoint Opening (overs 0..4), Death (overs 15..19), plus Overall (for baseline comparison)
    eligible_open: Counter[str] = Counter({s: 0 for s in ATOMIC_STATES})
    eligible_death: Counter[str] = Counter({s: 0 for s in ATOMIC_STATES})
    eligible_overall: Counter[str] = Counter({s: 0 for s in ATOMIC_STATES})
    excluded_open: Counter[str] = Counter()
    excluded_death: Counter[str] = Counter()
    excluded_overall: Counter[str] = Counter()
    caught_breakdown_open: Counter[str] = Counter()
    caught_breakdown_death: Counter[str] = Counter()

    total_open = 0
    total_death = 0
    total_overall = 0
    total_reg_innings = 0
    total_super_over_innings = 0
    total_super_over_deliveries = 0
    innings_with_penalty_runs = 0

    season_stats: dict[str, dict[str, Any]] = {}
    for s in selected_seasons:
        dts = sorted(season_dates[s])
        season_stats[s] = {
            "matches": 0,
            "regulation_innings": 0,
            "super_over_innings": 0,
            "deliveries_opening_1_5": 0,
            "deliveries_death_16_20": 0,
            "deliveries_overall": 0,
            "date_start": dts[0] if dts else None,
            "date_end": dts[-1] if dts else None,
            "completion_check": completion_verification[s],
        }

    # Broadened terminal chase heuristic tracking across phases
    terminal_chase = {
        "total_successful_chases": 0,
        "opening_phase_successful_chases": 0,
        "death_phase_successful_chases": 0,
        "chases_with_innings_penalty_runs": 0,
        "by_observable_category_all": Counter(),
        "by_observable_category_death": Counter(),
        "death_heuristic_running_truncation_candidates": 0,
        "death_heuristic_winning_non_boundary_4_or_6": 0,
        "death_heuristic_winning_noball_any": 0,
        "death_heuristic_winning_noball_with_batter_runs": 0,
        "death_heuristic_winning_wide_any": 0,
        "death_heuristic_total_eligible_truncation_candidates": 0,
        "death_boundary_overshoots": 0,
        "death_boundary_exact_target": 0,
    }

    for name, data in all_matches:
        season = str(data.get("info", {}).get("season", "unknown"))
        if season not in selected_set:
            continue
        season_stats[season]["matches"] += 1

        for inn in data.get("innings", []):
            if inn.get("super_over", False):
                total_super_over_innings += 1
                season_stats[season]["super_over_innings"] += 1
                for ov in inn.get("overs", []):
                    total_super_over_deliveries += len(ov.get("deliveries", []))
                continue

            total_reg_innings += 1
            season_stats[season]["regulation_innings"] += 1

            pen = inn.get("penalty_runs", {}) or {}
            pre_pen = int(pen.get("pre", 0) or 0)
            post_pen = int(pen.get("post", 0) or 0)
            if pre_pen > 0 or post_pen > 0:
                innings_with_penalty_runs += 1

            cum_runs = pre_pen
            target_runs = inn.get("target", {}).get("runs")
            inn_deliveries: list[tuple[int, dict[str, Any], int, str]] = []

            for ov in inn.get("overs", []):
                ov_num = int(ov["over"])
                is_open = ov_num in OPENING_OVERS
                is_death = ov_num in DEATH_OVERS
                assert not (is_open and is_death), "Opening and Death phases must be disjoint"

                for deliv in ov.get("deliveries", []):
                    status, label = classify_delivery(deliv)
                    inn_deliveries.append((ov_num, deliv, cum_runs, status))
                    cum_runs += int(deliv.get("runs", {}).get("total", 0))

                    total_overall += 1
                    season_stats[season]["deliveries_overall"] += 1
                    if is_open:
                        total_open += 1
                        season_stats[season]["deliveries_opening_1_5"] += 1
                    if is_death:
                        total_death += 1
                        season_stats[season]["deliveries_death_16_20"] += 1

                    if status == "eligible":
                        eligible_overall[label] += 1
                        if is_open:
                            eligible_open[label] += 1
                            if label == "legal_wicket__caught":
                                caught_breakdown_open[deliv["wickets"][0]["kind"]] += 1
                        if is_death:
                            eligible_death[label] += 1
                            if label == "legal_wicket__caught":
                                caught_breakdown_death[deliv["wickets"][0]["kind"]] += 1
                    else:
                        excluded_overall[label] += 1
                        if is_open:
                            excluded_open[label] += 1
                        if is_death:
                            excluded_death[label] += 1

            final_total_with_post = cum_runs + post_pen
            if target_runs is not None and final_total_with_post >= target_runs and inn_deliveries:
                terminal_chase["total_successful_chases"] += 1
                if pre_pen > 0 or post_pen > 0:
                    terminal_chase["chases_with_innings_penalty_runs"] += 1
                last_ov, last_d, runs_before, last_status = inn_deliveries[-1]
                needed = target_runs - runs_before
                in_open = last_ov in OPENING_OVERS
                in_death = last_ov in DEATH_OVERS
                if in_open:
                    terminal_chase["opening_phase_successful_chases"] += 1
                if in_death:
                    terminal_chase["death_phase_successful_chases"] += 1

                r = last_d.get("runs", {})
                ex = tuple(sorted((last_d.get("extras", {}) or {}).keys()))
                br = int(r.get("batter", 0))
                nb = bool(r.get("non_boundary", False))

                if not ex:
                    if br in (4, 6) and not nb:
                        cat = f"boundary_{br}"
                        if in_death:
                            if br > needed:
                                terminal_chase["death_boundary_overshoots"] += 1
                            else:
                                terminal_chase["death_boundary_exact_target"] += 1
                    elif br in (4, 6) and nb:
                        cat = f"non_boundary_{br}"
                        if in_death:
                            terminal_chase["death_heuristic_winning_non_boundary_4_or_6"] += 1
                            if last_status == "eligible":
                                terminal_chase["death_heuristic_total_eligible_truncation_candidates"] += 1
                    else:
                        cat = f"running_{br}"
                        if in_death and br == needed and br < 4:
                            terminal_chase["death_heuristic_running_truncation_candidates"] += 1
                            if last_status == "eligible":
                                terminal_chase["death_heuristic_total_eligible_truncation_candidates"] += 1
                else:
                    cat = f"extra_{'+'.join(ex)}"
                    if in_death:
                        if "noballs" in ex:
                            terminal_chase["death_heuristic_winning_noball_any"] += 1
                            if br > 0:
                                terminal_chase["death_heuristic_winning_noball_with_batter_runs"] += 1
                            if last_status == "eligible":
                                terminal_chase["death_heuristic_total_eligible_truncation_candidates"] += 1
                        elif "wides" in ex:
                            terminal_chase["death_heuristic_winning_wide_any"] += 1
                            if last_status == "eligible":
                                terminal_chase["death_heuristic_total_eligible_truncation_candidates"] += 1

                terminal_chase["by_observable_category_all"][cat] += 1
                if in_death:
                    terminal_chase["by_observable_category_death"][cat] += 1

    # Exhaustive accounting assertions
    n_elig_open = sum(eligible_open.values())
    n_excl_open = sum(excluded_open.values())
    n_elig_death = sum(eligible_death.values())
    n_excl_death = sum(excluded_death.values())
    n_elig_overall = sum(eligible_overall.values())
    n_excl_overall = sum(excluded_overall.values())
    assert n_elig_open + n_excl_open == total_open, "Opening accounting mismatch"
    assert n_elig_death + n_excl_death == total_death, "Death accounting mismatch"
    assert n_elig_overall + n_excl_overall == total_overall, "Overall accounting mismatch"

    malformed_overall = {
        k: v for k, v in excluded_overall.items()
        if k.startswith("malformed_") or k.startswith("wicket_non_striker")
    }

    joint_open = {s: eligible_open[s] / n_elig_open for s in ATOMIC_STATES}
    joint_death = {s: eligible_death[s] / n_elig_death for s in ATOMIC_STATES}
    joint_overall = {s: eligible_overall[s] / n_elig_overall for s in ATOMIC_STATES}

    # Previous baseline (50/50 Opening + Overall) for exact Old vs New comparison
    old_joint_unrounded = {s: 0.5 * joint_open[s] + 0.5 * joint_overall[s] for s in ATOMIC_STATES}
    old_joint_rounded = round_simplex(old_joint_unrounded, decimals=6, preserve_positive=True)
    old_metrics_rounded = compute_expected_metrics(old_joint_rounded, overs=5, max_wickets=10)

    # Candidate Opening vs Death blends (100% disjoint phases)
    blend_specs = [
        ("100_0", 1.00),
        ("75_25", 0.75),
        ("50_50", 0.50),
        ("25_75", 0.25),
        ("0_100", 0.00),
    ]
    candidates: dict[str, Any] = {}
    for key, w_open in blend_specs:
        w_death = 1.0 - w_open
        blended_joint = {
            s: w_open * joint_open[s] + w_death * joint_death[s]
            for s in ATOMIC_STATES
        }
        dist = derive_distributions(blended_joint)
        validate_distribution(key, dist)
        metrics = compute_expected_metrics(blended_joint, overs=5, max_wickets=10)
        candidates[key] = {
            "opening_weight": w_open,
            "death_weight": w_death,
            "distributions": dist,
            "expected_unconstrained_metrics": metrics,
        }

    # Selected Opening + Death blend (CLI-parameterized, default 0.50)
    w_sel_open = blend_opening_weight
    w_sel_death = 1.0 - w_sel_open

    sel_joint = {
        s: w_sel_open * joint_open[s] + w_sel_death * joint_death[s]
        for s in ATOMIC_STATES
    }
    sel_dist = derive_distributions(sel_joint)
    validate_distribution("selected", sel_dist)

    # Rare-outcome uncertainty (exact disjoint samples -> exact independent variance sum)
    rare_uncertainty: dict[str, Any] = {}
    for s in RARE_STATES_FOR_UNCERTAINTY:
        lo_o, hi_o = wilson_ci(eligible_open[s], n_elig_open)
        lo_d, hi_d = wilson_ci(eligible_death[s], n_elig_death)
        var_o = (joint_open[s] * (1.0 - joint_open[s])) / n_elig_open
        var_d = (joint_death[s] * (1.0 - joint_death[s])) / n_elig_death
        blend_se = math.sqrt((w_sel_open**2) * var_o + (w_sel_death**2) * var_d)
        rare_uncertainty[s] = {
            "opening_count": eligible_open[s],
            "opening_prob": joint_open[s],
            "opening_wilson_95_ci": [lo_o, hi_o],
            "death_count": eligible_death[s],
            "death_prob": joint_death[s],
            "death_wilson_95_ci": [lo_d, hi_d],
            "selected_blend_prob": sel_joint[s],
            "selected_blend_se_disjoint": blend_se,
        }

    # Build authoritative rounded JSON config
    rounded_joint = round_simplex(sel_dist["joint"], decimals=6, preserve_positive=True)
    for s in ATOMIC_STATES:
        if sel_dist["joint"][s] > 0:
            assert rounded_joint[s] > 0, f"Rare outcome {s} rounded to zero!"

    rounded_primary_dec = {
        cat: round(sum(Decimal(str(rounded_joint[s])) for s in states), 6)
        for cat, states in PRIMARY_GROUPS.items()
    }
    rounded_primary = {k: float(v) for k, v in rounded_primary_dec.items()}
    assert sum(Decimal(str(v)) for v in rounded_primary.values()) == Decimal("1")

    rounded_conds = {
        "legal_wicket_mode": round_simplex(
            {
                "bowled": rounded_joint["legal_wicket__bowled"] / rounded_primary["legal_wicket"],
                "caught": rounded_joint["legal_wicket__caught"] / rounded_primary["legal_wicket"],
                "lbw": rounded_joint["legal_wicket__lbw"] / rounded_primary["legal_wicket"],
            },
            decimals=6,
            preserve_positive=True,
        ),
        "noball_batter_runs": round_simplex(
            {
                "0": rounded_joint["noball__0"] / rounded_primary["noball"],
                "1": rounded_joint["noball__1"] / rounded_primary["noball"],
                "2": rounded_joint["noball__2"] / rounded_primary["noball"],
                "3": rounded_joint["noball__3"] / rounded_primary["noball"],
                "4": rounded_joint["noball__4__boundary"] / rounded_primary["noball"],
                "6": rounded_joint["noball__6__boundary"] / rounded_primary["noball"],
            },
            decimals=6,
            preserve_positive=True,
        ),
        "legal_four_type": round_simplex(
            {
                "boundary": rounded_joint["legal_four__boundary"] / rounded_primary["legal_four"],
                "non_boundary": rounded_joint["legal_four__non_boundary"] / rounded_primary["legal_four"],
            },
            decimals=6,
            preserve_positive=True,
        ),
        "legal_six_type": round_simplex(
            {
                "boundary": rounded_joint["legal_six__boundary"] / rounded_primary["legal_six"],
                "non_boundary": rounded_joint["legal_six__non_boundary"] / rounded_primary["legal_six"],
            },
            decimals=6,
            preserve_positive=True,
        ),
    }

    max_rounding_drift = compute_max_rounding_drift(rounded_joint, rounded_primary, rounded_conds)
    rounded_metrics = compute_expected_metrics(rounded_joint, overs=5, max_wickets=10)

    config_json = {
        "schema_version": "2.0.0",
        "simulator": "Krikbuzz Live 5-Over Synthetic Cricket Simulator",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "registry_alignment_status": "finalized",
        "authoritative_distribution": "atomic_joint_probabilities",
        "calibration_model": {
            "type": "static_iid_delivery",
            "selection_basis": "engineering_judgment_over_empirical_disjoint_phase_candidates",
            "phases": {
                "opening": "IPL overs 1-5 (0-indexed 0-4)",
                "death": "IPL overs 16-20 (0-indexed 15-19)",
                "disjoint_samples": True,
            },
            "blend": {
                "opening_overs_1_to_5_weight": round(w_sel_open, 6),
                "death_overs_16_to_20_weight": round(w_sel_death, 6),
            },
            "precision_decimals": 6,
            "rare_outcome_preservation": True,
            "boundary_interpretation_note": (
                "Cricsheet's non_boundary flag distinguishes non-boundary 4s/6s (all-run scores or overthrows) "
                "from boundaries. Mapping non_boundary states to physical running runs is a simulator approximation."
            ),
            "derived_view_max_reconstruction_drift": round(max_rounding_drift, 10),
        },
        "provenance": {
            "source": "Cricsheet Indian Premier League (IPL) JSON Dataset",
            "url": CRICSHEET_IPL_URL,
            "cricsheet_data_version": "1.3.0",
            "archive_sha256": zip_sha256,
            "seasons_included": selected_seasons,
            "season_completion_verified": all(v["verified_completed"] for v in completion_verification.values()),
            "matches_included": sum(v["matches"] for v in season_stats.values()),
            "regulation_innings_included": total_reg_innings,
            "super_over_innings_excluded": total_super_over_innings,
            "super_over_deliveries_excluded": total_super_over_deliveries,
            "sample_sizes": {
                "opening_total_deliveries": total_open,
                "opening_eligible_deliveries": n_elig_open,
                "opening_excluded_deliveries": n_excl_open,
                "death_total_deliveries": total_death,
                "death_eligible_deliveries": n_elig_death,
                "death_excluded_deliveries": n_excl_death,
                "combined_phase_eligible_deliveries": n_elig_open + n_elig_death,
                "malformed_records_detected": len(malformed_overall),
            },
            "license": {
                "name": "Open Data Commons Attribution License (ODC-By 1.0)",
                "url": "https://opendatacommons.org/licenses/by/1-0/",
                "required_attribution_notice": (
                    "Contains information from Cricsheet (https://cricsheet.org/) "
                    "which is made available under the ODC Attribution License "
                    "(https://opendatacommons.org/licenses/by/1-0/)."
                ),
            },
        },
        "atomic_joint_probabilities": rounded_joint,
        "derived_informational_views": {
            "note": (
                "Non-authoritative convenience views derived from atomic_joint_probabilities. "
                "Sample directly from atomic_joint_probabilities to avoid 6-decimal conditional rounding drift."
            ),
            "primary_probabilities": rounded_primary,
            "conditional_probabilities": rounded_conds,
        },
        "expected_unconstrained_5_over_innings_metrics": {
            "assumption": (
                "Unconstrained 5-over (30-legal-ball) innings without target-based chase termination "
                "(representative of a 1st innings; 2nd-innings chase means are strictly lower)."
            ),
            "legal_delivery_probability": round(rounded_metrics["p_legal"], 6),
            "expected_runs_per_legal_over": round(rounded_metrics["expected_runs_per_legal_over"], 4),
            "expected_wickets_per_legal_over": round(rounded_metrics["expected_wickets_per_legal_over"], 4),
            "expected_illegal_deliveries_per_legal_over": round(rounded_metrics["expected_illegal_per_legal_over"], 4),
            "expected_runs_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_runs"], 4),
            "expected_wickets_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_wickets"], 4),
            "expected_illegal_deliveries_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_illegal"], 4),
            "expected_legal_dots_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_legal_dots"], 4),
            "expected_legal_singles_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_legal_singles"], 4),
            "expected_legal_fours_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_legal_fours"], 4),
            "expected_total_fours_incl_noball_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_total_fours_incl_noball"], 4),
            "expected_legal_sixes_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_legal_sixes"], 4),
            "expected_total_sixes_incl_noball_per_5_over_innings_uncapped": round(rounded_metrics["five_over_unconstrained_uncapped_total_sixes_incl_noball"], 4),
            "expected_runs_per_5_over_innings_10wkt_capped": round(rounded_metrics["five_over_unconstrained_10wkt_capped_runs"], 4),
            "expected_wickets_per_5_over_innings_10wkt_capped": round(rounded_metrics["five_over_unconstrained_10wkt_capped_wickets"], 4),
            "expected_illegal_deliveries_per_5_over_innings_10wkt_capped": round(rounded_metrics["five_over_unconstrained_10wkt_capped_illegal"], 4),
            "prob_all_out_within_5_overs": round(rounded_metrics["five_over_unconstrained_prob_all_out"], 6),
        },
    }

    report = {
        "provenance": config_json["provenance"],
        "archive_total_matches": len(all_matches),
        "data_versions": dict(data_versions),
        "season_stats": season_stats,
        "counts": {
            "opening_total": total_open,
            "opening_eligible_total": n_elig_open,
            "opening_excluded_total": n_excl_open,
            "opening_eligible_by_atomic_state": dict(eligible_open),
            "opening_excluded_by_reason": dict(excluded_open.most_common()),
            "opening_caught_breakdown": dict(caught_breakdown_open),
            "death_total": total_death,
            "death_eligible_total": n_elig_death,
            "death_excluded_total": n_excl_death,
            "death_eligible_by_atomic_state": dict(eligible_death),
            "death_excluded_by_reason": dict(excluded_death.most_common()),
            "death_caught_breakdown": dict(caught_breakdown_death),
            "malformed_records": malformed_overall,
            "innings_with_penalty_runs": innings_with_penalty_runs,
        },
        "terminal_chase_heuristic": {
            **{
                k: v for k, v in terminal_chase.items()
                if not k.startswith("by_observable_category")
            },
            "by_observable_category_all": dict(terminal_chase["by_observable_category_all"].most_common()),
            "by_observable_category_death": dict(terminal_chase["by_observable_category_death"].most_common()),
        },
        "rare_outcome_uncertainty": rare_uncertainty,
        "old_baseline_50_50_opening_overall": {
            "atomic_joint_probabilities": old_joint_rounded,
            "expected_unconstrained_metrics": old_metrics_rounded,
        },
        "candidates": candidates,
        "recommended_config": config_json,
    }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Calibrate Krikbuzz Live 5-over probabilities from Cricsheet IPL Opening (1-5) & Death (16-20) phases."
    )
    parser.add_argument("--run-tests", action="store_true", help="Run built-in classifier & rounding unit tests and exit.")
    parser.add_argument("--zip-path", type=Path, default=Path("ipl_json.zip"), help="Path to Cricsheet ipl_json.zip.")
    parser.add_argument(
        "--seasons",
        type=str,
        default=",".join(DEFAULT_COMPLETED_SEASONS),
        help="Comma-separated list of explicit completed IPL season identifiers.",
    )
    parser.add_argument(
        "--blend-opening-weight",
        type=float,
        default=0.50,
        help="Weight on Opening (overs 1-5) distribution in [0.0, 1.0]; remainder goes to Death (overs 16-20).",
    )
    parser.add_argument(
        "--allow-incomplete-seasons",
        action="store_true",
        help="Bypass strict completed-season verification (not recommended for production).",
    )
    parser.add_argument("--output-json", type=Path, default=Path("krikbuzz_5over_probabilities_final.json"))
    parser.add_argument("--output-report", type=Path, default=Path("calibration_report.json"))
    args = parser.parse_args()

    if args.run_tests:
        run_classifier_tests()
        return

    selected_seasons = [s.strip() for s in args.seasons.split(",") if s.strip()]
    report = run_analysis(
        zip_path=args.zip_path,
        selected_seasons=selected_seasons,
        blend_opening_weight=args.blend_opening_weight,
        allow_incomplete_seasons=args.allow_incomplete_seasons,
    )
    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.output_report.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(json.dumps(report["recommended_config"], indent=2) + "\n", encoding="utf-8")
    args.output_report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    prov = report["provenance"]
    cnt = report["counts"]
    tc = report["terminal_chase_heuristic"]
    cal = report["recommended_config"]["calibration_model"]
    out_json_sha = sha256_file(args.output_json)
    out_rep_sha = sha256_file(args.output_report)

    print("Calibration complete and all validation assertions passed.")
    print(f"Archive SHA-256: {prov['archive_sha256']}")
    print(f"Seasons (verified completed={prov['season_completion_verified']}): {prov['seasons_included']}")
    print(f"Matches: {prov['matches_included']} | Reg Innings: {prov['regulation_innings_included']} | Super Overs Excluded: {prov['super_over_innings_excluded']} ({prov['super_over_deliveries_excluded']} deliveries)")
    print(f"Opening (overs 1-5):  {cnt['opening_eligible_total']:,} eligible / {cnt['opening_excluded_total']:,} excluded (total {cnt['opening_total']:,})")
    print(f"Death   (overs 16-20): {cnt['death_eligible_total']:,} eligible / {cnt['death_excluded_total']:,} excluded (total {cnt['death_total']:,})")
    print(f"Malformed/non-striker records rejected: {len(cnt['malformed_records'])} | Innings with penalty_runs: {cnt['innings_with_penalty_runs']}")
    print(
        f"Selected Disjoint Blend: opening={cal['blend']['opening_overs_1_to_5_weight']:.2f}, "
        f"death={cal['blend']['death_overs_16_to_20_weight']:.2f} (0% sample overlap)"
    )
    print(f"Derived-view max reconstruction drift: {cal['derived_view_max_reconstruction_drift']:.2e}")
    print(
        f"Death-Phase Terminal Chase Heuristic: {tc['death_phase_successful_chases']} chases ended in overs 16-20 (of {tc['total_successful_chases']} total) | "
        f"death eligible truncation candidates={tc['death_heuristic_total_eligible_truncation_candidates']} "
        f"(running={tc['death_heuristic_running_truncation_candidates']}, non_boundary_4/6={tc['death_heuristic_winning_non_boundary_4_or_6']}, "
        f"noball={tc['death_heuristic_winning_noball_any']}, wide={tc['death_heuristic_winning_wide_any']})"
    )
    print("\nCandidate Expected Unconstrained 5-Over Innings Metrics (Opening vs Death, no chase termination):")
    for k, c in report["candidates"].items():
        m = c["expected_unconstrained_metrics"]
        print(
            f"  {k:>5s}: RPO={m['expected_runs_per_legal_over']:.4f} | "
            f"Runs(uncap/cap)={m['five_over_unconstrained_uncapped_runs']:.2f}/{m['five_over_unconstrained_10wkt_capped_runs']:.2f} | "
            f"Wkts={m['five_over_unconstrained_uncapped_wickets']:.3f} | "
            f"Dots={m['five_over_unconstrained_uncapped_legal_dots']:.2f} | "
            f"1s={m['five_over_unconstrained_uncapped_legal_singles']:.2f} | "
            f"4s={m['five_over_unconstrained_uncapped_legal_fours']:.2f} | "
            f"6s={m['five_over_unconstrained_uncapped_legal_sixes']:.2f} | "
            f"Illegal={m['five_over_unconstrained_uncapped_illegal']:.3f}"
        )
    print(f"\nOutput JSON SHA-256:   {out_json_sha}")
    print(f"Output Report SHA-256: {out_rep_sha}")


if __name__ == "__main__":
    main()