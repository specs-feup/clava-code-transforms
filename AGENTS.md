# Agent instructions

Read [the project constitution](docs/constitution.md) before changing this repository.
It defines the transformation, testing, and documentation rules.

Clava is a C/C++-to-C/C++ source-to-source compiler. Its npm extensions use the
Clava API to inspect and modify the AST. AST nodes are exposed as joinpoints.

- Use Node.js 22: the Java bridge requires a compatible Node native ABI.
- Before investigating the API, check whether this repository is part of a
  multi-repository workspace (for example, related Clava Git repositories or an
  npm workspaces root). In a workspace, use
  `<workspace-root>/docs/reference/clava-api.html`; create it there if absent.
  The generator, when present, is
  `<workspace-root>/docs/reference/update-clava-api-reference.py`.
  In a standalone checkout, use or create a local reference in
  `docs/reference/` or another tracked, non-generated documentation path.
- The reference describes the published documentation version, which can differ
  from the installed `@specs-feup/clava`. Verify version-specific signatures
  against the installed package and the
  [upstream API](https://specs-feup.github.io/modules/_specs-feup_clava.html).
  Read only the relevant reference section; do not load the entire file into context.
- Place durable documentation in `docs/`, proposed plans in `docs/plans/`, and
  supporting research or other reusable artifacts in `docs/research/`. Follow
  [the documentation guide](docs/README.md); do not create a plan unless requested.
- Keep all source files directly under `src/`. Keep each transformation's
  implementation and its specific helpers in one file; multiple related
  classes are allowed, and inherited transformations or shared base classes
  may remain separate. Prefer small methods. Transformations must extend
  `AdvancedTransform`, directly or indirectly.
- Every transformation must have at least one test using an input and asserting
  that the transformation completes without crashing. Add output or behavior
  checks where appropriate; a smoke test is the minimum, not proof of correctness.
- `LightStructFlattener` is the intended implementation. Retain the deprecated
  `LegacyStructFlattener` for historical purposes and preserve compatibility
  unless a change is explicitly authorized. The current default may differ.
- Preserve existing user changes. Do not silently change behavior or public APIs.
