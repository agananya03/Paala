# Paala readiness and daily data collection

## Deployment audit, 20 December 2026

The local frontend uses samples only in tests. With no API URL, the development
chat uses the January replay and guide. The public development forecast needs
Open-Meteo connectivity. Neither route verifies the deployed backend.
The local AWS SDK found no credentials or profiles. The deployed configuration,
field-level execution outcomes and message delivery remain unverified.

The following findings apply to the working tree, which includes changes under development.

* The SAM template disables the three-hour refresh, 16:30 IST prediction and 08:00 IST check-in.
  A deployment using those defaults will not collect new forecasts automatically.
* The updated template limits CORS to WebOrigin and requires Cognito on every account route.
  The API checks ownership using the access token subject verified by API Gateway.
  Two-account tests pass locally. Check registration, password recovery, cross-account
  rejection and sign-out with two deployed test accounts before onboarding farmers.
* The pipeline drops the original ingest before persistence. Live model outputs have a
  14-day TTL. Morning replies live separately in the alerts table. The existing
  `model/tools/checkin_feedback.py` joins exported replies to runs by field and night.
  Long-term farmer collection still requires a retention policy and an approved storage design.
* A successful workflow can contain field failures. Inspect per-field outcomes as well as
  execution status when verifying a deployment. The health endpoint reports the newest successful
  live run across all fields. It cannot establish that each field received a warning.

Run `python infra/scripts/aws_readiness.py` with boto3 and an authenticated AWS session for
the paala stack in ap-south-1. It reads stack metadata, health, table status, run TTL, schedules
and the last five execution statuses. Exit codes are 0 for passing checks, 1 for failed checks
and 2 for incomplete access or a request failure. It starts no executions and sends no alerts.

## Local Fatehpur demo

Run `python infra/scripts/collect_demo.py` from the repo with Python, numpy and jsonschema.
The Windows task `Paala-Fatehpur-Demo-1630` runs this checkout at 16:30 IST under the current
user. The PC needs internet access and a logged-in session. The task can retry twice at
15-minute intervals. It skips new forecasts outside 16:30–17:59 IST to avoid recording a
forecast after the target night has started. If the machine misses that window, there is a gap.

The synthetic mustard field uses the public Fatehpur demo location and the most recent
5 November sowing date. The collector saves the first validated forecast each night under
`.paala-data/fatehpur/YYYY-MM-DD.forecast.json`, including normalized Open-Meteo inputs,
the model result and synthetic field settings. It also retries missing ERA5 references
after seven days. Each `.era5.json` requires all 16 hourly temperatures from 18:00 through
09:00 IST. ERA5 is gridded reanalysis of air temperature, not measured canopy frost.
Files are excluded from Git and remain on disk until removed. No farmer records are queried.

Inspect the schedule using `Get-ScheduledTaskInfo -TaskName Paala-Fatehpur-Demo-1630`.
Pause it with `Disable-ScheduledTask -TaskName Paala-Fatehpur-Demo-1630`.
Switching branches or moving the checkout can change or interrupt future runs.

Weather data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
ERA5 contains modified Copernicus Climate Change Service information.
