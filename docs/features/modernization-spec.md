# Feature Specification: Repository modernization

> Governed by: [project constitution](../constitution.md)

**Created**: 2026-12-21

**Status**: Draft

**Input**: Modernize the existing transformations, tests, dependencies, and
repository tooling while retaining Node 22 and historical struct flattening.

## Scope Baseline

- **Discovery method**: Review the package exports, test inventory, release
  workflows, existing assessment, and the user's stated priorities.
- **Items discovered**: 18 public export paths and 20 test files, including
  seven benchmark test files, in the current worktree.
- **Items in scope**: All public transformations, their test coverage,
  dependencies, development tooling, release workflows, and documentation.
  Add same-translation-unit function-pointer specialization as described in
  `inputs/function-pointers/FunctionPointer1.c`.
  Existing uncommitted changes are part of the baseline and must be preserved.

## User Scenarios & Testing

### User Story 1 - Develop and release reliably (Priority: P1)

A maintainer can install, validate, and release the project using its supported
runtime without relying on an existing workspace's incidental dependencies.

**Independent test**: Run the documented checks in a clean checkout and confirm
that a failed check prevents release.

1. **Given** a clean checkout, **when** a maintainer follows setup instructions,
   **then** the declared runtime and dependencies reproduce the validation setup.
2. **Given** a failing validation, **when** release automation runs, **then** it
   does not publish or push a successful release.
3. **Given** a successful scheduled or manually triggered nightly run, **when**
   a consumer installs the nightly channel, **then** it resolves to the new
   nightly build without changing the latest stable release.
4. **Given** a successful numbered stable release, **when** it is the newest
   stable version, **then** consumers can install it by version or via `latest`.

### User Story 2 - Trust transformations (Priority: P1)

A maintainer can identify supported transformations and detect crashes or
incorrect results before shipping changes.

**Independent test**: Maintain the constitution's input-based smoke-test
expectation and use focused output or execution checks for changed behavior.
Record existing gaps rather than expanding into an exhaustive test matrix.

1. **Given** a concrete transformation, **when** its input-based smoke test runs,
   **then** it completes without an uncaught error.
2. **Given** representative supported input, **when** transformation is applied,
   **then** focused checks detect invalid generated code or changed behavior.

### User Story 3 - Use the intended struct flattener (Priority: P1)

A consumer can use the light struct-flattening implementation while retaining
access to the deprecated implementation for historical and compatibility needs.

**Independent test**: Exercise the default and explicit algorithm choices and
check compatibility exports.

1. **Given** the default struct flattener, **when** supported input is flattened,
   **then** the light implementation is used.
2. **Given** a consumer using the historical implementation or its compatibility
   alias, **when** upgrading, **then** the documented compatibility behavior
   remains available or any breaking change is explicitly approved.

### User Story 4 - Understand maintenance decisions (Priority: P2)

A maintainer can see which transformations remain useful, which are historical
or potentially superseded, and how to use the supported API.

**Independent test**: Review the inventory and run documented examples against
the public package interface.

1. **Given** a transformation that overlaps with current Clava capabilities,
   **when** it is reviewed, **then** its status and evidence are recorded before
   any removal is proposed.

### User Story 5 - Specialize function-pointer calls (Priority: P2)

A consumer can specialize eligible function-pointer call sites while retaining
the generic function for other uses.

**Independent test**: Transform the supplied function-pointer fixture, compile
and execute both versions, and verify that unsupported cases remain unchanged.

1. **Given** an eligible call passing a same-translation-unit function, **when**
   it is specialized, **then** the call uses a clone without the pointer parameter.
2. **Given** a dynamic, incompatible, identity-sensitive, or escaping use,
   **when** specialization runs, **then** that use retains the generic fallback.

### Edge Cases

- A newer dependency may not support Node 22 or its required peer dependencies.
- A transformation may log or return a failure rather than throw; a smoke test
  must not mistake a reported failure for success.
- A transformation may produce compilable output with different behavior.
- A legacy caller may depend on the existing default or published export paths.
- An optional benchmark or native bridge may require resources unavailable in
  a given environment; report gaps rather than silently treating them as passing.
- Release retries, overlapping runs, immutable npm versions, or a failure
  between registry and Git operations can otherwise leave tags or release
  records inconsistent.

