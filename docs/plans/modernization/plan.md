# Implementation Plan: Repository modernization

**Date**: 2026-12-21

**Spec**: [modernization-spec.md](../../features/modernization-spec.md)

## Summary

First establish a minimal trustworthy Node 22 baseline, then upgrade all direct
dependencies to the newest mutually compatible versions before broader cleanup.
Afterward, maintain the flat source layout and make nightly and numbered npm
releases reliable and gated.
Preserve the current worktree and obtain approval before shipping incompatible
public API or behavior changes.

**Scope adjustment, 2026-12-22:** Prioritize a reliable modernization platform
over expanded test coverage. Keep the existing standard suite, constitutional
smoke-test expectation, and focused checks for changed behavior and critical
release failure paths. Do not require exhaustive test matrices or benchmark
runs for modernization completion. Existing tests and snapshots are retained;
known gaps and limitations remain visible.

**Scope split, 2026-12-22:** Transformation work is tracked independently in
the [transformation plan](../transformations/plan.md). This plan owns platform
and release modernization; completing it does not claim transformation gaps are
resolved. Release work is active again. No publication or real Git push is
authorized by this plan execution.

## Remaining work: release readiness

- [ ] T027 [Plan:2.3] Update `.github/workflows/nightly.yml` to publish a unique,
  valid prerelease version from the default branch daily at 06:00 UTC and on
  manual dispatch under npm's `nightly` dist-tag. Do not change `latest` or
  commit a nightly version bump. Handle immutable version collisions, retries,
  overlapping or stale runs explicitly so an older run cannot silently move
  `nightly` backwards. Local checks now reject stale source, version collisions,
  channel regression and registry errors. The exact tarball is retained and its
  integrity and tag verified after publication. Recovery handles absent or
  matching published versions and rejects uncertain or conflicting state.
  Hosted verification remains open; npm has no compare-and-swap protection
  against independent publishers.
- [ ] T028 [Plan:2.3] Update `.github/workflows/release.yml` to publish
  regular non-prerelease SemVer versions and make the highest released stable
  version available as `latest`; never let nightly, preview, or an older stable
  run move `latest` backwards. Keep `package.json`, `package-lock.json`, the
  published package, and any Git commit/tag consistent. Validate before
  publishing or pushing; document and implement explicit, safe retry and
  reconciliation for partial registry/Git failures, since the two systems
  cannot be updated atomically. Use Node 22 and least-privilege credentials.
  Initial preflight checks all published stable versions and local/remote
  tags and rechecks the registry before push and publication. Git pushes the
  validated commit and tag atomically, guarded by the expected branch head and
  absent tag. Retained tarball integrity and the latest tag are checked after
  publication; explicit recovery verifies Git and registry state before retry.
  Hosted verification remains open.
- [ ] T024 [Plan:5.2] Verify the packed package exports and release gates; review
  dependency blockers, focused release failure-path checks, recovery procedures,
  and compatibility notes. Confirm the already-authorized default change's
  release/migration policy and obtain approval for any other breaking changes
  before release. The user chose 1.9.0 for the documented breaking default and
  failure-reporting changes, explicitly accepting a 1.x SemVer compatibility
  exception; the stable workflow requires at least 1.9.0.
  Other breaking changes still require approval. A package dry-run check verifies
  built modules, all export paths, declarations and source-map references, and
  rejects stale generated files. A clean local tarball was extracted into a separate consumer; all 19
  exports type-checked and loaded with Clava initialized. `clean:build` removes
  build output without removing dependencies; the existing local `dist/src`
  contains stale files and was not cleaned. Local fake-registry checks cover
  artifact integrity and release recovery. The complete release gate passed
  locally in an isolated clean-output copy (24 suites, 140 tests). Hosted
  verification and review of any other breaking changes remain open.

## Completed task history

The platform milestone is complete: the standalone install, build, lint,
type-checks and standard suite passed (23 suites, 117 tests), with the
machine-specific LLVM workaround documented in
[`modernization-baseline.md`](../../research/modernization-baseline.md).
Benchmarks remain optional. Completed tasks are retained below for traceability.

