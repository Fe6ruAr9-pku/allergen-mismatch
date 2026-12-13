"""Zero-private-data pure synthetic end-to-end self-test for all core algorithm modules.

Verifies:
  1. PECM2.0 PYAAT phenology + residual-layer advection + 180-deg wind reversal falsification.
  2. Contiguous county border discontinuity natural experiment + CMS HC3 misallocation model.
  3. Three-tier homology + county precision screening pathway classification + slot-swap budget.
"""
from __future__ import annotations

import sys
from pathlib import Path
import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.dispersion_and_wind_falsification import (
    DispersionConfig,
    advect_plume_radial_rings,
    compare_true_vs_reversed_winds,
    gaussian_phenology_emissions,
    isotropic_smoothing_placebo,
)
from src.border_discontinuity_and_cms import (
    evaluate_border_discontinuities,
    fit_cms_exposure_misallocation,
    summarize_svi_pollen_quadrants,
)
from src.county_precision_screening_blueprint import (
    classify_homology_tier,
    compute_slot_swap_budget,
    prescribe_county_pathway,
)


def test_dispersion_and_wind_reversal() -> None:
    doy = np.arange(1, 366, dtype=float)
    em = gaussian_phenology_emissions(
        doy, pyaat_c=14.0, canopy_fraction=0.35,
        sdoy_intercept=110.0, sdoy_slope=-2.1,
        edoy_intercept=165.0, edoy_slope=-1.9,
        prod_intercept=2.0, prod_slope=0.04,
    )
    assert em.shape == (365,) and np.all(em >= 0.0) and float(em.max()) > 0.0

    # Place forested basin southwest of receptor stations under SW->NE wind
    src_xy = np.array([[-140.0, -110.0], [-90.0, -70.0], [10.0, 5.0]])
    src_flux = np.array([100.0, 80.0, 5.0])
    rec_xy = np.array([[0.0, 0.0], [30.0, 25.0]])

    cfg_true = DispersionConfig(settling_cm_s=1.5, pbl_floor_m=600.0, reverse_winds=False)
    cfg_rev = DispersionConfig(settling_cm_s=1.5, pbl_floor_m=600.0, reverse_winds=True)
    cfg_low = DispersionConfig(settling_cm_s=1.5, pbl_floor_m=250.0, reverse_winds=False)

    res_true = advect_plume_radial_rings(src_xy, src_flux, rec_xy, 4.0, 3.0, 8.0, 6.0, 750.0, 0.0, cfg_true)
    res_rev = advect_plume_radial_rings(src_xy, src_flux, rec_xy, 4.0, 3.0, 8.0, 6.0, 750.0, 0.0, cfg_rev)
    res_low = advect_plume_radial_rings(src_xy, src_flux, rec_xy, 4.0, 3.0, 8.0, 6.0, 750.0, 0.0, cfg_low)
    iso = isotropic_smoothing_placebo(src_xy, src_flux, rec_xy)

    assert float(res_true["total"].mean()) > float(res_rev["total"].mean()) * 5.0
    assert float(res_true["gt50km_share"].mean()) > 0.65
    assert float(res_low["gt50km_share"].mean()) > 0.60
    assert iso.shape == (2,) and np.all(iso > 0.0)

    # Synthetic daily correlation horse-race where true wind tracks observations
    rng = np.random.default_rng(42)
    t_days, n_sites = 80, 12
    true_pred = rng.gamma(2.0, 1.0, size=(t_days, n_sites))
    obs = true_pred + rng.normal(0.0, 0.25, size=(t_days, n_sites))
    rev_pred = rng.gamma(2.0, 1.0, size=(t_days, n_sites))
    med_t, med_r, wins = compare_true_vs_reversed_winds(obs, true_pred, rev_pred)
    assert med_t > med_r and wins == n_sites
    print(f"[PASS] Module 1 (dispersion & wind reversal): true_rho={med_t:.3f} vs rev_rho={med_r:.3f}, wins={wins}/{n_sites}")


