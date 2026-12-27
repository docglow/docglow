# Contributing to Docglow

Thanks for your interest in contributing to docglow! This guide covers everything you need to get set up and start contributing.

## Project Direction

Docglow has one goal. It aims to be the best replacement for `dbt docs` for teams on dbt Core. We weigh every issue and PR against that goal.

What's in scope:

- **Finding and understanding things fast.** Search, navigation, and readable descriptions.
- **Lineage.** This includes column-level lineage on plain dbt Core.
- **Trust signals.** Tests, health scoring, and freshness.
- **Working on real projects.** Adapters, large DAGs, and dbt packages.
- **Zero-infrastructure output.** A static site you can host anywhere.

What's out of scope:

- Tools other than dbt. Docglow reads dbt artifacts (`manifest.json`, `catalog.json`, `run_results.json`) and nothing else.
- Features that need a running server or a hosted service.
- Writing changes back to the warehouse or to your dbt project.
- New AI features. The MCP server stays. AI chat gets bug fixes but no new surface area.

If an idea is on the edge of these lines, open an issue first. That is cheaper than a PR that we can't merge.

### How issues and PRs are reviewed

We triage open issues and PRs in a weekly pass. We grade each one on three things. How well does it fit the direction above? How big and risky is the change? How clear is the problem, the example, and the behavior you want? Each item then gets one of these outcomes:

- **Accepted.** We will build it, or we invite you to send a PR.
- **Needs info.** We ask specific questions. Answers move it forward.
- **Deferred.** A good idea, but not now. We say why.
- **Declined.** Out of scope. We close it as not planned and say why.

PRs that wait on requested changes get one reminder after 30 days. If there is no reply 14 days after that, we close them. You can reopen at any time.

Large features (hundreds of lines, or changes to the payload, lineage, or health scoring) go much faster when you open an issue and agree on the approach before you write the code.

## Local Dev Setup

### Prerequisites

- **Python 3.10+**
- **Node 18+** and npm
- A dbt project with compiled artifacts (or use the included `examples/jaffle-shop`)

### Python Environment

```bash
# Clone the repo
git clone https://github.com/docglow/docglow.git
cd docglow

# Create a virtual environment
python -m venv .venv
source .venv/bin/activate

# Install with all dev extras
pip install -e ".[dev,column-lineage,profiling,ai,cloud]"

# Install pre-commit hooks
pre-commit install
```

### Frontend

```bash
cd frontend
npm install
npm run build    # Production build (output to frontend/dist/)
npm run dev      # Vite dev server with hot reload
cd ..
```

### Verify Everything Works

```bash
# Run tests
pytest

# Lint + type check
ruff check src/
mypy src/

# Generate a site from the example project
docglow generate --project-dir examples/jaffle-shop
docglow serve
```

## Project Architecture

### Data Pipeline

```
dbt project (target/)
    |
    v
[Artifact Loading] artifacts/loader.py
    Reads manifest.json, catalog.json, run_results.json, sources.json
    Returns: LoadedArtifacts dataclass
    |
    v
[Data Transformation] generator/data.py
    Transforms raw artifacts into the unified DocglowData payload:
    - Models, sources, seeds, snapshots, exposures, metrics
    - Health scores (analyzer/)
    - Column-level lineage (lineage/)
    - Column profiling (profiler/)
    - Search index
    - AI context
    Returns: dict suitable for JSON serialization
    |
    v
[Bundling] generator/bundle.py
    Copies frontend assets + writes docglow-data.json
    OR embeds everything into a single index.html (--static mode)
    |
    v
[Frontend] frontend/src/
    React SPA loads docglow-data.json into a Zustand store
    Renders models, lineage graphs, health scores, search
```

### Key Source Directories

```
src/docglow/
  artifacts/      Pydantic models for dbt manifest, catalog, run_results
  analyzer/       Health scoring: coverage, naming, complexity, orphans
  generator/      Site generation pipeline: data transformation + bundling
  lineage/        Column-level lineage: sqlglot parsing, macro expansion, caching
  profiler/       Column profiling: duckdb/postgres/snowflake stats
  server/         Dev server + file watcher for auto-rebuild
  cloud/          docglow.dev publishing client
  mcp/            MCP server for AI editor integration
  ai/             AI chat context building
  cli.py          Click CLI entry point (all commands)
  config.py       docglow.yml schema and loading

frontend/src/
  components/     React components (lineage graph, column table, health, etc.)
  pages/          Page containers (ModelPage, LineagePage, HealthPage)
  stores/         Zustand state management
  utils/          Graph layout, search, column lineage tracing
  types/          TypeScript interfaces matching the backend JSON schema
```

## Running Tests

```bash
# All tests
pytest

# With coverage
pytest --cov=src --cov-report=term-missing

# Specific test file
pytest tests/test_health.py

# Only unit tests
pytest -m unit

# Only lineage tests
pytest tests/lineage/

# Frontend E2E tests, against the last frontend build
cd frontend
npx playwright install chromium   # once
npm run build
npm run test:e2e
```

