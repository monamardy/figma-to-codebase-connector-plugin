# Figma-to-Codebase Connector

<img width="1672" height="941" alt="Design System to Codebase Mapping" src="https://github.com/user-attachments/assets/f0e4870d-f0ef-447f-9e8a-ac968da06056" />

A standalone Figma plugin that maps the components and design tokens of a Figma design system to their code implementations, with evidence and confidence for every suggested match.

Status: **Milestone 0 (foundation)**. The core contracts, extension points, and tests exist. Figma extraction, codebase analysis, and the UI come in later milestones.

## Quick start
```bash
npm install
npm test
npm run typecheck
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the repository layout, dependency rules, and how to add a framework or connector.
See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions and the milestone plan.

## Principles
- **Read-only.** Nothing in the source code or the Figma file is changed without explicit user approval.
- **Evidence over claims.** A match is only shown as confirmed after a user confirms it.
- **Generic core.** Frameworks and code sources are plugins to the core. Product-specific names do not belong in code.
- **Secure by default.** Tokens are wrapped and never logged or displayed.