def test_border_discontinuity_and_cms() -> None:
    rng = np.random.default_rng(123)
    n_b, n_i = 120, 480
    df = pd.DataFrame({
        "is_zone_border": [True] * n_b + [False] * n_i,
        "same_state_zone_border": [True] * 25 + [False] * (n_b - 25 + n_i),
        "pollen_A": rng.uniform(5.0, 15.0, n_b + n_i),
        "pollen_B": np.nan,
        "blind_days_A": rng.uniform(0.0, 5.0, n_b + n_i),
        "blind_days_B": np.nan,
    })
    df["pollen_B"] = df["pollen_A"] + rng.normal(0.0, 0.6, n_b + n_i)
    df["blind_days_B"] = np.where(df["is_zone_border"], df["blind_days_A"] + 85.0, df["blind_days_A"] + 4.0)

    bd = evaluate_border_discontinuities(df, ["pollen", "blind_days"]).set_index("metric")
    assert bd.loc["pollen", "jump_ratio_border_vs_interior"] < 1.5
    assert bd.loc["blind_days", "jump_ratio_border_vs_interior"] > 10.0

    # Synthetic 40-state CMS billing decoupled from pollen load
    n_st = 40
    svi = rng.uniform(0.25, 0.85, n_st)
    log_pol = rng.uniform(0.5, 2.8, n_st)
    assays = 12.0 + 22.0 * svi + rng.normal(0.0, 2.0, n_st)
    st_df = pd.DataFrame({
        "state_name": [f"State_{i}" for i in range(n_st)],
        "pop_2020": rng.uniform(1e6, 20e6, n_st),
        "pop_w_svi": svi,
        "log_pollen": log_pol,
        "pw_cs_pct": rng.uniform(10.0, 80.0, n_st),
        "spt_prvdrs_per_1m": rng.uniform(12.0, 40.0, n_st),
        "sige_assays_per_bene": assays,
        "submitted_panel_usd": assays * 28.0,
        "pw_add_lit": np.where(log_pol < 1.6, 1.8, 0.8),
        "pw_add_fam": np.where(log_pol < 1.6, 0.9, 0.4),
    })
    reg = fit_cms_exposure_misallocation(st_df)
    quads = summarize_svi_pollen_quadrants(st_df)
    assert reg["beta_z_pop_w_svi"] > 2.5 and reg["p_z_pop_w_svi"] < 0.001
    assert reg["p_z_log_pollen"] > 0.10
    assert len(quads) == 4
    print(f"[PASS] Module 2 & 3 (border cliff & CMS): cliff_ratio={bd.loc['blind_days','jump_ratio_border_vs_interior']:.1f}x, SVI_beta={reg['beta_z_pop_w_svi']:+.2f} (P={reg['p_z_pop_w_svi']:.2e})")


def test_county_prescription_and_budget() -> None:
    covered_panel = {"pecan_t22": 0, "walnut_t10": 1, "white_ash_t15": 1, "birch_t3": 1, "oak_t7": 1}
    assert classify_homology_tier(covered_panel, "pecan_t22") == "intra_family_proxy"
    rx_cov = prescribe_county_pathway(covered_panel, {"pecan_t22": 10.0}, {"pecan_t22": 50000.0})
    assert rx_cov["overall_pathway"] == "ALREADY_COVERED"

    se_panel = {"pecan_t22": 1, "white_ash_t15": 0, "olive_t9": 0, "birch_t3": 1, "oak_t7": 1}
    rx_se = prescribe_county_pathway(se_panel, {"white_ash_t15": 18.0}, {"white_ash_t15": 150000.0})
    assert rx_se["overall_pathway"] == "UPDATE_STANDARD_PANEL" and rx_se["white_ash_t15"] == "ADD_WIND+TRAVEL"

    west_panel = {"pecan_t22": 0, "walnut_t10": 0, "white_ash_t15": 0, "olive_t9": 1, "birch_t3": 0, "alder_t2": 1}
    rx_w = prescribe_county_pathway(west_panel, {"pecan_t22": 0.0}, {"pecan_t22": 45000.0})
    assert rx_w["overall_pathway"] == "TRAVEL_HISTORY_ADDON" and rx_w["pecan_t22"] == "ADD_TRAVEL_ONLY"

    zones = pd.DataFrame({
        "pop_2020": [150.7e6, 123.0e6, 55.6e6],
        "add_fam": [0, 1, 1],
        "add_lit": [0.4, 1.3, 2.2],
        "redundant_focal_slots": [1.2, 1.5, 1.0],
    })
    bud = compute_slot_swap_budget(zones)
    assert bud["redirectable_redundant_spend_M"] > bud["additive_family_spend_M"]
    assert bud["zero_net_pop_pct"] == 100.0
    print(f"[PASS] Module 4 (county blueprint & budget): redirectable=${bud['redirectable_redundant_spend_M']:.1f}M/yr > additive=${bud['additive_family_spend_M']:.1f}M/yr")


if __name__ == "__main__":
    test_dispersion_and_wind_reversal()
    test_border_discontinuity_and_cms()
    test_county_prescription_and_budget()
    print("=== ALL SYNTHETIC SELF-TESTS PASSED ===")