### Phase 1: Minimal baseline and reproducibility

**Plan 1.1 — Establish the baseline** · REQ-001, REQ-003, REQ-014

- [x] T001 [Plan:1.1] Record the existing dirty worktree and current public exports
  from `package.json`; preserve all pre-existing changes.
- [x] T002 [Plan:1.1] Diagnose the stalled Node 22/JVM setup in `jest.config.js`
  and `test/utils.ts`; verify a compatible Java runtime, capture bounded logs,
  and fix only baseline blockers without rebuilding shared workspace dependencies.
- [x] T003 [Plan:1.1] Repair the syntax error in
  `test/benchmarks/BenchmarkOpticalFlow.test.ts`; type-check the tests and
  capture the current pass/fail/skip counts or explicit blockers.

**Plan 1.2 — Make a clean install repeatable** · REQ-001, REQ-003

- [x] T004 [Plan:1.2] Declare Node 22 and the tested Java prerequisites in
  `package.json` and `README.md`; add an appropriate Node version selector.
- [x] T005 [Plan:1.2] Make a repository-owned lockfile reproducible from a clean
  standalone checkout; update `.gitignore` and the `clean` script in
  `package.json` so the lockfile is retained. Verify `npm ci` outside the parent
  workspace without overwriting existing installations. A later clean install
  exposed a stale post-upgrade lockfile; it was regenerated and validated in a
  standalone worktree copy.

### Phase 2: Upgrade dependencies early, then restore quality gates

**Plan 2.1 — Upgrade compatible dependencies** · REQ-002, REQ-004, REQ-014

- [x] T006 [Plan:2.1] Inventory every direct dependency in `package.json`,
  checking current releases, Node 22 engines, peer dependencies, and Clava/LARA
  compatibility; record target versions and justified blockers.
- [x] T007 [Plan:2.1] Upgrade Clava/LARA and related direct dependencies as a
  compatible set; adapt affected code without changing intended behavior.
- [x] T008 [Plan:2.1] Upgrade TypeScript, Jest/ts-jest, TypeDoc, and remaining
  direct dependencies in compatible groups; do not pair incompatible major
  versions merely to reach the newest release.
- [x] T009 [Plan:2.1] Configure ESLint for the selected supported versions,
  exclude generated output, and add explicit source and test type-check scripts
  in `package.json`. Run build, lint, test type-check, and the baseline tests.
  A focused initial ESLint configuration and the type-check scripts are in
  place; revalidate and review the rules after the dependency upgrades.

**Plan 2.2 — Automate validation and releases** · REQ-003, REQ-004, REQ-012

- [x] T010 [Plan:2.2] Add a pull-request validation workflow under
  `.github/workflows/` using Node 22, clean installation, build, lint, test
  type-check, and the standard test command. Local gates passed; the first
  hosted run remains to be verified.
- [x] T011 [Plan:2.2] Update `nightly.yml`, `preview.yml`, and `release.yml`
  to validate before publishing or pushing version changes. Exercise failure
  paths without actually publishing, pushing tags, or consuming credentials.
  Coordinate channel-specific behavior with Plan 2.3. Simulated gate failures
  pass; hosted execution and the remaining channel safeguards are still pending.

**Plan 2.3 — Make npm release channels reliable** · REQ-011, REQ-012,
REQ-014, REQ-016

- [x] T026 [Plan:2.3] Review `.github/workflows/nightly.yml`,
  `.github/workflows/preview.yml`, `.github/workflows/release.yml`,
  `package.json`, `package-lock.json`, and existing release documentation.
  Record the current version/tag flow and a migration and recovery procedure
  before changing it. Preserve preview behavior unless separately approved.
  Findings and recovery design: `docs/research/release-workflow-review.md`.
