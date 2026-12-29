# FrameLab for ChatGPT

The files here are the portable **review candidate** for the shared root package version. This directory excludes private app bindings, account credentials, and personal production references.

| File | Purpose |
| --- | --- |
| [plugin.json](plugin.json) | Public listing, example prompts, review cases and availability |
| [mcp.json](mcp.json) | Authenticated Studio endpoint and OAuth discovery settings |
| [SKILL.md](skills/framelab/SKILL.md) | Guidance for the creative conversation, tool use and release approvals |
| [openai.yaml](skills/framelab/agents/openai.yaml) | Skill name, prompt and icons |

For the independent public deployment, follow the [connector release instructions](../connector/README.md). The directory builder uses these shared listing files and switches the public build to the verified connector.

## Reproduce the Sites draft

From the repository root, run `node tools/check-release.mjs` and `python3 tools/package-plugin.py`. The archive is written under `build/` and uses a fixed file list. Inspect the archive before sending it for review.

## Sites draft history

The directory currently requires a verified OAuth client registration mode for the Sites-hosted MCP endpoint. The web studio’s Google client handles YouTube uploads only. Keep the MCP server protected and confirm the supported registration with OpenAI before adding a client mode.

The [review cases](plugin.json) cover voice comparisons, a one-off vertical brief, saved defaults, draft creation, draft edits and removal, and three requests outside FrameLab’s permissions. Use a dedicated account and sample records. Show real interactions in the walkthrough. Reviewers need a working recording URL and a verified sign-in path. Use secure portal fields for any credentials.

Check the publisher, domains, connection, scans and all eight cases on the saved submission. The authorized publisher completes the declarations before submission. Approval and publication are separate steps.

[OpenAI submission guide](https://developers.openai.com/plugins/deploy/submission) · [Widget metadata](https://developers.openai.com/plugins/build/chatgpt-ui)
