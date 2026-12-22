# Clava Code Transforms

[![CI](https://github.com/specs-feup/clava-code-transforms/actions/workflows/main.yml/badge.svg)](https://github.com/specs-feup/clava-code-transforms/actions/workflows/main.yml) [![Validation](https://github.com/specs-feup/clava-code-transforms/actions/workflows/validate.yml/badge.svg)](https://github.com/specs-feup/clava-code-transforms/actions/workflows/validate.yml) [![Preview](https://github.com/specs-feup/clava-code-transforms/actions/workflows/preview.yml/badge.svg)](https://github.com/specs-feup/clava-code-transforms/actions/workflows/preview.yml) [![Nightly](https://github.com/specs-feup/clava-code-transforms/actions/workflows/nightly.yml/badge.svg)](https://github.com/specs-feup/clava-code-transforms/actions/workflows/nightly.yml)

A set of advanced code transformations for the [Clava C/C++ source-to-source compiler](https://github.com/specs-feup/clava).

This README describes the current worktree; the published npm package may
provide different exports or behavior.

## Development prerequisites

Use Node.js 22.13 or newer within the Node 22 line for development (`nvm use`
reads `.nvmrc`) and a JDK. ESLint 10 requires at least Node 22.13. The existing
test suite has been exercised with OpenJDK 25; the Java bridge is a native Node
module and must be built for the Node and JDK installation in use. Clava also
requires its native AST dumper and a C/C++ compiler. Network access may be
needed on the first run to download Clava's native resources.

In a standalone checkout, install the locked dependencies with `npm ci`, then
run `npm run build`, `npm run check:package`, `npm run typecheck`, `npm run typecheck:test`,
`npm run lint`, and `npm test`. Benchmarks are optional and use the same
prerequisites: `npm run test:bench`. The existing 3D-rendering snapshot has an
outdated header that Jest 30 rejects, so that benchmark currently fails.

The package check inspects an npm dry run for missing exports, declarations or
source-map sources, and for stale generated files. The package includes the
TypeScript sources referenced by its JavaScript and declaration maps.
TypeScript does not remove
outputs for renamed or deleted sources. If the check reports stale files,
`npm run clean:build` deletes `dist` only; rebuild afterward. The check itself
does not delete files. Run it before packing manually, since `npm pack` alone
does not run it.

The pull-request validation workflow uses Node 22 and Temurin JDK 25 to run a
clean install, build, package check, lint, test type-check, and the standard
tests. Benchmarks are not included in that workflow.

Release workflows run the same checks before pushing or publishing. Release
versioning and recovery safeguards are still being modernized; see the
[release workflow review](docs/research/release-workflow-review.md).
Linux workflows use Ubuntu 24.04 because Clava's bundled parser requires
`libxml2.so.2`, which is not available on the Ubuntu 26.04 runner.
POSIX release-script mock tests run on Linux and macOS, not Windows; the release
workflows themselves run on Linux.

The initial ESLint configuration checks a focused set of correctness rules; it
does not yet enforce unused declarations or the TypeScript recommended rules.

Source files live directly under `src/`, with transformation-specific helpers
kept in the same file as their transformation. The published package import
paths remain unchanged.

For current transformation coverage and known limitations, see the
[transformation inventory](docs/research/transformation-inventory.md).
`CallHoister` is not implemented and reports failure. Its test checks that
failure is reported; the constitution's passing smoke-test requirement remains
unmet for this concrete transformation. `CallTreeInliner` reports failure when
a call cannot be inlined, but may have made partial changes;
`MallocHoister` stops before hoisting if its preliminary inlining fails, but
can otherwise generate invalid code or change allocation behavior. See the
[hoister limitations](docs/research/malloc-hoister-limitations.md); no safe
input subset has yet been formally established.
`AllocatorInliner.inlineAllocatorFunction` returns the number of calls actually
inlined; it retains a function if any call fails and rejects unsupported
allocator functions.
`StructFlattener.flattenAll` throws on rebuild failure; `flattenByName` returns
false when the named struct is missing or rebuilding fails. These failure
signals replace previous success-shaped results.

## How to install

This package is [available on NPM](https://www.npmjs.com/package/@specs-feup/clava-code-transforms). Assuming you already have a [Clava-based NPM project](https://github.com/specs-feup/clava-project-template) setup, you can install the latest stable release with:

```bash
npm install @specs-feup/clava-code-transforms@latest
```

The `nightly` tag provides prerelease builds when available:

```bash
npm install @specs-feup/clava-code-transforms@nightly
```

The nightly workflow runs daily at 06:00 UTC or through manual dispatch and
publishes timestamped prereleases under `nightly`. Preview releases use a
separate manual workflow and the `preview` tag. The existing `staging` tag is
historical and is not modified by these workflows. Nightly rejects collisions
and stale source, retains the packed artifact, and verifies both the `nightly`
tag and published artifact integrity. These changes have not yet been verified
in a hosted run. Independent registry publishers can still race with these
checks; see the recovery guidance before retrying an uncertain publish.

Numbered stable releases are manual. The first modernized release targets
`1.9.0`; later releases can select a patch, minor, or major bump. This 1.x
release intentionally includes the approved breaking default-strategy and
failure-reporting changes, an exception to SemVer compatibility expectations.
The user has accepted breaking changes for this release. The workflow enforces
a `1.9.0` minimum, validates and packs the release, pushes a commit and tag,
then publishes under `latest`. Preflight checks published stable versions and
Git tags, rechecks the registry before pushing and publishing, and pushes the
commit and tag atomically. Both channels retain the exact tarball and npm pack
metadata as a workflow artifact for 30 days. Publication failures and failed
registry verification are reported as failures. Hosted verification remains
outstanding; do not treat these workflows as release-ready. The full design and recovery steps are recorded in
[release workflow review](docs/research/release-workflow-review.md).

To recover an uncertain publish, download the original workflow artifact into
`release-artifacts/` and authenticate npm using the normal configured
mechanism; the `gh` CLI must also be authenticated to read repository
information. For a stable release, check out its exact Git tag; for a nightly,
check out the source commit recorded in the artifact. With a clean tracked
worktree, run the matching command:

```bash
GITHUB_REPOSITORY=specs-feup/clava-code-transforms sh scripts/recover-stable.sh
GITHUB_REPOSITORY=specs-feup/clava-code-transforms sh scripts/recover-nightly.sh
```

Run only the command for the affected channel. Recovery verifies the remote
Git state and retained tarball before publishing an absent version; an existing
version is accepted only if its channel and artifact integrity match. If the
artifact is unavailable, the source is stale, or registry state is conflicting
or uncertain, stop and investigate rather than rebuilding or changing tags.

## Available transformations

This package provides the following transformations and analysis passes:

* Flattening transformations
  * Array flattening
  * Struct flattening
* Constant literals transformations
  * Constant folding
  * Constant propagation
* Function-level transformations
  * Inlining and allocator inlining
  * Function outlining
  * Function voidification
  * Function-pointer specialization (experimental)
* Loop-level transformations
  * Loop iteration count annotation
  * Vector reduction simplification
* C/C++ amalgamation

See the [transformation inventory](docs/research/transformation-inventory.md)
for all public exports, test coverage, and known limitations.

### Array flattening

Flattens an N-dimensional array into a single dimension at the function level, for instance:

```C
int sum_matrix(int A[100][100]) {
    int n = 0;
    for (int i = 0; i < 100; i++) {
        for (int j = 0; j < 100; j++) {
            n += A[i][j];
        }
    }
    return n;
}

// is transformed into...
int sum_matrix(int A[10000]) {
    int n = 0; 
    for (int i = 0; i < 100; i++) {
        for (int j = 0; j < 100; j++) {
            n += A[i * 100 + j];
        }
    }
    return n;
}
```

Usage example:

```TypeScript
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { ArrayFlattener } from "@specs-feup/clava-code-transforms/ArrayFlattener";

const fun = Query.search(FunctionJp, { name: "sum_matrix" }).first()!;

const flattener = new ArrayFlattener();
const n = flattener.flattenAllInFunction(fun);

console.log(`Flattened ${n} arrays in function ${fun.name}`);
```

### Struct flattening

`LightStructFlattener` is the default. As a conservative allocation-safety
boundary, it rejects selected functions containing `malloc`, `calloc`,
`realloc`, `aligned_alloc`, or C++ `new` before flattening. It does not
recognize every custom allocator, and its other transformations have known
limitations; review generated code carefully. This changes the previous
default: select the historical strategy explicitly to retain the old behavior.

Flattens a struct variable/ref into separate variables/refs representing their fields, updating function calls and all expressions accordingly. If you use arrays of structs, you must ensure they are 1D (i.e., run the Array Flattening transformation beforehand if you need to):

```C
typedef struct {
    float x;
    float y;
} Point2D;

void foo(Point2D point)  { /*...*/ }

void bar(Point2D *point)  { /*...*/ }

int main() {
    Point2D point;
    Point2D points[2] = {1.0, 2.0, 3.0, 4.0};

    point.x = 40.0;
    points[1].y = 50.0

    foo(point);
    bar(&point);
}

// is transformed into...
void foo(float point_x, float point_y) { /*...*/ }

void bar(float *point_x, float *point_y) { /*...*/ }

int main() {
    float point_x = 1.0;
    float point_y = 2.0;
    float point_x[2] = {1.0, 3.0};
    float point_y[2] = {2.0, 4.0};

    point_x = 40.0;
    points_y[1] = 50.0;

    foo(point_x, point_y);
    bar(&point_x, &point_y);
}
```

Usage example:

```TypeScript
import { StructFlattener } from "@specs-feup/clava-code-transforms/StructFlattener";

const decomp = new StructFlattener();
const structNames = decomp.flattenAll();
```

To explicitly select the historical implementation:

```TypeScript
import { StructFlattener } from "@specs-feup/clava-code-transforms/StructFlattener";
import { LegacyStructDecomposer } from "@specs-feup/clava-code-transforms/LegacyStructDecomposer";

const decomp = new StructFlattener(new LegacyStructDecomposer());
const structNames = decomp.flattenAll();
```

### Same-TU function-pointer specialization

**Experimental:** Safety checks do not cover all C/C++ constructs. Macro
collisions, some calling conventions, and duplicate-definition cases remain
unresolved; inspect and validate the generated code before relying on it.
See the [specialization notes](docs/research/function-pointer-specialization.md).

```TypeScript
import { FunctionPointerSpecializer } from "@specs-feup/clava-code-transforms/FunctionPointerSpecializer";

const specializedCalls = new FunctionPointerSpecializer().specialize();
console.log(`Rewrote ${specializedCalls} eligible call(s)`);
```

The same transformation also supports scoped entry points:

```TypeScript
const specializer = new FunctionPointerSpecializer();

specializer.specializeFile(fileJp);
specializer.specializeFunction(higherOrderFunctionJp);
specializer.specializeCall(concreteCallJp);
```

`specializeFile` limits work to functions and calls in the given file.
`specializeFunction` specializes all eligible calls to that higher-order
function. `specializeCall` validates and specializes only the supplied direct
call. A subsequent invocation may be needed for additional function-pointer
parameters at the same call. If rebuilding fails, the operation throws; earlier
AST changes are not rolled back.

The specializer clones same-translation-unit higher-order functions for
concrete function arguments, removes the specialized parameter, rewrites
eligible calls, and retains the generic function for dynamic or unsafe uses.
It attempts to abstain from escaping, address-taken, equality-sensitive, stored,
variadic, incompatible-signature, special-calling-convention, shadowed-target,
and overloaded-target cases. Concrete target arguments must be function
references, optionally parenthesized; casts on the indirect callee are
rejected. The validation has not yet been exhaustively verified for all
C/C++ constructs.

### Constant folding and propagation

Applies constant folding and propagation to a function, repeatedly, until there are either no more opportunities, or it reaches a maximum number of passes. For instance:

```C
int foo(int a, int b) {
    int c = 1 + 2 + 3;
    int d = a + c;
    int e = c * 2;
    return e + d;
}

// is transformed into...
int foo(int a, int b) {
    int c = 6;
    int d = a + 6;
    int e = 12;
    return 12 + d;
}
```

Usage example:

```TypeScript
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { FoldingPropagationCombiner } from "@specs-feup/clava-code-transforms/FoldingPropagationCombiner";

const fun = Query.search(FunctionJp, { name: "sum_matrix" }).first()!;

const foldProg = new FoldingPropagationCombiner(true);
const nPasses = foldProg.doPassesUntilStop(fun);

// alternatively, specify the minimum and maximum number of passes:
//const nPasses = foldProg.doPassesUntilStop(fun, 3, 20);

console.log(`Applied constant folding and propagation in ${nPasses}`);
```

### Function outlining

Applies function outlining, i.e., it excises a code region into its own function, and replaces the region with a call to that function. For instance:

```C
void foo(int *A) {
    int x = 0;
    #pragma clava begin_outline 
    int y = 5;
    for (int i = 0; i < 100; i++) {
        A[i] = x + y * i;
    }
    #pragma clava end_outline
    A[0] = i;
}

// is transformed into...
void outlined_region(int *A, int x, int *i) {
    int y = 5;
    for ((*i) = 0; (*i) < 100; (*i)++) {
        A[i] = x + y * (*i);
    }
}

void foo(int *A) {
    int x = 0; 
    int i;
    outlined_fun(A, x, &i);
    A[0] = i;
}
```

Usage example:

```TypeScript
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { WrapperStmt } from "@specs-feup/clava/api/Joinpoints.js";
import { Outliner } from "@specs-feup/clava-code-transforms/Outliner";

const start = Query.search(WrapperStmt, { code: "#pragma clava begin_outline" }).first()!;
const end = Query.search(WrapperStmt, { code: "#pragma clava end_outline" }).first()!;

const outliner = new Outliner();
outliner.setDefaultPrefix("outlined_");
outliner.outlineWithName(start, end, "region");
```

### Function voidification

Ensures that a given function returns void, for instance:

```C
int foo(int a, int b) {
    return a + b;
}

// is transformed into...
void foo(int a, int b, int* rtr_val) {
    *rtr_val = a + b;
}
```

Usage example:

```TypeScript
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { Voidifier } from "@specs-feup/clava-code-transforms/Voidifier";

const fun = Query.search(FunctionJp, { name: "foo" }).first()!;

const vf = new Voidifier();
vf.voidify(fun, "rtr_val");
```

### Loop characterization

Not a transformation per se, but an estimator for the number of iterations of a loop, as long as it can be known at compile time:

```C
void static_loop(int *A) {
    for (int i = 0; i < 100; i++) {
        A[i] = A[i] * 2;
    }
}

void dynamic_loop(int *A, int n) {
    for (int i = 0; i < n; i++) {
        A[i] = A[i] * 2;
    }
}
```

Usage example:

```TypeScript
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Loop } from "@specs-feup/clava/api/Joinpoints.js";
import { LoopCharacterizer } from "@specs-feup/clava-code-transforms/LoopCharacterizer";

const lc = new LoopCharacterizer();

for (const loop of Query.search(Loop)) {
    const res = lc.characterize(loop);

    console.log(res);
}
```

With the output, for the first loop:

```json
{
    "isValid": true,
    "inductionVar": "i",
    "boundVar": "imm(100)",
    "incrementVar": "imm(1)",
    "initialVal": 0,
    "bound": 100,
    "increment": 1,
    "op": "+",
    "tripCount": 100
}
```

### C/C++ Amalgamation

Amalgamates all files into a single C/C++ file, plus any necessary user includes:

```TypeScript
import { Amalgamator } from "@specs-feup/clava-code-transforms/Amalgamator";

const amalg = new Amalgamator();
const amalgamatedFileName = "disparity";    // extension is inferred automatically

// By default, it adds the amalgamated file to the current AST
const [amalgamatedFile, userIncludes] = amalg.amalgamate(amalgamatedFileName);

// You can output the amalgamated file + any required include files
amalg.writeAmalgamation(amalgamatedFile, "./disparity-merged", userIncludes);

// You can also update the AST to have only the amalgamated file and the includes
amalg.replaceAstWithAmalgamation(amalgamatedFile, userIncludes);
```