- [x] T029 [Plan:2.3] Add focused release-workflow and versioning tests and
  document nightly and numbered releases, triggers, channel distinctions and
  recovery. Fake-registry and isolated-Git tests cover gate failures, version
  collisions, stale channels, failed publication, retained artifact integrity,
  and recovery. A real locally packed tarball was checked against its metadata.
  No real registry publication, tag push, or credentials were used. The
  historical `staging` tag was not changed.

### Phase 3: Source layout

**Plan 3.3 — Flatten and consolidate the source tree** · REQ-011, REQ-013,
REQ-014

- [x] T030 [Plan:3.3] Inventory every file under `src/`, its transformation
  ownership, imports, and public exports. Map the flat target filenames and
  identify transformation-specific helper files to merge, filename or symbol
  collisions, and shared inheritance relationships. Preserve the historical
  flattener and the `LegacyStructDecomposer` compatibility export. See
  `docs/research/source-layout-inventory.md`.
- [x] T031 [Plan:3.3] After the dependency upgrade baseline and T030, move all
  source files directly under `src/`, with no nested source directories. Merge
  each transformation's separate implementation and helper files into its
  transformation file; multiple related classes in that file are allowed.
  Inherited transformations and shared base classes may remain in separate
  files. Update source and test imports, package export targets, build and
  documentation configuration, and affected documentation without changing
  public package import paths or intended behavior. `ExpressionPropagation`
  is additionally exported by the consolidated `ConstantPropagator` module.
- [x] T032 [Plan:3.3] Verify there are no files below subdirectories of `src/`,
  each transformation's implementation is consolidated, and public exports,
  including the legacy alias, resolve from a freshly built packed package.
  Run build, lint, source/test type-check, standard tests, and relevant
  transformation regressions; use an isolated clean build so stale generated
  files cannot mask missing exports. All 18 package paths and the legacy alias
  were imported from an isolated fresh build and pack. Build, lint, both
  type-checks, and 45 standard tests passed locally at that stage. Final release
  verification remains pending.

### Phase 4: Optional benchmarks

**Plan 4.2 — Keep benchmarks optional** · REQ-007, REQ-006

- [x] T020 [Plan:4.2] Preserve `test/benchmarks/` as an optional manual suite,
  not a modernization or release gate. Record known blockers without requiring
  snapshot repair or new expectations. Do not silently update snapshots. The
  light disparity benchmark checks allocation rejection; Jest 30 rejects the
  existing 3D snapshot's outdated header before running that benchmark.
- [x] T021 [Plan:4.2] Briefly document the optional benchmark command,
  prerequisites, and known blockers in `README.md`; do not require runtime
  measurement or resource profiling for this plan.

### Phase 5: Documentation and final verification

**Plan 5.1 — Document the supported package** · REQ-009, REQ-011, REQ-014

- [x] T022 [Plan:5.1] Update `README.md` and the inventory with current exports,
  runtime setup, legacy/default transition, and known transformation limits.
  The primary array-flattening example was type-checked and exercised against
  the built public export in the standalone validation copy.

**Plan 5.2 — Validate the platform and release readiness** · REQ-002,
REQ-003, REQ-004, REQ-011, REQ-012, REQ-014, REQ-016

- [x] T023 [Plan:5.2] In a clean standalone environment, run `npm ci`, build,
  lint, source/test type-check, and standard tests; record commands, versions,
  results, and unresolved blockers. The standalone copy passed all checks with
  23 suites and 117 tests using the documented machine-specific LLVM workaround;
  see `docs/research/modernization-baseline.md`. Benchmark runs are optional.

## Technical context and constraints

- The project is a published ESM TypeScript package for Clava C/C++
  transformations. Use Node 22 and a compatible Java/native bridge; the latest
  standalone validation used Java 25.
- Check dependency engine and peer compatibility. Use the applicable TypeScript
  dependency or compiler upgrade workflow when changing those dependencies.
- Preserve the existing worktree. Public API or behavior changes require
  appropriate compatibility review and approval.
