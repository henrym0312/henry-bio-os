#!/usr/bin/env python3
"""Nightly causal analytics engine for HenryLifeOS (reads daily_life_matrix, writes insights)."""

from __future__ import annotations

import argparse
import json
import math
import os
import socket
import time
import urllib.parse
import warnings
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import psycopg
from psycopg.rows import dict_row
from scipy import stats
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from statsmodels.stats.multitest import multipletests

TZ = ZoneInfo("Europe/London")

OUTCOMES: dict[str, str] = {
    "hrv_avg_ms": "Nocturnal HRV (ms)",
    "deep_sleep_min": "Deep Sleep (min)",
    "sleep_efficiency_pct": "Sleep Efficiency (%)",
    "lowest_hr_bpm": "Lowest Nocturnal HR (bpm)",
    "readiness_score": "Readiness Score",
    "mental_focus": "Mental Focus (1-10)",
    "task_completion_rate": "Task Completion Rate",
}

OVERNIGHT_OUTCOMES = {
    "hrv_avg_ms",
    "deep_sleep_min",
    "sleep_efficiency_pct",
    "lowest_hr_bpm",
    "readiness_score",
}

FEATURES: dict[str, str] = {
    "mac_mins": "Mac Screen Time (min)",
    "iphone_mins": "iPhone Screen Time (min)",
    "combined_screen_mins": "Combined Screen Time (min)",
    "wall_clock_screen_mins": "Wall-Clock Screen Time (min)",
    "late_night_screen_mins": "Late-Night Screen Time (min)",
    "deep_work_mins": "Deep Work Screen Time (min)",
    "context_switches": "Context Switches",
    "micro_checks": "iPhone Micro-Checks",
    "social_screen_mins": "Social App Time (min)",
    "video_screen_mins": "Media App Time (min)",
    "dev_productivity_mins": "Dev & Productivity Time (min)",
    "adhd_med_doses": "ADHD Med Doses",
    "adhd_total_mg": "ADHD Total Dose (mg)",
    "last_adhd_med_hour": "Last ADHD Dose Hour",
    "am_pills_taken": "AM Pills Taken",
    "pm_pills_taken": "PM Pills Taken",
    "creatine_mg": "Creatine (mg)",
    "ginkgo_mg": "Ginkgo Biloba (mg)",
    "ashwagandha_mg": "Ashwagandha (mg)",
    "vitamin_d_ug": "Vitamin D (ug)",
    "magnesium_citrate_mg": "Magnesium Citrate (mg)",
    "caffeine_total_mg": "Caffeine Total (mg)",
    "last_caffeine_hour": "Last Caffeine Hour",
    "bedtime_caffeine_mg": "Bedtime Caffeine (mg)",
    "alcohol_units": "Alcohol (units)",
    "last_alcohol_hour": "Last Alcohol Hour",
    "emails_received_gmail": "Gmail Received",
    "emails_sent_gmail": "Gmail Sent",
    "emails_received_uni": "Uni Emails Received",
    "emails_sent_uni": "Uni Emails Sent",
    "emails_total": "Total Emails",
    "imessages_received": "iMessages Received",
    "imessages_sent": "iMessages Sent",
    "imessages_total": "Total iMessages",
    "late_comms_count": "Late-Night Comms (21:00-04:00)",
    "temp_mean_c": "Mean Temperature (C)",
    "humidity_pct": "Humidity (%)",
    "uv_max": "Max UV Index",
    "cloud_cover_pct": "Cloud Cover (%)",
    "precipitation_mm": "Precipitation (mm)",
    "pressure_hpa": "Barometric Pressure (hPa)",
    "pressure_delta_24h": "24h Pressure Change (hPa)",
    "pm25": "PM2.5 (ug/m3)",
    "european_aqi": "European AQI",
    "photoperiod_hours": "Photoperiod (hours)",
    "env_audio_avg_db": "Ambient Noise Avg (dBA)",
    "env_audio_max_db": "Ambient Noise Max (dBA)",
    "headphone_audio_avg_db": "Headphone Avg (dBA)",
    "headphone_audio_mins": "Headphone Duration (min)",
    "time_in_daylight_mins": "Daylight Exposure (min)",
    "body_mass_kg": "Body Mass (kg)",
    "workout_mins": "Workout Duration (min)",
    "hours_at_home": "Hours at Home",
    "drive_mins": "Drive Duration (min)",
    "drive_trips": "Drive Trips",
    "is_away_sleep": "Sleeping Away From Home",
    "tv_active_mins": "Fire TV Active (min)",
    "tv_late_mins": "Fire TV Late Night (min)",
    "audio_playback_mins": "Mac Audio Playback (min)",
    "music_mins": "Mac Music Playback (min)",
    "video_mins": "Mac Video Playback (min)",
    "bedtime_audio_used": "Bedtime Audio Used",
    "spend_total_gbp": "Total Spend (GBP)",
    "tx_count": "Transactions Count",
    "spend_groceries_gbp": "Groceries Spend (GBP)",
    "spend_takeaway_gbp": "Takeaway Spend (GBP)",
    "spend_coffee_gbp": "Coffee Spend (GBP)",
    "spend_social_pubs_gbp": "Social/Pubs Spend (GBP)",
    "late_spend_count": "Late-Night Purchases",
    "social_bandwidth": "Social Bandwidth (0-3)",
    "steps": "Daily Steps",
    "active_calories": "Active Calories (kcal)",
    "stress_high_mins": "Daytime High Stress (min)",
    "recovery_high_mins": "Daytime High Recovery (min)",
    "tasks_remaining": "Tasks Remaining",
    "is_weekend": "Weekend Indicator",
    "calendar_event_count": "Calendar Events",
    "calendar_scheduled_mins": "Scheduled Calendar Time (min)",
    "calendar_early_start": "Early Morning Start (Before 8:45am)",
    "calendar_latest_end_hour": "Latest Calendar Finish (hour)",
    "bedtime_drift_mins": "Bedtime Drift vs 7d Median (min)",
    "waketime_drift_mins": "Wake Time Drift vs 7d Median (min)",
    "sleep_schedule_drift_mins": "Sleep Schedule Drift (min)",
    "screen_to_sleep_gap_mins": "Screen-Off to Sleep Gap (min)",
}

