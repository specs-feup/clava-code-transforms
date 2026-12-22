# Source layout inventory

The implemented layout places every source file directly in `src/`. This
inventory records the pre-move tree and its mapping to the new layout.

| Original file | Flat target or owner | Role / public package export |
|---|---|---|
| `src/AdvancedTransform.ts` | `AdvancedTransform.ts` | Shared base; `./AdvancedTransform` |
| `src/program/Amalgamator.ts` | `Amalgamator.ts` | Transformation; `./Amalgamator` |
| `src/function/Inliner.ts` | `Inliner.ts` | Transformation and inherited base; `./Inliner` |
| `src/function/Outliner.ts` | `Outliner.ts` | Transformation; `./Outliner` |
| `src/function/CallTreeInliner.ts` | `CallTreeInliner.ts` | Transformation; `./CallTreeInliner` |
| `src/function/Voidifier.ts` | `Voidifier.ts` | Transformation; `./Voidifier` |
| `src/function/AllocatorInliner.ts` | `AllocatorInliner.ts` | Transformation inheriting `Inliner`; `./AllocatorInliner` |
| `src/constfolding/ConstantFolder.ts` | `ConstantFolder.ts` | Base and concrete transformations; `./ConstantFolder` |
| `src/constfolding/ConstantPropagator.ts` | `ConstantPropagator.ts` | Transformations; `./ConstantPropagator` |
| `src/constfolding/ExpressionPropagation.ts` | Merge into `ConstantPropagator.ts` | Internal transformation used only by the propagator |
| `src/constfolding/FoldingPropagationCombiner.ts` | `FoldingPropagationCombiner.ts` | Transformation composed from the folding and propagation transformations; `./FoldingPropagationCombiner` |
| `src/flattening/StructFlatteningAlgorithm.ts` | `StructFlatteningAlgorithm.ts` | Shared inherited base |
| `src/flattening/ArrayFlattener.ts` | `ArrayFlattener.ts` | Transformation; `./ArrayFlattener` |
| `src/flattening/StructFlattener.ts` | `StructFlattener.ts` | Strategy-selecting transformation; `./StructFlattener` |
| `src/flattening/LightStructFlattener.ts` | `LightStructFlattener.ts` | Transformation; `./LightStructFlattener` |
| `src/flattening/ScopeFlattener.ts` | `ScopeFlattener.ts` | Transformation; `./ScopeFlattener` |
| `src/flattening/legacy/LegacyStructFlattener.ts` | `LegacyStructFlattener.ts` | Historical transformation; exported through `./LegacyStructDecomposer` |
| `src/flattening/legacy/StructDeclFlattener.ts` | Merge into `LegacyStructFlattener.ts` | Legacy-only declaration helpers |
| `src/flattening/legacy/StructRefFlattener.ts` | Merge into `LegacyStructFlattener.ts` | Legacy-only reference helpers |
| `src/flattening/legacy/LegacyStructDecomposer.ts` | Merge alias into `LegacyStructFlattener.ts` | `./LegacyStructDecomposer` compatibility export |
| `src/loop/LoopCharacterizer.ts` | `LoopCharacterizer.ts` | Analysis; `./LoopCharacterizer` |
| `src/hoisting/AHoister.ts` | `AHoister.ts` | Shared inherited base |
| `src/hoisting/CallHoister.ts` | `CallHoister.ts` | Transformation; `./CallHoister` |
| `src/hoisting/MallocHoister.ts` | `MallocHoister.ts` | Transformation; `./MallocHoister` |

No flat target basenames collide among the files retained separately. The legacy
helpers import `StructDecomposerUtil` from their owner while the owner imports
the helpers; merging them removes that cycle. Their joinpoint imports overlap,
so merge the named imports without duplicate bindings. Keep the existing public
exports from `LegacyStructDecomposer`, including the identity of its legacy
class alias; the helper classes need not become new public exports.

Other relative imports refer to shared bases or independent transformations,
including the folding/propagation combiner; retain those classes and update
their paths rather than combining independently exported transformations.
Update the relative imports in standard and benchmark tests,
the `package.json` export targets, and any affected source-location references.
Verify every package export from a clean build and packed artifact, since stale
output under `dist/` could otherwise hide a missing target.
