#!/usr/bin/env python3
"""Validate skill folders against the Agent Skills specification.

Usage:
    python3 scripts/validate-skills.py              # every folder under skills/
    python3 scripts/validate-skills.py skills/tdd   # specific skill folders

Errors fail the run (exit code 1). Warnings are printed but don't fail it.

Rules follow https://agentskills.io/specification and its reference validator
(agentskills/agentskills, skills-ref), plus checks this repo needs:

Errors
  - SKILL.md exists and starts with YAML frontmatter between '---' lines
  - only the spec's fields: name, description, license, compatibility,
    metadata, allowed-tools, plus these known cross-agent extensions:
      disable-model-invocation (boolean) - run only when the user invokes the
        skill; honored by Claude Code and Pi (Codex: agents/openai.yaml
        policy.allow_implicit_invocation: false)
      argument-hint (string) - prompt hint for the slash command (Claude Code);
        other agents ignore it
  - name: 1-64 chars, lowercase letters/digits/hyphens, no leading, trailing
    or double hyphen, matches the folder name
  - name is ASCII (it becomes a Docker image name: skill-<name>)
  - description: non-empty string, at most 1024 chars
  - compatibility (if set): string, 1-500 chars
  - license, allowed-tools (if set): strings
  - metadata (if set): mapping of string keys to string values

Warnings
  - SKILL.md longer than 500 lines (spec recommendation)
  - relative Markdown links that point to missing files

Requires PyYAML (pip install pyyaml).
"""

from __future__ import annotations

import re
import sys
import unicodedata
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
SKILLS_DIR = REPO_ROOT / "skills"

SPEC_FIELDS = {"name", "description", "license", "compatibility", "metadata", "allowed-tools"}
# Not in the Agent Skills spec, but understood by several agents and harmless to
# the rest. Each maps to the type it must have.
KNOWN_EXTENSIONS = {"disable-model-invocation": bool, "argument-hint": str}
ALLOWED_FIELDS = SPEC_FIELDS | set(KNOWN_EXTENSIONS)
MAX_NAME = 64
MAX_DESCRIPTION = 1024
MAX_COMPATIBILITY = 500
MAX_LINES = 500
ASCII_NAME = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")


def parse_frontmatter(text: str) -> tuple[dict | None, str | None]:
    """Return (frontmatter, error)."""
    if not text.startswith("---"):
        return None, "SKILL.md must start with YAML frontmatter ('---')"
    lines = text.splitlines()
    if lines[0].strip() != "---":
        return None, "SKILL.md must start with a line containing only '---'"
    for i, line in enumerate(lines[1:], start=1):
        if line.strip() == "---":
            block = "\n".join(lines[1:i])
            break
    else:
        return None, "frontmatter has no closing '---' line"
    try:
        data = yaml.safe_load(block)
    except yaml.YAMLError as e:
        return None, f"frontmatter is not valid YAML: {e}"
    if not isinstance(data, dict):
        return None, "frontmatter must be a YAML mapping"
    return data, None


def check_name(name, folder: str) -> list[str]:
    if not isinstance(name, str) or not name.strip():
        return ["'name' must be a non-empty string"]
    name = unicodedata.normalize("NFKC", name.strip())
    errors = []
    if len(name) > MAX_NAME:
        errors.append(f"'name' is {len(name)} chars; the limit is {MAX_NAME}")
    if name != name.lower():
        errors.append(f"'name' must be lowercase: {name!r}")
    if name.startswith("-") or name.endswith("-"):
        errors.append("'name' must not start or end with a hyphen")
    if "--" in name:
        errors.append("'name' must not contain consecutive hyphens")
    if not all(c.isalnum() or c == "-" for c in name):
        errors.append(f"'name' may only contain letters, digits and hyphens: {name!r}")
    elif not errors and not ASCII_NAME.match(name):
        errors.append(f"'name' must be ASCII (a-z, 0-9, -) to become a Docker image name: {name!r}")
    if unicodedata.normalize("NFKC", folder) != name:
        errors.append(f"folder name {folder!r} must match 'name' {name!r}")
    return errors


