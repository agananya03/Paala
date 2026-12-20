#!/usr/bin/env python3
"""When is it worth irrigating against frost? Cost-loss analysis of Paala's probabilities (week plan).

A farmer who irrigates pays C; one who doesn't, and gets frost, loses L (the part irrigation would have
saved). Acting whenever P(frost) >= C/L minimises the expected expense, PROVIDED the probability is
calibrated (Murphy 1977; Richardson 2000). The relative economic value

    V = (E_climate - E_forecast) / (E_climate - E_perfect)

is 1 for a perfect forecast and 0 for doing as well as "always" or "never" act, whichever is cheaper.

Data: the held-out day-ahead station-nights of model/tools/fit_bias.py (section 3b): the v2.1 prediction at
Paala's lead time, cross-fitted, never trained on the night it is scored on. Event: observed 2 m screen
minimum <= 4 C, the IMD cold-wave threshold and roughly where the canopy reaches 0 C (the canopy itself
is never observed). Compared:
  v2.1 calibrated    act if P(screen min <= 4) >= C/L
  v2.1 fixed 0.3     act if P >= 0.3 (today's MEDIUM threshold at flowering, stage weight 1)
  v1                 act if P >= 0.3 with P from N(forecast - 3.6, 1.8) (Paala before v2)
  raw forecast       act if the raw forecast minimum <= 4 C (a farmer reading the app's number)

Economics (sources in docs/model.md; every number is a range, the curve covers all of them):
  V  crop value     15 q/ha x Rs 6,200/q (Rajasthan yield ~15 q/ha 2024-25; MSP RMS 2026-27)
  D  frost loss     0.25 of the crop at flowering if unprotected (Haryana 2023 survey; Rajasthan 2023)
  e  saved share    0.5 of that loss avoided by a light irrigation (assumption: no mustard study found)
  C  one irrigation Rs 1,000/ha (pump-irrigated Bikaner farms: Rs 2,235/ha irrigation charges a season;
                    plus a night's labour; estimate)
  C/L = C / (e D V)

Usage: python model/tools/decision_value.py   (stdlib + numpy; ~2 min)
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
_spec = importlib.util.spec_from_file_location("fit_bias", HERE / "fit_bias.py")
fb = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = fb
_spec.loader.exec_module(fb)

EVENT_C = 4.0
ECON = {"yield_q_ha": 15.0, "price_rs_q": 6200.0, "loss_fraction": 0.25, "saved_share": 0.5,
        "irrigation_cost_rs_ha": 1000.0}
ECON_LOW = {"yield_q_ha": 12.0, "price_rs_q": 6200.0, "loss_fraction": 0.10, "saved_share": 0.3,
            "irrigation_cost_rs_ha": 3000.0}          # irrigation hardly pays
ECON_HIGH = {"yield_q_ha": 20.0, "price_rs_q": 6200.0, "loss_fraction": 0.50, "saved_share": 0.8,
             "irrigation_cost_rs_ha": 500.0}          # irrigation pays even at small chances
ALPHAS = (0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7)
THRESHOLDS = (0.09, 0.15, 0.2, 0.25, 0.3, 0.4)       # candidate MEDIUM (irrigate) thresholds
CHOSEN = 0.2                                         # paala_model/config.py LEVELS
REAL_CL = (0.086, 0.2)                               # money only; with water and trust costs (judgement)


def cost_loss_ratio(e: dict) -> float:
    saved = e["saved_share"] * e["loss_fraction"] * e["yield_q_ha"] * e["price_rs_q"]
    return e["irrigation_cost_rs_ha"] / saved


def expense(act: np.ndarray, event: np.ndarray, alpha: float) -> float:
    """Mean expense per night in units of L: alpha for every action, 1 for every unprotected event."""
    return float(np.mean(alpha * act + (event & ~act)))


def relative_value(act: np.ndarray, event: np.ndarray, alpha: float) -> float:
    s = float(np.mean(event))
    e_clim, e_perf = min(alpha, s), alpha * s
    if e_clim - e_perf <= 0:
        return float("nan")
    return (e_clim - expense(act, event, alpha)) / (e_clim - e_perf)


def boot_value(act, event, alpha, blocks, reps=1000, seed=3) -> tuple:
    ub, inv = np.unique(blocks, return_inverse=True)
    rng = np.random.default_rng(seed)
    groups = [np.flatnonzero(inv == b) for b in range(len(ub))]
    vals = []
    for _ in range(reps):
        idx = np.concatenate([groups[i] for i in rng.integers(0, len(ub), len(ub))])
        vals.append(relative_value(act[idx], event[idx], alpha))
    vals = np.array(vals)
    return float(np.nanquantile(vals, 0.05)), float(np.nanquantile(vals, 0.95))


def policies(d, mu, sig, alpha: float) -> dict:
    p21 = fb.norm_cdf((EVENT_C - mu) / sig)
    p1 = fb.norm_cdf((EVENT_C - (d.fc - 3.6)) / 1.8)
    return {"v2.1 calibrated (act if P >= C/L)": p21 >= alpha, "v2.1, fixed threshold 0.3": p21 >= 0.3,
            "v1 (bias -3.6, threshold 0.3)": p1 >= 0.3, "raw forecast <= 4 C": d.fc <= EVENT_C}


def main() -> int:
    rows, stations, region, sha = fb.load_rows(REPO / "fixtures/obs_station_pairs_nw_india.csv")
    d0 = fb.rows_to_data(rows, stations, region)
    d1 = fb.rows_to_data(rows, stations, region, fb.D1_FC_COL, day_ahead=True)
    ld, mu0, sig0 = fb.day_ahead_predictions(d0, d1, "M3w")
    mu, sig = fb.lead_crossfit(ld, mu0, sig0)
    a0, a_lo, a_hi = cost_loss_ratio(ECON), cost_loss_ratio(ECON_HIGH), cost_loss_ratio(ECON_LOW)
    print(f"C/L central {a0:.3f}, range {a_lo:.3f} .. {a_hi:.2f}")

    L = ["# When is irrigating worth it? Economic value of Paala's frost probabilities", "",
         "Generated by `model/tools/decision_value.py` from the held-out day-ahead station-nights of "
         f"`fit_bias.py` (pairs sha256 `{sha[:12]}…`). Event: observed screen minimum ≤ {EVENT_C:g} °C. "
         "Relative economic value V: 1 = as good as a perfect forecast, 0 = no better than always or never "
         "irrigating (whichever is cheaper), negative = worse than that.", "",
         "## Cost-loss ratio from the economics", "",
         "| case | yield q/ha | price ₹/q | frost loss share | share saved by irrigation | cost of one irrigation ₹/ha | C/L |",
         "|---|---|---|---|---|---|---|"]
    for name, e in (("central", ECON), ("irrigation pays easily", ECON_HIGH), ("irrigation hardly pays", ECON_LOW)):
        L.append(f"| {name} | {e['yield_q_ha']:g} | {e['price_rs_q']:,.0f} | {e['loss_fraction']:g} | "
                 f"{e['saved_share']:g} | {e['irrigation_cost_rs_ha']:,.0f} | {cost_loss_ratio(e):.3f} |")
    L += ["", f"Central C/L = {a0:.2f}: on money alone, irrigating pays once the chance of frost tonight is above "
          f"about {a0:.0%}. Not counted: groundwater that a false alarm uses up and a later irrigation then "
          "lacks, and the trust each false alarm costs; both raise the real C/L.", ""]

    for f, fam in enumerate(fb.FAMILIES):
        k = ld.fam == f
        dd = ld.take(np.flatnonzero(k))
        event = dd.y <= EVENT_C
        L += [f"## {fb.FAMILY_LABEL[fam]}: {len(dd)} station-nights, {int(event.sum())} events "
              f"({event.mean():.1%})", "",
              "| C/L | " + " | ".join(policies(dd, mu[k], sig[k], 0.1)) + " |",
              "|---|" + "---|" * len(policies(dd, mu[k], sig[k], 0.1))]
        for a in sorted(set(ALPHAS) | {round(a0, 3)}):
            cells = []
            for name, act in policies(dd, mu[k], sig[k], a).items():
                v = relative_value(act, event, a)
                lo, hi = boot_value(act, event, a, dd.block)
                cells.append(f"{v:+.2f} ({lo:+.2f} to {hi:+.2f})" if np.isfinite(v) else "–")
            L.append(f"| {a:.3g}{' (central)' if abs(a - a0) < 1e-3 else ''} | " + " | ".join(cells) + " |")
        p = fb.norm_cdf((EVENT_C - mu[k]) / sig[k])
        seasons = len(set(zip(dd.st.tolist(), dd.winter.tolist())))
        L += ["", f"One fixed threshold for everyone (what Paala ships), per station-winter ({seasons} of them):", "",
              "| threshold | alerts | frost nights caught | false alarms | missed | "
              + " | ".join(f"value if C/L = {c:g}" for c in REAL_CL) + " |", "|---|---|---|---|---|" + "---|" * len(REAL_CL)]
        for t in THRESHOLDS:
            act = p >= t
            hit, fa, miss = int((act & event).sum()), int((act & ~event).sum()), int((~act & event).sum())
            L.append(f"| {t:g}{' (shipped)' if t == CHOSEN else ''} | {act.sum() / seasons:.1f} | "
                     f"{hit}/{int(event.sum())} ({hit / max(event.sum(), 1):.0%}) | {fa / seasons:.1f} | "
                     f"{miss / seasons:.1f} | " + " | ".join(f"{relative_value(act, event, c):+.2f}" for c in REAL_CL) + " |")
        n_act = {name: int(act.sum()) for name, act in policies(dd, mu[k], sig[k], a0).items()}
        L += ["", f"Nights acted on at the central C/L: " + ", ".join(f"{n} {m}" for m, n in n_act.items())
              + f" (events: {int(event.sum())}).", ""]
    L += ["## Choice", "",
          f"Paala ships MEDIUM (irrigate) at risk ≥ {CHOSEN:g}. Money alone says ~0.09, but that means ~3-4 false "
          "alarms per field per winter, and a farmer stops listening after two; groundwater spent on a false alarm "
          "is also missing later. 0.2 stays near the best value whether the real C/L is 0.09 or 0.2, where 0.09 "
          "collapses at 0.2 and 0.3 (the old threshold) misses more than half the frost nights. Revisit with the "
          "morning check-in replies.", "",
          "## Reading this", "",
          "- A calibrated probability lets every farmer act at their own C/L; one fixed threshold is only "
          "optimal for farmers whose C/L happens to equal it.",
          "- 90 % intervals: block bootstrap over calendar weeks. Day-ahead station-nights 2022-23 … 2024-25.",
          "- Screen minimum ≤ 4 °C stands in for canopy frost; the stage weight (flowering 1.0, pod 0.9) is not "
          "applied here because the station nights carry no crop."]
    out = HERE / "decision_value_report.md"
    out.write_text("\n".join(L) + "\n", encoding="utf-8")
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
