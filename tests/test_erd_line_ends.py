"""``ui.erd.line_ends`` in docglow.yml must reach the ERD page.

Intent, from the maintainer's request on #194: people who do not want separate
line ends in the ERD can turn them off with a configuration option.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pytest
from click.testing import CliRunner

from docglow.cli import cli

FIXTURES_DIR = Path(__file__).parent / "fixtures"


@pytest.fixture(autouse=True)
def _quiet_cli(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DOCGLOW_NO_TELEMETRY", "1")
    monkeypatch.setenv("DOCGLOW_NO_CLOUD_HINT", "1")


def _generated_ui(tmp_path: Path, docglow_yml: str, *flags: str) -> dict[str, Any]:
    """The ``ui`` section of the site `docglow generate` writes."""
    target = tmp_path / "target"
    target.mkdir()
    for name in ("manifest.json", "catalog.json", "run_results.json"):
        (target / name).write_text((FIXTURES_DIR / name).read_text())
    (tmp_path / "docglow.yml").write_text(docglow_yml)
    result = CliRunner().invoke(
        cli, ["generate", "--project-dir", str(tmp_path), *flags], catch_exceptions=False
    )
    assert result.exit_code == 0, result.output
    data = json.loads((target / "docglow" / "docglow-data.json").read_text())
    ui: dict[str, Any] = data["ui"]
    return ui


def test_line_ends_are_separate_unless_configured(tmp_path: Path) -> None:
    ui = _generated_ui(tmp_path, "enable_erd: true\n")
    assert ui["erd"] == {"line_ends": "separate"}


def test_shared_line_ends_need_no_other_ui_setting(tmp_path: Path) -> None:
    ui = _generated_ui(tmp_path, "enable_erd: true\nui:\n  erd:\n    line_ends: shared\n")
    assert ui["erd"] == {"line_ends": "shared"}


def test_misspelled_line_ends_warn_and_use_the_default(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.WARNING, logger="docglow.config"):
        ui = _generated_ui(tmp_path, "enable_erd: true\nui:\n  erd:\n    line_ends: share\n")
    assert ui["erd"] == {"line_ends": "separate"}
    assert "ui.erd.line_ends 'share'" in caplog.text


def test_payload_is_unchanged_without_the_erd(tmp_path: Path) -> None:
    ui = _generated_ui(tmp_path, "ui:\n  erd:\n    line_ends: shared\n")
    assert "erd" not in ui