## Requirements

### Functional Requirements

- **REQ-001**: Maintainers MUST be able to set up and run the supported workflow
  on Node 22, including a compatible Java bridge and documented prerequisites.
- **REQ-002**: All direct dependencies MUST be reviewed for upgrade early in the
  work; use the newest mutually compatible versions supported on Node 22, or
  document specific blockers and retained versions. Establish enough baseline
  validation to detect regressions before upgrading.
- **REQ-003**: Installation and validation MUST be reproducible in a clean
  checkout without depending on a parent workspace's existing installation.
- **REQ-004**: The repository MUST provide a working lint command and automated
  build, lint, test, and test-type-check gates for proposed changes and releases.
- **REQ-005**: Every concrete transformation MUST have an input-based test that
  checks successful completion without crashing or reporting failure.
- **REQ-006**: Changes to transformation behavior MUST be covered by
  proportionate, focused output and/or execution checks where appropriate.
  Reuse existing checks; do not require a comprehensive language, optimization,
  failure-path, or transformation-category matrix for modernization.
- **REQ-007**: Benchmark tests remain optional and separate from standard and
  release gates. Document how to run them and report known blockers; repair or
  expand them only when needed for a specific change.
- **REQ-008**: `LightStructFlattener` MUST be the intended default; the legacy
  implementation MUST remain available for historical use. Compatibility aliases
  and default-behavior changes MUST be assessed and documented.
- **REQ-009**: The public transformation inventory MUST record tests, current
  uses, limitations, and potential overlap with Clava. Deprecation or removal
  MUST be evidence-based and separately approved.
- **REQ-010**: Document known allocation-hoisting limitations and retain the
  existing behavior as accepted by the user. Any future semantic changes MUST
  be intentional and verified with focused tests.
- **REQ-011**: Public exports, examples, runtime requirements, limitations,
  and breaking changes MUST be documented consistently with the implementation.
- **REQ-012**: Release automation MUST validate before publishing or pushing
  release changes and MUST not report failed validation as a successful release.
- **REQ-013**: New or changed transformations MUST follow the constitution:
  one implementation file per transformation, class-based inheritance from
  `AdvancedTransform`, small methods, and input-based tests.
- **REQ-014**: Existing user changes MUST be preserved; incompatible public API
  or default-behavior changes require explicit approval and a migration path.
- **REQ-015**: Implement and test the same-translation-unit function-pointer
  specialization described in `inputs/function-pointers/FunctionPointer1.c`.
  Specialize only safe direct calls to concrete same-translation-unit functions,
  preserve generic fallback uses, and record the Clava API documentation consulted.
- **REQ-016**: Release automation MUST publish a daily and manually triggerable
  nightly build under npm's `nightly` tag, and publish numbered stable
  versions with the newest stable version available under `latest`. Nightly
  publishing MUST NOT change `latest`; retries, concurrent runs and partial
  failures MUST NOT silently overwrite, regress or misidentify releases.
  Existing preview behavior MUST be assessed and preserved unless a change is
  separately approved.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A clean supported checkout completes all documented required
  validation checks, or reports an actionable environmental blocker.
- **SC-002**: The inventory maps every public transformation to its status and
  every concrete transformation to at least one passing input-based smoke test.
- **SC-003**: Focused regression tests demonstrate the intended default and
  retained legacy struct-flattener access.
- **SC-004**: Release checks block publication and release pushes when a required
  validation check fails.
- **SC-005**: Every direct dependency is either upgraded to a compatible target
  or has a documented reason for retaining its version.
- **SC-006**: Existing focused checks exercise the function-pointer fixture and
  representative positive and abstention cases; known limitations are recorded.
- **SC-007**: Focused local checks cover important release failure paths and
  channel protection without publishing to npm or pushing real Git tags.

## Assumptions

- The GitHub issue tracker can track implementation work, but creating or
  modifying issues requires a separate explicit request.
- The default flattener change is intentional; its compatibility and release
  policy will be decided before shipping.
- The scope includes investigating obsolete transformations, not automatically
  deleting them or rewriting unrelated existing code.
- Nightly builds run daily at 06:00 UTC and can also be started manually;
  preserve the existing schedule unless explicitly changed.
