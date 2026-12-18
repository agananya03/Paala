"""CloudWatch custom metrics helper (P4)."""
from typing import Any

from config import env

NAMESPACE_DEFAULT = "Paala"


def _default_client():
    import boto3

    return boto3.client("cloudwatch")


def emit_metric(name: str, value: float = 1.0, *, client: Any | None = None, namespace: str | None = None) -> None:
    """Emit a count metric. Callers catch/log metric errors so alerts still send."""
    cw = client or _default_client()
    cw.put_metric_data(
        Namespace=namespace or env("METRICS_NAMESPACE", NAMESPACE_DEFAULT),
        MetricData=[{"MetricName": name, "Value": value, "Unit": "Count"}],
    )
