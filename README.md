# agent-tooling

## What this is

The source of the agent skills used in our [Docker Sandboxes](https://docs.docker.com/sandboxes/).
Each skill lives in its own folder and is published as its own small, versioned kit
image:

```
skills/<name>/SKILL.md          →   docker.io/cicauxd/skill-<name>:<version>
sets/<set>/<set>.yaml           →   docker.io/cicauxd/skillset-<set>:<version>
```

A **set** bundles skill kits into one image, so an environment adds one reference
instead of listing every skill. Every published kit and set is signed.

## What it's for

Environments in [agent-environments](https://github.com/gpatrikdev/agent-environments)
list the skill kits they want, at exact versions. When a sandbox starts, Docker adds
those skills to the agent. This repo is where the skills are kept, reviewed, versioned
and published.

## Why we need it

Docker Sandboxes can also add skills with `sbx skills add`, but that puts them in one
shared store on each computer:

- **Global:** every sandbox on the machine sees every skill. We want each environment
  to get only its own set.
- **Not pinned:** `sbx skills update` changes all sandboxes at once. We want an
  environment to change only when its file changes.
- **Per machine:** each teammate would have to repeat the same commands. A published
  kit gives everyone the same skills.
- **Writable:** a sandbox in read-write mode can change skills for all the others.
  Skills baked into an image can't be changed by the agent.

Packaging every skill as its own kit fixes all four, and keeping the pieces as small
as possible lets each environment mix exactly the skills it needs.

## Skills

The 27 skills listed on [aihero.dev/skills](https://www.aihero.dev/skills), copied
from [mattpocock/skills](https://github.com/mattpocock/skills) at commit
[`61703f8`](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills)
(2026-12-17). They are © Matt Pocock and MIT-licensed; see [`skills/LICENSE`](skills/LICENSE).

**Local changes from upstream** (re-apply them when updating):

- `skills/pr/SKILL.md`: the nested `metadata.credits` map is flattened into
  `credits-skill`, `credits-author`, `credits-organisation` and `credits-url`, because
  the Agent Skills spec only allows string values in `metadata`. Wording and behavior
  are unchanged.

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

## Validation

`scripts/validate-skills.py` checks every skill against the
[Agent Skills specification](https://agentskills.io/specification): required `name`
and `description`, name rules (lowercase, hyphens, matches the folder), field
lengths, and string-only `metadata`. It runs on every push and pull request that
touches `skills/` (`.github/workflows/validate-skills.yml`), and again before a skill
is published.

Two fields outside the spec are accepted because several agents understand them and
the rest ignore them:

| Field | Meaning | Understood by |
|---|---|---|
| `disable-model-invocation: true` | Run only when the user invokes the skill | Claude Code, Pi (Codex reads the same setting from `agents/openai.yaml`) |
| `argument-hint` | Hint text for the slash command | Claude Code |

Run it locally with `pip install pyyaml && python3 scripts/validate-skills.py`.

## How publishing works

A folder under `skills/` only needs a `SKILL.md` (plus any files it references).
Pushing a tag `<skill>/v<version>` runs `.github/workflows/publish-skill.yml`, which:

1. runs `scripts/generate-kit.sh` to wrap the skill in a kit descriptor
   (a `kind: mixin` with one `agent-skill@1` capability),
2. builds it for `linux/amd64` and `linux/arm64` and pushes
   `docker.io/cicauxd/skill-<skill>:<version>`, then
3. signs the pushed digest (see [Signing](#signing)).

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

## Kit sets

A set is a `kind: set` descriptor in `sets/<set>/<set>.yaml` that lists published
skill kits. Building it pulls those kits, checks that they fit together and merges
them into one mixin image. The published set records the exact digest of every skill
kit, so it doesn't change even if a skill tag is pushed again.

| Set | Contents | Image |
|---|---|---|
| [`matt-pocock`](sets/matt-pocock/matt-pocock.yaml) | all 27 skills | `docker.io/cicauxd/skillset-matt-pocock` |

### Release a set

Publish the skill versions it lists first, then:

1. edit `sets/<set>/<set>.yaml`: change the skill versions you want and bump
   `version`;
2. tag and push; the tag must match `version`:

```console
git tag set/matt-pocock/v1.0.0
git push origin set/matt-pocock/v1.0.0
```

`.github/workflows/publish-set.yml` builds the set for `linux/amd64` and
`linux/arm64`, pushes `docker.io/cicauxd/skillset-<set>:<version>` and prints the
digest in the run summary. Environments pin that digest.

## Signing

Every kit and set is signed after it is published, by
`.github/workflows/sign-kit.yml` running `sbx kit sign` with a keyless Sigstore
signature. The publish workflows always call it from `main`, so every image has the
same signer:

| | |
|---|---|
| Identity | `https://github.com/gpatrikdev/agent-tooling/.github/workflows/sign-kit.yml@refs/heads/main` |
| Issuer | `https://token.actions.githubusercontent.com` |

Check an image before using it:

```console
sbx kit verify docker.io/cicauxd/skillset-matt-pocock:1.0.0 \
  --certificate-identity https://github.com/gpatrikdev/agent-tooling/.github/workflows/sign-kit.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Changes to `sign-kit.yml` take effect only once they are on `main`.

## Updating from upstream

Copy the changed skill folders from `mattpocock/skills`, update the commit above,
and tag new versions of the skills that changed.
