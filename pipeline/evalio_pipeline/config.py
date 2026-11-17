"""Config loading: config.yaml + optional profile overrides + values read from site.config.ts."""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Any

import yaml

PIPELINE_DIR = Path(__file__).resolve().parent.parent


def deep_merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def load_config(path: Path | None = None, profile: str | None = None) -> dict[str, Any]:
    path = path or PIPELINE_DIR / "config.yaml"
    cfg = yaml.safe_load(path.read_text(encoding="utf-8"))
    profiles = cfg.pop("profiles", {}) or {}
    if profile:
        if profile not in profiles:
            raise SystemExit(f"Unknown profile {profile!r}. Known: {', '.join(profiles) or 'none'}")
        cfg = deep_merge(cfg, profiles[profile])
    return cfg


def find_site_config() -> Path:
    """site.config.ts lives at the repo root; in Docker it is mounted at /site.config.ts."""
    for p in (PIPELINE_DIR.parent / "site.config.ts", Path("/site.config.ts")):
        if p.exists():
            return p
    raise SystemExit("site.config.ts not found (expected at the repo root or /site.config.ts)")


def read_launch_date(path: Path | None = None) -> str:
    text = (path or find_site_config()).read_text(encoding="utf-8")
    m = re.search(r"launchDate:\s*[\"'](\d{4}-\d{2}-\d{2})[\"']", text)
    if not m:
        raise SystemExit("launchDate not found in site.config.ts")
    return m.group(1)
