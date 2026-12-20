"""Offline day-ahead benchmark. Uses the same folds as winter_backtest.py."""
import numpy as np

from winter_backtest import CHOSEN, EVENT_C, PAIRS, ROOT, earlier_predictions, fb, matched_probabilities, warning_scores


def compare(y, raw, corrected, sd):
    """Score both point estimates at the same threshold, then the uncertainty rule."""
    probability = fb.norm_cdf((EVENT_C - corrected) / sd)
    scores = []
    for name, estimate, warn in (
        ("Raw", raw, raw <= EVENT_C),
        ("Corrected", corrected, corrected <= EVENT_C),
        ("Probability", corrected, probability >= CHOSEN),
    ):
        n, hits, misses, false, _ = warning_scores(y, probability, warn)
        scores.append((name, np.abs(estimate - y).mean(), hits, misses, false, n - hits - misses - false))
    return scores


def chart(results):
    """Paired bars share a zero baseline and one scale across forecast families."""
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 308" font-family="sans-serif">',
           '<rect width="760" height="308" rx="16" fill="#102d2c"/>',
           '<text x="28" y="40" font-size="22" fill="white">Day-ahead temperature error · lower is better</text>',
           '<g font-size="16" fill="#fff"><text x="28" y="70" fill="#b0bacf">Raw forecast</text>',
           '<text x="168" y="70" fill="#bff584">Paala correction</text>']
    scale = 435 / max(max(pair) for _, _, pair in results)
    for i, (family, count, pair) in enumerate(results):
        y = 95 + 70 * i
        svg.append(f'<text x="28" y="{y + 18}" font-weight="bold">{family}</text>'
                   f'<text x="28" y="{y + 40}" font-size="14">{count:,} nights</text>')
        for value, color in zip(pair, ("#b0bacf", "#bff584")):
            width = value * scale
            svg.append(f'<rect x="168" y="{y}" height="16" rx="4" width="{width:.1f}" fill="{color}"/>'
                       f'<text x="{180 + width:.1f}" y="{y + 14}">{value:.2f} °C</text>')
            y += 24
    svg.append('</g></svg>')
    (ROOT / "docs/validation.svg").write_text("\n".join(svg) + "\n", encoding="utf-8")


def warning_trial(parts):
    """Compare existing warning policies without training on the evaluated winter."""
    zero = dict.fromkeys(fb.FAMILIES, 0.0)
    adjustment = {"mean_shift_c": zero, "extra_sd_c": zero}
    history = []
    lines = ["## Can a second forecast cut false alarms?", "",
             "Only station-nights with all three families enter this trial. We average their base "
             "probabilities and warn from 20%. Two alternatives use earlier winters to choose "
             "family weights or require a second forecast above a minimum probability. "
             "Both must retain all earlier hits. The first matched winter trains the rules. "
             "This experiment changes no deployed thresholds.", "",
             "| Test winter | Rule | Nights | Hits | Misses | False alarms |",
             "|---|---|---:|---:|---:|---:|"]
    for data, mu, sd in parts:
        scores = matched_probabilities(data, mu, sd, adjustment, (), history)
        if len(scores) <= 2:
            continue
        year = int(data.winter[0])
        for rule, (n, hits, misses, false, _) in scores.items():
            if rule != "IFS":
                lines.append(f"| {year}–{str(year+1)[-2:]} | {rule} | {n} | {hits} | {misses} | {false} |")
    return lines + [""]


def main():
    rows, names, regions, _ = fb.load_rows(PAIRS)
    parts = earlier_predictions(fb.rows_to_data(rows, names, regions), rows, 1)
    lines = [
        "# Does calibration help on cold nights?", "",
        "Each row compares a day-ahead forecast with the recorded station minimum. "
        "A cold night means **≤4 °C at the station**. A hit is a warning on a cold night. "
        "A false alarm is a warning on a warmer night. MAE is the average absolute temperature error.", "",
        "**Raw** and **Corrected** both warn at 4 °C. **Probability** uses the same corrected "
        "temperature and warns at a 20% chance of crossing 4 °C. This separates the effect of "
        "calibration from the cost of issuing more warnings.", "",
        "Each winter uses M3w fitted to prior winters only. Missing day-ahead weather inputs use "
        "prior training averages. Station coverage varies. Families overlap, so never add their counts. "
        "The comparison covers the base correction before lead adjustments, ensemble blending, "
        "crop stage and canopy modelling. It cannot establish crop damage, field frost accuracy or savings.", "",
    ]
    results = []
    for index, family in enumerate(fb.FAMILIES):
        lines.extend([f"## {family.upper()}", "",
                      "| Winter | Rule | Nights | MAE °C ↓ | Hits | Misses | False alarms | Correct quiet nights |",
                      "|---|---|---:|---:|---:|---:|---:|---:|"])
        pooled = []
        for data, mu, sd in parts:
            mask = data.fam == index
            if mask.any():
                values = (data.y[mask], data.fc[mask], mu[mask], sd[mask])
                pooled.append(values)
                year = int(data.winter[mask][0])
                append_scores(lines, f"{year}–{str(year + 1)[-2:]}", values)
        if pooled:
            values = tuple(np.concatenate(v) for v in zip(*pooled))
            append_scores(lines, "**All**", values)
            results.append((family.upper(), len(values[0]), [r[1] for r in compare(*values)[:2]]))
        lines.append("")
    chart(results)
    lines.extend(warning_trial(parts))
    lines.extend(["## Reproduce offline", "",
                  "From the repository root with Python and NumPy installed, run "
                  "`python model/tools/judge_report.py`. This regenerates this report and the README chart.", "",
                  "See the [station and forecast data](../fixtures/obs_station_pairs_nw_india.csv) "
                  "for provenance and availability, [fold construction](../model/tools/winter_backtest.py) "
                  "for training splits and [model notes](model.md) for assumptions.", ""])
    (ROOT / "docs/validation.md").write_text("\n".join(lines), encoding="utf-8")


def append_scores(lines, winter, values):
    for name, mae, hits, misses, false, quiet in compare(*values):
        lines.append(f"| {winter} | {name} | {len(values[0])} | {mae:.2f} | {hits} | {misses} | {false} | {quiet} |")


if __name__ == "__main__":
    main()
