#!/usr/bin/env python3
"""Fit and validate Paala's forecast bias correction (week plan, step 2).

Question: given one model family's forecast minimum (ECMWF IFS, GFS or ICON) and the night's forecast
conditions, what is the distribution of the observed IMD 24 h minimum (ending 08:30 IST)? The answer is a
mean AND a spread per night, because Paala needs P(T <= threshold), not a corrected number.

Models, a ladder: a rung ships only if it beats the one below on held-out data (see choose_rung).
  B0   raw forecast, sigma 2.0           Paala today away from Fatehpur (bias 0, UNCALIBRATED_SIGMA)
  B1   forecast - 3.6, sigma 1.8         Paala today at Fatehpur (15 nights), applied everywhere for reference
  M1   + offset per forecast family, spread per family
  M2   M1 + station offset, partially pooled (random intercept fitted by EM)
  M3   M2 + night conditions in the mean and the spread (EMOS, Gneiting et al. 2005)
  M3w  M3 with recent winters weighted more (half-life 2 winters): do the models drift?
Fitted by maximum likelihood (Gaussian), scored by CRPS (lower is better).

Validation (never a random split: nights in a cold spell and stations on one night move together):
  forward      train on winters before W, test on W, W = 2020..2024, all stations
  unseen site  as forward, and the test station is also left out of training (Rajasthan stations).
               This is the deployment case: Fatehpur has no NOAA station.
  Fatehpur     winter 2025-26 IMD/press mornings (fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv),
               never used in fitting. Forecasts fetched once from Open-Meteo (cached).
Confidence intervals: paired block bootstrap, blocks = calendar weeks (all stations together).

Lead time: the fit uses the first hours of each forecast run, but Paala decides at ~16:30 for the coldest
hour ~06:00 next morning. Day-ahead forecasts (previous-runs API, the run issued ~24 h earlier; columns
*_d1_* in the pairs CSV) measure what that costs: the chosen day-0 model, trained only on earlier winters,
is applied to day-ahead inputs and a mean shift and an extra spread (in quadrature) are fitted per family
by maximum likelihood (fit_lead). Validated cross-fitted over calendar-week folds, and on Fatehpur's
2025-26 mornings at the same lead. The same is done with forecasts 2 and 3 days old (*_d2_*, *_d3_*) for
the soil-preparation outlook on the next two nights (lead_time_by_day).

Usage (stdlib + numpy):
  python model/tools/fit_bias.py --cache <download cache dir>
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import importlib.util
import json
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np

FAMILIES = ("ifs", "gfs", "icon")
FC_COL = {"ifs": "fc_tmin_c", "gfs": "fc_gfs_tmin_c", "icon": "fc_icon_tmin_c"}
FAMILY_LABEL = {"ifs": "IFS (Paala deterministic)", "gfs": "GFS (GEFS members)", "icon": "ICON (ICON-EPS members)"}
COVARIATES = ("wind", "cloud", "cloud_low", "dpd", "clear_calm")
SIGMA_COVARIATES = ("clear_calm", "wind", "dpd")
THRESHOLDS = (4.0, 2.0, 0.0)           # screen minimum; ~4 C at the screen is ~0 C at the canopy
Z90 = 1.6448536269514722               # two-sided 90 % interval
TEST_WINTERS = (2020, 2021, 2022, 2023, 2024)
HALF_LIFE_WINTERS = 2.0
MODELS = ("B0", "B1", "M1", "M2", "M3", "M3w")
FITTED = ("M1", "M2", "M3", "M3w")
LADDER = ("M1", "M2", "M3")
RUNTIME_VERSION = "2.2.0"              # model/paala_model/correction_v2.json; bump when refitted
LEAD_DAYS = (1, 2, 3)                  # 1 = tonight at the 16:30 decision; 2, 3 = outlook nights (soil prep)


def lead_fc_col(k: int) -> dict:
    return {"ifs": f"fc_d{k}_tmin_c", "gfs": f"fc_gfs_d{k}_tmin_c", "icon": f"fc_icon_d{k}_tmin_c"}


def lead_cov(k: int) -> dict:
    return {c: c.replace("fc_", f"fc_d{k}_", 1) for c in
            ("fc_wind_night_ms", "fc_cc_night_pct", "fc_cclow_night_pct", "fc_dpd_night_c")}


D1_FC_COL = lead_fc_col(1)
D1_COV = lead_cov(1)
MIN_LEAD_ROWS = 300                    # fewer day-ahead rows for a family -> no lead adjustment for it
LEAD_FOLDS = 5                         # cross-fitting folds over calendar weeks
EXTRA_SD_GRID = np.linspace(0.0, 5.0, 501)
SEASON_MONTHS = (11, 12, 1, 2)         # fitted on Nov-Feb nights only
ENSEMBLE_MIX = {"icon": 40, "gfs": 31}  # live ensemble: ICON-EPS 40 + GEFS 31 members (ingest openmeteo.py)
FATEHPUR = {"name": "Fatehpur", "lat": 27.99, "lon": 74.95, "radius_km": 25.0}

# Paala_Frost_v5 (external prototype, metrics.json, 19 Dec 2026): random forest on this same CSV, IFS only,
# trained 2017-22, calibrated 2023-24, tested 2024-25. Shown as the benchmark to beat, not re-run here.
V5_BENCHMARK = {
    "known stations, 2024-25": {"mae": 1.131, "cold_mae": 1.590, "cover90": 0.918, "cold_cover90": 0.852},
    "Sikar + Churu held out, 2024-25": {"mae": 1.792, "cold_mae": 2.574, "cover90": 0.730, "cold_cover90": 0.609},
}


# ------------------------------------------------------------------------------------------- Gaussian
def _erf(x: np.ndarray) -> np.ndarray:
    """Abramowitz & Stegun 7.1.26, |error| < 1.5e-7 (numpy has no vectorised erf)."""
    s = np.sign(x)
    x = np.abs(x)
    t = 1.0 / (1.0 + 0.3275911 * x)
    y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t
               + 0.254829592) * t * np.exp(-x * x)
    return s * y


def norm_cdf(z):
    return 0.5 * (1.0 + _erf(np.asarray(z, dtype=float) / np.sqrt(2.0)))


def norm_pdf(z):
    z = np.asarray(z, dtype=float)
    return np.exp(-0.5 * z * z) / np.sqrt(2.0 * np.pi)


def crps_normal(mu, sigma, y) -> np.ndarray:
    """Closed-form CRPS of N(mu, sigma^2) against y (Gneiting et al. 2005)."""
    z = (y - mu) / sigma
    return sigma * (z * (2.0 * norm_cdf(z) - 1.0) + 2.0 * norm_pdf(z) - 1.0 / np.sqrt(np.pi))


# ------------------------------------------------------------------------------------------- data
def winter_of(night: date) -> int:
    return night.year if night.month >= 11 else night.year - 1


def clear_calm(wind, cloud, cloud_low):
    """Radiative-night index in [0, 1]: clear (total and low cloud) and calm. Same shape as Paala's ΔT."""
    return (1.0 - cloud) * (1.0 - cloud_low) * np.exp(-np.asarray(wind) / 3.0)


@dataclass
class Data:
    """Long format: one row per (station-night, forecast family)."""
    y: np.ndarray
    fc: np.ndarray
    fam: np.ndarray            # index into FAMILIES
    st: np.ndarray             # index into stations
    winter: np.ndarray
    block: np.ndarray          # calendar-week id for the bootstrap
    night: np.ndarray          # ISO date strings
    x: np.ndarray              # raw covariates, columns = COVARIATES
    stations: list
    region: dict = field(default_factory=dict)

    def __len__(self):
        return len(self.y)

    def take(self, idx) -> "Data":
        return Data(self.y[idx], self.fc[idx], self.fam[idx], self.st[idx], self.winter[idx], self.block[idx],
                    self.night[idx], self.x[idx], self.stations, self.region)