THRESHOLD_RULES: list[dict[str, Any]] = [
    {
        "feature_key": "am_pills_taken",
        "rule": "am_pills_taken == 1 vs 0",
        "low_label": "Missed AM Pills (0)",
        "high_label": "Taken AM Pills (1)",
        "split_fn": lambda s: s == 1,
    },
    {
        "feature_key": "pm_pills_taken",
        "rule": "pm_pills_taken == 1 vs 0",
        "low_label": "Missed PM Pills (0)",
        "high_label": "Taken PM Pills (1)",
        "split_fn": lambda s: s == 1,
    },
    {
        "feature_key": "creatine_mg",
        "rule": "creatine_mg >= 1000 vs < 1000",
        "low_label": "< 1000 mg",
        "high_label": ">= 1000 mg",
        "split_fn": lambda s: s >= 1000,
    },
    {
        "feature_key": "late_night_screen_mins",
        "rule": "late_night_screen_mins > 30 vs <= 30",
        "low_label": "<= 30 min",
        "high_label": "> 30 min",
        "split_fn": lambda s: s > 30,
    },
    {
        "feature_key": "mac_mins",
        "rule": "mac_mins > 360 vs <= 360",
        "low_label": "<= 360 min",
        "high_label": "> 360 min",
        "split_fn": lambda s: s > 360,
    },
    {
        "feature_key": "caffeine_total_mg",
        "rule": "caffeine_total_mg > 200 vs <= 200",
        "low_label": "<= 200 mg",
        "high_label": "> 200 mg",
        "split_fn": lambda s: s > 200,
    },
    {
        "feature_key": "bedtime_caffeine_mg",
        "rule": "bedtime_caffeine_mg > 30 vs <= 30",
        "low_label": "<= 30 mg",
        "high_label": "> 30 mg",
        "split_fn": lambda s: s > 30,
    },
    {
        "feature_key": "alcohol_units",
        "rule": "alcohol_units > 0 vs 0",
        "low_label": "0 units",
        "high_label": "> 0 units",
        "split_fn": lambda s: s > 0,
    },
    {
        "feature_key": "pressure_delta_24h",
        "rule": "pressure_delta_24h < -5 vs >= -5",
        "low_label": ">= -5 hPa (Stable/Rising)",
        "high_label": "< -5 hPa (Sharp Drop)",
        "split_fn": lambda s: s < -5,
    },
    {
        "feature_key": "temp_mean_c",
        "rule": "temp_mean_c < 5 vs >= 5",
        "low_label": ">= 5 C",
        "high_label": "< 5 C (Cold)",
        "split_fn": lambda s: s < 5,
    },
    {
        "feature_key": "photoperiod_hours",
        "rule": "photoperiod_hours < 9 vs >= 9",
        "low_label": ">= 9 h",
        "high_label": "< 9 h (Short Day)",
        "split_fn": lambda s: s < 9,
    },
    {
        "feature_key": "calendar_early_start",
        "rule": "calendar_early_start == 1 vs 0",
        "low_label": "No Pre-08:45 Event (0)",
        "high_label": "Early Start <08:45 (1)",
        "split_fn": lambda s: s == 1,
    },
    {
        "feature_key": "sleep_schedule_drift_mins",
        "rule": "sleep_schedule_drift_mins > 60 vs <= 60",
        "low_label": "<= 60 min drift",
        "high_label": "> 60 min drift",
        "split_fn": lambda s: s > 60,
    },
    {
        "feature_key": "screen_to_sleep_gap_mins",
        "rule": "screen_to_sleep_gap_mins < 30 vs >= 30",
        "low_label": ">= 30 min screen-free",
        "high_label": "< 30 min screen-off gap",
        "split_fn": lambda s: s < 30,
    },
    {
        "feature_key": "time_in_daylight_mins",
        "rule": "time_in_daylight_mins >= 25 vs < 25",
        "low_label": "< 25 min",
        "high_label": ">= 25 min",
        "split_fn": lambda s: s >= 25,
    },
    {
        "feature_key": "imessages_total",
        "rule": "imessages_total > 120 vs <= 120",
        "low_label": "<= 120 msgs",
        "high_label": "> 120 msgs",
        "split_fn": lambda s: s > 120,
    },
    {
        "feature_key": "late_comms_count",
        "rule": "late_comms_count > 10 vs <= 10",
        "low_label": "<= 10 late comms",
        "high_label": "> 10 late comms",
        "split_fn": lambda s: s > 10,
    },
    {
        "feature_key": "hours_at_home",
        "rule": "hours_at_home > 18 vs <= 18",
        "low_label": "<= 18 h",
        "high_label": "> 18 h",
        "split_fn": lambda s: s > 18,
    },
]


