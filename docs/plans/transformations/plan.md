# Transformation development plan

This plan is independent of the platform and release modernization plan.
Its work is not required to complete that plan. The
[constitution](../../constitution.md) and
[transformation inventory](../../research/transformation-inventory.md) apply.
Preserve existing behavior unless a change is authorized, and use focused
input-based and behavioral tests rather than exhaustive test matrices.

## Open work

### `CallHoister`

`CallHoister` is unimplemented and reports failure. Its missing passing smoke
test remains an unresolved constitutional requirement; implementation or
removal is not approved by this plan.

- [ ] T013 [Plan:3.1] Meet the input-based success-test expectation for concrete
  transformations. Reuse existing tests and do not count reported failure as
  success. The unimplemented `CallHoister` has no passing success test; decide
  its future separately before claiming REQ-005 and SC-002 are satisfied.

### `FunctionPointerSpecializer`

- [ ] T025 [Plan:4.3] Finish and verify
  [`FunctionPointerSpecializer`](../../../src/FunctionPointerSpecializer.ts),
  a single-file `AdvancedTransform` with public export and documentation that
  provides program, file, function, and call entry points. For eligible calls,
  clone same-translation-unit higher-order functions, remove the specialized
  parameter, rewrite direct calls, and retain generic fallback uses. Keep
  clones internal unless ABI requirements dictate otherwise. Reject
  incompatible casts, calling conventions and variadic signatures, pointer
  equality, escaping or stored pointers, and forwarding to higher-order
  callees. Resolve known macro-collision, calling-convention, and
  duplicate-definition safety gaps or conservatively reject affected cases;
  Clava cannot round-trip the tested `ms_abi` declaration. A failed rebuild
  does not roll back earlier AST changes. Retain the supplied function-pointer
  fixture, scoped-entry-point, abstention, behavior and multi-translation-unit
  checks; add regressions for specific fixes. API evidence and limitations are
  recorded in [the specialization notes](../../research/function-pointer-specialization.md).
  **Experimental.**

### `MallocHoister`

The current hoister is accepted as-is by user decision; it can generate invalid
code or change allocation behavior. No safe subset has been formally
established. See [hoister limitations](../../research/malloc-hoister-limitations.md).

- [ ] T018 [Plan:4.1] Add tests for `malloc`/`calloc` size and initialization,
  ownership and frees, and failed or unsupported hoists. Compare defined
  behavior before and after transformation. Exploratory tests exposed defects
  but are not retained as passing regressions. **Deferred by user decision.**
- [ ] T019 [Plan:4.1] Fix confirmed hoisting or error-reporting defects with
  targeted regressions. Reject unsupported cases explicitly rather than
  silently generating unsafe output; document intentional behavior changes.
  False-success reporting and hoisting after failed preliminary inlining were
  fixed. Allocator inlining counts successes and retains the allocator function
  when calls fail; normalization may itself have side effects. Allocation and
  ownership defects remain. The choice between a formally verified subset and
  broader support is deferred. **Deferred by user decision.**

## Other known limitations

`CallTreeInliner` may make partial changes before reporting failure;
`LightStructFlattener` does not recognize all custom allocators; and the
historical `LegacyStructFlattener` ignores the requested function list. See the
[inventory](../../research/transformation-inventory.md) for additional gaps.

## Completed transformation work

- [x] T012 Inventoried concrete transformations and public exports, mapping
  tests, local consumers, supported inputs, limitations and potential overlap
  with installed Clava. External usage remains unknown; see the inventory.
- [x] T014 Recorded keep, historical and investigate decisions with evidence.
  No additional transformation was removed or deprecated.
- [x] T015 Added C/C++ fixtures and tests for the light and legacy algorithms,
  explicit strategy selection, function scope and public aliases; built
  package exports were also checked with the Clava weaver.
- [x] T016 Made the light struct flattener the default while retaining the
  legacy implementation and compatibility alias. Known allocation calls and
  C++ `new` are rejected in selected functions; custom allocators are not
  recognized. Release policy remains a separate platform decision.
- [x] T017 Reused focused checks for changed behavior, including struct strategy
  selection, allocation rejection, allocator and call-tree failure reporting,
  and failed preliminary hoisting. Added named-struct rebuild failure coverage
  and made shared input setup reject failed rebuilds. Known gaps remain in the
  inventory.

## Requirements and validation

The [modernization specification](../../features/modernization-spec.md)
retains the original requirements. This plan owns transformation-specific
REQ-005, REQ-006, REQ-008, REQ-009, REQ-010, REQ-013 and REQ-015, and the
transformation portions of REQ-011 and REQ-014. Keep the unimplemented
`CallHoister` smoke-test gap visible; this split is not a waiver.