def check_skill(skill_dir: Path) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    skill_md = skill_dir / "SKILL.md"
    if not skill_md.is_file():
        return ["missing SKILL.md"], warnings

    text = skill_md.read_text(encoding="utf-8")
    meta, err = parse_frontmatter(text)
    if err:
        return [err], warnings

    extra = sorted(set(meta) - ALLOWED_FIELDS)
    if extra:
        errors.append(f"unexpected frontmatter fields: {', '.join(extra)} "
                      f"(allowed: {', '.join(sorted(ALLOWED_FIELDS))})")

    if "name" not in meta:
        errors.append("missing required field 'name'")
    else:
        errors += check_name(meta["name"], skill_dir.name)

    desc = meta.get("description")
    if "description" not in meta:
        errors.append("missing required field 'description'")
    elif not isinstance(desc, str) or not desc.strip():
        errors.append("'description' must be a non-empty string")
    elif len(desc) > MAX_DESCRIPTION:
        errors.append(f"'description' is {len(desc)} chars; the limit is {MAX_DESCRIPTION}")

    if "compatibility" in meta:
        comp = meta["compatibility"]
        if not isinstance(comp, str) or not comp.strip():
            errors.append("'compatibility' must be a non-empty string")
        elif len(comp) > MAX_COMPATIBILITY:
            errors.append(f"'compatibility' is {len(comp)} chars; the limit is {MAX_COMPATIBILITY}")

    for field in ("license", "allowed-tools"):
        if field in meta and not isinstance(meta[field], str):
            errors.append(f"'{field}' must be a string")

    for field, kind in KNOWN_EXTENSIONS.items():
        if field in meta and not isinstance(meta[field], kind):
            errors.append(f"'{field}' must be a {'boolean (true/false)' if kind is bool else 'string'}")

    if "metadata" in meta:
        md = meta["metadata"]
        if not isinstance(md, dict):
            errors.append("'metadata' must be a mapping")
        else:
            bad = [str(k) for k, v in md.items() if not isinstance(k, str) or not isinstance(v, str)]
            if bad:
                errors.append(f"'metadata' keys and values must be strings (quote them): {', '.join(bad)}")

    n_lines = text.count("\n") + 1
    if n_lines > MAX_LINES:
        warnings.append(f"SKILL.md has {n_lines} lines; the spec recommends under {MAX_LINES}")

    for md_file in skill_dir.rglob("*.md"):
        for link in LINK.findall(md_file.read_text(encoding="utf-8", errors="replace")):
            if re.match(r"^[a-z][a-z0-9+.-]*:", link) or link.startswith("#"):
                continue
            target = (md_file.parent / link.split("#")[0]).resolve()
            if not target.exists():
                warnings.append(f"{md_file.relative_to(skill_dir)}: link to missing file {link!r}")

    return errors, warnings


def main(argv: list[str]) -> int:
    if argv:
        dirs = [Path(a).resolve() for a in argv]
    else:
        dirs = sorted(p for p in SKILLS_DIR.iterdir() if p.is_dir())
    if not dirs:
        print("no skill folders found", file=sys.stderr)
        return 1

    failed = 0
    warned = 0
    for d in dirs:
        if not d.is_dir():
            print(f"✗ {d}: not a folder")
            failed += 1
            continue
        errors, warnings = check_skill(d)
        if errors:
            failed += 1
            print(f"✗ {d.name}")
            for e in errors:
                print(f"    error: {e}")
        else:
            print(f"✓ {d.name}")
        for w in warnings:
            warned += 1
            print(f"    warning: {w}")

    print(f"\n{len(dirs)} skill(s) checked: {failed} failed, {warned} warning(s)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