def load_database_url() -> str:
    if os.environ.get("DATABASE_URL"):
        return os.environ["DATABASE_URL"]
    for candidate in (
        Path.home() / "Projects" / "henry-bio-os" / ".env.local",
        Path.home() / ".config" / "henry-life" / "env",
    ):
        if not candidate.is_file():
            continue
        for raw in candidate.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "DATABASE_URL":
                return v.strip().strip('"').strip("'")
    raise RuntimeError("DATABASE_URL not found in environment or ~/Projects/henry-bio-os/.env.local")


def align_feature_for_lag(df: pd.DataFrame, feature_col: str, lag_days: int) -> pd.Series:
    """Align feature at (day - lag_days) to outcome at (day) using calendar dates."""
    if lag_days == 0:
        return df[feature_col]
    shifted_days = df["day_dt"] - pd.to_timedelta(lag_days, unit="D")
    lookup = df.set_index("day_dt")[feature_col]
    return pd.Series(shifted_days.map(lookup).values, index=df.index, dtype="float64")


def compute_lagged_correlations(df: pd.DataFrame) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []

    for outcome_key, outcome_label in OUTCOMES.items():
        if outcome_key not in df.columns:
            continue
        y_all = pd.to_numeric(df[outcome_key], errors="coerce")
        candidates: list[dict[str, Any]] = []

        for feature_key, feature_label in FEATURES.items():
            if feature_key not in df.columns or feature_key == outcome_key:
                continue
            for lag_days in (0, 1, 2):
                x_raw = align_feature_for_lag(df, feature_key, lag_days)
                x_num = pd.to_numeric(x_raw, errors="coerce")
                mask = x_num.notna() & y_all.notna()
                n = int(mask.sum())
                if n < 14:
                    continue
                x_vals = x_num[mask].to_numpy(dtype=float)
                y_vals = y_all[mask].to_numpy(dtype=float)
                if np.nanstd(x_vals) < 1e-12 or np.nanstd(y_vals) < 1e-12:
                    continue

                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    res = stats.spearmanr(x_vals, y_vals)
                r_val = float(res.statistic)
                p_val = float(res.pvalue)
                if math.isnan(r_val) or math.isnan(p_val):
                    continue

                candidates.append(
                    {
                        "outcome_key": outcome_key,
                        "outcome_label": outcome_label,
                        "feature_key": feature_key,
                        "feature_label": feature_label,
                        "lag_days": lag_days,
                        "sample_n": n,
                        "spearman_r": round(r_val, 4),
                        "p_value": round(p_val, 6),
                        "fdr_q_value": None,
                        "shap_importance": None,
                        "marginal_effect": None,
                        "direction": "positive" if r_val >= 0 else "negative",
                        "confidence_tier": "exploratory",
                    }
                )

        if not candidates:
            continue

        pvals = [c["p_value"] for c in candidates]
        _, qvals, _, _ = multipletests(pvals, method="fdr_bh")
        for c, q in zip(candidates, qvals):
            q_val = round(float(q), 6)
            c["fdr_q_value"] = q_val
            if q_val < 0.05 and c["sample_n"] >= 30:
                c["confidence_tier"] = "high"
            elif q_val < 0.10 or (c["p_value"] < 0.05 and c["sample_n"] >= 20):
                c["confidence_tier"] = "moderate"
            else:
                c["confidence_tier"] = "exploratory"

        candidates.sort(key=lambda c: (c["p_value"], -abs(c["spearman_r"])))
        kept = [c for idx, c in enumerate(candidates) if c["p_value"] < 0.10 or idx < 10]
        results.extend(kept)

    return results