def rows_to_data(rows: list[dict], stations: list[str], region: dict, fc_col: dict = FC_COL,
                 day_ahead: int = 0) -> Data:
    """day_ahead = K > 0: each night covariate from the K-day-old IFS run where it has one, else the day-0
    value (ecmwf_ifs025 has no low cloud at all, and no dew point before winter 2024-25); fc_col picks the
    forecast columns. True means K = 1."""
    cov = lead_cov(int(day_ahead)) if day_ahead else D1_COV
    cols = {k: [] for k in ("y", "fc", "fam", "st", "winter", "block", "night", "x")}
    sidx = {s: i for i, s in enumerate(stations)}
    for r in rows:
        n = date.fromisoformat(r["night"])
        w = winter_of(n)
        keys = tuple(cov[k] if day_ahead and r.get(cov[k]) not in (None, "") else k for k in cov)
        wind, cc, ccl, dpd = (float(r[k]) for k in keys)
        cc, ccl = cc / 100.0, ccl / 100.0
        x = [wind, cc, ccl, dpd, float(clear_calm(wind, cc, ccl))]
        for f, fam in enumerate(FAMILIES):
            v = r.get(fc_col[fam]) if fam in fc_col else None
            if v in (None, ""):
                continue
            cols["y"].append(float(r["obs_tmin_c"]))
            cols["fc"].append(float(v))
            cols["fam"].append(f)
            cols["st"].append(sidx[r["station"]])
            cols["winter"].append(w)
            cols["block"].append(w * 100 + (n - date(w, 11, 1)).days // 7)
            cols["night"].append(r["night"])
            cols["x"].append(x)
    return Data(np.array(cols["y"]), np.array(cols["fc"]), np.array(cols["fam"], dtype=int),
                np.array(cols["st"], dtype=int), np.array(cols["winter"], dtype=int),
                np.array(cols["block"], dtype=int), np.array(cols["night"]),
                np.array(cols["x"], dtype=float).reshape(-1, len(COVARIATES)), stations, region)


def load_rows(path: Path) -> tuple[list[dict], list[str], dict, str]:
    raw = path.read_bytes()
    lines = [ln for ln in raw.decode("utf-8").splitlines() if not ln.startswith("#")]
    rows = [r for r in csv.DictReader(lines) if r["use_in_fit"] == "yes"]
    stations = sorted({r["station"] for r in rows})
    region = {r["station"]: r["region"] for r in rows}
    return rows, stations, region, hashlib.sha256(raw).hexdigest()


def load_pairs(path: Path) -> tuple[Data, str]:
    rows, stations, region, sha = load_rows(path)
    return rows_to_data(rows, stations, region), sha


# ------------------------------------------------------------------------------------------- models
@dataclass
class Fit:
    kind: str
    beta: np.ndarray
    gamma: np.ndarray
    u: np.ndarray                  # station offsets (0 where unused or unknown)
    known: np.ndarray              # bool per station: seen in training
    fam_seen: np.ndarray           # bool per family: seen in training
    tau2: float
    mx: np.ndarray
    sx: np.ndarray
    n_train: int
    iterations: int = 0


def _uses_stations(kind: str) -> bool:
    return kind in ("M2", "M3", "M3w")


def _uses_conditions(kind: str) -> bool:
    return kind in ("M3", "M3w")


def mean_design(d: Data, kind: str, mx, sx) -> np.ndarray:
    cols = [np.eye(len(FAMILIES))[d.fam]]
    if _uses_conditions(kind):
        cols.append(((d.fc - 8.0) / 5.0)[:, None])               # shared slope: errors grow as it gets colder
        cols.append((d.x - mx) / sx)
    return np.hstack(cols)


def sigma_design(d: Data, kind: str, mx, sx) -> np.ndarray:
    cols = [np.eye(len(FAMILIES))[d.fam]]
    if _uses_conditions(kind):
        k = [COVARIATES.index(c) for c in SIGMA_COVARIATES]
        cols.append((d.x[:, k] - mx[k]) / sx[k])
    return np.hstack(cols)


def recency_weights(winter: np.ndarray, half_life: float = HALF_LIFE_WINTERS) -> np.ndarray:
    return 0.5 ** ((winter.max() - winter) / half_life)


def fit(d: Data, kind: str, weights: np.ndarray | None = None, iters: int = 60, tol: float = 1e-7) -> Fit:
    """Maximum likelihood for y ~ N(fc + X beta + u_station, exp(Z gamma)^2), u ~ N(0, tau^2).

    Alternates: weighted ridge solve for (beta, u) given sigma (exact MAP for the random intercept),
    Newton steps for gamma given residuals, and the EM update of tau^2."""
    if kind == "M3w" and weights is None:
        weights = recency_weights(d.winter)
    w = np.ones(len(d)) if weights is None else weights / weights.mean()
    mx, sx = d.x.mean(axis=0), d.x.std(axis=0) + 1e-9
    X, Z = mean_design(d, kind, mx, sx), sigma_design(d, kind, mx, sx)
    n_st = len(d.stations)
    S = np.eye(n_st)[d.st] if _uses_stations(kind) else np.zeros((len(d), 0))
    A = np.hstack([X, S])
    target = d.y - d.fc
    fam_seen = np.bincount(d.fam, minlength=len(FAMILIES)) > 0
    known = np.bincount(d.st, minlength=n_st) > 0

    gamma = np.zeros(Z.shape[1])
    for f in range(len(FAMILIES)):
        if fam_seen[f]:
            gamma[f] = np.log(target[d.fam == f].std() + 1e-3)
    tau2, prev, it = 1.0, None, 0
    coef = np.zeros(A.shape[1])
    for it in range(1, iters + 1):
        sig2 = np.exp(2.0 * Z @ gamma)
        wd = w / sig2
        pen = np.r_[np.full(X.shape[1], 1e-6), np.full(S.shape[1], 1.0 / tau2)]
        coef = np.linalg.solve(A.T @ (A * wd[:, None]) + np.diag(pen), A.T @ (wd * target))
        r = target - A @ coef
        for _ in range(4):                                          # Newton on gamma, step capped
            s2 = np.exp(2.0 * Z @ gamma)
            g = Z.T @ (w * (1.0 - r * r / s2))
            H = Z.T @ (Z * (w * 2.0 * r * r / s2)[:, None]) + 1e-6 * np.eye(Z.shape[1])
            step = np.linalg.solve(H, g)
            norm = np.linalg.norm(step)
            gamma = gamma - (step if norm < 1.0 else step / norm)
        if S.shape[1]:
            u = coef[X.shape[1]:]
            post_var = 1.0 / (S.T @ (w / np.exp(2.0 * Z @ gamma)) + 1.0 / tau2)
            tau2 = float(np.mean(u[known] ** 2 + post_var[known]))
        nll = float(np.sum(w * (Z @ gamma + r * r / (2.0 * np.exp(2.0 * Z @ gamma)))))
        if prev is not None and abs(prev - nll) < tol * max(1.0, abs(nll)):
            break
        prev = nll
    beta, u = coef[:X.shape[1]], np.zeros(n_st)
    if S.shape[1]:
        u = np.where(known, coef[X.shape[1]:], 0.0)
    return Fit(kind, beta, gamma, u, known, fam_seen, tau2 if S.shape[1] else 0.0, mx, sx, len(d), it)


def predict(m: Fit | str, d: Data, use_station: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """Predictive mean and sd. Unknown station (or use_station False): offset 0, sd widened by tau."""
    if m == "B0":
        return d.fc.copy(), np.full(len(d), 2.0)
    if m == "B1":
        return d.fc - 3.6, np.full(len(d), 1.8)
    X, Z = mean_design(d, m.kind, m.mx, m.sx), sigma_design(d, m.kind, m.mx, m.sx)
    mu = d.fc + X @ m.beta
    sig = np.exp(Z @ m.gamma)
    if _uses_stations(m.kind):
        inside = d.st < len(m.known)                     # a station added after fitting (Fatehpur) is unknown
        st = np.where(inside, d.st, 0)
        here = inside & m.known[st] & use_station
        mu = mu + np.where(here, m.u[st], 0.0)
        sig = np.where(here, sig, np.sqrt(sig ** 2 + m.tau2))
    bad = ~m.fam_seen[d.fam]
    mu[bad], sig[bad] = np.nan, np.nan
    return mu, sig


# ------------------------------------------------------------------------------------------- scores
def scores(y, mu, sig) -> dict:
    out = {"n": int(len(y))}
    if not len(y):
        return out
    out["crps"] = float(np.mean(crps_normal(mu, sig, y)))
    out["me"] = float(np.mean(mu - y))
    out["mae"] = float(np.mean(np.abs(mu - y)))
    inside = np.abs(y - mu) <= Z90 * sig
    out["cover90"] = float(np.mean(inside))
    for th in THRESHOLDS:
        p = norm_cdf((th - mu) / sig)
        out[f"brier{th:g}"] = float(np.mean((p - (y <= th)) ** 2))
    cold = y <= 4.0
    out["cold_n"] = int(cold.sum())
    if cold.any():
        out["cold_me"] = float(np.mean(mu[cold] - y[cold]))
        out["cold_mae"] = float(np.mean(np.abs(mu[cold] - y[cold])))
        out["cold_cover90"] = float(np.mean(inside[cold]))
        p4 = norm_cdf((4.0 - mu) / sig)
        warn = p4 >= 0.5
        out["hit4"] = float(np.mean(warn[cold]))                      # share of cold nights warned
        out["false_alarm4"] = float(np.mean(~cold[warn])) if warn.any() else float("nan")
    return out


def boot_diff(a: np.ndarray, b: np.ndarray, blocks: np.ndarray, reps: int = 2000, seed: int = 7) -> tuple:
    """Mean of a - b with a 90 % block-bootstrap interval (blocks resampled with replacement)."""
    diff = a - b
    ub, inv = np.unique(blocks, return_inverse=True)
    sums, counts = np.bincount(inv, weights=diff), np.bincount(inv)
    pick = np.random.default_rng(seed).integers(0, len(ub), (reps, len(ub)))
    est = sums[pick].sum(axis=1) / counts[pick].sum(axis=1)
    return float(diff.mean()), float(np.quantile(est, 0.05)), float(np.quantile(est, 0.95))


def reliability(y, p, th: float, edges=(0, .05, .15, .3, .5, .7, .85, .95, 1.0001)) -> list:
    o = (y <= th).astype(float)
    out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        k = (p >= lo) & (p < hi)
        if k.any():
            out.append({"bin": f"{lo:.2f}-{min(hi, 1):.2f}", "n": int(k.sum()),
                        "mean_p": float(p[k].mean()), "observed": float(o[k].mean())})
    return out


# ------------------------------------------------------------------------------------------- validation
@dataclass
class Held:
    """Held-out predictions of every model on a common set of rows."""
    data: Data
    mu: dict
    sig: dict


def _collect(parts: list[tuple[Data, dict, dict]]) -> Held:
    datas = [p[0] for p in parts]
    d = Data(*(np.concatenate([getattr(x, k) for x in datas]) for k in
               ("y", "fc", "fam", "st", "winter", "block", "night", "x")), datas[0].stations, datas[0].region)
    mu = {m: np.concatenate([p[1][m] for p in parts]) for m in MODELS}
    sig = {m: np.concatenate([p[2][m] for p in parts]) for m in MODELS}
    ok = np.all([np.isfinite(mu[m]) for m in MODELS], axis=0)         # rows every model can predict
    return Held(d.take(np.flatnonzero(ok)), {m: v[ok] for m, v in mu.items()}, {m: v[ok] for m, v in sig.items()})


def _run(train: Data, test: Data, use_station: bool) -> tuple[Data, dict, dict]:
    mu, sig = {}, {}
    for m in MODELS:
        model = m if m in ("B0", "B1") else fit(train, m)
        mu[m], sig[m] = predict(model, test, use_station=use_station)
    return test, mu, sig


def forward(d: Data, winters=TEST_WINTERS) -> Held:
    parts = []
    for W in winters:
        tr, te = np.flatnonzero(d.winter < W), np.flatnonzero(d.winter == W)
        if len(tr) and len(te):
            parts.append(_run(d.take(tr), d.take(te), use_station=True))
    return _collect(parts)


def unseen_site(d: Data, stations: list[str], winters=TEST_WINTERS) -> Held:
    parts = []
    for W in winters:
        for s in stations:
            k = d.stations.index(s)
            tr = np.flatnonzero((d.winter < W) & (d.st != k))
            te = np.flatnonzero((d.winter == W) & (d.st == k))
            if len(tr) and len(te):
                parts.append(_run(d.take(tr), d.take(te), use_station=False))
    return _collect(parts)


def table(h: Held, fam: int | None = None) -> dict:
    k = np.ones(len(h.data), bool) if fam is None else h.data.fam == fam
    return {m: scores(h.data.y[k], h.mu[m][k], h.sig[m][k]) for m in MODELS}


def crps_rows(h: Held, m: str) -> np.ndarray:
    return crps_normal(h.mu[m], h.sig[m], h.data.y)


def choose_rung(fwd: Held, uns: Held, reps: int) -> tuple[str, list]:
    """Climb M1 -> M2 -> M3 only while the next rung is clearly better forward in time (90 % CI of the
    CRPS change below 0) and not clearly worse at unseen sites. Then M3w replaces M3 on the same rule."""
    notes, cur = [], "M1"
    steps = [(a, b) for a, b in zip(LADDER, LADDER[1:])]
    for a, b in steps + [("M3", "M3w")]:
        if a != cur:
            continue
        f = boot_diff(crps_rows(fwd, b), crps_rows(fwd, a), fwd.data.block, reps)
        u = boot_diff(crps_rows(uns, b), crps_rows(uns, a), uns.data.block, reps)
        better = f[2] < 0 and u[1] < 0
        notes.append({"from": a, "to": b, "forward": f, "unseen": u, "moved": better})
        if better:
            cur = b
    return cur, notes


# ------------------------------------------------------------------------------------------- lead time
@dataclass
class Lead:
    """Day-ahead adjustment per family: mean shift added to the day-0 shift, extra sd in quadrature."""
    delta: np.ndarray
    extra: np.ndarray
    n: np.ndarray


def fit_lead(r: np.ndarray, sig0: np.ndarray, fam: np.ndarray, min_rows: int = MIN_LEAD_ROWS) -> Lead:
    """Maximum likelihood of (delta_f, extra_f >= 0) for residuals r = y - mu0 ~ N(delta_f, sig0^2 + extra_f^2).
    Profile likelihood: for each extra on a 0.01 C grid the best delta is the precision-weighted mean."""
    nf = len(FAMILIES)
    delta, extra, n = np.zeros(nf), np.zeros(nf), np.bincount(fam, minlength=nf)
    for f in range(nf):
        k = fam == f
        if k.sum() < min_rows:
            continue
        rr, s2 = r[k], sig0[k] ** 2
        v = s2[None, :] + EXTRA_SD_GRID[:, None] ** 2
        dl = np.sum(rr / v, axis=1) / np.sum(1.0 / v, axis=1)
        ll = -0.5 * np.sum(np.log(v) + (rr[None, :] - dl[:, None]) ** 2 / v, axis=1)
        i = int(np.argmax(ll))
        delta[f], extra[f] = dl[i], EXTRA_SD_GRID[i]
    return Lead(delta, extra, n)


def apply_lead(mu0, sig0, fam, lead: Lead) -> tuple[np.ndarray, np.ndarray]:
    return mu0 + lead.delta[fam], np.sqrt(sig0 ** 2 + lead.extra[fam] ** 2)


def day_ahead_predictions(d0: Data, d1: Data, kind: str) -> tuple[Data, np.ndarray, np.ndarray]:
    """Day-0 model of `kind`, trained only on winters before W, applied to day-ahead rows of winter W.
    Rows the model cannot predict (a family not yet in its training winters) are dropped."""
    parts = []
    for W in sorted(set(d1.winter.tolist())):
        tr, te = np.flatnonzero(d0.winter < W), np.flatnonzero(d1.winter == W)
        if len(tr) and len(te):
            mu, sig = predict(fit(d0.take(tr), kind), d1.take(te), use_station=True)
            parts.append((te, mu, sig))
    idx = np.concatenate([p[0] for p in parts])
    mu, sig = np.concatenate([p[1] for p in parts]), np.concatenate([p[2] for p in parts])
    ok = np.isfinite(mu)
    return d1.take(idx[ok]), mu[ok], sig[ok]


def lead_crossfit(d: Data, mu0, sig0, folds: int = LEAD_FOLDS) -> tuple[np.ndarray, np.ndarray]:
    """Lead adjustment estimated without the calendar weeks it is applied to (weeks dealt round-robin)."""
    ub, inv = np.unique(d.block, return_inverse=True)
    fold = (np.arange(len(ub)) % folds)[inv]
    mu1, sig1 = np.empty(len(d)), np.empty(len(d))
    for k in range(folds):
        te, tr = fold == k, fold != k
        lead = fit_lead(d.y[tr] - mu0[tr], sig0[tr], d.fam[tr])
        mu1[te], sig1[te] = apply_lead(mu0[te], sig0[te], d.fam[te], lead)
    return mu1, sig1


# ------------------------------------------------------------------------------------------- Fatehpur
def _builder():
    path = Path(__file__).with_name("build_station_pairs.py")
    spec = importlib.util.spec_from_file_location("build_station_pairs", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def fatehpur_data(obs_csv: Path, cache: Path, stations: list[str],
                  day_ahead: bool = False) -> tuple[Data, list[dict]]:
    """Winter 2025-26 Fatehpur mornings (use_in_backtest=yes) paired with forecasts at the calibration site.
    day_ahead: the forecasts issued ~24 h earlier (previous-runs API), as Paala sees them at decision time."""
    bsp = _builder()
    st = bsp.Station("Fatehpur", "fatehpur", "sikar", 27.99, 74.95, 325.0)
    first, last = date(2025, 11, 1), date(2026, 3, 1)
    fc = bsp.index_hourly(bsp.openmeteo(bsp.HISTFC_URL, st, first, last, bsp.HOURLY, cache, "histfc"))
    extra = {name: bsp.index_hourly(bsp.openmeteo(bsp.HISTFC_URL, st, first, last, ("temperature_2m",), cache,
                                                  f"histfc_{name}", models=m))
             for name, m in bsp.EXTRA_MODELS.items()}
    d1 = {}
    if day_ahead:
        d1 = {name: bsp.index_hourly(bsp.openmeteo_d1(st, first, last, m, bsp.D1_HOURLY if name == "ifs"
                                                      else ("temperature_2m",), cache, f"prev1_{name}"))
              for name, m in bsp.D1_MODELS.items()}
    lines = [ln for ln in obs_csv.read_text(encoding="utf-8").splitlines() if not ln.startswith("#")]
    rows, meta = [], []
    for r in csv.DictReader(lines):
        if r["use_in_backtest"] != "yes":
            continue
        n = date.fromisoformat(r["night"])
        s = bsp.summarise_night(fc, n)
        if s["fc_tmin_c"] is None:
            continue
        day0 = datetime.combine(n, datetime.min.time()) + timedelta(hours=9)
        row = {"station": "Fatehpur", "night": r["night"], "obs_tmin_c": r["tmin_c"], **s,
               "fc_gfs_tmin_c": bsp.day_min(extra["gfs"], day0), "fc_icon_tmin_c": bsp.day_min(extra["icon"], day0)}
        if day_ahead:
            s1 = bsp.summarise_night(d1["ifs"], n) if d1["ifs"].get("time") else {}
            row.update({new: s1.get(old) for old, new in bsp.D1_SUMMARY.items()})
            row["fc_gfs_d1_tmin_c"] = bsp.day_min(d1["gfs"], day0)
            row["fc_icon_d1_tmin_c"] = bsp.day_min(d1["icon"], day0)
        rows.append(row)
        meta.append({"night": r["night"], "obs": float(r["tmin_c"]), "instrument": r["instrument"],
                     "fc_ifs": s["fc_tmin_c"], "fc_gfs": row["fc_gfs_tmin_c"], "fc_icon": row["fc_icon_tmin_c"],
                     **({"fc_ifs_d1": row["fc_d1_tmin_c"], "fc_gfs_d1": row["fc_gfs_d1_tmin_c"],
                         "fc_icon_d1": row["fc_icon_d1_tmin_c"]} if day_ahead else {})})
    names = stations + ["Fatehpur"]
    if day_ahead:
        return rows_to_data(rows, names, {"Fatehpur": "Rajasthan"}, D1_FC_COL, day_ahead=True), meta
    return rows_to_data(rows, names, {"Fatehpur": "Rajasthan"}), meta


def local_offset(model: Fit, d: Data, exclude_days: int = 3) -> tuple[np.ndarray, np.ndarray]:
    """Leave-one-spell-out Fatehpur offset: for each morning, shrink the mean residual of the OTHER mornings
    (more than `exclude_days` away) toward 0 with the fitted tau^2. Returns (offset, posterior variance).
    exclude_days=-1 uses every morning (the offset shipped to the live model). Rows of one morning (one per
    forecast family) share a weight of 1, so a morning seen by three models is not counted three times."""
    mu0, sig0 = predict(model, d, use_station=False)
    base_sig2 = np.exp(2.0 * sigma_design(d, model.kind, model.mx, model.sx) @ model.gamma)
    nights = np.array([date.fromisoformat(n) for n in d.night])
    _, inv, cnt = np.unique(d.night, return_inverse=True, return_counts=True)
    share = 1.0 / cnt[inv]
    r = d.y - mu0
    off, pv = np.zeros(len(d)), np.zeros(len(d))
    for i in range(len(d)):
        k = np.array([abs((nights[j] - nights[i]).days) > exclude_days for j in range(len(d))])
        prec = np.sum(share[k] / base_sig2[k]) + 1.0 / model.tau2
        off[i] = np.sum(share[k] * r[k] / base_sig2[k]) / prec
        pv[i] = 1.0 / prec
    return off, pv


# ------------------------------------------------------------------------------------------- report
def _f(v, nd=2, sign=False):
    if v is None or (isinstance(v, float) and not np.isfinite(v)):
        return "–"
    return f"{v:+.{nd}f}" if sign else f"{v:.{nd}f}"


def _score_table(t: dict, title: str) -> list[str]:
    lines = [f"**{title}**", "",
             "| Model | n | CRPS | mean error | MAE | 90 % covers | Brier ≤4 | Brier ≤0 | cold n | cold mean error | "
             "cold MAE | cold covers | cold warned (p≥0.5) | false alarms |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for m in MODELS:
        s = t[m]
        if not s.get("n"):
            continue
        lines.append(f"| {m} | {s['n']} | {_f(s['crps'], 3)} | {_f(s['me'], 2, True)} | {_f(s['mae'])} | "
                     f"{_f(s['cover90'] * 100, 0)} % | {_f(s['brier4'], 4)} | {_f(s['brier0'], 4)} | {s['cold_n']} | "
                     f"{_f(s.get('cold_me'), 2, True)} | {_f(s.get('cold_mae'))} | "
                     f"{_f(s.get('cold_cover90', float('nan')) * 100, 0)} % | "
                     f"{_f(s.get('hit4', float('nan')) * 100, 0)} % | {_f(s.get('false_alarm4', float('nan')) * 100, 0)} % |")
    return lines + [""]


def describe_fit(m: Fit) -> dict:
    out = {"kind": m.kind, "families": list(FAMILIES), "n_train": m.n_train, "iterations": m.iterations,
           "mean": {"family_offset_c": dict(zip(FAMILIES, map(float, m.beta[:3])))},
           "sigma": {"family_sd_c": dict(zip(FAMILIES, map(float, np.exp(m.gamma[:3]))))},
           "station_sd_tau_c": float(np.sqrt(m.tau2))}
    if _uses_conditions(m.kind):
        out["mean"]["slope_per_5c_below_8c"] = float(-m.beta[3])
        out["mean"]["per_sd_of"] = dict(zip(COVARIATES, map(float, m.beta[4:])))
        out["sigma"]["log_sd_per_sd_of"] = dict(zip(SIGMA_COVARIATES, map(float, m.gamma[3:])))
        out["covariate_mean"] = dict(zip(COVARIATES, map(float, m.mx)))
        out["covariate_sd"] = dict(zip(COVARIATES, map(float, m.sx)))
    return out


def lead_dict(lead: Lead) -> dict:
    return {"mean_shift_c": dict(zip(FAMILIES, map(float, lead.delta))),
            "extra_sd_c": dict(zip(FAMILIES, map(float, lead.extra))),
            "rows": dict(zip(FAMILIES, map(int, lead.n)))}


def require_outlook_data(leads: dict) -> None:
    """Keep a partial refit from silently replacing the shipped three-night calibration."""
    missing = [f"day {k} {family}" for k in LEAD_DAYS for i, family in enumerate(FAMILIES)
               if k not in leads or leads[k].n[i] < MIN_LEAD_ROWS]
    if missing:
        raise ValueError("Insufficient forecast pairs for " + ", ".join(missing)
                         + ". Rebuild the station CSV with build_station_pairs.py before exporting.")


def monotone_leads(leads: dict) -> dict:
    """Runtime spread never shrinks with lead time: extra sd at day K is at least day K-1's (per family).
    A fitted dip is sampling noise (older forecasts cannot be sharper); shifts are kept as fitted."""
    out, prev = {}, None
    for k in sorted(leads):
        d = lead_dict(leads[k])
        if prev is not None:
            d["extra_sd_c"] = {f: max(v, prev["extra_sd_c"][f]) for f, v in d["extra_sd_c"].items()}
        out[str(k)] = prev = d
    return out


def export_runtime(m: Fit, offset: float, offset_sd: float, sha: str, n_mornings: int,
                   lead: Lead | None = None, leads: dict | None = None) -> dict:
    """Coefficients the live model needs (model/paala_model/correction.py reads this file)."""
    desc = describe_fit(m)
    return {"version": RUNTIME_VERSION, "model": m.kind, "fitted": date.today().isoformat(),
            "source": "model/tools/fit_bias.py on fixtures/obs_station_pairs_nw_india.csv", "pairs_sha256": sha,
            "families": list(FAMILIES), "family_offset_c": desc["mean"]["family_offset_c"],
            "slope_per_5c_below_8c": desc["mean"].get("slope_per_5c_below_8c", 0.0),
            "covariates": list(COVARIATES), "per_sd_of": desc["mean"].get("per_sd_of", {}),
            "covariate_mean": desc.get("covariate_mean", {}), "covariate_sd": desc.get("covariate_sd", {}),
            "family_sd_c": desc["sigma"]["family_sd_c"], "sigma_covariates": list(SIGMA_COVARIATES),
            "log_sd_per_sd_of": desc["sigma"].get("log_sd_per_sd_of", {}),
            "station_sd_tau_c": desc["station_sd_tau_c"], "season_months": list(SEASON_MONTHS),
            "ensemble_mix": ENSEMBLE_MIX,
            "lead_time": None if lead is None else {
                "basis": "day-ahead forecasts (previous-runs API, run issued ~24 h earlier), day-0 model trained "
                         "on earlier winters; see the report, section Lead time",
                **lead_dict(lead)},
            "lead_time_by_day": None if not leads else {
                "basis": "forecasts issued ~K x 24 h earlier (previous-runs API, K = 1, 2, 3) against the day-0 "
                         "model; K = 1 is tonight at the 16:30 decision, K = 2, 3 the next two nights (soil-"
                         "preparation outlook). extra_sd_c never decreases with K (monotone_leads).",
                **monotone_leads(leads)},
            "sites": [{**FATEHPUR, "offset_c": offset, "offset_sd_c": offset_sd,
                       "source": f"{n_mornings} IMD/press mornings, winter 2025-26 (reported because cold)"}]}


def main(argv=None) -> int:
    repo = Path(__file__).resolve().parents[2]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pairs", type=Path, default=repo / "fixtures/obs_station_pairs_nw_india.csv")
    ap.add_argument("--fatehpur", type=Path, default=repo / "fixtures/obs_fatehpur_tmin_2025-12_2026-01.csv")
    ap.add_argument("--cache", type=Path, required=True, help="download cache (as for build_station_pairs.py)")
    ap.add_argument("--report", type=Path, default=repo / "model/tools/bias_fit_report.md")
    ap.add_argument("--params", type=Path, default=repo / "model/tools/bias_fit_params.json")
    ap.add_argument("--runtime", type=Path, default=repo / "model/paala_model/correction_v2.json")
    ap.add_argument("--reps", type=int, default=2000)
    a = ap.parse_args(argv)

    rows, stations, region, sha = load_rows(a.pairs)
    d = rows_to_data(rows, stations, region)
    raj = [s for s in d.stations if d.region.get(s) == "Rajasthan"]
    print(f"{len(d)} family-rows, {len(d.stations)} stations")
    fwd = forward(d)
    print(f"forward: {len(fwd.data)} held-out rows")
    uns = unseen_site(d, raj)
    print(f"unseen site: {len(uns.data)} held-out rows")
    chosen, steps = choose_rung(fwd, uns, a.reps)
    print(f"chosen: {chosen}")
    direct = {m: (boot_diff(crps_rows(fwd, chosen), crps_rows(fwd, m), fwd.data.block, a.reps),
                  boot_diff(crps_rows(uns, chosen), crps_rows(uns, m), uns.data.block, a.reps))
              for m in ("B0", "B1") + FITTED if m != chosen}

    # lead time: the chosen day-0 model (earlier winters only) on day-ahead inputs
    d1_all = rows_to_data(rows, stations, region, D1_FC_COL, day_ahead=True)
    l_d, l_mu0, l_sig0 = day_ahead_predictions(d, d1_all, chosen)
    l_mu1, l_sig1 = lead_crossfit(l_d, l_mu0, l_sig0)
    lead = fit_lead(l_d.y - l_mu0, l_sig0, l_d.fam)
    lw = sorted(set(l_d.winter.tolist()))
    z_d, z_mu, z_sig = day_ahead_predictions(d, d.take(np.flatnonzero(np.isin(d.winter, lw))), chosen)
    z_at = {(int(z_d.st[i]), z_d.night[i], int(z_d.fam[i])): i for i in range(len(z_d))}
    l_match = np.array([z_at.get((int(l_d.st[i]), l_d.night[i], int(l_d.fam[i])), -1) for i in range(len(l_d))])
    n_cov_d1 = sum(all(r.get(D1_COV[k]) not in (None, "") for k in ("fc_wind_night_ms", "fc_cc_night_pct",
                                                                    "fc_dpd_night_c")) for r in rows
                   if any(r.get(c) not in (None, "") for c in D1_FC_COL.values()))
    n_rows_d1 = sum(any(r.get(c) not in (None, "") for c in D1_FC_COL.values()) for r in rows)
    print(f"lead: {len(l_d)} day-ahead rows; delta {np.round(lead.delta, 2)}, extra sd {np.round(lead.extra, 2)}")
    leads, lead_eval = {1: lead}, {1: (l_d, l_mu0, l_sig0, l_mu1, l_sig1)}
    for k in LEAD_DAYS[1:]:
        dk_all = rows_to_data(rows, stations, region, lead_fc_col(k), day_ahead=k)
        if not len(dk_all):
            print(f"lead day {k}: no rows (pairs CSV built without *_d{k}_* columns?)")
            continue
        k_d, k_mu0, k_sig0 = day_ahead_predictions(d, dk_all, chosen)
        k_mu1, k_sig1 = lead_crossfit(k_d, k_mu0, k_sig0)
        leads[k] = fit_lead(k_d.y - k_mu0, k_sig0, k_d.fam)
        lead_eval[k] = (k_d, k_mu0, k_sig0, k_mu1, k_sig1)
        print(f"lead day {k}: {len(k_d)} rows; delta {np.round(leads[k].delta, 2)}, "
              f"extra sd {np.round(leads[k].extra, 2)}")
    require_outlook_data(leads)
    q_rows = [r for r in rows if r.get("fc_ifs025_tmin_c") not in (None, "")]
    q25 = day_ahead_predictions(d, rows_to_data(q_rows, stations, region, {"ifs": "fc_ifs025_tmin_c"}), chosen)
    qdf = day_ahead_predictions(d, rows_to_data(q_rows, stations, region, {"ifs": FC_COL["ifs"]}), chosen)

    # benchmark against v5 on its own test configuration (IFS rows, test 2024-25, train <= 2023-24)
    ifs = np.flatnonzero(d.fam == 0)
    di = d.take(ifs)
    bench = {}
    tr, te = np.flatnonzero(di.winter < 2024), np.flatnonzero(di.winter == 2024)
    bench["known stations, 2024-25"] = _run(di.take(tr), di.take(te), use_station=True)
    hold = [di.stations.index(s) for s in ("Sikar", "Churu")]
    tr = np.flatnonzero((di.winter < 2024) & ~np.isin(di.st, hold))
    te = np.flatnonzero((di.winter == 2024) & np.isin(di.st, hold))
    bench["Sikar + Churu held out, 2024-25"] = _run(di.take(tr), di.take(te), use_station=False)

    # Fatehpur 2025-26: models fitted on every station-winter 2017-24, Fatehpur never seen
    fd, fmeta = fatehpur_data(a.fatehpur, a.cache, d.stations)
    final = {m: fit(d, m) for m in FITTED}
    fat = {}
    for m in MODELS:
        model = m if m in ("B0", "B1") else final[m]
        fat[m] = predict(model, fd, use_station=False)
    off, pv = local_offset(final[chosen], fd)
    mu_c, sig_c = fat[chosen]
    base_sig = np.exp(sigma_design(fd, chosen, final[chosen].mx, final[chosen].sx) @ final[chosen].gamma)
    fat_local = (mu_c + off, np.sqrt(base_sig ** 2 + pv))
    full_off, full_pv = local_offset(final[chosen], fd, exclude_days=-1)
    off_n = {fd.night[i]: (off[i], pv[i]) for i in range(len(fd))}
    fd1, fmeta1 = fatehpur_data(a.fatehpur, a.cache, d.stations, day_ahead=True)
    keep = np.flatnonzero([n in off_n for n in fd1.night])
    fd1 = fd1.take(keep)
    m1, _ = predict(final[chosen], fd1, use_station=False)
    s1 = np.exp(sigma_design(fd1, chosen, final[chosen].mx, final[chosen].sx) @ final[chosen].gamma)
    o1 = np.array([off_n[n][0] for n in fd1.night])
    v1 = np.array([off_n[n][1] for n in fd1.night])
    fat1_nolead = (m1 + o1, np.sqrt(s1 ** 2 + v1))
    fat1_lead = apply_lead(fat1_nolead[0], fat1_nolead[1], fd1.fam, lead)
    fat_off, fat_sd, n_morn = float(full_off[0]), float(np.sqrt(full_pv[0])), len(set(fd.night.tolist()))

    # ---------------------------------------------------------------- write
    L = ["# Bias fit: validation report", "",
         f"Generated by `model/tools/fit_bias.py` from `{a.pairs.name}` (sha256 `{sha[:12]}…`). "
         f"{len(d)} family-rows = station-nights × forecast families with an observation. "
         "Errors are prediction minus observed (positive = too warm). CRPS in °C, lower is better. "
         "\"Cold\" = observed screen minimum ≤ 4 °C, about where the canopy reaches 0 °C.", "",
         f"## Verdict: **{chosen}** ships", ""]
    for s in steps:
        L.append(f"- {s['from']} → {s['to']}: CRPS change forward {_f(s['forward'][0], 3, True)} "
                 f"(90 % CI {_f(s['forward'][1], 3, True)} to {_f(s['forward'][2], 3, True)}), unseen sites "
                 f"{_f(s['unseen'][0], 3, True)} ({_f(s['unseen'][1], 3, True)} to {_f(s['unseen'][2], 3, True)}): "
                 f"{'moved up' if s['moved'] else 'stayed'}")
    L += ["", "Rule: move up only if the CRPS gain is clear forward in time (CI below 0) and the change is not "
          "clearly worse at unseen sites. Bootstrap blocks = calendar weeks, all stations together.", "",
          f"Direct comparison, CRPS of {chosen} minus each other model (negative = {chosen} better; 90 % CI):", "",
          "| other model | forward in time | unseen site |", "|---|---|---|"]
    for m, (fw, un) in direct.items():
        L.append(f"| {m} | {_f(fw[0], 3, True)} ({_f(fw[1], 3, True)} to {_f(fw[2], 3, True)}) | "
                 f"{_f(un[0], 3, True)} ({_f(un[1], 3, True)} to {_f(un[2], 3, True)}) |")
    L.append("")

    L += ["## 1. Forward in time (train on earlier winters, test 2020-21 … 2024-25)", ""]
    for f, fam in enumerate(FAMILIES):
        L += _score_table(table(fwd, f), FAMILY_LABEL[fam])
    L += ["Per test winter, CRPS (all families):", "", "| Winter | n | " + " | ".join(MODELS) + " |",
          "|---|---|" + "---|" * len(MODELS)]
    for W in TEST_WINTERS:
        k = fwd.data.winter == W
        if k.any():
            L.append(f"| {W}-{str(W + 1)[2:]} | {int(k.sum())} | " + " | ".join(
                _f(float(np.mean(crps_normal(fwd.mu[m][k], fwd.sig[m][k], fwd.data.y[k]))), 3) for m in MODELS) + " |")
    L += ["", "## 2. Unseen site (Rajasthan station left out of training, forward in time)", "",
          "Station offsets are unknown here, so M2/M3 use the regional mean and widen the spread by τ. "
          "This is the Fatehpur case.", ""]
    for f, fam in enumerate(FAMILIES):
        L += _score_table(table(uns, f), FAMILY_LABEL[fam])
    L += ["Per held-out station, chosen model vs raw (all families):", "",
          "| Station | n | raw mean error | raw MAE | chosen mean error | chosen MAE | chosen 90 % covers |",
          "|---|---|---|---|---|---|---|"]
    for s in raj:
        k = uns.data.st == uns.data.stations.index(s)
        if k.any():
            y = uns.data.y[k]
            r0, rc = scores(y, uns.mu["B0"][k], uns.sig["B0"][k]), scores(y, uns.mu[chosen][k], uns.sig[chosen][k])
            L.append(f"| {s} | {r0['n']} | {_f(r0['me'], 2, True)} | {_f(r0['mae'])} | {_f(rc['me'], 2, True)} | "
                     f"{_f(rc['mae'])} | {_f(rc['cover90'] * 100, 0)} % |")
    L += ["", "## 3. Reliability of P(screen minimum ≤ 4 °C), chosen model", ""]
    for name, h in (("Forward", fwd), ("Unseen site", uns)):
        p = norm_cdf((4.0 - h.mu[chosen]) / h.sig[chosen])
        L += [f"**{name}**", "", "| forecast probability | n | mean forecast | observed frequency |", "|---|---|---|---|"]
        L += [f"| {b['bin']} | {b['n']} | {_f(b['mean_p'])} | {_f(b['observed'])} |"
              for b in reliability(h.data.y, p, 4.0)]
        L.append("")
    L += ["## 3b. Lead time: day-ahead forecasts (what Paala sees at decision time)", "",
          f"{len(l_d)} day-ahead family-rows (winters {', '.join(f'{w}-{str(w + 1)[2:]}' for w in lw)}): GFS from "
          "Nov 2021, ICON from Jan 2024, IFS (ecmwf_ifs025) from Feb 2024. The day-0 model is trained only on "
          f"earlier winters. Wind, cloud and dew-point depression from the day-ahead IFS run on {n_cov_d1} of "
          f"{n_rows_d1} station-nights; low cloud always, and the rest of the nights entirely, from the day-0 run "
          "(slightly optimistic: those inputs are better than Paala will have). Lead adjustment cross-fitted over 5 calendar-week "
          "folds, so no row is scored with an adjustment estimated from its own weeks.", "",
          "\"Predicted ≤ 6 °C\" selects nights on the day-0 model's own prediction, so it is a fair test of cold "
          "nights (selecting on the observation, as the Fatehpur press mornings do, makes any honest model look "
          "too warm).", "",
          "| Family | nights | n | day-0 CRPS (same nights) | day-ahead, day-0 spread: CRPS / mean error / 90 % covers "
          "/ P(≤4) vs observed | + lead adjustment: CRPS / mean error / 90 % covers / P(≤4) |",
          "|---|---|---|---|---|---|"]
    for f, fam in enumerate(FAMILIES):
        for sub, sel in (("all", np.ones(len(l_d), bool)), ("predicted ≤ 6 °C", l_mu0 <= 6.0),
                         ("predicted ≤ 4 °C", l_mu0 <= 4.0)):
            k = (l_d.fam == f) & (l_match >= 0) & sel
            if k.sum() < 20:
                continue
            zi = l_match[k]
            c0 = float(np.mean(crps_normal(z_mu[zi], z_sig[zi], z_d.y[zi])))
            a0, a1 = scores(l_d.y[k], l_mu0[k], l_sig0[k]), scores(l_d.y[k], l_mu1[k], l_sig1[k])
            q0 = float(np.mean(norm_cdf((4.0 - l_mu0[k]) / l_sig0[k])))
            q1 = float(np.mean(norm_cdf((4.0 - l_mu1[k]) / l_sig1[k])))
            ob = float(np.mean(l_d.y[k] <= 4.0))
            L.append(f"| {FAMILY_LABEL[fam]} | {sub} | {int(k.sum())} | {_f(c0, 3)} | {_f(a0['crps'], 3)} / "
                     f"{_f(a0['me'], 2, True)} / {_f(a0['cover90'] * 100, 0)} % / {_f(q0)} vs {_f(ob)} | "
                     f"{_f(a1['crps'], 3)} / {_f(a1['me'], 2, True)} / {_f(a1['cover90'] * 100, 0)} % / {_f(q1)} |")
    L += ["", "Fitted on all day-ahead rows (shipped in correction_v2.json):", "",
          "| Family | rows | mean shift added, °C | extra spread (in quadrature), °C |", "|---|---|---|---|"]
    L += [f"| {FAMILY_LABEL[fam]} | {int(lead.n[f])} | {_f(lead.delta[f], 2, True)} | {_f(lead.extra[f])} |"
          for f, fam in enumerate(FAMILIES)]
    L += ["", "Reliability of P(screen minimum ≤ 4 °C) on day-ahead inputs, all families:", "",
          "| forecast probability | day-0 spread: n / mean forecast / observed | + lead adjustment: n / mean "
          "forecast / observed |", "|---|---|---|"]
    rb = reliability(l_d.y, norm_cdf((4.0 - l_mu0) / l_sig0), 4.0)
    ra = {b["bin"]: b for b in reliability(l_d.y, norm_cdf((4.0 - l_mu1) / l_sig1), 4.0)}
    for b in rb:
        x = ra.get(b["bin"])
        L.append(f"| {b['bin']} | {b['n']} / {_f(b['mean_p'])} / {_f(b['observed'])} | " +
                 (f"{x['n']} / {_f(x['mean_p'])} / {_f(x['observed'])} |" if x else "– |"))
    qa, qb = scores(q25[0].y, q25[1], q25[2]), scores(qdf[0].y, qdf[1], qdf[2])
    gap = np.array([float(r["fc_ifs025_tmin_c"]) - float(r["fc_tmin_c"]) for r in q_rows])
    L += ["", f"Proxy check: ecmwf_ifs025 (the only IFS with a day-ahead archive) against the default IFS used for "
          f"fitting, both day-0, same {len(q_rows)} station-nights: forecast difference mean "
          f"{_f(float(gap.mean()), 2, True)} °C, sd {_f(float(gap.std()))} °C; CRPS of {chosen} "
          f"{_f(qa['crps'], 3)} on ecmwf_ifs025 vs {_f(qb['crps'], 3)} on the default. Any extra error of the proxy "
          "is counted as lead-time error, so the IFS adjustment errs wide, not narrow.", ""]
    L += ["## 3c. Longer leads: the next two nights (soil-preparation outlook)", "",
          "FAO advises wetting dry soil a day or two before a frost night so it can drain (Frost Protection, "
          "2005, ch. 6), so Paala looks two nights ahead. The forecast for those nights is 2 and 3 days old at "
          "the 16:30 decision. Same method as 3b: the day-0 model on K-day-old inputs, adjustment fitted per "
          "family and cross-fitted over calendar weeks. Day 1 repeated for comparison.", "",
          "| lead (days) | Family | rows | mean shift, °C | extra sd, °C | cross-fitted: CRPS / 90 % covers / "
          "P(≤4) vs observed | predicted ≤ 6 °C: n / P(≤4) vs observed |", "|---|---|---|---|---|---|---|"]
    for k, (k_d, k_mu0, k_sig0, k_mu1, k_sig1) in lead_eval.items():
        for f, fam in enumerate(FAMILIES):
            sel = k_d.fam == f
            if sel.sum() < 20:
                continue
            a1 = scores(k_d.y[sel], k_mu1[sel], k_sig1[sel])
            q = float(np.mean(norm_cdf((4.0 - k_mu1[sel]) / k_sig1[sel])))
            cold = sel & (k_mu0 <= 6.0)
            qc = float(np.mean(norm_cdf((4.0 - k_mu1[cold]) / k_sig1[cold]))) if cold.any() else float("nan")
            L.append(f"| {k} | {FAMILY_LABEL[fam]} | {int(sel.sum())} | {_f(leads[k].delta[f], 2, True)} | "
                     f"{_f(leads[k].extra[f])} | {_f(a1['crps'], 3)} / {_f(a1['cover90'] * 100, 0)} % / {_f(q)} vs "
                     f"{_f(float(np.mean(k_d.y[sel] <= 4.0)))} | {int(cold.sum())} / {_f(qc)} vs "
                     f"{_f(float(np.mean(k_d.y[cold] <= 4.0))) if cold.any() else '–'} |")
    L += ["", "Shipped (correction_v2.json, lead_time_by_day): the fitted values, with the extra sd made "
          "non-decreasing with lead per family, since an older forecast cannot be sharper:", "",
          "| lead (days) | " + " | ".join(f"{FAMILY_LABEL[f]} shift / extra sd" for f in FAMILIES) + " |",
          "|---|" + "---|" * len(FAMILIES)]
    for k, dd in monotone_leads(leads).items():
        L.append(f"| {k} | " + " | ".join(f"{_f(dd['mean_shift_c'][f], 2, True)} / {_f(dd['extra_sd_c'][f])}"
                                          for f in FAMILIES) + " |")
    L += [""]
    L += ["## 4. Benchmark: Paala_Frost_v5 random forest (same CSV, IFS rows)", "",
          "v5 numbers are copied from its metrics.json (not re-run). Same test rows: IFS, winter 2024-25.", "",
          "| Test | model | MAE | cold MAE | 90 % covers | cold covers |", "|---|---|---|---|---|---|"]
    for name, (te_d, mu, sig) in bench.items():
        v = V5_BENCHMARK[name]
        L.append(f"| {name} | v5 random forest | {v['mae']:.2f} | {v['cold_mae']:.2f} | {v['cover90'] * 100:.0f} % | "
                 f"{v['cold_cover90'] * 100:.0f} % |")
        for m in ("B0", "M1", "M2", "M3", "M3w"):
            s = scores(te_d.y, mu[m], sig[m])
            L.append(f"| {name} | {m}{' (chosen)' if m == chosen else ''} | {_f(s['mae'])} | {_f(s.get('cold_mae'))} | "
                     f"{_f(s['cover90'] * 100, 0)} % | {_f(s.get('cold_cover90', float('nan')) * 100, 0)} % |")
    L += ["", "## 5. Final exam: Fatehpur, winter 2025-26 (never used in fitting)", "",
          f"{len(fd)} family-rows from {len({m['night'] for m in fmeta})} mornings (IMD bulletins and PTI wire, "
          "`use_in_backtest=yes`). These mornings were reported because they were cold, so the raw error is "
          "larger than on an average night. B1 (−3.6 °C) was fitted on these same mornings: in-sample, optimistic.", ""]
    for f, fam in enumerate(FAMILIES):
        k = fd.fam == f
        if not k.any():
            continue
        L += [f"**{FAMILY_LABEL[fam]}**", "", "| Model | n | CRPS | mean error | MAE | 90 % covers |", "|---|---|---|---|---|---|"]
        for m in MODELS:
            s = scores(fd.y[k], fat[m][0][k], fat[m][1][k])
            L.append(f"| {m}{' (unseen site)' if m in FITTED else ''} | {s['n']} | {_f(s['crps'], 3)} | "
                     f"{_f(s['me'], 2, True)} | {_f(s['mae'])} | {_f(s['cover90'] * 100, 0)} % |")
        s = scores(fd.y[k], fat_local[0][k], fat_local[1][k])
        L.append(f"| {chosen} + Fatehpur offset (leave-one-spell-out) | {s['n']} | {_f(s['crps'], 3)} | "
                 f"{_f(s['me'], 2, True)} | {_f(s['mae'])} | {_f(s['cover90'] * 100, 0)} % |")
        L.append("")
    L += ["**At Paala's lead time** (day-ahead forecasts for the same mornings, Fatehpur offset leave-one-spell-out). "
          "These mornings were chosen because they were cold, so every honest model reads too warm here and an "
          "adjustment that is right on average can look worse; section 3b (predicted-cold nights) is the fair test.",
          "", "| Family | n | raw day-ahead: CRPS / mean error | + correction, day-0 spread: CRPS / mean error / "
          "90 % covers | + lead adjustment: CRPS / mean error / 90 % covers |", "|---|---|---|---|---|"]
    for f, fam in enumerate(FAMILIES):
        k = fd1.fam == f
        if not k.any():
            continue
        r0 = scores(fd1.y[k], fd1.fc[k], np.full(int(k.sum()), 2.0))
        a0 = scores(fd1.y[k], fat1_nolead[0][k], fat1_nolead[1][k])
        a1 = scores(fd1.y[k], fat1_lead[0][k], fat1_lead[1][k])
        L.append(f"| {FAMILY_LABEL[fam]} | {int(k.sum())} | {_f(r0['crps'], 3)} / {_f(r0['me'], 2, True)} | "
                 f"{_f(a0['crps'], 3)} / {_f(a0['me'], 2, True)} / {_f(a0['cover90'] * 100, 0)} % | "
                 f"{_f(a1['crps'], 3)} / {_f(a1['me'], 2, True)} / {_f(a1['cover90'] * 100, 0)} % |")
    L.append("")
    L += ["Mornings:", "", "| night | observed | instrument | IFS | GFS | ICON |", "|---|---|---|---|---|---|"]
    L += [f"| {m['night']} | {m['obs']:+.1f} | {m['instrument']} | {_f(m['fc_ifs'], 1, True)} | "
          f"{_f(m['fc_gfs'], 1, True)} | {_f(m['fc_icon'], 1, True)} |" for m in fmeta]
    L += ["", "## 6. Fitted on all winters 2017-18 … 2024-25 (for wiring into Paala)", "",
          "```json", json.dumps(describe_fit(final[chosen]), indent=2), "```", "",
          "## Limits", "",
          "- Observations are 2 m screen minima, not canopy temperatures; the canopy offset stays an estimate.",
          "- The fit uses Open-Meteo's stitched historical forecasts (first hours of each run); the lead-time "
          "adjustment (section 3b) rests on 1-3 winters of day-ahead forecasts and assumes the day-0 night "
          "covariates where the day-ahead IFS run is missing (before Feb 2024).",
          "- Live members are ICON-EPS and GEFS ensembles; their bias is assumed equal to deterministic ICON/GFS "
          "(no open ensemble archive to check).",
          "- Fatehpur has no NOAA station; its test set is ~16 press/IMD mornings and its two instruments disagree."]
    a.report.write_text("\n".join(L) + "\n", encoding="utf-8")

    params = {"generated": date.today().isoformat(), "pairs_sha256": sha, "chosen": chosen,
              "models": {m: describe_fit(final[m]) for m in FITTED},
              "station_offset_c": {s: float(final[chosen].u[i]) for i, s in enumerate(d.stations)
                                   if final[chosen].known[i]},
              "fatehpur_offset_c": {"estimate": fat_off, "sd": fat_sd, "mornings": n_morn,
                                    "leave_one_spell_out_mean": float(np.mean(off))}}
    params["lead_time"] = lead_dict(lead)
    params["lead_time_by_day"] = {str(k): lead_dict(v) for k, v in leads.items()}
    a.params.write_text(json.dumps(params, indent=2) + "\n", encoding="utf-8")
    a.runtime.write_text(json.dumps(export_runtime(final[chosen], fat_off, fat_sd, sha, n_morn, lead, leads), indent=2) + "\n",
                         encoding="utf-8")
    print(f"report -> {a.report}\nparams -> {a.params}\nruntime -> {a.runtime}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
