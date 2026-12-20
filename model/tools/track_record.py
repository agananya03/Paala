#!/usr/bin/env python3
"""Track record for the website: what Paala would have said on nights it was never trained on.

Same held-out day-ahead station-nights as decision_value.py (fit_bias.py section 3b: v2.1 at Paala's lead
time, cross-fitted). Family IFS = Paala's deterministic forecast. Event: observed 2 m screen minimum <= 4 C
(IMD cold-wave threshold, roughly where the canopy reaches 0 C). Paala "warns" when P(event) >= 0.2, the
shipped MEDIUM threshold. The comparison "weather app" warns when its raw forecast minimum is <= 4 C.

Writes web/lib/trackRecord.json (small: totals, per winter, per station, and every warned or frost night).
This is 2 m air temperature at IMD stations, not crop temperature in a field; the page says so.

Usage: python model/tools/track_record.py   (stdlib + numpy; ~2 min)
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
_spec = importlib.util.spec_from_file_location("decision_value", HERE / "decision_value.py")
dv = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = dv
_spec.loader.exec_module(dv)
fb = dv.fb

FAMILY = "ifs"
OUT = REPO / "web" / "lib" / "trackRecord.json"


def outcome(warned: bool, frost: bool) -> str:
    if warned and frost:
        return "caught"
    if warned:
        return "false_alarm"
    return "missed" if frost else "quiet_ok"


def counts(warned: np.ndarray, frost: np.ndarray) -> dict:
    return {"nights": int(len(frost)), "frostNights": int(frost.sum()), "warnings": int(warned.sum()),
            "caught": int((warned & frost).sum()), "falseAlarms": int((warned & ~frost).sum()),
            "missed": int((~warned & frost).sum())}


def main() -> int:
    rows, stations, region, sha = fb.load_rows(REPO / "fixtures/obs_station_pairs_nw_india.csv")
    meta = {}
    for r in rows:
        meta.setdefault(r["station"], {"lat": float(r["lat"]), "lon": float(r["lon"]), "elevM": float(r["elev_m"])})
    d0 = fb.rows_to_data(rows, stations, region)
    d1 = fb.rows_to_data(rows, stations, region, fb.D1_FC_COL, day_ahead=True)
    ld, mu0, sig0 = fb.day_ahead_predictions(d0, d1, "M3w")
    mu, sig = fb.lead_crossfit(ld, mu0, sig0)

    k = np.flatnonzero(ld.fam == fb.FAMILIES.index(FAMILY))
    d = ld.take(k)
    p = fb.norm_cdf((dv.EVENT_C - mu[k]) / sig[k])
    frost = d.y <= dv.EVENT_C
    paala = p >= dv.CHOSEN
    app = d.fc <= dv.EVENT_C
    seasons = len(set(zip(d.st.tolist(), d.winter.tolist())))

    per_winter = []
    for w in sorted(set(d.winter.tolist())):
        m = d.winter == w
        per_winter.append({"winter": f"{w}-{str(w + 1)[2:]}", **counts(paala[m], frost[m])})
    per_station = []
    for s in sorted(set(d.st.tolist()), key=lambda i: stations[i]):
        m = d.st == s
        name = stations[s]
        per_station.append({"station": name, "region": region.get(name, ""), **meta[name],
                            **counts(paala[m], frost[m])})

    nights = []
    for i in np.flatnonzero(paala | frost | app):
        nights.append({"station": stations[d.st[i]], "night": str(d.night[i]),
                       "risk": round(float(p[i]), 3), "appForecastC": round(float(d.fc[i]), 1),
                       "observedC": round(float(d.y[i]), 1),
                       "paala": outcome(bool(paala[i]), bool(frost[i])),
                       "app": outcome(bool(app[i]), bool(frost[i]))})
    nights.sort(key=lambda r: (r["night"], r["station"]), reverse=True)

    doc = {
        "generatedBy": "model/tools/track_record.py",
        "pairsSha256": sha[:12],
        "family": FAMILY,
        "eventC": dv.EVENT_C,
        "threshold": dv.CHOSEN,
        "stationWinters": seasons,
        "stations": len(per_station),
        "winters": [w["winter"] for w in per_winter],
        "paala": counts(paala, frost),
        "app": counts(app, frost),
        "value": {f"{c:g}": {"paala": round(dv.relative_value(paala, frost, c), 2),
                             "app": round(dv.relative_value(app, frost, c), 2)} for c in dv.REAL_CL},
        "perWinter": per_winter,
        "perStation": per_station,
        "nights": nights,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(OUT, json.dumps({k: doc[k] for k in ("paala", "app", "value", "stationWinters", "winters")}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