def enrich_multivariate_importance(
    df: pd.DataFrame,
    drivers: list[dict[str, Any]],
) -> None:
    """Fit RidgeCV with weekend control per (outcome, lag) and populate importance + effect."""
    driver_index: dict[tuple[str, str, int], dict[str, Any]] = {
        (d["outcome_key"], d["feature_key"], d["lag_days"]): d for d in drivers
    }

    for outcome_key in OUTCOMES:
        if outcome_key not in df.columns:
            continue
        y_all = pd.to_numeric(df[outcome_key], errors="coerce")
        valid_y_mask = y_all.notna()
        n_y = int(valid_y_mask.sum())
        if n_y < 20:
            continue

        for lag_days in (0, 1):
            aligned_cols: dict[str, pd.Series] = {}
            for feature_key in FEATURES:
                if feature_key not in df.columns or feature_key == outcome_key:
                    continue
                s = pd.to_numeric(
                    align_feature_for_lag(df, feature_key, lag_days), errors="coerce"
                )[valid_y_mask]
                non_null = int(s.notna().sum())
                if non_null >= 20 and s.dropna().nunique() >= 2 and float(s.dropna().std()) > 1e-12:
                    aligned_cols[feature_key] = s

            if "is_weekend" in df.columns and "is_weekend" not in aligned_cols:
                wk = pd.to_numeric(
                    align_feature_for_lag(df, "is_weekend", lag_days), errors="coerce"
                )[valid_y_mask]
                if int(wk.notna().sum()) >= 20 and wk.dropna().nunique() >= 2:
                    aligned_cols["is_weekend"] = wk

            if len(aligned_cols) < 2:
                continue

            X_df = pd.DataFrame(aligned_cols)
            y_vec = y_all[valid_y_mask].to_numpy(dtype=float)

            pipe = Pipeline(
                [
                    ("imputer", SimpleImputer(strategy="median")),
                    ("scaler", StandardScaler()),
                    ("ridge", RidgeCV(alphas=np.logspace(-2, 3, 25))),
                ]
            )
            pipe.fit(X_df, y_vec)
            coefs = pipe.named_steps["ridge"].coef_

            perm = permutation_importance(
                pipe,
                X_df,
                y_vec,
                n_repeats=25,
                random_state=42,
                n_jobs=1,
            )

            for col_name, coef_val, imp_val in zip(
                X_df.columns, coefs, perm.importances_mean
            ):
                drv = driver_index.get((outcome_key, col_name, lag_days))
                if drv is not None:
                    drv["marginal_effect"] = round(float(coef_val), 4)
                    drv["shap_importance"] = round(max(0.0, float(imp_val)), 5)


