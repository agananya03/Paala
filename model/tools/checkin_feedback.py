#!/usr/bin/env python3
"""Farmers as sensors: turn morning check-in replies into verification and a per-field offset.

Every morning the Telegram check-in asks "did you see frost? what did you do? any damage?"
(alerts/functions/telegram_webhook/checkin.py). This tool joins those replies with the model run for the
same field and night and answers three questions:

1. Calibration. On nights the farmer did nothing, how often was frost seen when Paala said p?
   (reliability by bin, Brier score against always forecasting the base rate, hits and false alarms at the
   irrigate threshold).
2. Field offset. Is this field colder or warmer than Paala thinks? For field i, frost seen on a night with
   predicted canopy minimum mu and spread sigma has probability Phi((0 - (mu + d_i)) / s), where d_i is the
   field's own offset and s^2 = sigma^2 - place_var is the part of the spread that is not about the place
   (place_var: the place uncertainty the model already carries, a calibrated site's offset sd or tau).
   Prior d_i ~ N(0, tau^2) for every field, even near a calibrated station: the station's offset is known
   well, but a field 10 km away can sit in a cold pocket, and tau (station-to-station sd) is the only
   measured scale for how far places differ. The posterior mean and sd of d_i are computed exactly on a
   grid. With few replies the offset stays near 0; it moves only as nights accumulate.
3. Did acting help? Frost-seen rate on irrigated nights against nights with no action, at similar p.

Nights with action irrigated / sprayed / smoke are left out of 1 and 2: the action changes the canopy
temperature, so "no frost" after irrigating says nothing about the forecast. "unsure" answers are left out.
Caveat: on dry nights frost can kill flowers without the white layer farmers look for ("black frost"), so a
"no" can be wrong; the damage answer is reported next to it.

Inputs (JSON array or JSON lines; plain attributes or DynamoDB typed {"S": ...} / {"N": ...} both work):
  --checkins  paala-alerts items with kind = "checkin"     (aws dynamodb scan ... > checkins.json)
  --runs      paala-runs items (live runs; "output" is the model output JSON string)
  --fields    paala-fields items (for lat/lon -> prior)
Outputs: a markdown report and a JSON of per-field offsets. Write an offset to the field record
(frostOffsetC, frostOffsetSdC, frostOffsetNights; contracts/dynamodb.md) once it rests on >= MIN_NIGHTS
nights; the model then adds it (model/paala_model/correction.py).

Usage: python model/tools/checkin_feedback.py --checkins c.json --runs r.json --fields f.json
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from paala_model import correction  # noqa: E402
from paala_model.config import LEVELS  # noqa: E402

ACTED = ("irrigated", "sprayed", "smoke")
IRRIGATE_AT = dict((name, t) for name, t in LEVELS)["MEDIUM"]
MIN_NIGHTS = 8                       # judged nights (frost yes/no, no action) before an offset is written
GRID = np.linspace(-8.0, 8.0, 3201)  # C, offset grid for the exact 1-D posterior
P_BINS = (0.0, 0.1, 0.2, 0.35, 0.5, 0.7, 1.0001)


# ---------------------------------------------------------------------------------------------------
def plain(v):
    """DynamoDB typed JSON -> plain Python; plain values pass through."""
    if isinstance(v, dict) and len(v) == 1:
        (t, x), = v.items()
        if t == "S":
            return x
        if t == "N":
            return float(x)
        if t == "BOOL":
            return bool(x)
        if t == "NULL":
            return None
        if t == "M":
            return {k: plain(y) for k, y in x.items()}
        if t == "L":
            return [plain(y) for y in x]
        if t in ("SS", "NS"):
            return [plain({t[0]: y}) for y in x]
    if isinstance(v, dict):
        return {k: plain(y) for k, y in v.items()}
    if isinstance(v, list):
        return [plain(y) for y in v]
    return v


def read_items(path: Path) -> list:
    text = Path(path).read_text(encoding="utf-8").strip()
    if not text:
        return []
    if text[0] == "[":
        items = json.loads(text)
    elif text[0] == "{" and '"Items"' in text[:200]:          # raw `aws dynamodb scan` output
        items = json.loads(text)["Items"]
    else:
        items = [json.loads(line) for line in text.splitlines() if line.strip()]
    return [plain(i) for i in items]


# ---------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class Night:
    field_id: str
    night: str
    frost: Optional[bool]        # None = unsure / unanswered
    action: Optional[str]
    damage: Optional[str]
    p_frost: float               # summary.pFrostNight
    min_canopy: float            # summary.minCanopy, C
    sigma: float                 # params.sigma, C (deterministic spread incl. place uncertainty)
    level: str

    @property
    def judged(self) -> bool:
        """Usable for calibration and offsets: a yes/no frost answer and no protective action."""
        return self.frost is not None and self.action not in ACTED


def latest_live_outputs(runs: Iterable[dict]) -> dict:
    """(fieldId, night) -> the last live model output for it (the one the farmer was advised by)."""
    best = {}
    for r in runs:
        if r.get("mode") != "live" or r.get("status", "SUCCEEDED") != "SUCCEEDED":
            continue
        out = r.get("output")
        out = json.loads(out) if isinstance(out, str) else out
        if not out or out.get("stale"):
            continue
        key = (out["fieldId"], out["night"])
        if key not in best or out["issuedAt"] > best[key]["issuedAt"]:
            best[key] = out
    return best


def join(checkins: Iterable[dict], runs: Iterable[dict]) -> list:
    outs = latest_live_outputs(runs)
    nights = []
    for c in checkins:
        if c.get("kind") != "checkin":
            continue
        out = outs.get((c["fieldId"], c["night"]))
        s = out and out.get("summary")
        if not s or s.get("minCanopy") is None:
            continue
        a = c.get("answers") or {}
        frost = {"yes": True, "no": False}.get(a.get("frost"))
        nights.append(Night(c["fieldId"], c["night"], frost, a.get("action"), a.get("damage"),
                            float(s["pFrostNight"]), float(s["minCanopy"]), float(out["params"]["sigma"]),
                            s["level"]))
    return sorted(nights, key=lambda n: (n.field_id, n.night))


# ---------------------------------------------------------------------------------------------------
def norm_cdf(x):
    x = np.asarray(x, dtype=float)
    return 0.5 * (1.0 + np.vectorize(math.erf)(x / math.sqrt(2.0)))


def place_var_for(field: Optional[dict], c: dict) -> float:
    """The place uncertainty the model already includes in sigma for this field: a calibrated site's
    offset sd, else tau (station-to-station sd)."""
    if field and field.get("lat") is not None and field.get("lon") is not None:
        site = correction.site_for(float(field["lat"]), float(field["lon"]), c)
        if site:
            return site["offset_sd_c"] ** 2
    return c["station_sd_tau_c"] ** 2


def field_offset(nights: list, place_var: float, prior_var: float) -> dict:
    """Exact posterior of the field offset d on GRID from judged nights (frost yes/no, no action)."""
    used = [n for n in nights if n.judged]
    logp = -0.5 * GRID ** 2 / prior_var
    for n in used:
        s = math.sqrt(max(n.sigma ** 2 - place_var, 0.5 ** 2))
        p = np.clip(norm_cdf((0.0 - (n.min_canopy + GRID)) / s), 1e-9, 1 - 1e-9)
        logp += np.log(p) if n.frost else np.log1p(-p)
    w = np.exp(logp - logp.max())
    w /= w.sum()
    mean = float((w * GRID).sum())
    sd = float(math.sqrt((w * (GRID - mean) ** 2).sum()))
    return {"offset_c": round(mean, 2), "offset_sd_c": round(sd, 2), "nights": len(used),
            "frost_nights": sum(n.frost for n in used), "prior_sd_c": round(math.sqrt(prior_var), 2),
            "ready": len(used) >= MIN_NIGHTS}


def calibration(nights: list) -> dict:
    used = [n for n in nights if n.judged]
    if not used:
        return {"nights": 0}
    p = np.array([n.p_frost for n in used])
    y = np.array([float(n.frost) for n in used])
    base = float(y.mean())
    brier, brier_clim = float(np.mean((p - y) ** 2)), float(np.mean((base - y) ** 2))
    bins = []
    for lo, hi in zip(P_BINS[:-1], P_BINS[1:]):
        k = (p >= lo) & (p < hi)
        if k.any():
            bins.append({"p_range": f"{lo:.2f}-{min(hi, 1):.2f}", "nights": int(k.sum()),
                         "mean_p": round(float(p[k].mean()), 2), "frost_seen": round(float(y[k].mean()), 2)})
    act = p >= IRRIGATE_AT
    return {"nights": len(used), "frost_rate": round(base, 3), "brier": round(brier, 4),
            "brier_climatology": round(brier_clim, 4),
            "brier_skill": None if brier_clim == 0 else round(1 - brier / brier_clim, 3),
            "hits": int((act & (y == 1)).sum()), "false_alarms": int((act & (y == 0)).sum()),
            "misses": int((~act & (y == 1)).sum()), "bins": bins}


def action_effect(nights: list) -> dict:
    """Frost-seen rate after irrigating vs doing nothing, on warned nights (p >= irrigate threshold)."""
    warned = [n for n in nights if n.frost is not None and n.p_frost >= IRRIGATE_AT]
    out = {}
    for label, pick in (("irrigated", lambda n: n.action == "irrigated"), ("nothing", lambda n: n.action == "nothing")):
        g = [n for n in warned if pick(n)]
        out[label] = {"nights": len(g), "frost_seen": sum(n.frost for n in g),
                      "severe_damage": sum(n.damage == "severe" for n in g),
                      "mean_p": round(float(np.mean([n.p_frost for n in g])), 2) if g else None}
    return out


# ---------------------------------------------------------------------------------------------------
def report(nights: list, fields: dict, c: dict) -> tuple:
    by_field = {}
    for n in nights:
        by_field.setdefault(n.field_id, []).append(n)
    tau2 = c["station_sd_tau_c"] ** 2
    offsets = {fid: field_offset(ns, place_var_for(fields.get(fid), c), tau2) for fid, ns in by_field.items()}
    cal, eff = calibration(nights), action_effect(nights)

    L = ["# Check-in feedback: what farmers saw against what Paala said", "",
         f"{len(nights)} check-in nights joined to a live run; {cal['nights']} judged (frost yes/no and no "
         "protective action). Irrigated, sprayed or smoked nights are left out of calibration and offsets.", ""]
    if cal["nights"]:
        L += ["## Calibration", "",
              f"Frost seen on {cal['frost_rate']:.0%} of judged nights. Brier {cal['brier']} vs "
              f"{cal['brier_climatology']} for always saying the base rate (skill {cal['brier_skill']}). "
              f"At the irrigate threshold ({IRRIGATE_AT:g}): {cal['hits']} hits, {cal['false_alarms']} false "
              f"alarms, {cal['misses']} misses.", "",
              "| Paala said | nights | mean p | frost seen |", "|---|---|---|---|"]
        L += [f"| {b['p_range']} | {b['nights']} | {b['mean_p']} | {b['frost_seen']} |" for b in cal["bins"]]
        L += [""]
    L += ["## Per-field offset", "",
          f"Positive = the field stays warmer than Paala predicts. Written to the field record only with "
          f">= {MIN_NIGHTS} judged nights.", "",
          "| field | judged nights | frost nights | offset °C | sd °C | prior sd °C | ready |", "|---|---|---|---|---|---|---|"]
    for fid, o in sorted(offsets.items()):
        L.append(f"| {fid} | {o['nights']} | {o['frost_nights']} | {o['offset_c']:+.2f} | {o['offset_sd_c']} | "
                 f"{o['prior_sd_c']} | {'yes' if o['ready'] else 'no'} |")
    L += ["", "## Did irrigating help? (warned nights)", "",
          "| action | nights | frost seen | severe damage | mean p |", "|---|---|---|---|---|"]
    for k, v in eff.items():
        L.append(f"| {k} | {v['nights']} | {v['frost_seen']} | {v['severe_damage']} | {v['mean_p']} |")
    L += ["", "Small numbers: read these as a direction, not a measurement, until each cell has tens of nights. "
          "A frost-free morning after irrigating fits both \"irrigation worked\" and \"no frost came\"."]
    return "\n".join(L) + "\n", offsets


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--checkins", required=True, type=Path)
    ap.add_argument("--runs", required=True, type=Path)
    ap.add_argument("--fields", type=Path)
    ap.add_argument("--out", type=Path, default=HERE / "checkin_feedback_report.md")
    ap.add_argument("--offsets", type=Path, default=HERE / "checkin_offsets.json")
    a = ap.parse_args(argv)
    fields = {f["fieldId"]: f for f in read_items(a.fields)} if a.fields else {}
    nights = join(read_items(a.checkins), read_items(a.runs))
    text, offsets = report(nights, fields, correction.coefficients())
    a.out.write_text(text, encoding="utf-8")
    a.offsets.write_text(json.dumps(offsets, indent=2) + "\n", encoding="utf-8")
    print(a.out, a.offsets, sep="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