- Follow the [constitution](../../constitution.md) and
  [agent instructions](../../../AGENTS.md): keep transformations in single
  source files, extend `AdvancedTransform`, prefer small methods, and maintain
  input-based smoke tests. Retain the historical struct flattener and verify
  Clava APIs against the installed version.
- The original runtime, lint, test, and release baselines are recorded in
  [modernization-baseline.md](../../research/modernization-baseline.md) and
  [release-workflow-review.md](../../research/release-workflow-review.md).

## Project Structure

- `src/`: target flat directory containing transformation files and shared base
  classes; no source files in subdirectories.
- `test/`: focused and integration tests; `test/benchmarks/` remains separate.
- `.github/workflows/`: PR validation and release workflows.
- `docs/research/`: evidence-based transformation and dependency inventories.
- `docs/features/` and `docs/plans/`: requirements and this plan.

## Testing Strategy

- **appType**: npm library/source-to-source compiler extension, not a web app.
- **Platform journeys**: clean install and validation, packed exports, and
  locally simulated nightly and numbered-release failure paths.
- **Source layout**: Verify the flat tree, consolidated implementations, and
  all public package exports against a fresh build under 3.3.
- **Primary stack**: Node 22, a verified compatible JDK and Java bridge, existing
  Jest/Clava environment, TypeScript checks, ESLint, and available C/C++
  compilers. Use a clean standalone checkout for release verification.
- **Test assets**: `npm test` remains the canonical standard command.
  `npm run test:bench` is optional and its known snapshot blocker is documented.
- **Infrastructure and browser axes**: Docker was unavailable at planning time;
  neither Docker nor a browser is required for this library. Node 22 was found,
  while the default Node was 24. If the JVM/bridge or compilers are unavailable,
  report affected tests as unverified, not passed.
- **Isolation**: Use small checked-in fixtures, isolated Clava program state,
  temporary output directories, and cleanup even on failure. Avoid modifying
  shared native installations or pre-existing generated output.
- **Platform milestone**: Required install, build, type-check, lint and standard
  test commands must pass, with failures and skips disclosed. Review the
  primary public usage and known limitations; benchmarks and release readiness
  are separate. This does not waive REQ-005: missing smoke tests for concrete
  transformations remain unresolved gaps.
- **Release readiness**: Still requires T024 and the remaining release tasks;
  passing the platform milestone does not establish that publishing is safe.
- **Release isolation**: Use simulated registry responses and a temporary Git
  repository as appropriate; do not publish packages, push real tags, or use
  release tokens during verification. Focus on the failure paths needed to
  support reliable channel and recovery behavior.

## Requirement Mapping

| Requirement | Plan items | Evidence |
|---|---|---|
| REQ-001 | 1.1, 1.2 | Runtime setup and baseline |
| REQ-002 | 2.1, 5.2 | Dependency matrix and validation |
| REQ-003 | 1.1, 1.2, 2.2, 5.2 | Lockfile and clean-checkout checks |
| REQ-004 | 2.1, 2.2, 5.2 | Lint, type-check, CI |
| REQ-005 | Separate transformation plan | Concrete-transform smoke tests |
| REQ-006 | Separate transformation plan | Focused checks for changed behavior |
| REQ-007 | 4.2 | Optional benchmark documentation and known blockers |
| REQ-008 | Separate transformation plan | Default and legacy compatibility tests |
| REQ-009 | Separate transformation plan | Transformation inventory |
| REQ-010 | Separate transformation plan | Accepted hoister limitations |
| REQ-011 | 2.3, 3.3, 5.1, 5.2; separate transformation plan | Documentation and package verification |
| REQ-012 | 2.2, 2.3, 5.2 | Release failure-path checks |
| REQ-013 | 3.3; separate transformation plan | Flat source tree and transformation requirements |
| REQ-014 | 1.1, 2.1, 2.3, 3.3, 5.1, 5.2; separate transformation plan | Worktree and compatibility review |
| REQ-015 | Separate transformation plan | Function-pointer specialization and API evidence |
| REQ-016 | 2.3, 5.2 | Focused channel failure-path checks and recovery evidence |
