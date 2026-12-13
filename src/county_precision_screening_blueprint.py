"""Three-tier molecular homology, county-level screening prescriptions and budget-neutral slot swaps.

Implements:
  1. EAACI / regulatory molecular homology classification across regional IgE panels.
  2. Differentiated county-level clinical screening prescriptions distinguishing already-covered
     counties, standard windborne-plus-travel panel updates, and spring travel-history-only add-ons.
  3. Redirectable redundant-slot spend and zero-net slot-swap balance arithmetic.
"""
from __future__ import annotations

from typing import Dict, List
import numpy as np
import pandas as pd

# Closely related intra-family direct proxies per EAACI & regulatory homologous groups
INTRA_FAMILY_PROXY: Dict[str, str] = {
    "birch_t3": "alder_t2",
    "alder_t2": "birch_t3",
    "white_ash_t15": "olive_t9",
    "olive_t9": "white_ash_t15",
    "pecan_t22": "walnut_t10",
    "walnut_t10": "pecan_t22",
}

# Order-level Fagales PR-10 partial proxy (incomplete sensitization coverage verified in NHANES)
FAGALES_PR10_PROXY: Dict[str, str] = {
    "birch_t3": "oak_t7",
    "alder_t2": "oak_t7",
}

CORE_CROSS_BOUNDARY_TREES: List[str] = ["pecan_t22", "white_ash_t15", "birch_t3"]


def classify_homology_tier(panel_row: Dict[str, int], target_allergen: str) -> str:
    """Return homology coverage tier for a single allergen on a regional IgE menu."""
    if int(panel_row.get(target_allergen, 0)) == 1:
        return "tested"
    intra = INTRA_FAMILY_PROXY.get(target_allergen)
    if intra and int(panel_row.get(intra, 0)) == 1:
        return "intra_family_proxy"
    pr10 = FAGALES_PR10_PROXY.get(target_allergen)
    if pr10 and int(panel_row.get(pr10, 0)) == 1:
        return "fagales_pr10_partial"
    return "non_homologous_omission"


def prescribe_county_pathway(
    panel_row: Dict[str, int],
    windborne_active_weeks: Dict[str, float],
    travel_pae_by_tree: Dict[str, float],
    wind_week_threshold: float = 5.0,
    travel_pae_threshold: float = 1000.0,
) -> Dict[str, str]:
    """Generate per-tree and overall clinical prescription pathway for a single county."""
    tree_rx: Dict[str, str] = {}
    needs_wind = False
    needs_travel = False
    n_fam_omitted = 0

    for tree in CORE_CROSS_BOUNDARY_TREES:
        tier = classify_homology_tier(panel_row, tree)
        if tier in ("tested", "intra_family_proxy"):
            tree_rx[tree] = "COVERED"
            continue
        n_fam_omitted += 1
        w_active = float(windborne_active_weeks.get(tree, 0.0)) >= wind_week_threshold
        t_active = float(travel_pae_by_tree.get(tree, 0.0)) >= travel_pae_threshold
        if w_active and t_active:
            tree_rx[tree] = "ADD_WIND+TRAVEL"
            needs_wind = True
            needs_travel = True
        elif w_active:
            tree_rx[tree] = "ADD_WIND_ONLY"
            needs_wind = True
        elif t_active:
            tree_rx[tree] = "ADD_TRAVEL_ONLY"
            needs_travel = True
        else:
            tree_rx[tree] = "LOW_PRIORITY"

    if n_fam_omitted == 0:
        overall = "ALREADY_COVERED"
    elif needs_wind:
        overall = "UPDATE_STANDARD_PANEL"
    elif needs_travel:
        overall = "TRAVEL_HISTORY_ADDON"
    else:
        overall = "LOW_PRIORITY_NO_ADD"

    tree_rx["overall_pathway"] = overall
    return tree_rx


def compute_slot_swap_budget(
    zones_df: pd.DataFrame,
    annual_tested_patients: float = 2_000_000.0,
    unit_price_usd: float = 9.19,
) -> Dict[str, float]:
    """Calculate population-weighted additive cost, redirectable redundant spend, and swap residual.

    Required columns in `zones_df`:
      - `pop_2020`, `add_fam`, `add_lit`, `redundant_focal_slots`.
    """
    pop = zones_df["pop_2020"].to_numpy(float)
    w = pop / np.maximum(np.sum(pop), 1.0)
    add_fam = zones_df["add_fam"].to_numpy(float)
    add_lit = zones_df["add_lit"].to_numpy(float)
    red = zones_df["redundant_focal_slots"].to_numpy(float)
    net_swap = np.maximum(add_fam - red, 0.0)

    pw_add_fam = float(np.sum(w * add_fam))
    pw_add_lit = float(np.sum(w * add_lit))
    pw_red = float(np.sum(w * red))
    pw_swap = float(np.sum(w * net_swap))
    zero_net_pop_share = float(np.sum(w[net_swap == 0.0]))

    scale = annual_tested_patients * unit_price_usd / 1e6
    return {
        "pw_add_family_assays": round(pw_add_fam, 3),
        "pw_add_literal_assays": round(pw_add_lit, 3),
        "pw_redundant_slots": round(pw_red, 3),
        "pw_net_focal_swap_assays": round(pw_swap, 3),
        "zero_net_pop_pct": round(100.0 * zero_net_pop_share, 1),
        "additive_family_spend_M": round(pw_add_fam * scale, 2),
        "additive_literal_spend_M": round(pw_add_lit * scale, 2),
        "redirectable_redundant_spend_M": round(pw_red * scale, 2),
        "focal_swap_residual_spend_M": round(pw_swap * scale, 2),
    }
