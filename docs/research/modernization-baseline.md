# Modernization baseline

Recorded before dependency upgrades, 2026-12-22.

## Existing worktree

The worktree was already dirty. Tracked changes included deleted original
workflows and `test/Test*.ts` files; modified configuration (`.gitignore`,
`jest.config.js`, `package.json`, TypeScript and TypeDoc configs); an input
header; and source changes in `AdvancedTransform`, constant folding, array and
legacy struct flattening, and `AllocatorInliner`. Untracked work included the
replacement workflows and tests, documentation and agent guidance, the legacy
compatibility alias, function-pointer input, assessment artifacts, and
`test_stripped_3d.cpp`. These are part of the baseline, not changes to discard.

The 18 public export paths were: `AdvancedTransform`, `AllocatorInliner`,
`Amalgamator`, `ArrayFlattener`, `CallHoister`, `CallTreeInliner`,
`ConstantFolder`, `ConstantPropagator`, `FoldingPropagationCombiner`, `Inliner`,
`LegacyStructDecomposer`, `LightStructFlattener`, `LoopCharacterizer`,
`MallocHoister`, `Outliner`, `ScopeFlattener`, `StructFlattener`, and
`Voidifier`.

## Validation

- Node 22.23.5, OpenJDK 25.0.5.1 and the existing shared installation
  (`@specs-feup/clava` 3.0.33, `@specs-feup/lara` 3.0.14): source and test
  type-checks passed; `CI=true npm test -- --runInBand` passed 13 suites and
  15 tests, with no snapshots or skips. Benchmarks were not run.
- The Java bridge was linked to the Java 25 JVM; setting `JAVA_HOME` alone did
  not change the loaded JVM. A single `Voidifier` test also passed with Java
  21.0.13.1 selected through the library search path; this is not full-suite
  validation on Java 21.
- The shared `/tmp/clang_ast_exe_tls/libLLVM-16.so.1` was truncated and caused
  `SIGBUS` (`0x87`) when loading Clava's AST dumper. For the passing runs,
  `LD_LIBRARY_PATH` pointed to the intact cached LLVM library at
  `/home/tls/.cache/@specs-feup/clava/3.5.2`. The shared file was not modified.
  This workaround is machine-specific, not a package prerequisite.
- The benchmark syntax error and three benchmark joinpoint type errors were
  repaired before the successful test type-check. No benchmark behavior or
  snapshots were validated.

## Standalone installation

An isolated directory outside the workspace was populated with the package
manifest and a freshly generated lockfile. With Node 22.23.5 and OpenJDK
25.0.5.1, `npm ci --no-audit --no-fund --workspaces=false` succeeded. The
locked installation resolves Clava 3.5.3 and LARA 3.5.2, newer than the shared
installation. After copying the source, tests, inputs and configuration into
that directory, both source and test type-checks passed.

With the same machine-specific LLVM workaround, the first standard test run
timed out after 180 seconds without a final result. Both legacy struct tests
passed separately. A second full run, with a 300-second timeout, passed all 13
suites and 15 tests in 78 seconds, with no snapshots or skips. This intermittent
timeout remains worth investigating; benchmarks and release checks were not run.

## Initial lint and type-check gates

The repository previously had no ESLint configuration. An initial flat config
now checks a focused set of correctness rules in JavaScript and TypeScript and
ignores generated output. It does not enforce unused declarations or the
TypeScript recommended preset; those remain lint coverage gaps.

With the locked standalone dependencies, Node 22.23.5 and the LLVM workaround
above, `npm run typecheck`, `npm run typecheck:test`, `npm run lint`, and
`npm test -- --runInBand` all passed; Jest reported 13 suites and 15 tests.
The lint rule for `debugger` was also checked with an intentionally invalid
input, which was rejected.

## Pull-request validation

The new `.github/workflows/validate.yml` installs the lockfile under Node 22
and Temurin JDK 25, then runs the build, lint, test type-check, and standard
tests. Its YAML, triggers, runtime selections, permissions, and required steps
were checked locally. On Node 22.23.5, the build, lint, and test type-check
passed; the standard suite passed 13 suites and 15 tests using the shared
installation and the LLVM workaround above. These checks do not prove that the
hosted workflow's fresh install and native-resource download will succeed; its
first GitHub Actions run is still required. Benchmarks were not run.

## Platform-first validation

On 2026-12-22, a standalone copy of the current worktree was created outside
the parent workspace, without its `node_modules`, generated build output, or
Git metadata. The first `npm ci` failed: the repository lockfile still
described pre-upgrade versions. The lockfile was regenerated in that copy with
`npm install --package-lock-only --ignore-scripts --no-audit --no-fund
--workspaces=false`, then `npm ci --no-audit --no-fund --workspaces=false`
succeeded. The validated lockfile was copied back after checking that the
source manifest and old lockfile had not changed concurrently.

With Node 22.23.5, npm 10.9.9, OpenJDK 25.0.5.1, GCC/G++ 15.2.0, Clava
3.5.3, LARA 3.5.2, TypeScript 6.0.2, and Jest 30.5.2, the following passed:

- `npm run build`, `npm run typecheck`, `npm run typecheck:test`, and
  `npm run lint`.
- `CI=true npm test -- --runInBand`: 23 suites and 117 tests; no skips.
- The README array-flattening example, type-checked and run using the built
  package's public export on its documented input.

The tests used the machine-specific `LD_LIBRARY_PATH` workaround described
above; dependencies resolved from the standalone copy, not the parent workspace.
The install reported deprecated transitive `glob` packages, and Java emitted
an `Unsafe` deprecation warning. Benchmarks, hosted workflows, and release
publication were not run. The experimental function-pointer safety gaps and
the unimplemented `CallHoister` smoke-test gap remain open.

## Focused validation and package contents

On 2026-12-22, shared test input setup was changed to fail explicitly when
Clava cannot rebuild its program. Focused checks exercise that failure and
named-struct rebuild failure. On Node 22 with the machine-specific LLVM
workaround above, the standard suite passed 24 suites and 123 tests; lint and
both source and test type-checks passed.

`npm run check:package` checks an npm dry run against current source modules
and public export targets, including declarations. It is included in pull
request and release validation, but not automatically in `npm pack`. A build
into an isolated, initially empty output directory passed for 20 modules and
19 public exports. The existing local `dist/src` contained 176 stale generated
files and failed the check; those files were not removed. The check does not
establish runtime behavior, published artifact integrity, or release readiness.

The package now includes the TypeScript sources referenced by its JavaScript
and declaration maps; the package check verifies those references. An isolated
copy built with Node 22 and shared Clava 3.5.3/LARA 3.5.2 dependencies passed
the package check and produced a tarball. In a separate offline consumer,
all 19 named public imports type-checked and loaded after initializing the
Clava weaver, and all 40 extracted source maps resolved to packaged files.
This checks imports, not transformation semantics or published artifact
integrity. `npm run clean:build` was verified in the isolated copy: it removes
`dist` while preserving unrelated output. The original build output remains
untouched.

## Release gate after plan split

On 2026-12-22, a clean-output copy using the existing Node 22 dependencies ran
`CI=true sh scripts/validate-release.sh`. Build, package check, lint, test
type-check and all 24 standard suites (140 tests) passed with the documented
machine-specific LLVM workaround. A real npm-packed tarball passed the retained
artifact metadata and integrity check. This was not a fresh dependency install,
hosted workflow run, real Git push, or npm publication. After the approved major
release policy was added, all 65 focused package, release and recovery tests,
lint and test type-check passed again.
