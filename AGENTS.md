# AGENTS.md

## Project Overview

Paala is an AI-powered, field-level frost risk prediction and crop protection system for Indian farmers.

Its objective is to convert weather forecasts into actionable, crop-specific frost warnings and recommendations.

## Engineering Principles

- Understand existing implementations before making changes.
- Prefer simple, modular and maintainable solutions.
- Avoid unnecessary abstractions and dependencies.
- Never duplicate existing functionality.
- Do not introduce breaking changes without discussion.
- Keep business logic separate from infrastructure and presentation logic.

## Contribution Rules

- Work only on the assigned feature or module.
- Never commit directly to `main`.
- Use dedicated feature branches.
- Do not overwrite another contributor's work.
- Keep pull requests focused and reasonably small.
- Inspect `git diff` before committing.

## Development Workflow

Before implementation:
1. Inspect relevant files.
2. Understand existing architecture and interfaces.
3. Identify dependencies and potential conflicts.
4. Explain the implementation approach.

During implementation:
1. Follow existing project conventions.
2. Modify only necessary files.
3. Add or update relevant tests.
4. Handle errors explicitly.

After implementation:
1. Run relevant tests.
2. Run formatting and linting checks.
3. Review the complete diff.
4. Summarize files changed and design decisions.

## Security

- Never hardcode API keys, credentials or secrets.
- Never commit `.env` files.
- Use environment variables for sensitive configuration.
- Validate external API responses.
- Avoid logging sensitive information.

## AI Agent Rules

- Do not modify files before understanding their purpose.
- Do not assume undocumented API contracts.
- Do not fabricate successful test results.
- Ask before making architectural changes.
- Do not perform unrelated refactoring.
- Preserve existing functionality unless explicitly instructed otherwise.
- Explain trade-offs for non-trivial engineering decisions.