<!--
Sync impact report
Version: 1.0.0 -> 1.1.0 (shared API documentation guidance)
Modified: API documentation workflow prefers a shared workspace reference.
Added or removed principles: none.
Template review: the external implementation-plan and feature-spec templates
remain applicable; the external tasks template treats tests as optional, so this
constitution requires a transformation smoke-test task regardless. No external
plugin templates were modified.
Deferred items: none.
-->
# Clava Code Transforms Constitution

## Migration Mode

**Mode**: UPGRADE

**Justification**: The repository evolves in place and retains its existing
history, APIs, and transformations unless a change is explicitly authorized.

## Core Principles

### I. One File per Transformation

Each transformation implementation MUST reside in a single source file.
Transformations MAY inherit from other transformations or shared base classes.
Existing exceptions are not a mandate for unrelated rewrites.

### II. Transformation Classes

Every transformation MUST be a class extending `AdvancedTransform`, directly
or through an intermediate class.

### III. Small Methods

Prefer small functions and methods with clear responsibilities. Extract related
logic when this improves clarity without fragmenting a transformation across
files or adding unnecessary abstractions.

### IV. Input-Based Smoke Tests

Each transformation MUST have at least one test that supplies an input, invokes
the transformation, and checks that it completes without crashing. Plans for
transformation changes MUST include this minimum. Add focused output, error, and
behavioral assertions where relevant; a smoke test does not establish semantic
correctness.

### V. API and Compatibility

Clava is a C/C++-to-C/C++ source-to-source compiler. Extensions are npm packages
that inspect and modify its AST through the Clava API. Verify APIs against the
installed version, and preserve public behavior unless a change is authorized.
The intended struct-flattening implementation is `LightStructFlattener`; keep
the deprecated `LegacyStructFlattener` for historical purposes.

## Runtime and Documentation

Use Node.js 22 because the Java bridge requires a compatible native ABI. Before
API work, check for a multi-repository workspace and consult an existing shared
compact reference if available; otherwise create a shared reference for the
workspace or a local one for a standalone checkout. Check its documented version
against the installed dependency and consult upstream for version-specific details.
Store authored documentation, requested plans, and reusable research under
`docs/`; keep generated TypeDoc output separate under `docs/generated/`.

## Development Workflow

Preserve unrelated worktree changes. Use the smallest relevant validation and
report failures and unverified behavior. Treat existing violations as work to
address when in scope, not as permission to introduce new violations.

## Governance

Changes to these principles require an explicit, documented amendment. Use
semantic versioning for this constitution: major for incompatible removals or
redefinitions, minor for new or materially expanded rules, and patch for
clarifications. Review plans and changes for compliance, including mandatory
transformation smoke tests. [AGENTS.md](../AGENTS.md) supplies the practical
agent workflow; this constitution governs if the two differ.

**Version**: 1.1.0 | **Ratified**: 2026-12-21 | **Last Amended**: 2026-12-21
