# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed
- **Lists in descriptions show their bullets and numbers** — bulleted and numbered lists in model, source and exposure descriptions were indented but had no markers, so numbering was lost and items were hard to tell apart. They now show bullets, nested bullet shapes and numbers, and so do lists in column descriptions. Checklist items keep the checkbox as their only marker.
- **Column descriptions render as Markdown** — the columns table on model pages showed column descriptions as plain text, so a dbt doc block with a bullet list or emphasis came out as one line of raw Markdown. They now use the same Markdown renderer as model descriptions. Search results and other one-line places stay plain text. (fixes #148)
- **ERD relationship lines stay apart after you drag a table** — a table dragged sideways got its line turned at its own gap midpoint, which could land on or right beside a neighbour's line, so the two read as one. Lines that would collide are now laid out together in lanes of their own, spaced as widely as the gap allows; a table dragged almost against its neighbour can still leave no room. The automatic layout is unchanged unless two of its lines already ran that close.
- **ERD relationship lines into the same key column no longer share their last stretch** — every line into a key ended at one point, so with eight tables pointing at one key you couldn't follow a line to the table, and clicking near the table picked whichever line was drawn last. Each line now ends at its own point, in the order the lines turn, so they don't cross on the way in, and a click there selects the line under the pointer. Shared ends sit up to 14 px off the key's row, and their cardinality markers shrink to fit; past about eight lines they get crowded. The same goes for lines leaving one column, and for all the lines on one side of a table in Compact view, which shows no column rows. Lines that share neither end are drawn as before. To keep the old look, set `ui.erd.line_ends: shared` in `docglow.yml`; the default is `separate`.
- **ERD tables move while you drag them, and the minimap shows them** — a dragged table stayed in place until you released the mouse and then jumped, and the ERD minimap was always empty. The table and its lines now follow the pointer, and the minimap shows every table and tracks the one being dragged, both on the ERD page and on a model's **ERD** tab. On very large diagrams (about 200 tables) a dragged table can still lag behind the pointer.
- **ERD relationship lines no longer run behind a table you drag** — a table dragged onto, or past, the table it points at drew its line behind one of them, so the relationship seemed to disappear. The line now turns beside the tables or goes around them, and also around any other table in its way, without running along another line where there is room. This covers every line of a table you have moved; other lines keep their lanes, and the automatic layout is unchanged. Where tables leave it no such way, for example by covering a key's row on both sides, part of the line can still be hidden.
- **The lineage minimap shows the graph's nodes** — the minimap in the corner of the lineage graph drew its frame but no nodes, so it gave no overview of a large graph. It now shows every model, source and exposure the graph draws, in the same colors, and tracks the one being dragged, on the Lineage page, on a model's **Lineage** tab and in an exposure's **Lineage Context**.
- **Tag filter links work every time** — a `?tags=` link followed in a tab that already had the site open changed the address but showed every model until you reloaded, and so did Back and Forward between two such links. A tag picked at the site's bare address (`/`, with no `#`) went into a link that lost the filter when it was reloaded or shared; links already shared that way now filter too. The page now shows the filter its address names, and the address keeps naming it while you move around the site, so you can share a filtered model or lineage page too. A link without tags opens unfiltered, as it does in a new tab. A tag with a comma in its name, and a tag picked at a column link, also survive being shared.

## [0.10.1] - 2026-12-13

### Fixed
- **Exposures with omitted optional fields** — `docglow generate` failed to parse `manifest.json` when an exposure left out `url`, `label` or `maturity`, because dbt writes those as `null`. Null `type`, `description`, `url`, `label` and `maturity` now parse as empty, which the UI already hides. (#185)
- **Column lineage on warehouses with upper-case column names** — on Snowflake-style catalogs, column names come back upper-case (`ORDER_ID`) while column lineage is keyed by the case written in the SQL (`order_id`). The Columns tab matched the two by exact string, so it showed no upstream sources or downstream consumers for those columns, the column trace was unavailable or missing upstream columns, and lineage links to a column didn't scroll to it. These lookups now fall back to a case-insensitive match. An exact match still wins, so projects whose cases already agree see no change, and sites that were already generated work again once regenerated with this version. One known limitation: two quoted columns whose names differ only by case can still resolve to the same lineage entry. (fixes #186, #187)

## [0.10.0] - 2026-11-26

### Added
- **Tests dashboard** — test definitions and results were only visible one model at a time, so there was no way to see which tests failed in the last run or how much of the project they cover. A new **Tests** page (`/tests`) joins each test's definition from `manifest.json` with its outcome from `run_results.json`: summary tiles by status (which also filter the list), search and test-type filters, a failure drill-down with the message, failing-row count, and defining file, and links to the model or source the test is defined on. Failing tests sort first, and the sidebar entry shows the fail/error count, or a check once tests have run and all passed. The page is a snapshot of the last `dbt test` / `dbt build`; without `run_results.json`, tests show as defined but not run rather than passing. The payload gains a top-level `tests` key that respects `--select` / `--exclude`; it is optional in `@docglow/shared-types`, and sites generated before it exist tell the reader to regenerate. Thanks to [@james-geiger](https://github.com/james-geiger). (#146)
- **`ui.lineage_badge.hover_detail`** — opt-in `panel` mode for column-level lineage badges. Hovering or focusing a shortened badge (or one whose `model.column` text is too long for the pill) opens a floating panel with the full model name, column name, and transformation type, rendered outside the table so the row height no longer changes on hover. The default, `inline`, keeps today's expand-in-place behavior, so existing sites are unchanged. Pair with `abbreviation: middle` for the layout proposed in #130.

### Changed
- **ERD star layout** — when the ERD shows one fact table whose foreign keys point at dimension tables that have no other relationships, the dimensions are now stacked in the order their FK columns appear in the fact table, so the relationship lines no longer cross. Any other graph shape keeps today's layout. (#183, fixes #153)
- **ERD relationship lines get their own lanes** — relationship lines that cross the same gap between tables used to turn at the same x and merge into one shared vertical run, so you couldn't tell which column led to which table. Each line now turns in its own lane, ordered so lines don't cross wherever a crossing-free order exists (and with crossings trimmed by a local search where one doesn't). Crow's-foot markers, cardinality, and edge selection are unchanged. Lanes are assigned for the automatic layout: after you drag a table sideways, its line turns at its own gap midpoint and can sit on or near a neighbour's lane. (#184)

### Fixed
- **Package models no longer count toward the Health score** — `docglow generate` already left models from installed dbt packages (elementary and the like) out of lineage unless `--include-packages` was passed, but health scoring ignored that setting and scored them alongside the project's own models, so package models you don't document or test pulled down Documentation and Testing coverage and could show up as orphans, complexity, or naming findings. Package models, seeds, and snapshots are now filtered out of health scoring the same way. **If your project installs packages that ship models, your scores will change on upgrade** — usually up — unless you generate with `--include-packages`. Projects without package models score exactly as before. Thanks to [@manypozo](https://github.com/manypozo). (#136, fixes #135)

## [0.9.3] - 2026-10-30

### Performance
- **Column lineage is 3–6× faster** — each model's SQL was re-parsed and re-qualified once for every output column (and again on the schema-less retry), so a model with N columns was qualified N+1 to 2N+1 times and column lineage dominated `docglow generate` on large projects. Each model is now qualified once per schema variant and the resulting scope is shared across its columns. With no cache and one worker, jaffle-shop drops from 0.66 s to 0.20 s, flowstate from 9.26 s to 1.93 s, and a 1,172-model project from 39 min to 6.5 min, with identical lineage output. Wide models that previously hit the 2 s per-column timeout under load are now much less likely to lose columns. Thanks to [@victoredo](https://github.com/victoredo). (#171, fixes #170)

### Fixed
- **Tests on source columns now count toward the Testing score** — source columns were counted in the column-test denominator, but a `not_null`/`unique` (or any other) test declared on a source column never counted as covering it, so a project that tested every column still couldn't reach 100. Source column tests are now matched the same way as model column tests, so both sides of the ratio cover the same columns. The Health page's Testing explanation no longer says source columns can't hold tests. Scores go up for projects that test source columns; on jaffle-shop, Testing moves from 40.4 to 40.9 (columns tested 13/112 → 14/112). (#173)
- **Column lineage works on sqlglot 30.22+ again; the `<30` pin is lifted** — sqlglot 30.22 removed `qualify()`'s `infer_schema` argument and made `lineage()`'s `schema` argument required. Both broke column lineage with a `TypeError`, and broad `except Exception` fallbacks turned that into empty lineage for every model. `qualify()` is now called through a small shim that passes `infer_schema` only to versions that still accept it, and `lineage()` gets the schema the shared scope was qualified against. The fallbacks around `qualify()` and `lineage()` now catch only `SqlglotError`, so SQL that sqlglot can't qualify still degrades gracefully, but an API mismatch surfaces as a per-model failure that says what went wrong. The requirement is `sqlglot>=26.0` again. On jaffle-shop, starshop, and flowstate, sqlglot 30.27 traces the same column dependencies as 29.0.1. In 4 flowstate columns, the dependencies of a multi-input expression come out in a different order. One shape behaves differently: from 30.22, sqlglot refuses to qualify a correlated subquery that has an unqualified column from a table missing from the catalog (e.g. `(SELECT MAX(amount) FROM payments p WHERE p.order_id = o.id)`). Rather than losing lineage for the whole model, docglow now retries without column qualification, so the outer columns still trace; the subquery column itself may not. A model whose analysis raises is no longer cached as empty lineage, so it is retried on the next run instead of silently replaying the failure. (#172, DOC-318)

## [0.9.2] - 2026-10-23

### Fixed
- **Column lineage now expands qualified stars** — `renamed.*`, and `a.*` / `b.*` across a join, expanded to nothing: a staging model that selected `renamed.*` beside a derived column lost lineage for every star column, and a two-source join lost lineage entirely. Star expansion is now delegated to SQLGlot's `qualify()` against a schema mapping nested as `database.schema.table`, which also covers `EXCLUDE`, nested CTE chains, unions, and subqueries; when one table in a join cannot be resolved, the stars that can be still expand. CTE columns now trace to their real source table rather than a bare column name. (#159, fixes #155)
- **Pin `sqlglot` below 30** — the requirement was `sqlglot>=26.0`, so a fresh install resolved sqlglot 30.24.0, where `sqlglot.optimizer.qualify.qualify()` no longer accepts the `infer_schema` argument column lineage passes (removed in 30.22.0). The resulting `TypeError` was swallowed by a fallback, so qualified-star and `SELECT * FROM cte` expansion silently degraded and CI failed on three column-parser tests plus mypy. The requirement is now `sqlglot>=26.0,<30` until column lineage is adapted to the newer `qualify()` API.
- **`docglow.yml` health settings now take effect** — the `health:` section (weights, complexity thresholds, naming rules) was parsed but never passed to the scorer, so `docglow generate`, `docglow health`, and the MCP server's `get_health` tool always scored with the defaults, and the payload's `health.config` reported the defaults too. The loaded config now reaches the health stage. **If your `docglow.yml` already sets any `health:` options, your scores will change on upgrade** to reflect them. Projects without a `health:` section score exactly as before. (#67)

## [0.9.1] - 2026-09-10

### Added
- **`python -m docglow`** — the console script is bound to whichever environment installed it, so it breaks for source-tree runs, for installs that put scripts outside `PATH`, and for tools that shell out via `sys.executable`. `python -m docglow` now runs the CLI against the invoking interpreter. (#149)

### Fixed
- **Column lineage no longer drops expressions that sit alongside `SELECT *`** — a model written as `select <expr> as foo, * from cte` lost lineage for `foo` entirely. `_rewrite_star_to_columns` expands the star so SQLGlot can trace through a CTE, but it replaced the whole projection list with the expanded columns, discarding every explicitly listed expression. The star is now replaced in place, non-star expressions are preserved, and a star column is skipped when an explicit expression already produces that name. The failure was near-silent — one line in `.docglow-column-lineage-failures.log` and a missing lineage panel in the site. Thanks to [@krutoileshii](https://github.com/krutoileshii). (#145, fixes #144)

### Documentation
- **Contributor verification checklist** — adds a two-phase `pr-verify` checklist: conformance (Python and frontend suites, lint, type checks, and a rebuild-and-compare of the vendored frontend bundle) and behavioral (generating real sites under `--select`, `--slim`, and without `run_results.json`, then reading the payload). It works as a Claude Code skill or as a plain checklist. Linked from `CONTRIBUTING.md`, which the README now points to at all. (#149)

## [0.9.0] - 2026-07-30

### Added
- **Snapshots and seeds in the sidebar** — both node types were already in the site payload and reachable through search and lineage, but the sidebar only rendered models, sources, and exposures, so there was no way to browse them. Adds folder-structured **Snapshots** and **Seeds** sections (hidden when the project has none), includes their tags in the tag filter, and counts them in the footer totals. (DOC-280, #134, fixes #131)
- **"What this measures" on every Health tab** — each tab reported a result without saying what was measured; on a clean project the Complexity tab rendered a single line ("No high-complexity models found.") and Naming rendered "All models follow naming conventions", so a passing score carried no information and a failing one gave no way to act. Every tab now opens with what counts, the rules in effect, and how much of the project was actually checked. Because thresholds and naming rules are per-project, `HealthReport` now carries the `HealthConfig` it scored under and `health_to_dict` emits it, so the explanations show the project's real values rather than hardcoded prose. (DOC-299, #139)
- **Upload progress bar** — a large upload on a slow uplink is now a visible multi-minute step, so `docglow publish` shows transfer progress, speed, and an ETA instead of appearing to hang.
- **Retries and human-readable network errors** — the two small API calls retry three times with backoff, the upload retries once, and transport failures now surface as an instruction ("Check your connection and re-run") rather than an `httpx` traceback. Status polling is retried too, so a transient blip no longer fails a publish that already landed.
- **Versioned `User-Agent`** — requests now identify as `docglow-cli/{version}` so Cloud can tell which clients still use the deprecated inline-upload endpoint.

### Changed
- **Overview landing page rebuilt around orientation and search** — the page was four stat tiles, a letter-grade card, and a ten-row model table, none of which answered a question a reader actually arrives with. It now leads with a full-width search box (with inline results), followed by a **Project map** — sources → staging → intermediate → marts → exposures as a flow with per-layer counts, each segment expanding to the models inside it — and **Start exploring**, the connectivity-ranked entry points previously buried in the Lineage Explorer. Empty layers are omitted rather than shown as zeroes, and the map hides itself entirely on projects with fewer than two populated layers. (DOC-298)
- **Health is stated as outstanding work, not a letter grade** — the Overview now shows the actionable form (*"1015 columns with no test · 11 models with no downstream consumers →"*) linking through to the Health page, where the grade lives and the reader has opted into being scored. (DOC-298)
- **The Project Health card explains the grade it shows** — the card previously sat three model-level numbers next to the letter grade (models documented, models tested, high-complexity count), but the score is driven overwhelmingly by *column*-level coverage, so a project could read "100.0% Documented" directly beside a B with no way to reconcile the two. It now shows the per-dimension scores the grade is actually composed of, colour-coded on the same thresholds as the Health page, plus a line naming the weakest dimension and the shortfall behind it ("Testing is the biggest gap — 1015 of 1292 columns have no test."). (DOC-296, #138)
- **flowstate example backfilled to a B grade** — the demo project scored 58.8/100 (grade F) because it was genuinely under-documented and its committed artifacts were stale on top of that. Adds schema YAML for the 28 models that had none, documents 1024 of 1292 columns (up from 222), takes data tests from 117 to 349, and adds four exposures so orphans drop from 23 to 11. Generic test arguments move to the `arguments:` form, clearing 18 dbt deprecation warnings. Result: 83.3/100, grade B — with gaps left in deliberately (vendor-only sources, 11 orphaned staging models, 3 untested models, five warn/fail test results) so the Health page still has findings to show. (DOC-295, #138)
- **Docglow Cloud waitlist CTA on the demo site** — demo.docglow.com had no path from "this looks useful" to the waitlist. A dismissible CTA now captures email inline. It is injected through the existing `--head-script` hook rather than added to the frontend bundle, so it ships only to the generated demo site and self-hosted users never see a waitlist prompt in their own docs. (#137)

### Fixed
- **`docglow publish` now works for projects over 4.5 MB** — the artifact tarball was POSTed to the Cloud API, whose host rejects request bodies over 4.5 MB at the edge before any application code runs. Any dbt project whose compressed `manifest.json` + `catalog.json` exceeded that (most real projects) failed with an opaque `413 Request Entity Too Large` / `FUNCTION_PAYLOAD_TOO_LARGE` and no actionable message. The tarball now uploads **directly to storage** via a short-lived signed URL, so the API never carries it and the ceiling is the storage limit (50 MB) rather than the API host's. Requires a Cloud deployment with the direct-upload endpoints; against an older server the CLI falls back to the inline upload for tarballs under 4 MB and otherwise explains exactly why it cannot.
- **"Recent Models" removed from the Overview** — the table was `Object.values(data.models).slice(0, 10)` with no sort, so the heading claimed a recency ordering that never existed; on a real project it filled the landing page with ten near-identical staging models. The table still renders, correctly titled **Filtered Models**, when a tag filter is active — that path was always legitimate and is preserved, now with an empty state when no model carries the selected tags. (DOC-297)
- **"No monitored sources" is no longer reported as a freshness score of zero** — `HealthScore.freshness` was `0.0` both when every monitored source was stale and when nothing was monitored at all, the latter being excluded from the weighted score with its 0.15 weight redistributed. Consumers could not tell the two apart: the Health page rendered a zeroed-out Freshness bar beside five dimensions that did count, and `docglow health` printed `Source Freshness 0` while gating its explanatory note on `freshness == 100.0`, so the note fired only when freshness was perfect and never when it was inapplicable. Adds `HealthScore.freshness_included` (defaulting to `True`) threaded through `health_to_dict`, shared-types, the CLI table and markdown output, and the Health page, which now renders "No monitored sources — excluded from score". The shared-types field is optional and read as `undefined -> true`, so sites generated before it existed render unchanged. (DOC-296, #138)
- **The Naming score now discloses how much of the project it covers** — naming skips any model whose folder matches no configured layer without incrementing `total_checked`, and `compliance_rate` divides by `total_checked`, so a project the rules do not match scored a perfect 100 off a tiny sample. On flowstate that is 17 of 83 models. Adds `NamingReport.total_models`, and the Naming tab now says so outright: "17 of 83 models were checked. 66 sit in folders that match no configured layer and were skipped — the score reflects only the models checked." This is disclosure, not a fix to layer detection itself, which DOC-300 tracks. (DOC-299, #139)

## [0.8.5] - 2026-07-10

### Added
- **`docglow publish` ships `docglow.yml` in the tarball** — the publish bundle previously contained only dbt JSON artifacts, so Docglow Cloud rendered OSS default layer rules and forced the ERD on, ignoring the project author's config. `docglow.yml`/`docglow.yaml` from the project root is now bundled and read by the Cloud coordinator; projects without a config file still fall back to defaults. (#121)

### Fixed
- **Null-tolerant artifact parsing for exposure owners and catalog stats** — dbt marks exposure `owner.name`/`owner.email` as optional and serializes omitted fields as `null`, and adapters like Databricks emit `null` for catalog stat fields they don't populate (`bytes`/`rows` values, stat descriptions — which virtually no adapter fills for numeric stats). Docglow's artifact models rejected these explicit nulls, aborting the entire manifest or catalog load with a validation error. Null fields are now stripped before validation so defaults apply. (#132)

## [0.8.4] - 2026-06-29

### Added
- **Exposure detail page** — dbt exposures are now first-class pages. New `/exposure/:id` route showing type, owner, dashboard URL, description, tags, a maturity badge, and a focused upstream lineage subgraph (with its own full-screen toggle). An **"Upstream data health"** rollup aggregates test pass/warn/fail across the exposure's upstream models, computed client-side from each model's existing `test_results`. Exposures are listed in the sidebar tree and indexed in full-text search. The maturity badge is a passthrough of dbt's author-declared `maturity` (high/medium/low) — its tooltip says so, to avoid implying Docglow computes it. Thanks to [@321k](https://github.com/321k). (#120)
- **Full-screen view for the Column Trace drawer** — wide column traces can now expand from the ~50vw side drawer to a full-viewport panel via a header toggle; Esc exits full-screen first, then closes the drawer. (#115, #118)
- **flowstate example project** — a larger synthetic dbt project (83 models across staging → intermediate → master_data → mart, fed by 11 sources) so lineage, column-level lineage, and the layered view have a realistic multi-source warehouse to render. Sits alongside the existing jaffle-shop example. (#117)
- **Public per-model column-lineage API** — `analyze_one_model(...)` plus `serialize_shared_state(...)` / `deserialize_shared_state(...)` and `TableResolver.to_dict()` / `from_dict()`, so a single model can be analyzed against pre-built, JSON-serializable project shared state (enables distributed and cached column-lineage analysis). (#116)

### Fixed
- **`docglow publish` default API URL** — `DEFAULT_API_URL` now points at `https://app.docglow.com`; the previous `https://api.docglow.dev` default did not resolve and broke first-run publish for anyone without `DOCGLOW_API_URL` set. Adds a `--api-url` flag on `docglow publish` and `docglow status` (precedence: flag > `DOCGLOW_API_URL` env > `~/.docglow/config.json` > default). (#111)

### Documentation
- **Publishing to Docglow Cloud guide** — new `docs/publishing.md` narrative how-to for the `docglow publish` workflow, registered under the Guides nav section. (#119)

## [0.8.3] - 2026-05-20

### Added
- **Expand all / Collapse all controls for column lineage** — new toolbar buttons on both `/lineage` and the model page Lineage tab let users bulk-toggle column visibility across the whole graph in one click instead of clicking each node's chevron. Expand all is soft-capped at 50 nodes; over-cap views surface a dismissible bottom-center toast announcing how many were expanded and how to narrow further. State is ephemeral — resets on page navigation. (#102, #109)

## [0.8.2] - 2026-05-19

### Added
- **Column lineage extends into source columns declared in `sources.yml`** — projects that document source columns in `sources.yml` but skip `dbt docs generate` now get column-level lineage all the way to source columns. Catalog still wins on `data_type` and ordering when present; `sources.yml`-only columns are appended in declaration order. Column-level tests on sources (e.g. `not_null`, `unique`) also render on the source detail page. (#93, #107)

## [0.8.1] - 2026-05-08

### Added
- **`enable_erd` config field** — the ERD view can now be enabled persistently via `enable_erd: true` in `docglow.yml` (matches what the v0.8.0 changelog promised). The `--enable-erd` CLI flag still works and overrides the yml value.

## [0.8.0] - 2026-05-08

### Added
- **Interactive ERD view** — new `/erd` page renders an entity-relationship diagram with crow's-foot notation, derived automatically from `relationships` tests, `dbt_constraints.foreign_key` declarations, and `meta.docglow.relationships` overrides. Click an edge or node to inspect the underlying test/constraint, severity, and inferred cardinality. Drag positions persist to localStorage; orphan nodes can be hidden via toggle. Opt in with `--enable-erd` on `docglow generate` or `enable_erd: true` in `docglow.yml`. Thanks to [@321k](https://github.com/321k) for the original feature request and feedback on real projects. (#99, #101, #103)
- **`dbt_constraints` package support** — extracts edges from `dbt_constraints.foreign_key` tests and uses `dbt_constraints.primary_key` / `unique_key` as cardinality signals, so projects standardized on the constraints package surface their full FK graph automatically. Single-column FKs only; composite (model-level) FKs are skipped with a debug log. (#103)
- **ERD on the model page** — every model has an "ERD" tab showing a 1-hop subgraph of its direct neighbors, with a "Show in full ERD" link that opens `/erd` focused on that model. (#103)
- **Opt-in anonymous telemetry** — new `docglow telemetry` subcommand group (`status`, `enable`, `disable`) and a first-run consent prompt on interactive `docglow generate`. Off by default; honors `DOCGLOW_TELEMETRY=1` / `DOCGLOW_NO_TELEMETRY=1` and a `telemetry.enabled` flag in `docglow.yml`. Default endpoint is `https://api.docglow.com/v1/telemetry/events`; override with `DOCGLOW_TELEMETRY_ENDPOINT`. The full payload and privacy contract are documented in [docs/telemetry.md](docs/telemetry.md). (#24, #98, #100)

### Changed
- **ERD layout uses dagre** — automatic left-to-right graph layout (replaces the v1 fixed-cell grid) handles tall keys-mode tables without overlap on first paint. User-dragged positions still take precedence. (#103)
- **ERD relationship inspector** — restyled to a tighter information hierarchy (eyebrow row with kind / severity / status, headline `from.col → to.col`, two-column metadata grid). Three type styles total; no italics or display headings. (#103)

## [0.7.4] - 2026-04-26

### Fixed
- **Stale frontend bundle in published wheels** — v0.7.0, v0.7.1, and v0.7.2 shipped the v0.5.4-era frontend bundle on PyPI, so the multi-model lineage feature (merged for #72) was missing from the wheel even though the source code was in the repo. Users who upgraded to those versions could not see the feature regardless of cache-clearing. The PyPI publish workflow now rebuilds the frontend from source (`npm ci && npm run build`) and syncs `frontend/dist/` into `src/docglow/static/` before invoking `python -m build`, so `src/docglow/static/` is treated as a build artifact rather than a release input. (#72, #95)
- **Cloud client follows redirects and supports Vercel protection bypass** — the Cloud `httpx.Client` now sets `follow_redirects=True` and, when `DOCGLOW_VERCEL_BYPASS` is set, attaches `x-vercel-protection-bypass` and `x-vercel-set-bypass-cookie` headers so `docglow publish` works against Vercel-protected preview deployments.

### Added
- **CI guard against bundled-asset drift** — new `frontend-bundle-drift` CI job rebuilds the frontend on every PR and fails if `src/docglow/static/` differs from a fresh build of `frontend/src/`. Prevents the v0.7.0-v0.7.2 stale-bundle failure mode from silently recurring between releases. (#96)
- **Docglow Cloud hint after `docglow generate`** — prints a single non-intrusive line pointing to docglow.com/cloud after a successful generate. Suppress with `DOCGLOW_NO_CLOUD_HINT=1`; auto-suppressed when `CI=true`; rate-limited to once per 24h per machine. Permanently dismiss on this machine with `docglow cloud hide-hint` (and re-enable with `docglow cloud show-hint`). (#94)

## [0.7.3] - 2026-04-22

### Fixed
- **Lineage badge overflow on long model/column names** — the column-level lineage pill used a fixed `width: 320px` that overflowed its cell and overlapped the expand/trace button on dbt projects with long snake_case names. The badge is now bounded at `max-w-[260px]` and applies a smart abbreviation (collapsing leading snake_case segments to dotted initials) that preserves the distinguishing tail. Abbreviated badges expand to a two-line model/column stack with full names on row hover; names that already fit render as a static pill. (#86)
- **Missing database field in manifest** — dbt adapters that don't populate `database` (e.g. `dbt-glue`, `dbt-spark`, `dbt-athena`) caused the model and source headers to render with a leading period (`.my_schema`). Added a `formatFqn` helper that skips empty segments so the header now renders `my_schema` alone, or `database.schema` when both are present. (#87)

### Added
- **Configurable lineage badge abbreviation** — new `ui.lineage_badge` section in `docglow.yml` lets projects pick how long identifiers are shortened: `smart` (default, dotted initials), `truncate` (first N chars + `…`), `middle` (head…tail), or `none` (full name, rely on CSS max-width + tooltip). Thresholds are tunable via `max_model_chars` (default 30) and `max_column_chars` (default 22). `docglow init` template now includes a commented `ui.lineage_badge` block. (#86)

## [0.7.2] - 2026-04-19

### Fixed
- **Windows path normalization** — dbt on Windows writes backslash paths in the manifest (e.g. `models\billing\base\model.sql`). The folder extraction only split on forward slashes, so the folder was always empty and layer detection could never match by folder. Now normalizes `\` → `/` before parsing. (#80)

## [0.7.1] - 2026-04-19

### Fixed
- **Dynamic naming rules** — `naming_rules` in `docglow.yml` now accepts arbitrary layer names (e.g. `base: "^base_"`). Previously only `staging`, `intermediate`, `marts_fact`, and `marts_dimension` were recognized; all other keys were silently dropped. Layer detection now matches against folder path segments instead of hardcoded substring checks. `marts_fact`/`marts_dimension` keys are still supported for backwards compatibility. (#80)
- **Cloud publish API envelope** — `docglow publish` now correctly unwraps the `{data: {...}}` envelope from Cloud API responses when extracting `publish_id` and polling status.
- **Dev server cache headers** — `index.html` and `docglow-data.json` now use `Cache-Control: no-store` so the browser always fetches fresh content after regenerating a site. Hashed assets use `immutable` for optimal caching. (#72)
- **Docs emoji rendering** — enabled `pymdownx.emoji` extension so `:material-check:` icons render correctly on docs.docglow.com. (#79)

## [0.7.0] - 2026-04-16

### Added
- **Multi-model lineage selection ("Pin to view")** — pin multiple models to view their combined lineage in one graph. Replaces the single-focus highlightId model with a `pinnedIds` set. (#72)
- **Pin bar with autocomplete** — search and pin models as color-coded chips above the lineage graph. `×` on a chip unpins it.
- **dbt selection syntax mode** — `⚡ dbt` toggle accepts dbt-style expressions (`+fct_orders`, `tag:finance`, `stg_*`) and resolves them to pins.
- **Cmd/Ctrl+Click on graph nodes** — toggle a node's pinned state directly from the lineage graph.
- **URL-shareable lineage views** — `?pins=id1,id2&depth=3&dir=both` encodes the current selection so views can be shared via link.
- **Layers filter** — new `Layers` filter dropdown alongside Types/Tags/Folders, with include/exclude modes. Options show colored dots matching the layer bands on the graph. Perfect for isolating a specific dbt layer (e.g. show only "Transform", exclude "Prep"/"Staging").
- **Empty-state message** on the lineage graph when filters exclude all nodes, with a one-click "Clear all filters" shortcut.
- **Frontend build scripts** — `npm run sync-static` copies `frontend/dist/` to `src/docglow/static/`, and `npm run build:sync` runs both in one step.

### Changed
- **Center button** on the lineage graph now fits all pinned models in the viewport (bounding box) rather than a single node.
- **Union subgraph computation** — lineage is the union of each pinned model's upstream/downstream chain at the current depth.

## [0.6.1] - 2026-04-15

### Changed
- **Search engine replaced: Fuse.js → MiniSearch** — inverted index (O(log n)) replaces linear scan (O(n)). Search queries are 100-780x faster on large projects. (#65)
- **Two-tier search** — resource index (~3K entries) is searched immediately; column index (~225K entries) is searched only when resource results are sparse (<5 hits)
- **Search index trimmed** — removed `sql_snippet` and `columns` fields, ~30% smaller payload
- **200ms debounce** on search inputs prevents rapid-fire queries during typing
- **Smaller bundle** — MiniSearch is ~8KB gzipped vs Fuse.js ~13KB

## [0.6.0] - 2026-04-14

### Added
- **Parallel column lineage parsing** — models are now analyzed concurrently using `ProcessPoolExecutor`, bypassing the GIL for true CPU parallelism on SQLGlot parsing. ~3.4x speedup on a 1,870-model Snowflake project (96 min vs ~5.4 hours). (#71)
- **`--workers` CLI flag** — control the number of parallel workers for column lineage (default: auto-detected from CPU count, min threshold of 20 models to activate)
- **`--head-script` CLI flag** — inject custom HTML/JS into the `<head>` of generated sites (e.g., analytics snippets like PostHog, GA, Plausible)
- **Benchmark script** (`scripts/bench_column_lineage.py`) — standalone tool for measuring column lineage performance against real dbt projects
- **Docglow Cloud waitlist** — added Cloud section to README, docs homepage admonition, and dedicated `docs/cloud.md` page with pricing tiers and waitlist CTA
- **PostHog analytics on demo site** — demo.docglow.com now tracks page views, feature usage, and referral sources

### Changed
- Column lineage per-column timeout now reuses a single `ThreadPoolExecutor` per model instead of creating/destroying one per column, reducing overhead

## [0.5.5] - 2026-04-10

### Fixed
- **Subquery count now included in complexity threshold** — models with many subqueries are correctly flagged as high complexity. Previously, subquery count was tracked and displayed but not used in the `is_high_complexity` determination.

### Added
- **`high_subquery_count` config option** — configurable threshold (default: 5) in `docglow.yml` under `health.complexity`

## [0.5.4] - 2026-04-10

### Added
- **Auto-expand column lists** in lineage view when the graph has 12 or fewer models — columns are immediately visible without clicking the expand chevron
- **Scrollable column list** in expanded lineage nodes — all columns are rendered inside a scroll container capped at 20 rows, with a thin always-visible scrollbar
- **Layout accounts for expanded node height** — dagre now calculates proper spacing so expanded nodes don't overlap each other
- **Manual collapse override** — users can still collapse auto-expanded nodes; the choice persists for the session

### Changed
- Max visible columns in lineage node reduced from 30 to 20 rows (with full scrolling for all columns beyond that)
- Column list no longer shows "+N more columns" dead end — all columns are accessible via scrolling

## [0.5.3] - 2026-04-09

### Added
- **Verbose request logging** for `docglow serve` — use `--verbose` to see every HTTP request (e.g., `GET /docglow-data.json 200`), helpful for diagnosing blank screen issues (#61)
- **Data file size shown at startup** — `docglow serve` now prints the size of `docglow-data.json`
- **Large file warning** — warns when data file exceeds 15 MB with tips to use `--static` or `--slim`

### Fixed
- **Port-in-use error** now shows a clear message with suggestion to try a different port
- Added CORS and no-cache headers to dev server for reliable local development

## [0.5.2] - 2026-04-09

### Added
- **Per-model progress output** for column lineage analysis — shows `analyzing model_name (X/N)` so large projects no longer appear to hang
- **`--verbose` flag on `docglow serve`** for debug logging
- **Column lineage trace drawer** — click the trace button on any column to see a visual DAG of its upstream/downstream dependencies
- **Column lineage is now on by default** — sqlglot moved to core dependency, no extra install needed
- **MkDocs documentation site** at [docs.docglow.com](https://docs.docglow.com) with guides for column lineage, health scoring, AI chat, MCP server, CI/CD, and CLI reference
- **SECURITY.md** documenting the API key advisory for versions 0.1.0–0.4.1

### Fixed
- **`docglow serve` now prints output immediately** — was silently using `logger.info()` without configured logging, causing the command to appear hung (#59)
- **`webbrowser.open()` no longer hangs on WSL/headless** — wrapped in try/except
- **Lineage hover flicker eliminated** — removed hover highlighting that caused 14,000+ DOM mutations per interaction on large graphs (DOC-85)
- **API key never embedded in generated sites** — key is now entered in the chat panel UI and stored in sessionStorage (not localStorage)
- **Column trace button always visible** — no longer hidden behind hover-only opacity
- **SQL injection risk in profiler** — identifier quoting now escapes embedded quotes and rejects null bytes (DOC-132)

### Improved
- **AI chat hardened** — DOMPurify sanitization on markdown content, data disclosure notice about metadata sent to Anthropic
- **Security meta tags** injected in all generated HTML (X-Content-Type-Options, Referrer-Policy)
- **Config file permissions** — `~/.docglow/config.json` now created with 0600 permissions on Unix
- **Regex validation** in docglow.yml — invalid naming_rules patterns produce warnings instead of crashes
- **`uv.lock` committed** for reproducible builds
- Updated bundled frontend assets

## [0.5.1] - 2026-03-31

### Fixed
- README images now render on PyPI (switched from relative to absolute URLs)

## [0.5.0] - 2026-03-31

### Added
- **Tag-based model filtering** — filter sidebar and lineage by model tags (DOC-83)
- **Column-name search** — search for column names across all models in the project (DOC-84)
- **`--slim` flag** — strip raw and compiled SQL from output to reduce file size (DOC-75)
- **Expanded SQL dialect support** — Athena, SQL Server, Oracle, Fabric, Starburst (DOC-74)
- **"Switching from dbt docs serve" migration guide** — feature comparison, step-by-step migration, CI examples (DOC-69)
- **CI/CD deployment guide** — comprehensive workflow examples for GitHub Pages, S3, and health checks (DOC-82)
- **Health scoring documentation** — explains all six dimensions, default weights, grade thresholds, and `docglow.yml` customization (DOC-65)
- **GitHub issue templates** — bug report and feature request templates (DOC-80)
- **dbt version test fixtures** — per-version fixtures for dbt 1.8 and 1.9 (DOC-81)
- **PyPI, stars, CI, and license badges** in README (DOC-61)
- **Live demo link and docglow.com homepage** in README and repo metadata (DOC-58, DOC-59)

### Fixed
- **Freshness score inflation** — no longer gives 100% when no sources are monitored; weight is redistributed to other dimensions (DOC-64)
- **Column lineage transformation types** — reclassified as passthrough, rename, aggregated, derived, unknown (DOC-76)
- Mypy type errors in freshness score refactor

### Improved
- **CLI extraction** — `cli.py` reduced from 774 to 60 lines; commands split into `src/docglow/commands/` (DOC-66)
- **Data transform split** — `generator/data.py` reduced from 766 to 295 lines; transform logic in `generator/transforms/` (DOC-67)
- **Generation pipeline** — `build_docglow_data` now executes 11 discrete, named stages via `generator/pipeline.py` (DOC-68)
- **Stale version references** audited and fixed (DOC-70)
- CHANGELOG linked from README (DOC-62)

## [0.4.1] - 2026-03-26

### Fixed
- Resolved mypy errors in freshness score refactor
- Badge rendering and freshness scoring bug fixes
- MCP hardening, cache location, and macro expansion fixes
- Pre-commit hook rev and init guard fixes

### Added
- Demo link, homepage URL, and changelog link in README hero
- Health scoring documentation
- Column insights — infer roles, semantic types, and descriptions
- `@docglow/shared-types` shared TypeScript package for frontend

### Improved
- Split `data.py` into focused modules for maintainability
- Consumed shared types in frontend, removed private docs

## [0.4.0] - 2026-03-24

### Added
- **MCP server** — `docglow mcp-server` command exposes dbt project data to AI editors (Claude Code, Cursor, Copilot) via Model Context Protocol. 9 tools: `list_models`, `get_model`, `get_source`, `get_lineage`, `get_health`, `find_undocumented`, `find_untested`, `search`, `get_column_info`. Stdio JSON-RPC 2.0, no external dependencies.
- **Incremental column lineage** — `--column-lineage-select fct_orders` analyzes only a model and its upstream/downstream subgraph. Supports `+name`/`name+` direction syntax and `--column-lineage-depth` for hop limits.
- **Lineage caching** — `.docglow-column-lineage-cache.json` keyed by SQL hash. Results accumulate across incremental runs.
- **Macro expander** — 12 common dbt macros (`surrogate_key`, `star`, `date_trunc`, `safe_cast`, type helpers, etc.) produce SQL approximations instead of NULL placeholders.
- **CTE column resolution** — models with `SELECT * FROM <cte>` and no catalog data now resolve columns from CTE definitions (fixes Dynamic Tables and uncompiled models).
- **Column backfill** — models with lineage but no catalog/manifest columns get synthetic column entries so the frontend can display them.
- **Unified lineage column** — single "Lineage" column in the column table with `←` upstream / `→` downstream directional arrows, replacing separate columns.
- **Click-through column navigation** — click a lineage badge to jump directly to that column in the target model with smooth scroll and highlight flash.
- **Column search in lineage graph** — search input in toolbar with dropdown results that highlight the full upstream+downstream path.
- **Edge transformation labels** — color-coded `direct`/`derived`/`aggregated` labels on column-level lineage graph edges.
- **Failure report** — `.docglow-column-lineage-failures.log` with per-model error details and common cause hints.
- **CONTRIBUTING.md** — local dev setup, architecture overview, testing, code style, how to add CLI commands and MCP tools.
- **Downstream column indicators** — ColumnTable shows which models consume each column.
- **README screenshots** — lineage explorer, column lineage, and columns table views with descriptive captions.

### Fixed
- `generate --fail-under` no longer reloads artifacts twice (returns health score from `generate_site()`)
- Snowflake variant access syntax (`obj:key::type`) no longer causes `OptimizeError` in column lineage
- Case-insensitive column matching for Snowflake uppercase column references in downstream lineage
- Postgres/Snowflake profiler connection params — accept DSN string directly
- CTE counting heuristic — require WITH keyword, avoid false matches on `CAST(x AS type)`
- Pre-commit hook threshold aligned to 75 (matches README)

### Improved
- React Flow controls visibility in dark mode (background + icon fill)
- Minimap viewport contrast (increased mask opacity, added border)
- Layer band labels readable — separated background opacity from label opacity
- Center-on-model button aligned with zoom controls
- dbt™ trademark attribution in README
- Replaced hardcoded `claude-sonnet-4-20250514` with `claude-sonnet-4` alias
- Removed unused `jinja2` from core dependencies
- Removed dead `try/except` for pyyaml import
- Column lineage capabilities and limitations documented in `docs/compatibility.md`

## [0.3.0] - 2026-03-16

### Added
- **Column-level lineage** — parse compiled SQL via sqlglot to trace column dependencies. Expandable DagNodes in the lineage graph with per-column click tracing and dashed amber edges. (`--column-lineage` flag, `pip install docglow[column-lineage]`)
- **`docglow init`** — generate a starter `docglow.yml` with all options documented
- **`docglow health --fail-under`** — CI quality gate, exit code 1 if score below threshold
- **`docglow health --format markdown`** — GitHub-flavored markdown output for PR comments
- **Package filtering** — dbt package models excluded from lineage by default (`--include-packages` to override)
- **Live demo site** — GitHub Pages deployment from jaffle_shop example project
- **Pre-commit hook** — `.pre-commit-hooks.yaml` for zero-friction CI integration
- **CI workflow examples** — ready-to-copy GitHub Actions for Pages, S3, and health checks
- **Graceful degradation** — `catalog.json` is now optional (warns, continues without column types)
- **Ref/source resolver** — `scripts/resolve_refs.py` for column lineage without compiled SQL

### Improved
- Actionable error message when `manifest.json` is missing
- API key security warning when `--ai` embeds key in generated site
- Custom favicon (stacked diamond layers brand icon)
- README: "Why Docglow?", "Try It in 60 Seconds", single-file mode, themes, CI/CD section
- dbt version compatibility documentation
- `SELECT * EXCLUDE(...)` support in column lineage parser (Snowflake)
- Thread-safe column trace timeouts (ThreadPoolExecutor instead of SIGALRM)
- Optimized DagNode Zustand selectors to prevent O(N) re-renders

### Fixed
- Static site `<script>` injection order (data before app JS)
- `re.sub` corrupting JSON newline escapes in static mode
- Preserved `type="module"` on inlined scripts for deferred execution
- CI lint errors and Click 8.1 compatibility

### Performance
- Column lineage: schema-first-then-fallback for better `SELECT *` expansion
- Skip models with unresolvable Jinja in column lineage analysis
- Package node filtering reduces lineage graph size for real projects

## [0.2.0] - 2026-03-12

### Changed
- Version is now dynamically sourced from `src/docglow/__init__.py` (single source of truth)

### Added
- CI workflow: lint, type check, and test matrix (Python 3.10–3.13)
- Publish workflow: automatic PyPI release via Trusted Publishers on GitHub Release

## [0.1.0] - 2026-03-12

### Added
- Initial release on PyPI
- dbt documentation site generator with React frontend
- Interactive lineage explorer (React Flow) with drag, zoom, fullscreen, and direction toggle
- Model detail panel with column docs, tests, and profiling stats
- Histogram visualizations for profiled columns
- Resizable sidebar with search and layer filtering
- Collapsible dependency sections and node detail panel
- Layer bands and draggable nodes in lineage view
- Bring Your Own Key (BYOK) support for AI-powered descriptions
- `--watch` mode for live regeneration during development
- Profiling integration with DuckDB
- CLI entry point (`docglow`)

### Performance
- Debounced hover and capped highlight depth in lineage explorer
- Suppressed hover highlights during node drag to prevent flicker
- Shared SVG markers to reduce DOM overhead

[Unreleased]: https://github.com/docglow/docglow/compare/v0.10.1...HEAD
[0.10.1]: https://github.com/docglow/docglow/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/docglow/docglow/compare/v0.9.3...v0.10.0
[0.9.3]: https://github.com/docglow/docglow/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/docglow/docglow/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/docglow/docglow/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/docglow/docglow/compare/v0.8.5...v0.9.0
[0.5.5]: https://github.com/docglow/docglow/compare/v0.5.4...v0.5.5
[0.5.4]: https://github.com/docglow/docglow/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/docglow/docglow/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/docglow/docglow/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/docglow/docglow/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/docglow/docglow/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/docglow/docglow/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/docglow/docglow/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/docglow/docglow/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/docglow/docglow/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/docglow/docglow/releases/tag/v0.1.0
