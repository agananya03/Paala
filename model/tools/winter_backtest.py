"""Compare lead adjustments on strictly later winters. Run from the repo root.

python model/tools/winter_backtest.py --cache PATH  # fetch and save the forecast supplement
python model/tools/winter_backtest.py               # offline, using that supplement
"""
import argparse
import csv
import json
from datetime import date, datetime, time, timedelta
from pathlib import Path

import numpy as np

import build_station_pairs as stations
from decision_value import CHOSEN, EVENT_C, fb

ROOT = Path(__file__).resolve().parents[2]
PAIRS = ROOT / "fixtures/obs_station_pairs_nw_india.csv"
SUPPLEMENT = ROOT / "fixtures/outlook_previous_runs.csv"
REPORT = Path(__file__).with_name("winter_backtest_report.md")
EXTERNAL = ROOT / "fixtures/outlook_hourly_minima_2025.csv"
DAILY = {"42101": "IN018103100", "42343": "IN019010300", "42165": "IN019070100",
         "42170": "IN019100500", "42123": "IN019120700"}
FIELDS = [col for k in (2, 3) for col in (*fb.lead_fc_col(k).values(), *fb.lead_cov(k).values())]


def fetch_period(st, first, end, cache, days=(2, 3)):
    """One extra morning closes the final 24-hour window. Only GFS predates winter 2023."""
    families = {f: m for f, m in stations.D1_MODELS.items()
                if fb.winter_of(first) >= stations.D1_FIRST_WINTER[f]}
    cols = stations.D1_HOURLY if "ifs" in families else ("temperature_2m",)
    variables = tuple(f"{v}_previous_day{k}" for k in days for v in cols)
    raw = stations.openmeteo(stations.PREVRUNS_URL, st, first, end, variables, cache,
                             "all123" if 1 in days else "both23", ",".join(families.values()))
    h = raw.get("hourly", {})
    start = datetime.combine(first, time())
    times = [(start + timedelta(hours=i)).isoformat(timespec="minutes")
             for i in range(((end - first).days + 1) * 24)]
    if h.get("time") != times:
        raise ValueError(f"Unexpected forecast hours for {st.name} {first}")
    data = {}
    for k in days:
        for family, model in families.items():
            suffix = "_" + model if len(families) > 1 else ""
            hourly = {"time": times}
            for v in cols if family == "ifs" else ("temperature_2m",):
                values = h[f"{v}_previous_day{k}{suffix}"]
                if len(values) != len(times) or any(x is not None and not np.isfinite(x) for x in values):
                    raise ValueError(f"Invalid {v} for {st.name} {first}")
                hourly[v] = values
            data[k, family] = stations.index_hourly({"hourly": hourly})
    for i in range((end - first).days):
        night = first + timedelta(days=i)
        row = {"station": st.name, "night": night.isoformat()}
        for k in days:
            for family in families:
                hourly = data[k, family]
                if family == "ifs":
                    summary = stations.summarise_night(hourly, night)
                    row.update({dst: summary[src] for src, dst in stations.lead_summary(k).items()})
                else:
                    row[fb.lead_fc_col(k)[family]] = stations.day_min(hourly, datetime.combine(night, time(9)))
        yield row


def supplement(rows, cache):
    keys = {(r["station"], r["night"]) for r in rows}
    if cache:
        # Split at the boundaries of the previously downloaded calibration period.
        periods = [(date(2022, 11, 1), date(2023, 3, 1)), (date(2023, 11, 1), date(2024, 3, 1)),
                   (date(2024, 11, 1), date(2024, 12, 1)), (date(2024, 12, 1), date(2025, 2, 28)),
                   (date(2025, 2, 28), date(2025, 3, 1))]
        extra = [r for st in stations.STATIONS for start, end in periods
                 for r in fetch_period(st, start, end, cache) if (r["station"], r["night"]) in keys]
        if not extra:
            raise ValueError("No matched forecasts")
        with SUPPLEMENT.open("w", newline="", encoding="utf8") as file:
            writer = csv.DictWriter(file, ["station", "night", *FIELDS], lineterminator="\n")
            writer.writeheader()
            writer.writerows(extra)
    with SUPPLEMENT.open(encoding="utf8") as file:
        by_key = {}
        for r in csv.DictReader(file):
            key = r["station"], r["night"]
            if key in by_key or key not in keys:
                raise ValueError(f"Duplicate or unmatched station-night {key}")
            by_key[key] = {k: r[k] for k in FIELDS}
    expected = {key for key in keys if "2022-11-01" <= key[1] <= "2025-02-28"}
    if by_key.keys() != expected:
        raise ValueError("Incomplete station-night coverage in outlook supplement")
    for r in rows:
        r.update(by_key.get((r["station"], r["night"]), {}))