def compute_threshold_cliffs(df: pd.DataFrame) -> list[dict[str, Any]]:
    cliffs: list[dict[str, Any]] = []

    for outcome_key, outcome_label in OUTCOMES.items():
        if outcome_key not in df.columns:
            continue
        y_all = pd.to_numeric(df[outcome_key], errors="coerce")
        lag_days = 1 if outcome_key in OVERNIGHT_OUTCOMES else 0

        for rule_def in THRESHOLD_RULES:
            feature_key = rule_def["feature_key"]
            if feature_key not in df.columns or feature_key == outcome_key:
                continue

            x_raw = align_feature_for_lag(df, feature_key, lag_days)
            x_num = pd.to_numeric(x_raw, errors="coerce")
            mask = x_num.notna() & y_all.notna()
            if int(mask.sum()) < 10:
                continue

            x_valid = x_num[mask]
            y_valid = y_all[mask]
            is_high = rule_def["split_fn"](x_valid)

            high_vals = y_valid[is_high].to_numpy(dtype=float)
            low_vals = y_valid[~is_high].to_numpy(dtype=float)
            if len(low_vals) < 5 or len(high_vals) < 5:
                continue

            low_med = float(np.median(low_vals))
            high_med = float(np.median(high_vals))
            mw = stats.mannwhitneyu(low_vals, high_vals, alternative="two-sided")
            p_val = float(mw.pvalue)
            if math.isnan(p_val):
                continue

            rule_str = (
                f"prior_day {rule_def['rule']}" if lag_days == 1 else rule_def["rule"]
            )
            cliffs.append(
                {
                    "outcome_key": outcome_key,
                    "outcome_label": outcome_label,
                    "feature_key": feature_key,
                    "feature_label": FEATURES.get(feature_key, feature_key),
                    "threshold_rule": rule_str,
                    "low_bucket_label": rule_def["low_label"],
                    "high_bucket_label": rule_def["high_label"],
                    "low_n": int(len(low_vals)),
                    "high_n": int(len(high_vals)),
                    "low_median": round(low_med, 3),
                    "high_median": round(high_med, 3),
                    "median_delta": round(high_med - low_med, 3),
                    "p_value": round(p_val, 6),
                }
            )

    cliffs.sort(key=lambda c: (c["p_value"], -abs(c["median_delta"])))
    return cliffs


