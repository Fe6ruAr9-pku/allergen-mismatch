# Transboundary Pollen Airsheds, Human Mobility and Outpatient Allergy Screening Redesign

Representative analysis code accompanying the manuscript:

> **Static borders turn pollen and human flows into US asthma inequities**  
> Fengjue Huang, Wei Lyu, Changlong Ling, Hong Wei and Kang Yang

## Overview

This repository provides clean, modular reference implementations of the core atmospheric, quasi-experimental, health-systems and clinical-redesign methods used across all 3,108 contiguous US counties:

1. **Continental Pollen Phenology, Advection & Directional Wind Falsification (`src/dispersion_and_wind_falsification.py`)**
   - Previous-year annual average temperature (PYAAT) phenology curve (PECM2.0 formulation) with hourly meteorological emission gating.
   - Two-dimensional residual-layer Lagrangian particle advection with horizontal eddy diffusion, gravitational settling, precipitation washout and boundary-layer scaling.
   - Radial source-distance ring partitioning (`0-50`, `50-150`, `150-300`, `>300 km`), nocturnal boundary-layer floor sensitivity (`600 m` vs. `250 m`) and 180-degree reversed-wind (`-u, -v`) plus isotropic spatial-smoothing falsification checks.

2. **Commercial Border Discontinuity & Medicare Exposure-Billing Misallocation (`src/border_discontinuity_and_cms.py`)**
   - Contiguous county-pair border discontinuity design contrasting cross-zone commercial laboratory borders (including same-state commercial borders) against same-zone interior neighbor pairs.
   - Heteroskedasticity-robust (HC3) multivariable OLS and population-weighted WLS regressions testing whether state serum IgE utilization (CMS Medicare Part B CPT 86003) tracks socioeconomic disadvantage (CDC SVI) or airborne tree-pollen burden, paired with 2x2 quadrant stratification.

3. **Three-Tier Homology & County-Level Precision Screening Redesign (`src/county_precision_screening_blueprint.py`)**
   - EAACI / regulatory molecular homology tiering across the 17 matched US commercial testing regions (`Labcorp` and `Quest Diagnostics`): directly tested reagents, intra-family proxies, order-level *Fagales* PR-10 partial proxies and non-homologous cross-family omissions.
   - County-level pathway classification into already-covered counties (zero additions), standard regional panel updates (windborne + travel) and spring travel-history-triggered add-ons, alongside redundant-slot reallocation and budget-neutral balance arithmetic.

## Data Access & Licensing Notice

- **Public Datasets**: All environmental, clinical surveillance, claims, serology and commercial directory inputs come from open public archives (USDA Forest Service TreeMap 2020, ECMWF ERA5/ERA5-Land, CDC National Environmental Public Health Tracking daily pollen counts, US EPA AirData, Google COVID-19 Open Data v3, NYC DOHMH EpiQuery, Sante publique France SurSaUD, Copernicus CAMS, Eurostat, CMS Medicare Part B Geography and Service, CDC NHANES 2005-2006, and public Labcorp/Quest respiratory test directories). See [`data/README_data_access.md`](data/README_data_access.md) for direct public sources.
- **Restricted / Licensed Mobility Data**: Pre-2023 Advan/SafeGraph Weekly Patterns Plus foot-traffic and origin-destination records are licensed through Dewey Data and **cannot be redistributed in this repository**. Researchers with an active Dewey Data academic license can reproduce all mobility metrics using the scripts and schema documented here.
- **Open County & Territory Outputs**: The complete 3,108-county precision screening atlas (`Supplementary Data 1`) and 17-territory clinical redesign blueprint (`Supplementary Data 2`) are distributed directly with the published article.

## Quickstart & Synthetic Self-Test (Zero Private Data Required)

```bash
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
python tests/run_synthetic_selftest.py
```

The synthetic self-test verifies all three core modules end-to-end on deterministically generated toy grids, county graphs, state claims tables and regional screening menus in under 5 seconds without requiring any external or licensed data files.

## Citation & Archival

Upon publication, a release snapshot of this repository will be archived on Zenodo with a persistent DOI and cited in the manuscript References.

## License

Released under the MIT License (see [`LICENSE`](LICENSE)).
