"""Tree-pollen phenology (PECM2.0), 2D residual-layer advection, and wind-reversal checks.

Includes:
- PYAAT Gaussian phenology emission curve with a 7-day minimum season length.
- 2D Lagrangian puff advection with eddy diffusion (K_h = 1.2e4 m^2/s), settling
  (v_s = 1.5 cm/s), wet scavenging (0.30 * pr^0.75 h^-1 for pr > 0.1 mm/h), four
  age-band deposition kernels, and radial distance rings (0-50, 50-150, 150-300, >300 km).
- 180-degree reversed-wind (-u, -v) and isotropic smoothing comparison helpers.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Tuple
import numpy as np


@dataclass(frozen=True)
class DispersionConfig:
    """Physical dispersion parameters for residual-layer pollen transport."""

    settling_cm_s: float = 1.5
    pbl_floor_m: float = 600.0
    w100_aloft: float = 0.9
    max_age_h: int = 60
    substep_min: int = 20
    eddy_diffusivity_m2_s: float = 1.2e4
    eddy_seed: int = 42
    washout_coeff_h: float = 0.30
    washout_exp: float = 0.75
    washout_thresh_mm_h: float = 0.1
    age_band_sigmas_km: Tuple[Tuple[int, float], ...] = (
        (6, 25.0),
        (18, 45.0),
        (36, 70.0),
        (60, 100.0),
    )
    reverse_winds: bool = False


def gaussian_phenology_emissions(
    day_of_year: np.ndarray,
    pyaat_c: float,
    canopy_fraction: float,
    sdoy_intercept: float,
    sdoy_slope: float,
    edoy_intercept: float,
    edoy_slope: float,
    prod_intercept: float,
    prod_slope: float,
    scale_ratio: float = 1.0,
) -> np.ndarray:
    """Compute daily relative pollen emissions from PECM2.0 PYAAT linear phenology."""
    sdoy = sdoy_intercept + sdoy_slope * pyaat_c
    edoy = max(edoy_intercept + edoy_slope * pyaat_c, sdoy + 7.0)
    mu = 0.5 * (sdoy + edoy)
    sigma = max((edoy - sdoy) / 3.0, 7.0 / 3.0)

    curve = np.exp(-0.5 * ((day_of_year - mu) / sigma) ** 2)
    norm_sum = float(np.sum(curve))
    if norm_sum <= 0.0:
        return np.zeros_like(day_of_year, dtype=float)

    annual_prod = np.exp(prod_slope * pyaat_c + prod_intercept) * scale_ratio
    return (curve / norm_sum) * annual_prod * max(canopy_fraction, 0.0)


def _age_band_sigma_km(age_h: int, bands: Tuple[Tuple[int, float], ...]) -> float:
    """Return deposition kernel width (km) for the matching particle age band."""
    for upper_h, sigma_km in bands:
        if age_h <= upper_h:
            return float(sigma_km)
    return float(bands[-1][1])


def advect_plume_radial_rings(
    source_xy_km: np.ndarray,
    source_flux: np.ndarray,
    receptor_xy_km: np.ndarray,
    u10_m_s: float,
    v10_m_s: float,
    u100_m_s: float,
    v100_m_s: float,
    pbl_m: float,
    precip_mm_h: float,
    cfg: DispersionConfig,
    n_hours: int = 24,
) -> Dict[str, np.ndarray]:
    """Advect hourly emitted pollen puffs and partition receptor load by radial distance ring.

    Parameters
    ----------
    source_xy_km : (N_src, 2) array of source cell Cartesian coordinates in km.
    source_flux : (N_src,) array of emitted pollen mass per source cell.
    receptor_xy_km : (N_rec, 2) array of receptor Cartesian coordinates in km.
    u10_m_s, v10_m_s, u100_m_s, v100_m_s : Horizontal wind components (m s^-1).
    pbl_m : Planetary boundary layer height (m).
    precip_mm_h : Precipitation rate (mm h^-1).
    cfg : DispersionConfig controlling settling, eddy diffusion, washout, PBL floor,
          aloft blending, four age-band kernels, and wind reversal.

    Returns
    -------
    Dict with total receptor load and distance-ring shares (0-50, 50-150, 150-300, >300 km).
    """
    sign = -1.0 if cfg.reverse_winds else 1.0
    h_eff = max(float(pbl_m), cfg.pbl_floor_m)
    vs_m_s = cfg.settling_cm_s * 0.01
    dt_s = cfg.substep_min * 60.0
    steps_per_h = max(1, 60 // cfg.substep_min)

    # Nonlinear wet scavenging matching production model: 0.30 * pr^0.75 h^-1 when pr > 0.1 mm h^-1
    washout_rate_h = (
        cfg.washout_coeff_h * (float(precip_mm_h) ** cfg.washout_exp)
        if float(precip_mm_h) > cfg.washout_thresh_mm_h
        else 0.0
    )
    eddy_std_km = float(np.sqrt(2.0 * max(cfg.eddy_diffusivity_m2_s, 0.0) * dt_s) / 1000.0)
    rng = np.random.default_rng(cfg.eddy_seed)

    n_src = source_xy_km.shape[0]
    n_rec = receptor_xy_km.shape[0]
    pos = source_xy_km.astype(float).copy()
    mass = source_flux.astype(float).copy()

    rings = {
        "ring_0_50km": np.zeros(n_rec, dtype=float),
        "ring_50_150km": np.zeros(n_rec, dtype=float),
        "ring_150_300km": np.zeros(n_rec, dtype=float),
        "ring_gt300km": np.zeros(n_rec, dtype=float),
    }

    # Precompute static source-to-receptor Euclidean distances (km)
    src_rec_dist = np.hypot(
        source_xy_km[:, None, 0] - receptor_xy_km[None, :, 0],
        source_xy_km[:, None, 1] - receptor_xy_km[None, :, 1],
    )
    ring_masks = {
        "ring_0_50km": src_rec_dist <= 50.0,
        "ring_50_150km": (src_rec_dist > 50.0) & (src_rec_dist <= 150.0),
        "ring_150_300km": (src_rec_dist > 150.0) & (src_rec_dist <= 300.0),
        "ring_gt300km": src_rec_dist > 300.0,
    }

    max_h = min(int(n_hours), cfg.max_age_h)
    for age_h in range(1, max_h + 1):
        w100 = cfg.w100_aloft if age_h >= 2 else 0.35
        u_eff = sign * (w100 * u100_m_s + (1.0 - w100) * u10_m_s)
        v_eff = sign * (w100 * v100_m_s + (1.0 - w100) * v10_m_s)

        for _ in range(steps_per_h):
            pos[:, 0] += (u_eff * dt_s) / 1000.0
            pos[:, 1] += (v_eff * dt_s) / 1000.0
            if eddy_std_km > 0.0:
                pos += rng.normal(0.0, eddy_std_km, size=(n_src, 2))
            decay = np.exp(-((vs_m_s / h_eff) * dt_s + washout_rate_h * (dt_s / 3600.0)))
            mass *= decay

        # Four age-band Gaussian deposition kernels (0-6, 6-18, 18-36, 36-60 h)
        sigma_km = _age_band_sigma_km(age_h, cfg.age_band_sigmas_km)
        d2 = (pos[:, None, 0] - receptor_xy_km[None, :, 0]) ** 2 + (pos[:, None, 1] - receptor_xy_km[None, :, 1]) ** 2
        kernel = np.exp(-0.5 * d2 / (sigma_km ** 2)) / (2.0 * np.pi * sigma_km ** 2)
        contrib = (mass[:, None] * kernel) * (500.0 / h_eff)

        for rname, rmask in ring_masks.items():
            rings[rname] += np.sum(np.where(rmask, contrib, 0.0), axis=0)

    total = sum(rings.values())
    rings["total"] = total
    rings["gt50km_share"] = np.where(
        total > 0.0,
        (rings["ring_50_150km"] + rings["ring_150_300km"] + rings["ring_gt300km"]) / np.maximum(total, 1e-12),
        0.0,
    )
    return rings


def isotropic_smoothing_placebo(
    source_xy_km: np.ndarray,
    source_flux: np.ndarray,
    receptor_xy_km: np.ndarray,
    sigma_km: float = 120.0,
) -> np.ndarray:
    """Compute wind-blind isotropic spatial smoothing placebo at receptors."""
    d2 = (source_xy_km[:, None, 0] - receptor_xy_km[None, :, 0]) ** 2 + (source_xy_km[:, None, 1] - receptor_xy_km[None, :, 1]) ** 2
    weights = np.exp(-0.5 * d2 / (sigma_km ** 2))
    return np.sum(source_flux[:, None] * weights, axis=0)


def compare_true_vs_reversed_winds(
    obs_matrix: np.ndarray,
    true_pred: np.ndarray,
    rev_pred: np.ndarray,
) -> Tuple[float, float, int]:
    """Compare station-level Spearman correlations under true vs. 180-degree reversed winds."""
    from scipy.stats import spearmanr

    n_sites = obs_matrix.shape[1]
    r_true, r_rev = [], []
    wins = 0
    for j in range(n_sites):
        rt = float(spearmanr(obs_matrix[:, j], true_pred[:, j]).statistic)
        rr = float(spearmanr(obs_matrix[:, j], rev_pred[:, j]).statistic)
        r_true.append(rt)
        r_rev.append(rr)
        if rt > rr:
            wins += 1
    return float(np.median(r_true)), float(np.median(r_rev)), wins
