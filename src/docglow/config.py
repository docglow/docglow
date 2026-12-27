"""Configuration management for docglow."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from docglow.generator.layers import LineageLayerConfig, parse_layer_config
from docglow.telemetry.config import TelemetryConfig, resolve_telemetry_config

logger = logging.getLogger(__name__)

# Config filenames, in precedence order (first match wins). Single source of
# truth for discovery — used by load_config, `docglow init`, and the Cloud
# publish bundler.
CONFIG_FILENAMES = ("docglow.yml", "docglow.yaml")


@dataclass(frozen=True)
class ProfilingConfig:
    enabled: bool = False
    sample_size: int = 10000
    cache: bool = True
    exclude_schemas: tuple[str, ...] = ()
    top_values_threshold: int = 50


@dataclass(frozen=True)
class HealthWeights:
    documentation: float = 0.25
    testing: float = 0.25
    freshness: float = 0.15
    complexity: float = 0.15
    naming: float = 0.10
    orphans: float = 0.10


@dataclass(frozen=True)
class NamingRules:
    """Layer-name → regex-pattern mapping for naming compliance.

    Each entry is (layer_name, (pattern1, pattern2, ...)).
    A model in a folder matching the layer name must match at least one pattern.
    """

    rules: tuple[tuple[str, tuple[str, ...]], ...] = (
        ("staging", (r"^stg_",)),
        ("intermediate", (r"^int_",)),
        ("marts", (r"^fct_", r"^dim_")),
    )

    def layers(self) -> tuple[str, ...]:
        """Return all layer names in rule order."""
        return tuple(name for name, _ in self.rules)

    def patterns_for(self, layer: str) -> tuple[str, ...] | None:
        """Return the patterns for a layer, or None if not defined."""
        for name, patterns in self.rules:
            if name == layer:
                return patterns
        return None


@dataclass(frozen=True)
class ComplexityThresholds:
    high_sql_lines: int = 200
    high_join_count: int = 8
    high_cte_count: int = 10
    high_subquery_count: int = 5


@dataclass(frozen=True)
class HealthConfig:
    weights: HealthWeights = field(default_factory=HealthWeights)
    naming_rules: NamingRules = field(default_factory=NamingRules)
    complexity: ComplexityThresholds = field(default_factory=ComplexityThresholds)


@dataclass(frozen=True)
class AiConfig:
    enabled: bool = False
    model: str = "claude-sonnet-4"
    max_requests_per_session: int = 20


@dataclass(frozen=True)
class InsightsConfig:
    enabled: bool = True
    descriptions: str = "append"  # append | replace | skip


LINEAGE_BADGE_ABBREVIATIONS = ("smart", "truncate", "middle", "none")
LINEAGE_BADGE_HOVER_DETAILS = ("inline", "panel")


@dataclass(frozen=True)
class LineageBadgeConfig:
    abbreviation: str = "smart"  # smart | truncate | middle | none
    max_model_chars: int = 30
    max_column_chars: int = 22
    hover_detail: str = "inline"  # inline | panel


ERD_LINE_ENDS = ("separate", "shared")


@dataclass(frozen=True)
class ErdUiConfig:
    line_ends: str = "separate"  # separate | shared


@dataclass(frozen=True)
class UiConfig:
    lineage_badge: LineageBadgeConfig = field(default_factory=LineageBadgeConfig)
    erd: ErdUiConfig = field(default_factory=ErdUiConfig)


@dataclass(frozen=True)
class DocglowConfig:
    version: int = 1
    title: str = "docglow"
    theme: str = "auto"
    profiling: ProfilingConfig = field(default_factory=ProfilingConfig)
    health: HealthConfig = field(default_factory=HealthConfig)
    ai: AiConfig = field(default_factory=AiConfig)
    insights: InsightsConfig = field(default_factory=InsightsConfig)
    ui: UiConfig = field(default_factory=UiConfig)
    slim: bool = False
    column_lineage: bool = True
    enable_erd: bool = False
    lineage_layers: LineageLayerConfig = field(default_factory=LineageLayerConfig)
    telemetry: TelemetryConfig = field(default_factory=TelemetryConfig)

    # Runtime paths (not from config file)
    project_dir: Path = field(default_factory=lambda: Path("."))
    target_dir: Path | None = None
    output_dir: Path | None = None


def load_config(project_dir: Path) -> DocglowConfig:
    """Load configuration from docglow.yml in the project directory.

    Falls back to default config if no file is found.
    """
    for name in CONFIG_FILENAMES:
        config_path = project_dir / name
        if config_path.exists():
            logger.info("Loading config from %s", config_path)
            return _parse_config_file(config_path)

    # No yml file: env vars can still toggle telemetry, so resolve from env.
    return DocglowConfig(telemetry=resolve_telemetry_config(None))


def _parse_config_file(path: Path) -> DocglowConfig:
    """Parse a docglow.yml config file into a DocglowConfig."""
    import yaml

    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        logger.warning("Invalid config file %s — using defaults", path)
        return DocglowConfig()

    return _build_config_from_dict(raw)


def _build_naming_rules(raw: dict[str, str]) -> NamingRules:
    """Build NamingRules from a YAML dict, accepting arbitrary layer names.

    Backwards compatibility: ``marts_fact`` and ``marts_dimension`` keys are
    merged into a single ``marts`` layer with multiple patterns.
    """
    # Collect per-layer patterns, preserving insertion order
    layers: dict[str, list[str]] = {}

    # Handle backwards-compat: marts_fact / marts_dimension → marts
    marts_patterns: list[str] = []
    for compat_key in ("marts_fact", "marts_dimension"):
        if compat_key in raw:
            pattern = raw[compat_key]
            try:
                re.compile(pattern)
                marts_patterns.append(pattern)
            except re.error:
                logger.warning(
                    "Invalid regex %r for naming_rules.%s — skipping",
                    pattern,
                    compat_key,
                )
    if marts_patterns:
        layers["marts"] = marts_patterns

    # Process all other keys (skip the compat keys already handled)
    compat_keys = {"marts_fact", "marts_dimension"}
    for k, v in raw.items():
        if k in compat_keys:
            continue
        try:
            re.compile(v)
        except re.error:
            logger.warning(
                "Invalid regex %r for naming_rules.%s — skipping",
                v,
                k,
            )
            continue
        if k in layers:
            layers[k].append(v)
        else:
            layers[k] = [v]

    if not layers:
        return NamingRules()

    return NamingRules(rules=tuple((name, tuple(patterns)) for name, patterns in layers.items()))


def _build_config_from_dict(raw: dict[str, Any]) -> DocglowConfig:
    """Build a DocglowConfig from a parsed YAML dict."""
    health_raw = raw.get("health", {})
    profiling_raw = raw.get("profiling", {})
    ai_raw = raw.get("ai", {})
    lineage_raw = raw.get("lineage_layers", {})

    weights = (
        HealthWeights(
            **{
                k: v
                for k, v in health_raw.get("weights", {}).items()
                if k in HealthWeights.__dataclass_fields__
            }
        )
        if health_raw.get("weights")
        else HealthWeights()
    )

    naming_rules = (
        _build_naming_rules(health_raw.get("naming_rules", {}))
        if health_raw.get("naming_rules")
        else NamingRules()
    )

    complexity = (
        ComplexityThresholds(
            **{
                k: v
                for k, v in health_raw.get("complexity", {}).items()
                if k in ComplexityThresholds.__dataclass_fields__
            }
        )
        if health_raw.get("complexity")
        else ComplexityThresholds()
    )

    profiling = (
        ProfilingConfig(
            enabled=profiling_raw.get("enabled", False),
            sample_size=profiling_raw.get("sample_size", 10000),
            cache=profiling_raw.get("cache", True),
            exclude_schemas=tuple(profiling_raw.get("exclude_schemas", ())),
            top_values_threshold=profiling_raw.get("top_values_threshold", 50),
        )
        if profiling_raw
        else ProfilingConfig()
    )

    ai = (
        AiConfig(
            enabled=ai_raw.get("enabled", False),
            model=ai_raw.get("model", "claude-sonnet-4"),
            max_requests_per_session=ai_raw.get("max_requests_per_session", 20),
        )
        if ai_raw
        else AiConfig()
    )

    lineage_layers = parse_layer_config(lineage_raw) if lineage_raw else LineageLayerConfig()

    insights_raw = raw.get("insights", {})
    insights = (
        InsightsConfig(
            enabled=insights_raw.get("enabled", True),
            descriptions=insights_raw.get("descriptions", "append"),
        )
        if insights_raw
        else InsightsConfig()
    )

    ui = _build_ui_config(raw.get("ui", {}))

    telemetry = resolve_telemetry_config(raw.get("telemetry"))

    return DocglowConfig(
        version=raw.get("version", 1),
        title=raw.get("title", "docglow"),
        theme=raw.get("theme", "auto"),
        slim=raw.get("slim", False),
        column_lineage=raw.get("column_lineage", True),
        enable_erd=bool(raw.get("enable_erd", False)),
        profiling=profiling,
        health=HealthConfig(weights=weights, naming_rules=naming_rules, complexity=complexity),
        ai=ai,
        insights=insights,
        ui=ui,
        lineage_layers=lineage_layers,
        telemetry=telemetry,
    )


def _build_ui_config(raw: dict[str, Any]) -> UiConfig:
    """Parse the ``ui`` section of docglow.yml into a UiConfig."""
    if not isinstance(raw, dict):
        return UiConfig()

    return UiConfig(
        lineage_badge=_build_lineage_badge_config(raw.get("lineage_badge")),
        erd=_build_erd_ui_config(raw.get("erd")),
    )


def _build_erd_ui_config(raw: Any) -> ErdUiConfig:
    """Parse the ``ui.erd`` section of docglow.yml."""
    default = ErdUiConfig()
    if not isinstance(raw, dict):
        return default

    line_ends = raw.get("line_ends", default.line_ends)
    if line_ends not in ERD_LINE_ENDS:
        logger.warning(
            "Invalid ui.erd.line_ends %r — expected one of %s; using %r",
            line_ends,
            ERD_LINE_ENDS,
            default.line_ends,
        )
        return default

    return ErdUiConfig(line_ends=line_ends)


def _build_lineage_badge_config(badge_raw: Any) -> LineageBadgeConfig:
    """Parse the ``ui.lineage_badge`` section of docglow.yml."""
    if not isinstance(badge_raw, dict):
        return LineageBadgeConfig()

    abbreviation = badge_raw.get("abbreviation", "smart")
    if abbreviation not in LINEAGE_BADGE_ABBREVIATIONS:
        logger.warning(
            "Invalid ui.lineage_badge.abbreviation %r — expected one of %s; using 'smart'",
            abbreviation,
            LINEAGE_BADGE_ABBREVIATIONS,
        )
        abbreviation = "smart"

    hover_detail = badge_raw.get("hover_detail", "inline")
    if hover_detail not in LINEAGE_BADGE_HOVER_DETAILS:
        logger.warning(
            "Invalid ui.lineage_badge.hover_detail %r — expected one of %s; using 'inline'",
            hover_detail,
            LINEAGE_BADGE_HOVER_DETAILS,
        )
        hover_detail = "inline"

    max_model_chars = _coerce_positive_int(
        badge_raw.get("max_model_chars"), default=30, name="ui.lineage_badge.max_model_chars"
    )
    max_column_chars = _coerce_positive_int(
        badge_raw.get("max_column_chars"), default=22, name="ui.lineage_badge.max_column_chars"
    )

    return LineageBadgeConfig(
        abbreviation=abbreviation,
        max_model_chars=max_model_chars,
        max_column_chars=max_column_chars,
        hover_detail=hover_detail,
    )


def _coerce_positive_int(value: Any, *, default: int, name: str) -> int:
    """Return a positive int from raw yaml value, warning and defaulting otherwise."""
    if value is None:
        return default
    try:
        coerced = int(value)
    except (TypeError, ValueError):
        logger.warning(
            "Invalid %s %r — expected a positive integer; using %d", name, value, default
        )
        return default
    if coerced <= 0:
        logger.warning("Invalid %s %r — must be positive; using %d", name, value, default)
        return default
    return coerced
