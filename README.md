# agent-tooling

Agent skills packaged as [Docker Sandboxes](https://docs.docker.com/sandboxes/) kits.
Each skill is published as its own small, versioned image, so every environment can
pin exactly the skills it needs.

```
skills/<name>/SKILL.md   →   docker.io/cicauxd/skill-<name>:<version>
```

## Skills

The 27 skills listed on [aihero.dev/skills](https://www.aihero.dev/skills), copied
unchanged from [mattpocock/skills](https://github.com/mattpocock/skills) at commit
[`61703f8`](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills)
(2026-12-17). They are © Matt Pocock and MIT-licensed; see [`skills/LICENSE`](skills/LICENSE).

| Group | Skills |
|---|---|
| Getting started | `setup-matt-pocock-skills`, `ask-matt` |
| Main flow | `grill-with-docs`, `to-spec`, `to-tickets`, `implement`, `code-review`, `retro` |
| Shaping | `wayfinder`, `prototype`, `research` |
| Engineering | `improve-codebase-architecture`, `diagnosing-bugs`, `triage`, `wizard`, `implement-spec` |
| Productivity | `grill-me`, `handoff`, `to-questionnaire`, `teach`, `wait-what`, `writing-for-agents` |
| Reference | `pr`, `codebase-design`, `domain-modeling`, `grilling`, `tdd` |

Many of these skills call each other (for example `implement-spec` uses `tdd`,
`code-review` and `to-tickets`), so they work best installed together.

## How publishing works

A folder under `skills/` only needs a `SKILL.md` (plus any files it references).
Pushing a tag `<skill>/v<version>` runs `.github/workflows/publish-skill.yml`, which:

1. runs `scripts/generate-kit.sh` to wrap the skill in a kit descriptor
   (a `kind: mixin` with one `agent-skill@1` capability), and
2. builds it for `linux/amd64` and `linux/arm64` and pushes
   `docker.io/cicauxd/skill-<skill>:<version>`.

If a skill needs more than that (network access, other capabilities), add a
`skills/<name>/kit.yaml`; the generator uses it instead of the template.

### One-time setup

In **Settings → Secrets and variables → Actions**, add:

- variable `DOCKERHUB_USERNAME`
- secret `DOCKERHUB_TOKEN` (Docker Hub access token with write access)

### Release a skill

```console
git tag tdd/v1.0.0
git push origin tdd/v1.0.0
```

### Release every skill at the same version

```console
for s in $(ls -d skills/*/ | xargs -n1 basename); do git tag "$s/v1.0.0"; done
git push origin --tags
```

### Try a skill locally before tagging

```console
scripts/generate-kit.sh tdd 1.0.0
sbx run --name skill-test --skills=off --kit ./build/tdd claude
# inside the sandbox: ls /home/agent/.claude/skills  → should list tdd
```

`sbx` builds a local kit directory when it creates the sandbox. If it refuses
local kits, check the `kit.allowLocalKits` setting.

## Updating from upstream

Copy the changed skill folders from `mattpocock/skills`, update the commit above,
and tag new versions of the skills that changed.
