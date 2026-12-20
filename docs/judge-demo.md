# Paala in 90 seconds

Open `/judges#simulate` on the running website for a self-guided walkthrough. No registration is needed. The [scenario generator](../model/tools/judge_scenarios.py) runs the January weather archive through the same model and Hindi templates for three field setups and four weather conditions. Regenerate with `python model/tools/judge_scenarios.py`. Only the first combination reproduces the reference field and weather unchanged. The other combinations illustrate sensitivity to assumptions.

**0–20 seconds · The farmer’s decision**

Show the homepage and play the Hindi audio. Explain that the weather forecast describes air above the ground. The farmer needs to decide whether to start the pump before the power window closes.

**20–50 seconds · A fixed historical night**

Open the guest simulation, play the Hindi warning and switch from **Evening pump** to **Late pump** to show the power conflict. Switch back to **Evening pump**. Show the [January replay](../alerts/functions/notify/chat_demo.json) alongside the answer. The model estimates 47% frost probability for flowering mustard and recommends starting before 22:00 IST. The field has power until 23:00. The live homepage can show different weather.

**50–70 seconds · How the answer is made**

Show the [field inputs](../fixtures/field_replay_2026-01-24.json), [prediction code](../model/paala_model/run.py) and [decision rules](../model/paala_model/action.py). The model computes the numbers. The chat service can explain them using Bedrock or a fixed template. The local demo uses templates.

**70–90 seconds · Evidence and limits**

Show the [comparison chart](validation.svg) and [winter results](validation.md). On the same 5,934 GFS station-nights, average absolute error fell from 3.49 °C to 1.55 °C. At 4 °C, correction caught 89 more cold nights and raised 50 additional false alarms. These are station readings. Field sensors and farmer reports are needed to measure actual crop frost.

## Verify without the website

Run from the repository root with Python and NumPy installed.

```sh
python -m model.paala_model.run fixtures/ingest_output_replay_2026-01-24.json --field fixtures/field_replay_2026-01-24.json
python model/tools/judge_report.py
```

The first command prints the forecast. The second rebuilds the comparison chart and tables. The replay uses a 3 December 2025 sowing date, 52 days before the example night. The bundled weather archive was retrieved later, so this is a reconstruction. The ERA5 air minimum in the output is a reanalysis reference, not an observation at the crop.