Test fixtures live in `tests/fixtures/` and contain Jaffle Shop dbt artifacts. The `conftest.py` provides path fixtures for these.

The E2E tests start their own preview server and don't need a generated site. Specs import `test` and `expect` from `frontend/e2e/fixtures/site.ts`, which serves the checked-in `frontend/e2e/fixtures/docglow-data.json` to every page.

## Building the Frontend

```bash
cd frontend

# Development with hot reload
npm run dev

# Production build
npm run build

# Type check only
npx tsc --noEmit

# Lint
npm run lint
```

After building, the output in `frontend/dist/` is picked up automatically by the Python bundler during `docglow generate` in development mode. For installed packages, assets are stored in `src/docglow/static/`.

## Code Style

### Python

- **Formatter/linter**: ruff (auto-runs via pre-commit hooks)
- **Type checking**: mypy with `strict = true`
- **Line length**: 100 characters
- **Python target**: 3.10+
- **Frozen dataclasses** for all data containers
- **Type annotations** on all function signatures

```bash
ruff check src/          # Lint
ruff format src/         # Format
mypy src/                # Type check
```

### TypeScript

- React + TypeScript with strict mode
- Tailwind CSS for styling
- Zustand for state management
- No `console.log` in production code

### Pre-commit Hooks

The repo has pre-commit hooks that run automatically on `git commit`:
- `ruff` — lint with auto-fix
- `ruff-format` — auto-format

Install them with `pre-commit install` after cloning.

## How to Add a New CLI Command

All CLI commands follow the same pattern in `src/docglow/cli.py`:

```python
@cli.command()
@click.option("--project-dir", type=click.Path(exists=True, path_type=Path), default=".")
@click.option("--verbose", is_flag=True)
def my_command(project_dir: Path, verbose: bool) -> None:
    """Short description shown in --help."""
    _setup_logging(verbose)

    # Lazy-import heavy dependencies to keep CLI startup fast
    from docglow.artifacts.loader import load_artifacts

    try:
        artifacts = load_artifacts(project_dir)
        # ... command logic
    except ArtifactLoadError as e:
        console.print(f"[bold red]Error:[/bold red] {e}")
        raise SystemExit(1) from e
```

Key conventions:
- Use `click.Path(path_type=Path)` for path arguments
- Lazy-import modules inside the function body (keeps `docglow --help` fast)
- Use `console.print()` (Rich) for user-facing output
- Use `logger.info/warning` for verbose diagnostic output
- Handle errors with clear messages and `SystemExit(1)`

## How to Add an MCP Tool

MCP tools are defined in `src/docglow/mcp/tools.py`. Each tool is a pure function that queries the in-memory docglow data:

```python
def _my_tool(data: dict[str, Any], params: dict[str, Any]) -> Any:
    """Tool implementation — receives the full docglow data payload and params."""
    name = params.get("name", "")
    # ... query data and return results
    return {"result": "..."}

# Register in the TOOLS list at the bottom of the file:
ToolDefinition(
    name="my_tool",
    description="What this tool does",
    input_schema={
        "type": "object",
        "properties": {
            "name": {"type": "string", "description": "..."},
        },
    },
    handler=_my_tool,
),
```

## PR Guidelines

- Use [conventional commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`
- Link related issues in the PR description
- Ensure `pytest`, `ruff check`, and `mypy` pass before submitting
- Add tests for new functionality
- Keep PRs focused — one feature or fix per PR
- Check the change fits the [project direction](#project-direction)

### Verify your branch before submitting

Passing tests tells you the code you wrote does what you expected. It does not
tell you whether the change holds up under flags you did not use, against dbt
artifact shapes you did not think about, or at project sizes larger than the
example. Most review findings on this repo come from that second category.

The repo ships a verification skill that covers both. If you use Claude Code,
run:

```
/pr-verify
```

Otherwise read [`.claude/skills/pr-verify/SKILL.md`](.claude/skills/pr-verify/SKILL.md)
and work through it by hand — it is a plain checklist with the commands written
out, and does not require any particular tooling.

The two phases are:

1. **Conformance** — the full Python and frontend suites, lint, type checks,
   and a rebuild-and-compare of the vendored frontend bundle if you touched
   `src/docglow/static/`.
2. **Behavioral** — generating real sites under `--select`, `--slim`, and with
   `run_results.json` absent, then reading the emitted payload; spot-checking
   artifact joins against the raw manifest for every category of input; walking
   the pipeline stage list for contract violations; and measuring the size of
   any new payload key.

Doing this yourself makes review much faster, and it is the same process a
maintainer will run on your PR.

Two conventions the skill checks that are easy to miss:

- New top-level keys on `DocglowData` are optional (`readonly key?: T`) in
  `packages/shared-types/src/site.ts`, and the mirror in
  `frontend/src/types/index.ts` must declare the same optionality. Sites
  generated by older versions do not have your key.
- If you add a top-level payload key, update the exact-key assertions in
  `tests/test_data_transformer.py` and `tests/test_dbt_versions.py`.

## Questions?

Open an issue at [github.com/docglow/docglow/issues](https://github.com/docglow/docglow/issues) or start a discussion.