def compute_group_contrasts(df: pd.DataFrame) -> list[dict[str, Any]]:
    score_cols = [
        ("readiness_score", 1.0),
        ("hrv_avg_ms", 1.0),
        ("deep_sleep_min", 1.0),
        ("mental_focus", 1.0),
    ]
    z_parts: list[pd.Series] = []
    for col, sign in score_cols:
        if col not in df.columns:
            continue
        s = pd.to_numeric(df[col], errors="coerce")
        if int(s.notna().sum()) >= 10 and float(s.dropna().std()) > 1e-12:
            z = (s - float(s.mean())) / float(s.std(ddof=1))
            z_parts.append(z * sign)

    if not z_parts:
        return []

    z_frame = pd.concat(z_parts, axis=1)
    valid_counts = z_frame.notna().sum(axis=1)
    composite = z_frame.mean(axis=1)
    composite[valid_counts < min(2, len(z_parts))] = np.nan

    scored = df.loc[composite.notna()].copy()
    scored["_composite_z"] = composite[composite.notna()]
    if len(scored) < 20:
        return []

    decile_n = max(3, int(round(len(scored) * 0.10)))
    scored = scored.sort_values("_composite_z", ascending=True)
    worst_df = scored.iloc[:decile_n]
    best_df = scored.iloc[-decile_n:]

    contrasts: list[dict[str, Any]] = []
    for feature_key, feature_label in FEATURES.items():
        if feature_key not in scored.columns:
            continue
        best_vals = pd.to_numeric(best_df[feature_key], errors="coerce").dropna().to_numpy(dtype=float)
        worst_vals = pd.to_numeric(worst_df[feature_key], errors="coerce").dropna().to_numpy(dtype=float)
        if len(best_vals) < 3 or len(worst_vals) < 3:
            continue

        mean_best = float(np.mean(best_vals))
        mean_worst = float(np.mean(worst_vals))
        var_b = float(np.var(best_vals, ddof=1)) if len(best_vals) > 1 else 0.0
        var_w = float(np.var(worst_vals, ddof=1)) if len(worst_vals) > 1 else 0.0
        denom = len(best_vals) + len(worst_vals) - 2
        if denom <= 0:
            continue
        pooled_sd = math.sqrt(((len(best_vals) - 1) * var_b + (len(worst_vals) - 1) * var_w) / denom)
        if pooled_sd < 1e-12:
            continue

        cohens_d = (mean_best - mean_worst) / pooled_sd
        contrasts.append(
            {
                "cohort_label": "Composite Recovery & Focus Deciles (Top 10% vs Bottom 10%)",
                "feature_key": feature_key,
                "feature_label": feature_label,
                "best_10_mean": round(mean_best, 3),
                "worst_10_mean": round(mean_worst, 3),
                "effect_size_d": round(cohens_d, 3),
                "sample_n": int(len(best_vals) + len(worst_vals)),
            }
        )

    contrasts.sort(key=lambda c: -abs(c["effect_size_d"]))
    return contrasts


