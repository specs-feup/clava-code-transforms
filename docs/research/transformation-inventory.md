# Transformation inventory

Reviewed against the current worktree on 2026-12-22. “Standard test” means a
test reached by `npm test`; benchmark tests are excluded from that command.
An input-based invocation is not evidence that all outputs are correct.

The local-consumer column records direct imports found in the workspace's
TypeScript/JavaScript source, not a complete dependency graph. Package
dependencies, dynamic imports, downstream users outside the workspace, and
other versions may have additional consumers. No import found is not evidence
that a public export is unused.

## Public exports

| Export | Input, limitations, and tests | Observed local consumers | Decision |
|---|---|---|---|
| `AdvancedTransform` | Abstract base for logging, function-chain discovery, and rebuilding; exercised indirectly. | `hoopa` subclasses it. | Keep; public extension base. |
| `AllocatorInliner` | Struct-pointer allocation wrappers; `test/function/AllocatorInliner.test.ts` and `AllocatorInlinerFailure.test.ts`. Returns the number of successful inlines, retains the function when calls fail, and rejects unsupported functions; other semantic limitations need investigation. | No direct import found. | Keep; investigate semantics. |
| `Amalgamator` | Builds a C/C++ source joinpoint from loaded files; `test/program/Amalgamator.test.ts`; typedef integration is benchmark-only. | `clava-lite-benchmarks`. | Keep; investigate generated-program compilation and multi-file cases. |
| `ArrayFlattener` | Multidimensional arrays, subject to dimension and initializer restrictions in its implementation; `test/flattening/ArrayFlattener.test.ts` and `FlatteningConstant.test.ts`. | `extended-task-graph`. | Keep; expand behavioral tests. |
| `CallHoister` | Generic hoisting is unimplemented and reports failure; `test/hoisting/CallHoister.test.ts` checks that it does not claim success. It lacks the constitution's required passing input-based smoke test. | No direct import found. | Unresolved gap; retain the public export until a separate decision. |
| `CallTreeInliner` | Inlines available implementations using `Inliner`; `test/function/CallTreeInliner.test.ts` verifies a successful void call and a failed non-void call. May make partial changes before returning failure. | `hoopa`, `hoopa-experiments`. | Keep; compare with Clava's tree inliner. |
| `ConstantFolder` | Exports abstract `ConstantFolder` and concrete global/function folders. `test/constfolding/IndividualPasses.test.ts` exercises both concrete classes. | No direct import found. | Keep; investigate folding semantics and upstream overlap. |
| `ConstantPropagator` | Exports concrete global/function propagators and `ExpressionPropagation`; `test/constfolding/IndividualPasses.test.ts` exercises them. Complex aliasing and control-flow behavior need separate verification. | No direct import found. | Keep; investigate semantics. |
| `FoldingPropagationCombiner` | Repeats global and function folding/propagation; `test/constfolding/ConstantPropagator.test.ts` and `test/flattening/FlatteningConstant.test.ts`. | `extended-task-graph`. | Keep; expand behavioral tests. |
| `Inliner` | Current `canInline` accepts available void-return implementations; `test/function/Inliner.test.ts`. | No direct import found; used by `CallTreeInliner` and subclassed by `AllocatorInliner`. | Keep; compare with Clava's inliner. |
| `LegacyStructDecomposer` | Compatibility export for `LegacyStructFlattener`; `test/flattening/StructFlattenerStrategies.test.ts` exercises the alias on C and C++. The built public export was also verified. | No direct import found. | Historical; retain alias. |
| `LightStructFlattener` | Default strategy over selected functions plus globals; `test/flattening/StructFlattenerStrategies.test.ts` exercises C, C++, function scope, and allocation rejection. Selected functions containing `malloc`, `calloc`, `realloc`, `aligned_alloc`, or C++ `new` are rejected before flattening; custom allocators are not recognized. Other semantic limitations remain. | `extended-task-graph`, `hoopa`, `hoopa-experiments`. | Keep as default; further validate semantics and allocation support. |
| `LoopCharacterizer` | Analyzes loops and can add trip-count pragmas; `test/loop/LoopCharacterizer.test.ts`. Noncanonical cases may yield invalid or unknown characterization. | `extended-task-graph`. | Keep; expand loop-bound tests. |
| `MallocHoister` | Hoists `malloc`/`calloc` calls; `test/hoisting/MallocHoister.test.ts`. Can generate invalid code or change allocation behavior; see [limitations and future direction](malloc-hoister-limitations.md). No safe input subset has been formally established. | `hoopa`, `hoopa-experiments`. | Keep; defer the choice between a verified subset and broader support. |
| `Outliner` | Extracts a same-scope statement region into a function; `test/function/Outliner.test.ts` and `OutlinerEdgecases.test.ts`. Unsupported regions can return nulls. | `clava-lite-benchmarks`, `extended-task-graph`, `gnu-tools-cauldron-2025-demo`. | Keep; compare with Clava's outliner. |
| `FunctionPointerSpecializer` | **Experimental.** Clones same-TU higher-order functions for concrete function-pointer arguments, rewrites eligible calls, and retains the generic function for dynamic or unsafe uses. It provides whole-program, file, function, and call entry points; `test/function/FunctionPointerSpecialization.test.ts` covers all scopes and abstention cases. Macro collisions and some calling-convention and duplicate-definition cases remain unresolved; rebuild failure does not roll back earlier AST changes. | No direct import found. | Keep experimental; see [specialization notes](function-pointer-specialization.md). |
| `ScopeFlattener` | Flattens scopes considered redundant inside a function; `test/flattening/ScopeFlattener.test.ts`. Correctness for shadowing and lifetime boundaries needs further testing. | `clava-lite-benchmarks`, `extended-task-graph`. | Keep; expand scope/lifetime tests. |
| `StructFlattener` | Selects a strategy and finds structs. The default is light; the legacy strategy remains explicitly selectable. Standard tests cover both C/C++ strategies, named C++ structs, and allocation rejection. A failed `flattenAll` rebuild throws, and `flattenByName` returns false for a missing struct or failed rebuild. | `extended-task-graph`, `gnu-tools-cauldron-2025-demo`, `hoopa`, `hoopa-experiments`. | Keep; document the changed default and continue semantic verification. |
| `VectorReduceSimplification` | `VectorReduceSimplificator` moves eligible loop-invariant factors out of reductions; `test/VectorReduce.test.ts` compares original and transformed program output for complete and partial examples. Broader semantic correctness remains unverified. | Not assessed. | Keep; investigate correctness separately. |
| `Voidifier` | Rewrites supported non-void functions and call sites; `test/function/Voidifier.test.ts`. Operators and unsupported lvalues have explicit limitations. | `extended-task-graph`. | Keep; test more return and call contexts. |

