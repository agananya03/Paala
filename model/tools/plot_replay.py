#!/usr/bin/env python3
"""Draw docs/img/canopy_replay_2026-01-24_v2.png: the 24 -> 25 Jan 2026 replay (IMD -2.7 C at Fatehpur)
as the live model runs it, v1 (bias -3.6, fitted on these same mornings) against the fitted v2 correction.

Both curves come from paala_model.run on fixtures/ingest_output_replay_2026-01-24.json, so the figure
shows exactly what Paala outputs. Needs matplotlib (not a model dependency).

  python model/tools/plot_replay.py
"""
import json
import sys
from datetime import datetime
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "model"))
from paala_model.config import DEFAULT, IST  # noqa: E402
from paala_model.run import DEMO_FIELD, run  # noqa: E402

INK, INK2, GRID = "#191919", "#666666", "#e6e6e6"     # same palette as model/notebooks/backtest.ipynb
S1, S2, S3 = "#257de0", "#f47230", "#00b894"
OBS = -2.7                                              # IMD press release, 25 Jan 2026


def main() -> int:
    ingest = json.loads((REPO / "fixtures/ingest_output_replay_2026-01-24.json").read_text(encoding="utf-8"))
    field = {**DEMO_FIELD, "sowingDate": "2025-11-05", "runId": "r_plot"}
    now = datetime(2026, 12, 17, 16, 30, 41, tzinfo=IST)
    v1, v2 = run(ingest, field, p=DEFAULT, now=now), run(ingest, field, now=now)

    hrs = [h for h in v2["hourly"] if h["tCanopy"] is not None]
    x = np.arange(len(hrs))
    lab = [h["time"][11:16] for h in hrs]
    t2m = np.array([h["t2m"] for h in hrs])
    c1 = np.array([h["tCanopy"] for h in v1["hourly"] if h["tCanopy"] is not None])
    c2 = np.array([h["tCanopy"] for h in hrs])
    p1 = np.array([h["pFrost"] for h in v1["hourly"] if h["tCanopy"] is not None])
    p2 = np.array([h["pFrost"] for h in hrs])
    sig = v2["params"]["sigma"]

    plt.rcParams.update({"font.size": 9.5, "axes.edgecolor": GRID, "axes.labelcolor": INK2, "xtick.color": INK2,
                         "ytick.color": INK2, "axes.spines.top": False, "axes.spines.right": False})
    fig, (ax, bx) = plt.subplots(2, 1, figsize=(7.4, 6.0), dpi=150, sharex=True,
                                 gridspec_kw={"height_ratios": [2.2, 1.0], "hspace": 0.12})
    ax.axhline(0, color=INK2, lw=1, ls=(0, (4, 3)))
    ax.fill_between(x, c2 - sig, c2 + sig, color=S2, alpha=0.12, lw=0)
    # labels sit beside their own curve, where the three lines are well apart (20:00-22:00)
    for y, col, name, at, dy in ((t2m, S1, "Forecast air, 2 m", 4, 0.7),
                                 (c2, S2, f"Canopy v2 (shift {v2['params']['bias']:+.1f}, ±{sig:.1f} °C)", 1, 0.7),
                                 (c1, S3, f"Canopy v1 (bias {v1['params']['bias']:+.1f}, in-sample)", 2, -1.0)):
        ax.plot(x, y, color=col, lw=2, solid_capstyle="round")
        ax.text(at, y[at] + dy, name.replace("-", "−"), color=INK, fontsize=8.5, va="bottom" if dy > 0 else "top")
    k = int(np.argmin(c2))
    ax.scatter([k], [OBS], marker="D", s=52, color=INK, edgecolor="white", linewidth=2, zorder=4)
    ax.annotate("IMD observed min −2.7 °C (screen, hour not reported)", (k, OBS), xytext=(-8, 0),
                textcoords="offset points", ha="right", va="center", fontsize=8.5, color=INK)
    ax.set(ylabel="°C", ylim=(-4.2, 12))
    ax.grid(axis="y", color=GRID, lw=0.8)
    lo = "dips below 0 °C" if c2.min() < 0 else f"bottoms out at {c2.min():+.1f} °C".replace("-", "−")
    ax.set_title(f"Replay 24 → 25 Jan 2026, Fatehpur: v2 canopy {lo}, frost chance "
                 f"{v2['summary']['pFrostNight']:.0%}", loc="left", color=INK, fontsize=10.5)

    bx.plot(x, p1, color=S3, lw=2)
    bx.plot(x, p2, color=S2, lw=2)
    pk = int(np.argmax(p2))
    bx.text(pk - 0.3, p1.max() + 0.06, f"v1: night p {v1['summary']['pFrostNight']:.2f} → {v1['summary']['level']}",
            ha="right", va="bottom", color=INK, fontsize=8.5)
    bx.text(pk - 4.0, 0.2, f"v2: night p {v2['summary']['pFrostNight']:.2f} → {v2['summary']['level']}",
            ha="right", va="bottom", color=INK, fontsize=8.5)
    bx.set(ylabel="P(canopy < 0 °C)", ylim=(0, 1), xlim=(0, x[-1] + 0.3),
           xlabel="Night of 24 → 25 Jan 2026 (IST). Advice in both: start light irrigation before 22:00")
    bx.set_xticks(x[::2], lab[::2])
    bx.grid(axis="y", color=GRID, lw=0.8)
    out = REPO / "docs/img/canopy_replay_2026-01-24_v2.png"
    fig.savefig(out, bbox_inches="tight")
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