def evaluate_active_experiments(conn: psycopg.Connection, df: pd.DataFrame, today_str: str) -> list[dict[str, Any]]:
    evaluated: list[dict[str, Any]] = []
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, name, feature_key, target_outcomes, start_day, end_day, baseline_days
            FROM life_experiments
            WHERE status = 'active' AND end_day <= %s
            """,
            (today_str,),
        )
        exps = cur.fetchall()

    for exp in exps:
        start_d = datetime.strptime(exp["start_day"], "%Y-%m-%d").date()
        end_d = datetime.strptime(exp["end_day"], "%Y-%m-%d").date()
        baseline_start = (start_d - timedelta(days=int(exp["baseline_days"] or 21))).isoformat()
        baseline_end = (start_d - timedelta(days=1)).isoformat()

        interv_df = df[(df["day"] >= start_d.isoformat()) & (df["day"] <= end_d.isoformat())]
        base_df = df[(df["day"] >= baseline_start) & (df["day"] <= baseline_end)]

        targets = exp["target_outcomes"] or []
        outcome_stats: list[dict[str, Any]] = []
        sig_positive = 0
        sig_negative = 0

        for outcome_key in targets:
            if outcome_key not in df.columns:
                continue
            i_vals = pd.to_numeric(interv_df[outcome_key], errors="coerce").dropna().to_numpy(dtype=float)
            b_vals = pd.to_numeric(base_df[outcome_key], errors="coerce").dropna().to_numpy(dtype=float)
            if len(i_vals) < 3 or len(b_vals) < 3:
                continue
            mw = stats.mannwhitneyu(b_vals, i_vals, alternative="two-sided")
            p_val = float(mw.pvalue)
            delta = float(np.median(i_vals) - np.median(b_vals))
            if p_val < 0.05:
                if delta > 0:
                    sig_positive += 1
                elif delta < 0:
                    sig_negative += 1
            outcome_stats.append(
                {
                    "outcome_key": outcome_key,
                    "baseline_n": int(len(b_vals)),
                    "intervention_n": int(len(i_vals)),
                    "baseline_median": round(float(np.median(b_vals)), 3),
                    "intervention_median": round(float(np.median(i_vals)), 3),
                    "median_delta": round(delta, 3),
                    "p_value": round(p_val, 6),
                }
            )

        if sig_positive > 0 and sig_negative == 0:
            verdict = "positive_shift"
        elif sig_negative > 0 and sig_positive == 0:
            verdict = "negative_shift"
        else:
            verdict = "inconclusive"

        results_payload = {
            "evaluated_at": datetime.now(TZ).isoformat(),
            "baseline_window": f"{baseline_start}..{baseline_end}",
            "intervention_window": f"{exp['start_day']}..{exp['end_day']}",
            "outcomes": outcome_stats,
        }

        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE life_experiments
                SET status = 'completed', verdict = %s, results_json = %s::jsonb
                WHERE id = %s
                """,
                (verdict, json.dumps(results_payload), exp["id"]),
            )
        evaluated.append({"id": exp["id"], "name": exp["name"], "verdict": verdict})

    return evaluated