## Internal concrete transformations

These are not separate `package.json` export paths, but still extend
`AdvancedTransform` and require input-based coverage.

| Class | Role and current test | Decision |
|---|---|---|
| `ExpressionPropagation` | Assignment/expression propagation, now included in the `ConstantPropagator` module; `test/constfolding/IndividualPasses.test.ts` checks one replacement. | Keep as a supporting pass; broaden cases with the propagator. |
| `FunctionConstantFolder`, `GlobalConstantFolder` | Concrete classes exported through `ConstantFolder`; individual input tests above. | Keep; compare arithmetic semantics with Clava. |
| `FunctionConstantPropagator`, `GlobalConstantPropagator` | Concrete classes exported through `ConstantPropagator`; individual input tests above. | Keep; broaden aliasing and reassignment tests. |
| `LegacyStructFlattener` | Historical strategy, covered explicitly in `StructFlattenerStrategies.test.ts`; ignores the requested function list and has unsupported initializer cases. | Historical; retain. |

`StructFlatteningAlgorithm`, `ConstantFolder`, and `AHoister` are abstract
bases. Legacy declaration/reference helpers and `StructDecomposerUtil` are
implementation helpers, not standalone `AdvancedTransform` subclasses; they
are contained in `LegacyStructFlattener.ts`.

## Potential overlap with the installed Clava API

The local shared installation is Clava 3.0.33; the standalone lockfile selects
3.5.3. The workspace reference documents 3.5.1. Compare behavior against the
actual target version before deciding to replace anything.

- Installed `clava/code/Inliner` offers `inline` and `inlineFunctionTree`;
  `clava/opt/Inlining` offers a higher-level pass. Their accepted call shapes,
  failure handling, naming, and semantics must be compared with `Inliner`,
  `AllocatorInliner`, and `CallTreeInliner` before substituting them.
- Installed `clava/code/Outliner` provides outlining and eligibility checks.
  Compare edge cases, return values, wrappers, and public compatibility with
  this package's `Outliner`.
- `Inliner` and `AllocatorInliner` already use Clava's `NormalizeToSubset`;
  normalization is not itself a replacement for their transformations.
- No equivalence assessment has established that installed Clava APIs replace
  the remaining flattening, folding, propagation, loop, hoisting, amalgamation,
  or voidification passes. Their overlap remains **unknown**, not absent.

No transformation is removed or newly deprecated by this inventory.
