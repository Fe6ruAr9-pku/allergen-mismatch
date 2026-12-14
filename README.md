# Transboundary Pollen Airsheds, Human Mobility and Outpatient Allergy Screening Redesign

Representative analysis code accompanying the manuscript:

> **Static borders turn pollen and human flows into US asthma inequities**  
> Fengjue Huang, Wei Lyu, Changlong Ling, Hong Wei and Kang Yang

## Interactive Web Observatory (Live Atlas)

Explore the manuscript's continental airshed physics, 3,108-county clinical screening prescriptions and live 7-day exposure radar directly in the browser (100% open aggregate outputs, zero licensed/private records):

**[Launch AeroBorder Observatory -> https://fe6ruar9-pku.github.io/allergen-mismatch/](https://fe6ruar9-pku.github.io/allergen-mismatch/)**

- **01 Plume Theater**: Real ERA5 100-m wind-advected pollen particle animation across CONUS (`Mid-Atlantic -> Northeast Spring Hardwood` and `Texas -> Oklahoma Winter Mountain Cedar`), interactive `True ERA5 Winds (rho = 0.771)` vs. `180-degree Reversed Falsification (rho = 0.725)` switch, 42 clickable CDC/NAB rooftop monitoring stations and an animated 28-week `6-Taxon Spring Bloom Relay`.
- **02 3,108-County Precision Screening Atlas & Travel Simulator**: Search or click any of the 3,108 contiguous US counties to inspect its matched Labcorp/Quest regional panel (`17 zones`, `14-allergen 3-tier molecular homology grid`), actionable prescription (`0 Additions`, `Update Panel` or `Travel Add-on`), budget-neutral slot swaps and an animated `Origin -> Destination` Spring Travel Blindspot Simulator.
- **03 Live 7-Day Exposure & Chemical AQI Blindspot Prototype**: Client-side PECM2.0 phenology-meteorology engine querying keyless, open **Open-Meteo Weather & US EPA AQI APIs** for any US county, paired with a one-click `Peak Spring Stress-Test (Apr 15)` switch to visualize unalerted biological pollen blindspots (AQI < 101 vs. high tree pollen). *Research prototype for scientific exploration only; not for clinical diagnosis or personal medical decisions.*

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

## Local Preview of the Interactive Observatory

```bash
python -m http.server 8765 --directory docs
# Open http://127.0.0.1:8765/ in your browser
```

## Citation & Archival

Upon publication, a release snapshot of this repository will be archived on Zenodo with a persistent DOI and cited in the manuscript References.

## License

Released under the MIT License (see [`LICENSE`](LICENSE)).
