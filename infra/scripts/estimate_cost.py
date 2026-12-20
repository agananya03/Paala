"""Illustrative USD per 30 days, ap-south-1. See docs/operations.md for scope."""


def estimate(farmers, daily_runs=9, chats=10, alerts=4):
    runs = 30 * daily_runs
    fields = farmers * runs
    requests = farmers * (60 + chats)
    messages = farmers * (chats + alerts)
    calls = runs + 3 * fields + requests + messages
    gb_seconds = runs * 0.25 + fields * 1.0 + requests * 0.1 + messages * 0.75
    return {
        "Workflow": (3 * runs + 6 * fields) * 0.0000285,
        "Lambda": calls * 0.0000002 + gb_seconds * 0.0000133334,
        "HTTP": requests * 0.00000105,
        "DynamoDB": fields * 8 * 0.00000071 + (fields + requests) * 2 * 0.0000001425,
        "Nova Lite": messages * (1.5 * 0.000071 + 0.2 * 0.000284),
        "Polly": farmers * alerts * 300 * 16 / 1_000_000,
    }


if __name__ == "__main__":
    print("| Farmers | " + " | ".join(estimate(1)) + " | Monthly subtotal |")
    print("|---:" * 8 + "|")
    for n in (100, 1000, 10000):
        amounts = estimate(n).values()
        print(f"| {n:,} | " + " | ".join(f"${x:,.2f}" for x in [*amounts, sum(amounts)]) + " |")
