"""Commercial border discontinuity natural experiment and CMS exposure-billing misallocation.

Implements:
  1. Contiguous county-pair border discontinuity contrasts separating cross-zone commercial
     laboratory borders (including same-state borders) from same-zone interior neighbor pairs.
  2. HC3-robust multivariable OLS and population-weighted WLS regressions testing whether
     state serum IgE billing (CMS CPT 86003) tracks socioeconomic disadvantage (CDC SVI)
     or airborne tree-pollen burden, plus 2x2 quadrant stratification.
"""
from __future__ import annotations

from typing import Dict, List
import numpy as np
import pandas as pd
from scipy.stats import mannwhitneyu, spearmanr
import statsmodels.api as sm


def evaluate_border_discontinuities(
    pairs_df: pd.DataFrame,
    metrics: List[str],
) -> pd.DataFrame:
    """Compare absolute neighbor jumps across commercial zone borders vs. interior county pairs.

    Required columns in `pairs_df`:
      - `is_zone_border` (bool): True if adjacent counties belong to different commercial zones.
      - `same_state_zone_border` (bool): True if cross-zone pair lies inside the same US state.
      - For each metric `m`: `<m>_A` and `<m>_B`.
    """
    rows = []
    border = pairs_df[pairs_df["is_zone_border"].astype(bool)]
    interior = pairs_df[~pairs_df["is_zone_border"].astype(bool)]
    same_st = pairs_df[pairs_df["same_state_zone_border"].astype(bool)]

    for m in metrics:
        ca, cb = f"{m}_A", f"{m}_B"
        b_jump = np.abs(border[ca].to_numpy(float) - border[cb].to_numpy(float))
        i_jump = np.abs(interior[ca].to_numpy(float) - interior[cb].to_numpy(float))
        s_jump = np.abs(same_st[ca].to_numpy(float) - same_st[cb].to_numpy(float)) if len(same_st) else np.array([np.nan])

        b_mean = float(np.nanmean(b_jump))
        i_mean = float(np.nanmean(i_jump))
        s_mean = float(np.nanmean(s_jump))
        ratio = b_mean / max(i_mean, 1e-9)
        r_cross = float(spearmanr(border[ca], border[cb], nan_policy="omit").statistic)
        pval = float(mannwhitneyu(b_jump, i_jump, alternative="two-sided").pvalue) if (len(b_jump) and len(i_jump)) else np.nan

        rows.append({
            "metric": m,
            "n_border_pairs": int(len(border)),
            "n_interior_pairs": int(len(interior)),
            "n_same_state_borders": int(len(same_st)),
            "border_spearman_r": round(r_cross, 3),
            "border_mean_jump": round(b_mean, 3),
            "interior_mean_jump": round(i_mean, 3),
            "same_state_border_mean_jump": round(s_mean, 3),
            "jump_ratio_border_vs_interior": round(ratio, 2),
            "mannwhitney_p": pval,
        })
    return pd.DataFrame(rows)


def fit_cms_exposure_misallocation(
    state_df: pd.DataFrame,
    outcome_col: str = "sige_assays_per_bene",
    weight_col: str | None = None,
) -> Dict[str, float]:
    """Fit HC3-robust OLS or population-weighted WLS of state CMS billing on SVI and pollen load."""
    df = state_df.copy()
    predictors = ["pop_w_svi", "log_pollen", "pw_cs_pct", "spt_prvdrs_per_1m"]
    z_cols = []
    for c in predictors:
        zc = f"z_{c}"
        sd = float(df[c].std(ddof=0))
        df[zc] = (df[c] - float(df[c].mean())) / max(sd, 1e-9)
        z_cols.append(zc)

    X = sm.add_constant(df[z_cols])
    y = df[outcome_col].to_numpy(float)
    if weight_col is not None:
        model = sm.WLS(y, X, weights=df[weight_col].to_numpy(float)).fit(cov_type="HC3")
    else:
        model = sm.OLS(y, X).fit(cov_type="HC3")

    out = {"r2": float(model.rsquared), "n_states": int(len(df))}
    for zc in z_cols:
        out[f"beta_{zc}"] = float(model.params[zc])
        out[f"p_{zc}"] = float(model.pvalues[zc])
    return out


def summarize_svi_pollen_quadrants(state_df: pd.DataFrame) -> pd.DataFrame:
    """Partition states into 2x2 SVI-by-pollen quadrants and compare billing vs. core omissions."""
    df = state_df.copy()
    svi_med = float(df["pop_w_svi"].median())
    pol_med = float(df["log_pollen"].median())
    df["quadrant"] = np.where(
        df["pop_w_svi"] >= svi_med,
        np.where(df["log_pollen"] >= pol_med, "HighSVI_HighPollen", "HighSVI_LowPollen"),
        np.where(df["log_pollen"] >= pol_med, "LowSVI_HighPollen", "LowSVI_LowPollen"),
    )
    agg = df.groupby("quadrant", as_index=False).agg(
        n_states=("state_name", "count"),
        mean_assays=("sige_assays_per_bene", "mean"),
        mean_submitted_usd=("submitted_panel_usd", "mean"),
        mean_lit_omitted=("pw_add_lit", "mean"),
        mean_fam_omitted=("pw_add_fam", "mean"),
    )
    return agg
