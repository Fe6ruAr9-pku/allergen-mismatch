# allergen-mismatch

Analysis code and interactive county atlas for:

> **Static borders misalign US allergy care with airborne pollen and mobility**  
> Fengjue Huang, Wei Lyu, Changlong Ling, Hong Wei, and Kang Yang

## Interactive map

An interactive map of the modeled windborne plumes, 3,108-county screening updates, and a 7-day PECM2.0 pollen/AQI prototype is hosted via GitHub Pages:

https://fe6ruar9-pku.github.io/allergen-mismatch/

To view it locally:

```bash
python -m http.server 8765 --directory docs
```

Then open `http://127.0.0.1:8765/`.

## Repository layout

- `src/dispersion_and_wind_falsification.py` — PECM2.0 PYAAT phenology curve, 2D residual-layer advection with eddy diffusion, settling, wet scavenging, distance-ring partitioning (`0-50`, `50-150`, `150-300`, `>300 km`), and 180-degree wind-reversal / isotropic smoothing checks.
- `src/border_discontinuity_and_cms.py` — Contiguous county-pair border discontinuity comparison across commercial lab boundaries and HC3-robust OLS/WLS models for CMS Medicare Part B CPT 86003 claims.
- `src/county_precision_screening_blueprint.py` — Three-tier homology classification across the 17 Labcorp/Quest regions, county-level screening pathway assignment, and additive vs. slot-swap budget calculations.
- `tests/run_synthetic_selftest.py` — Lightweight unit checks on synthetic inputs to verify all modules run without external data files.
- `data/README_data_access.md` — Links and access notes for all public datasets used in the study.
- `docs/` — Static HTML/JS/CSS files for the GitHub Pages map.

## Environment and tests

Tested with Python 3.10:

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python tests/run_synthetic_selftest.py
```

## Data access

All public environmental, surveillance, claims, serology, and commercial panel directory sources are listed in [`data/README_data_access.md`](data/README_data_access.md). Pre-2023 Advan/SafeGraph Weekly Patterns Plus foot-traffic and origin-destination files were obtained under an academic Dewey Data license and cannot be redistributed here. County- and territory-level summary tables (`Supplementary Data 1` and `Supplementary Data 2`) are included with the manuscript.

## Contact and license

Questions or bug reports: Fengjue Huang (`huangfengjue@gmail.com`).  
Code is released under the [MIT License](LICENSE).
