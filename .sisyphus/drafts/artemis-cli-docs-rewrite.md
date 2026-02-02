# Draft: Artemis CLI Global Install + Docs Rewrite

## Requirements (confirmed)
- CLI: `artemis` should be installable globally and invoked as `artemis <command>`.
- CLI runtime: Bun/TypeScript; keep `citty` commands in `cli/src/commands/`.
- Docs platform: keep Mintlify and preserve `docs/docs.json` navigation structure.
- Docs scope: rewrite all docs pages (currently 62 Markdown files discovered under `docs/**/*.md`; user reported 63) to a user-guide style similar to OpenClaw.
- Docs style targets:
  - Goal-oriented openings; step-by-step numbered flows.
  - Quick verify sections with commands after major steps.
  - Inline sample configs with realistic values.
  - FAQ + practical troubleshooting integrated per page.
  - Minimal jargon; beginner-friendly quick setup sections per channel/feature.
- Homepage: update `docs/index.md` to a "Start here" pattern matching OpenClaw.
- Navigation: update `docs/docs.json` only if needed (ideally keep page slugs stable).

## Technical Decisions
- (TBD) Distribution method for global CLI: npm package / bun install -g / standalone binary release.
- (TBD) Entry strategy: run TS directly with Bun vs build to `dist/` and point `bin` to compiled JS.

## Research Findings
- Internal:
  - `cli/package.json` defines `bin: {"artemis": "./src/index.ts"}` and `type: "module"`.
  - Repo is a Bun workspace monorepo (`package.json#workspaces`) with scripts `bun test`, `bun run build`, `bun run dev`.
  - `docs/docs.json` defines 10 navigation groups and maps to docs pages.
  - Discovered docs pages: 62 Markdown files under `docs/**/*.md`.

## Open Questions
- What is the intended distribution channel for global install? (npm registry public/private, GitHub Releases, or internal install only)
- Should `artemis` global install work without requiring Bun installed (standalone binary), or is Bun a prerequisite?
- Should docs rewrite keep deep architecture sections intact but rewritten, or should some content be moved into "Advanced" subsections?
- Should the docs include copy-paste-able secrets placeholders or strictly avoid any secret-like values?

## Scope Boundaries
- INCLUDE: CLI packaging/install UX; docs rewrite (content + homepage); nav updates only if necessary.
- EXCLUDE: changing core runtime behavior of commands; implementing new features; changing docs IA beyond minor nav tweaks.