def hourly_minima(file, station_id):
    """GHCN-Daily H minima are a separate proxy. Match the morning to the previous evening."""
    result = {}
    for station, stamp, element, raw, measurement, quality, source, *_ in csv.reader(file):
        if station != station_id or element != "TMIN" or measurement != "H" or quality or source != "2":
            continue
        if not "20251102" <= stamp <= "20260301":
            continue
        night = (datetime.strptime(stamp, "%Y%m%d").date() - timedelta(days=1)).isoformat()
        value = int(raw) / 10
        if night in result or not -12 <= value <= 30:
            raise ValueError(f"Invalid observation {station} {stamp}")
        result[night] = value
    return result


def external_rows(cache):
    if cache:
        rows = []
        for st in stations.STATIONS:
            sid = DAILY.get(st.usaf[:5])
            if not sid:
                continue
            path = stations.fetch(f"https://noaa-ghcn-pds.s3.amazonaws.com/csv/by_station/{sid}.csv",
                                  cache / f"{sid}.csv")
            if not path:
                raise ValueError(f"No observations for {sid}")
            with path.open(encoding="utf8") as file:
                obs = hourly_minima(file, sid)
            if not obs:
                raise ValueError(f"No usable observations for {sid}")
            for r in fetch_period(st, date(2025, 11, 1), date(2026, 3, 1), cache, (1, 2, 3)):
                if r["night"] in obs:
                    rows.append({**r, "obs_tmin_c": obs[r["night"]]})
        with EXTERNAL.open("w", newline="", encoding="utf8") as file:
            writer = csv.DictWriter(file, list(rows[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    with EXTERNAL.open(encoding="utf8") as file:
        rows = list(csv.DictReader(file))
    keys = {(r["station"], r["night"]) for r in rows}
    if not rows or len(keys) != len(rows) or any(not "2025-11-01" <= n <= "2026-02-28" for _, n in keys):
        raise ValueError("Invalid external validation period or duplicate observations")
    return rows


def earlier_predictions(base, rows, day):
    """No day-zero fallback for missing archived covariates, including low cloud."""
    result = []
    for year in sorted({fb.winter_of(date.fromisoformat(r["night"])) for r in rows}):
        if year < 2022:
            continue
        train = base.take(base.winter < year)
        means = train.x.mean(axis=0)[:4] * [1, 100, 100, 1]
        fallback = dict(zip(fb.lead_cov(day), means))
        test = [{**r, **fallback} for r in rows if fb.winter_of(date.fromisoformat(r["night"])) == year]
        d = fb.rows_to_data(test, base.stations, base.region, fb.lead_fc_col(day), day_ahead=day)
        if len(d):
            mu, sd = fb.predict(fb.fit(train, "M3w"), d)
            ok = np.isfinite(mu) & np.isfinite(sd)
            if ok.any():
                result.append((d.take(ok), mu[ok], sd[ok]))
    return result


def prior_lead(parts, year, exclude):
    residuals, scales, families = [], [], []
    for d, mu, sd in parts:
        use = (d.winter < min(year, 2025)) & ~np.isin(d.st, exclude)
        if use.any():
            residuals.append(d.y[use] - mu[use])
            scales.append(sd[use])
            families.append(d.fam[use])
    if not residuals:
        return None
    return fb.fit_lead(np.concatenate(residuals), np.concatenate(scales), np.concatenate(families))


def warning_scores(y, p, warn=None):
    event = y <= EVENT_C
    if warn is None:
        warn = p >= CHOSEN
    hits = int((warn & event).sum())
    return (len(y), hits, int((~warn & event).sum()), int((warn & ~event).sum()),
            float(np.mean((p - event) ** 2)))


def score(y, mu, sd):
    p = fb.norm_cdf((EVENT_C - mu) / sd)
    return (*warning_scores(y, p), float(fb.crps_normal(mu, sd, y).mean()))


EQUAL = np.full(len(fb.FAMILIES), 1 / len(fb.FAMILIES))


def support_floor(y, probabilities):
    """Require a second forecast to support a warning only when past hits allow it."""
    warned = probabilities.mean(axis=1) >= CHOSEN
    hits = warned & (y <= EVENT_C)
    if len(y) < fb.MIN_LEAD_ROWS or not hits.any():
        return 0.0
    second = np.sort(probabilities, axis=1)[:, -2]
    # Coarse increments avoid fitting to the exact weakest hit.
    for floor in (0.20, 0.15, 0.10, 0.05):
        if np.all(second[hits] >= floor) and np.any(warned & (second < floor)):
            return floor
    return 0.0


def choose_weights(y, probabilities):
    """Search positive 10% increments. Never sacrifice a training hit to remove an alert."""
    reference = probabilities.mean(axis=1)
    cold = y <= EVENT_C
    protected = cold & (reference >= CHOSEN)
    if len(y) < fb.MIN_LEAD_ROWS or not protected.any():
        return EQUAL
    best = EQUAL
    limit = np.count_nonzero(~cold & (reference >= CHOSEN))
    rank = (limit, np.inf, np.inf)
    for a in range(1, 9):
        for b in range(1, 10 - a):
            weights = np.array([a, b, 10 - a - b]) / 10
            p = probabilities @ weights
            if np.any(p[protected] < CHOSEN):
                continue
            false = np.count_nonzero(~cold & (p >= CHOSEN))
            candidate = (false, np.mean((p - cold) ** 2), np.sum((weights - EQUAL) ** 2))
            if false < limit and candidate < rank:
                best, rank = weights, candidate
    return best


def matched_rows(d, mu, sd, adjustment):
    """Compare on the intersection, never fill a missing member with another forecast."""
    groups = {}
    for i, family in enumerate(fb.FAMILIES):
        take = d.fam == i
        shift = adjustment["mean_shift_c"][family]
        scale = np.hypot(sd[take], adjustment["extra_sd_c"][family])
        p = fb.norm_cdf((EVENT_C - mu[take] - shift) / scale)
        for station, night, y, prob in zip(d.st[take], d.night[take], d.y[take], p):
            key = station, night
            observed, members = groups.setdefault(key, (y, {}))
            if family in members or observed != y:
                raise ValueError(f"Inconsistent station-night {key}")
            members[family] = prob
    return [(st, y, [p[f] for f in fb.FAMILIES]) for (st, _), (y, p) in groups.items()
            if len(p) == len(fb.FAMILIES)]


def matched_probabilities(d, mu, sd, adjustment, held, history=None):
    rows = matched_rows(d, mu, sd, adjustment)
    test = [(y, p) for st, y, p in rows if not held or st in held]
    if not test:
        return {}
    y = np.array([r[0] for r in test])
    probs = np.array([r[1] for r in test])
    results = {"IFS": warning_scores(y, probs[:, fb.FAMILIES.index("ifs")]),
               "Equal average": warning_scores(y, probs.mean(axis=1))}
    if history is not None:
        year = int(d.winter[0])
        if not np.all(d.winter == year):
            raise ValueError("Expected a single evaluation winter")
        prior = [(v, p) for w, st, v, p in history if w < min(year, 2025) and st not in held]
        if prior:
            labels, members = map(np.asarray, zip(*prior))
            weights = choose_weights(labels, members)
            if np.array_equal(weights, EQUAL):
                results["Weighted (equal fallback)"] = results["Equal average"]
            else:
                label = "Weighted " + "/".join(f"{w:.0%}" for w in weights)
                results[label] = warning_scores(y, probs @ weights)
            floor = support_floor(labels, members)
            mean = probs.mean(axis=1)
            warn = (mean >= CHOSEN) & (np.sort(probs, axis=1)[:, -2] >= floor)
            results[f"Second ≥{floor:.0%}"] = warning_scores(y, mean, warn)
        if year < 2025:
            history.extend((year, st, v, p) for st, v, p in rows if st not in held)
    return results


SHIFT_WEIGHTS = (1.0, 0.5, 0.0)


def choose_shift(history):
    """Select on earlier rolling forecasts only. Prefer full correction on ties."""
    if not history:
        return 1.0
    n = sum(season[1.0][0] for season in history)
    events = sum(season[1.0][1] + season[1.0][2] for season in history)
    if n < fb.MIN_LEAD_ROWS or not events:
        return 1.0
    totals = {}
    for weight in SHIFT_WEIGHTS:
        missed, false, error = 0, 0, 0.0
        for season in history:
            count, _, miss, alarms, brier, _ = season[weight]
            missed += miss
            false += alarms
            error += count * brier
        totals[weight] = (missed, false, error)
    baseline = totals[1.0]
    eligible = [w for w in SHIFT_WEIGHTS if all(a <= b for a, b in zip(totals[w], baseline))]
    return min(eligible, key=totals.get)


def evaluate(base, rows, deployed, held=()):
    exclude = [base.stations.index(name) for name in held]
    train = base.take(~np.isin(base.st, exclude))
    forecasts = {k: earlier_predictions(train, rows, k) for k in fb.LEAD_DAYS}
    history = {}
    blend_history = {k: [] for k in fb.LEAD_DAYS}
    comparisons = []
    lines = ["| Winter | Day | Family | Adjustment | Nights | Hits | Misses | False alarms | Brier | CRPS °C |",
             "|---|---:|---|---|---:|---:|---:|---:|---:|---:|"]
    for year in range(2022, 2026):
        leads = {k: prior_lead(parts, year, exclude) for k, parts in forecasts.items()}
        table = fb.monotone_leads({k: v for k, v in leads.items() if v is not None})
        for k, parts in forecasts.items():
            for d, mu, sd in parts:
                if d.winter[0] != year:
                    continue
                if leads[k] is not None and np.all(leads[k].n >= fb.MIN_LEAD_ROWS):
                    matched = matched_probabilities(d, mu, sd, table[str(k)], exclude, blend_history[k])
                    for method, (n, hits, misses, false, brier) in matched.items():
                        comparisons.append(f"| {year}–{str(year+1)[2:]} | {k} | {method} | {n} | "
                                           f"{hits} | {misses} | {false} | {brier:.5f} |")
                for i, family in enumerate(fb.FAMILIES):
                    take = d.fam == i
                    key = (k, family)
                    selected = choose_shift(history.get(key))
                    calibrated = leads[k] is not None and leads[k].n[i] >= fb.MIN_LEAD_ROWS
                    if calibrated and year < 2025:
                        # Keep held-out stations out of selection as well as both fits.
                        use = take & ~np.isin(d.st, exclude)
                        if use.any():
                            delta = table[str(k)]["mean_shift_c"][family]
                            scale = np.hypot(sd[use], table[str(k)]["extra_sd_c"][family])
                            history.setdefault(key, []).append({
                                w: score(d.y[use], mu[use] + w * delta, scale) for w in SHIFT_WEIGHTS
                            })
                    if held:
                        take &= np.isin(d.st, exclude)
                    if not take.any():
                        continue
                    variants = {"base": None}
                    if year == 2025 and not held:
                        variants["shipped"] = deployed[str(k)]
                    if calibrated:
                        variants["rolling"] = table[str(k)]
                        if selected != 1.0:
                            variants[f"selected ×{selected:g}"] = table[str(k)]
                    for label, adj in variants.items():
                        shift = adj["mean_shift_c"][family] if adj else 0
                        if label.startswith("selected"):
                            shift *= selected
                        extra = adj["extra_sd_c"][family] if adj else 0
                        metrics = score(d.y[take], mu[take] + shift, np.hypot(sd[take], extra))
                        n, hits, misses, false, brier, crps = metrics
                        lines.append(f"| {year}–{str(year+1)[2:]} | {k} | {family} | {label} | {n} | "
                                     f"{hits} | {misses} | {false} | {brier:.5f} | {crps:.4f} |")
    return lines + ["", "### Matched family comparison", "",
                    "All methods use full rolling corrections on complete station-nights. Weights are in "
                    "IFS/GFS/ICON order. For each horizon, search positive weights in 10% steps on earlier "
                    "winters, excluding held-out stations. Require 300 nights, preserve every equal-average "
                    "hit and minimize false alarms. Break ties by Brier score then proximity to equal weights. "
                    "Keep equal weights without a strict false-alarm reduction. The first matched winter "
                    "provides training only for the weighted method. The hourly proxy never trains it. "
                    "A separate check keeps the equal probability and requires the second-highest family "
                    "to meet a floor. Choose the highest of 5%, 10%, 15%, 20% removing earlier false alarms "
                    "without losing earlier hits, otherwise 0%. Only warnings change, so Brier stays the same.", "",
                    "| Winter | Day | Method | Nights | Hits | Misses | False alarms | Brier |",
                    "|---|---:|---|---:|---:|---:|---:|---:|", *comparisons]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="refresh both forecast supplements using this download cache")
    args = parser.parse_args()
    rows, names, regions, _ = fb.load_rows(PAIRS)
    base = fb.rows_to_data(rows, names, regions)
    supplement(rows, args.cache)
    rows.extend(external_rows(args.cache))
    runtime = ROOT / "model/paala_model/correction_v2.json"
    deployed = json.loads(runtime.read_text(encoding="utf8"))["lead_time_by_day"]
    lines = [
        "# Rolling winter validation", "",
        "Run `python model/tools/winter_backtest.py` offline. Pass `--cache PATH` to rebuild the two "
        "forecast supplements. The tool does not change runtime coefficients.", "",
        "Each row scores one family on matched nights. Families overlap. Day 1 means tonight. "
        "The event is station minimum ≤4 °C and a warning requires probability ≥0.20. "
        "Lower Brier and CRPS scores are better. This does not evaluate crop damage.", "",
        "**Base** fits M3w to earlier winters only. Missing forecast covariates use earlier training means. "
        "**Rolling** also fits lead adjustments to earlier out-of-winter residuals, requiring at least "
        "300 per family and horizon. No rolling row means insufficient history. "
        "**Shipped** applies the existing lead table to that same base, only after its calibration period. "
        "The comparison isolates lead adjustments, not the full live ensemble.", "",
        "**Selected** scales only the rolling temperature shift by 0, 0.5 or 1 for each family and day. "
        "Earlier rolling predictions must cover at least 300 observations and one event. "
        "Keep only choices with no more misses, false alarms or total squared probability error than "
        "the full shift. Minimize those three in that order, retaining the full shift on ties. "
        "Only changes are printed. Held-out sites and the target winter never enter selection.", "",
        "Through 2024–25 the observations are the checked-in station minima. The 2025–26 rows are a "
        "**separate proxy** for five stations using [NOAA GHCN-Daily](https://www.ncei.noaa.gov/pub/data/ghcn/daily/readme.txt) "
        "quality-unflagged H minima from hourly readings, dated to the following morning. "
        "Hourly samples may miss colder intervals and the daily boundary may differ. These rows never train a model. "
        "Forecasts from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).",
        "", "## All available stations", "", *evaluate(base, rows, deployed),
        "", "## Sikar and Churu excluded from both fitting stages", "",
        "Only Churu has observations here for 2025–26.", "",
        *evaluate(base, rows, deployed, ("Sikar", "Churu")), ""]
    REPORT.write_text("\n".join(lines), encoding="utf8")


if __name__ == "__main__":
    main()