def build_summary_digest(
    window_days: int,
    matrix_days: int,
    drivers: list[dict[str, Any]],
    cliffs: list[dict[str, Any]],
    contrasts: list[dict[str, Any]],
    evaluated_experiments: list[dict[str, Any]],
) -> dict[str, Any]:
    top_drivers = sorted(
        drivers,
        key=lambda d: (d["p_value"], -abs(d["spearman_r"])),
    )[:15]
    top_cliffs = cliffs[:12]
    top_contrasts = contrasts[:12]

    return {
        "generated_at": datetime.now(TZ).isoformat(),
        "window_days": window_days,
        "matrix_days": matrix_days,
        "counts": {
            "drivers": len(drivers),
            "threshold_cliffs": len(cliffs),
            "group_contrasts": len(contrasts),
            "experiments_completed": len(evaluated_experiments),
        },
        "top_drivers": top_drivers,
        "top_cliffs": top_cliffs,
        "top_contrasts": top_contrasts,
        "evaluated_experiments": evaluated_experiments,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run HenryLifeOS causal analytics engine.")
    parser.add_argument("--window-days", type=int, default=120, help="Trailing days to analyse (default: 120)")
    args = parser.parse_args()

    today_london = datetime.now(TZ).date()
    cutoff_day = (today_london - timedelta(days=max(1, args.window_days) - 1)).isoformat()
    today_str = today_london.isoformat()

    db_url = load_database_url()
    db_host = urllib.parse.urlparse(db_url).hostname
    db_port = urllib.parse.urlparse(db_url).port or 5432
    if db_host:
        deadline = time.monotonic() + 20.0
        reachable = False
        while True:
            try:
                socket.getaddrinfo(db_host, db_port)
                reachable = True
                break
            except OSError:
                if time.monotonic() >= deadline:
                    break
                time.sleep(2.0)
        if not reachable:
            print(f"[{datetime.now(TZ).strftime('%Y-%m-%d %H:%M:%S')}] Offline (cannot resolve {db_host}); skipping analytics run.")
            return 0

    with psycopg.connect(db_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT *
                FROM daily_life_matrix
                WHERE day >= %s AND day <= %s
                ORDER BY day ASC
                """,
                (cutoff_day, today_str),
            )
            rows = cur.fetchall()

        if not rows:
            print("No rows returned from daily_life_matrix for window.")
            return 0

        df = pd.DataFrame(rows)
        df["day_dt"] = pd.to_datetime(df["day"])

        drivers = compute_lagged_correlations(df)
        enrich_multivariate_importance(df, drivers)
        cliffs = compute_threshold_cliffs(df)
        contrasts = compute_group_contrasts(df)
        evaluated_exps = evaluate_active_experiments(conn, df, today_str)

        summary_digest = build_summary_digest(
            args.window_days,
            len(df),
            drivers,
            cliffs,
            contrasts,
            evaluated_exps,
        )

        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO life_analytics_runs (window_days, matrix_days, summary_json)
                VALUES (%s, %s, %s::jsonb)
                RETURNING id
                """,
                (args.window_days, len(df), json.dumps(summary_digest)),
            )
            run_id = int(cur.fetchone()["id"])

            if drivers:
                cur.executemany(
                    """
                    INSERT INTO life_insights_drivers (
                      run_id, outcome_key, outcome_label, feature_key, feature_label,
                      lag_days, sample_n, spearman_r, p_value, fdr_q_value,
                      shap_importance, marginal_effect, direction, confidence_tier
                    ) VALUES (
                      %s, %s, %s, %s, %s,
                      %s, %s, %s, %s, %s,
                      %s, %s, %s, %s
                    )
                    """,
                    [
                        (
                            run_id,
                            d["outcome_key"],
                            d["outcome_label"],
                            d["feature_key"],
                            d["feature_label"],
                            d["lag_days"],
                            d["sample_n"],
                            d["spearman_r"],
                            d["p_value"],
                            d["fdr_q_value"],
                            d["shap_importance"],
                            d["marginal_effect"],
                            d["direction"],
                            d["confidence_tier"],
                        )
                        for d in drivers
                    ],
                )

            if cliffs:
                cur.executemany(
                    """
                    INSERT INTO life_threshold_cliffs (
                      run_id, outcome_key, outcome_label, feature_key, feature_label,
                      threshold_rule, low_bucket_label, high_bucket_label,
                      low_n, high_n, low_median, high_median, median_delta, p_value
                    ) VALUES (
                      %s, %s, %s, %s, %s,
                      %s, %s, %s,
                      %s, %s, %s, %s, %s, %s
                    )
                    """,
                    [
                        (
                            run_id,
                            c["outcome_key"],
                            c["outcome_label"],
                            c["feature_key"],
                            c["feature_label"],
                            c["threshold_rule"],
                            c["low_bucket_label"],
                            c["high_bucket_label"],
                            c["low_n"],
                            c["high_n"],
                            c["low_median"],
                            c["high_median"],
                            c["median_delta"],
                            c["p_value"],
                        )
                        for c in cliffs
                    ],
                )

            if contrasts:
                cur.executemany(
                    """
                    INSERT INTO life_group_contrasts (
                      run_id, cohort_label, feature_key, feature_label,
                      best_10_mean, worst_10_mean, effect_size_d, sample_n
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [
                        (
                            run_id,
                            g["cohort_label"],
                            g["feature_key"],
                            g["feature_label"],
                            g["best_10_mean"],
                            g["worst_10_mean"],
                            g["effect_size_d"],
                            g["sample_n"],
                        )
                        for g in contrasts
                    ],
                )

        conn.commit()

    print(
        f"[{datetime.now(TZ).strftime('%Y-%m-%d %H:%M:%S')}] "
        f"Analytics run #{run_id} complete: matrix_days={len(df)} "
        f"drivers={len(drivers)} cliffs={len(cliffs)} contrasts={len(contrasts)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
