# agent-tooling

Agent skills, published as signed kit images for
[agent-environments](https://github.com/gpatrikdev/agent-environments).

```mermaid
flowchart LR
    S["skills/tdd"] --> K["skill-tdd"]
    K --> SET["skillset-matt-pocock"]
    D["sets/matt-pocock"] --> SET
    SET --> E["agent-environments"]
```

## Skills

The 27 skills from [mattpocock/skills](https://github.com/mattpocock/skills) at
[`61703f8`](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills),
MIT-licensed.

One local change to keep when updating: `skills/pr/SKILL.md` flattens `metadata.credits`
into `credits-*` fields.

## Release

```console
git tag tdd/v1.0.0 && git push origin tdd/v1.0.0                       # a skill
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
