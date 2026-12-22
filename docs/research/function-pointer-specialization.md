# Same-TU Function-Pointer Specialization

Recorded for T025 on 2026-12-22.

**Status: experimental.** Known safety gaps remain, and generated code must be
reviewed and validated for its intended use. The public entry points are
unchanged.

## API evidence

The workspace reference is Clava 3.5.1. The installed standalone dependency
is Clava 3.5.3. The implementation uses the following published joinpoint
APIs:

- `FunctionJp.clone(newName, insert?)` to insert a specialized implementation.
- `FunctionJp.params`, `setParams`, `setStorageClass`, and `StorageClass.STATIC`
  to remove the pointer parameter and keep clones internal.
- `PointerType.pointee`, `Type.desugarAll`, and `FunctionType.paramTypes` /
  `returnType` to check signature compatibility.
- `Call.argList`, `Call.replaceWith`, `Call.setName`, and
  `ClavaJoinPoints.call` to rewrite call sites and indirect calls.
- `Varref.declaration`, `astId`, `FunctionJp.canonical`, `qualifiedName`,
  `Cast`, `ParenExpr`, `Query.search`, and joinpoint ancestors to resolve
  declarations and detect escaping, stored, equality-sensitive, or
  address-taken uses.

Installed declarations: `node_modules/@specs-feup/clava/api/Joinpoints.d.ts`
and `node_modules/@specs-feup/clava/api/clava/ClavaJoinPoints.d.ts`.

## Safety boundaries

The implementation attempts to specialize only direct calls in the same parsed
TU where:

- the callee is implemented in the TU;
- the concrete target has the exact return and parameter types;
- the concrete argument is a function reference, optionally parenthesized;
- the function-pointer parameter is used only as an indirect call target
  without a cast on the callee expression;
- variadic signatures and recognized special calling conventions are rejected;
- address-taken, stored, forwarding, equality-sensitive, and escaping uses
  are intended to prevent specialization;
- the target name is not shadowed by a local declaration or parameter, and
  the target has no same-name overload that could change call resolution.

The generic higher-order function remains available for dynamic or
non-specializable calls. References to the target passed to another callee or
parameter are conservatively treated as escapes, even when they might be safe.
Clone names use the higher-order function and target name, with a numeric
suffix for collisions. Nested calls are rewritten from the inside out. A
single traversal may specialize only one pointer parameter at a call with
multiple pointer arguments; a later invocation can specialize another.
A failed rebuild throws, but changes made before the failure are not rolled
back. The safety checks are not yet a proof for every C/C++ construct.
Clone name selection considers named AST declarations, but preprocessor macro
collisions have not been verified. In an exploratory source-defined macro
fixture, Clava's initial AST emission dropped the macro definition, so comparing
only emitted before/after code could not validate the original macro behavior.
Clava 3.5.3 also emitted an invalid declaration for the tested `ms_abi`
function-pointer parameter even before specialization; the abstention test
checks that the transformation does not further change that AST, not that
Clava can round-trip that input.

## Verification

The public entry points are:

- `specialize()` for all eligible implementations and calls;
- `specializeFile(fileJp)` for a file-scoped scope;
- `specializeFunction(functionJp)` for all calls to one higher-order function;
- `specializeCall(callJp)` for one validated direct call.

Tests cover the supplied fixture, casts, variadic and `ms_abi` signatures,
identity-sensitive and escaping uses, overloaded callees and targets, pointer
and target shadowing, qualified C++ targets, a variable/clone-name collision,
repeated and nested calls, multiple pointer parameters and concrete targets,
rebuild failure, dynamic fallback, and each scoped entry point. C and C++
originals and transformed programs are compiled
and run at `-O0` and `-O2`, including a linked two-translation-unit example
with duplicate static names and a side-effect comparison. The supplied fixture
also runs under ASan/UBSan when the compiler supports the requested sanitizers;
unavailable sanitizer support is reported rather than claimed.
