# agent-tooling

Agent skills, published as signed images for
[agent-environments](https://github.com/gpatrikdev/agent-environments).

```mermaid
flowchart LR
    subgraph repo["This repo"]
        S1["skills/tdd"]
        S2["skills/pr"]
        SD["sets/matt-pocock"]
        S4["skills/map-web-app"]
        KB["kits/agent-browser"]
        WD["sets/web"]
        S3["skills/react"]
    end

    subgraph SET["skillset-matt-pocock:1.0.0"]
        K1["skill-tdd:1.0.0"]
        K2["skill-pr:1.0.0"]
    end

    subgraph WEB["skillset-web:1.0.0"]
        K4["skill-map-web-app:1.0.0"]
        K5["kit-agent-browser:0.45.1-1"]
        K3["skill-react:1.0.0"]
    end

    S1 -- "tag tdd/v1.0.0" --> K1
    S2 -- "tag pr/v1.0.0" --> K2
    SD -- "tag set/matt-pocock/v1.0.0" --> SET
    S4 -- "tag map-web-app/v1.0.0" --> K4
    KB -- "tag kit/agent-browser/v0.45.1-1" --> K5
    WD -- "tag set/web/v1.0.0" --> WEB
    S3 -. "tag react/v1.0.0" .-> K3
    SET -- "pinned in base/sbxenv.yaml" --> E["agent-environments"]
    WEB -- "pinned in web/sbxenv.yaml" --> E
    PW["sbx/playwright (from Docker)"] -- "pinned next to the web set" --> E

    classDef example fill:none,stroke:#999,stroke-dasharray:4 4,color:#999
    class S3,K3 example
```

Release skills and kits first: each tag publishes one image. A set tag then bundles
those images into one set image, which agent-environments pins.

Dashed: an example of what can be added.

## Skills

The 27 skills from [mattpocock/skills](https://github.com/mattpocock/skills) at
[`61703f8`](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills),
MIT-licensed.

One local change to keep when updating: `skills/pr/SKILL.md` flattens `metadata.credits`
into `credits-*` fields.

Plus one of ours, `map-web-app`: maps a web app's pages, features and API into docs and
Mermaid diagrams. It needs the `web` set and Docker's Playwright kit.

## Kits

- `kits/agent-rules`: our rules for every sandbox agent, in
  [`AGENTS.md`](kits/agent-rules/AGENTS.md). agent-environments adds it in `base`.
- `kits/agent-browser`: Vercel's [agent-browser](https://github.com/vercel-labs/agent-browser)
  CLI, using the Chromium from Docker's Playwright kit.

## Release

```console
git tag tdd/v1.0.0 && git push origin tdd/v1.0.0                                   # a skill
git tag kit/agent-browser/v0.45.1 && git push origin kit/agent-browser/v0.45.1     # a kit
git tag set/matt-pocock/v1.0.0 && git push origin set/matt-pocock/v1.0.0           # a set
```

A kit or set tag must match the `version` in its YAML file. Release what a set lists
before the set.

The run summary prints the digest to pin in agent-environments.

## Verify

```console
sbx kit verify docker.io/cicauxd/skillset-matt-pocock:1.0.0 \
  --certificate-identity https://github.com/gpatrikdev/agent-tooling/.github/workflows/sign-kit.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```
