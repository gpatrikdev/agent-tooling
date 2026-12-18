# agent-tooling

Agent skills, published as signed images for
[agent-environments](https://github.com/gpatrikdev/agent-environments).

```mermaid
flowchart LR
    subgraph repo["This repo"]
        S1["skills/tdd"]
        S2["skills/pr"]
        SD["sets/matt-pocock"]
        S3["skills/react"]
        WD["sets/web"]
    end

    subgraph SET["skillset-matt-pocock:1.0.0"]
        K1["skill-tdd:1.0.0"]
        K2["skill-pr:1.0.0"]
    end

    subgraph WEB["skillset-web:1.0.0"]
        K3["skill-react:1.0.0"]
    end

    S1 -- "tag tdd/v1.0.0" --> K1
    S2 -- "tag pr/v1.0.0" --> K2
    SD -- "tag set/matt-pocock/v1.0.0" --> SET
    S3 -. "tag react/v1.0.0" .-> K3
    WD -. "tag set/web/v1.0.0" .-> WEB
    SET -- "pinned in base/sbxenv.yaml" --> E["agent-environments"]
    WEB -. "pinned in web/sbxenv.yaml" .-> E

    classDef example fill:none,stroke:#999,stroke-dasharray:4 4,color:#999
    class S3,WD,K3 example
    style WEB fill:none,stroke:#999,stroke-dasharray:4 4,color:#999
```

Release each skill first: its tag publishes it as its own image. The set tag then bundles
those skill images into one set image, which agent-environments pins.

Dashed: an example of what can be added.

## Skills

The 27 skills from [mattpocock/skills](https://github.com/mattpocock/skills) at
[`61703f8`](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills),
MIT-licensed.

One local change to keep when updating: `skills/pr/SKILL.md` flattens `metadata.credits`
into `credits-*` fields.

## Release

```console
git tag tdd/v1.0.0 && git push origin tdd/v1.0.0                           # a skill
git tag set/matt-pocock/v1.0.0 && git push origin set/matt-pocock/v1.0.0   # a set
```

Before tagging a set, bump its `version` and skill versions in `sets/<set>/<set>.yaml`.
Release the skills first.

The run summary prints the digest to pin in agent-environments.

## Verify

```console
sbx kit verify docker.io/cicauxd/skillset-matt-pocock:1.0.0 \
  --certificate-identity https://github.com/gpatrikdev/agent-tooling/.github/workflows/sign-kit.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```
