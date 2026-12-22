# Dependency upgrade inventory

## Final selection

The earlier candidate table below is historical. The validated lockfile now
selects TypeScript 6.0.2 (via `@typescript/typescript6`), ESLint 10.17.0,
Clava 3.5.3 and LARA 3.5.2. TypeScript 7 remains blocked by the declared peer
ranges described below. ESLint 10 requires Node 22.13 or newer on the Node 22
line, so development uses Node 22.13+; the standalone validation used 22.23.5.
The package runtime engine remains Node 22. `npm ls --depth=0` passed in the
workspace; the clean standalone installation and full validation are recorded
in [the baseline](modernization-baseline.md).

Registry metadata checked 2026-12-22. The locked column is the standalone
install, not the older shared workspace installation. Candidate versions
satisfy the published direct peer and Node constraints described below; they
still require installation, build, and runtime validation as compatible groups.

| Direct dependency | Locked | Latest | Candidate |
|---|---:|---:|---:|
| `@specs-feup/clava` | 3.5.3 | 3.5.3 | 3.5.3 |
| `@specs-feup/lara` | 3.5.2 | 3.5.2 | 3.5.2 |
| `chalk` | 5.6.2 | 6.0.1 | 6.0.1 |
| `@jest/globals` | 29.7.0 | 30.5.2 | 30.5.2 |
| `@specs-feup/clava-visualization` | 1.0.5 | 1.0.5 | 1.0.5 |
| `@types/jest` | 29.5.14 | 30.0.0 | 30.0.0 |
| `@typescript-eslint/eslint-plugin` | 7.18.0 | 8.77.0 | 8.77.0 |
| `@typescript-eslint/parser` | 7.18.0 | 8.77.0 | 8.77.0 |
| `cross-env` | 7.0.3 | 10.1.0 | 10.1.0 |
| `eslint` | 8.57.1 | 10.17.0 | 9.39.5 |
| `eslint-config-prettier` | 9.1.2 | 10.2.0 | 10.2.0 |
| `eslint-plugin-jest` | 28.14.0 | 29.18.3 | 29.18.3 |
| `eslint-plugin-tsdoc` | 0.2.17 | 0.5.4 | 0.5.4 |
| `jest` | 29.7.0 | 30.5.2 | 30.5.2 |
| `ts-jest` | 29.4.15 | 29.4.15 | 29.4.15 |
| `typedoc` | 0.26.11 | 0.28.20 | 0.28.20 |
| `typescript` | 5.6.3 | 7.1.2 | 6.0.3 |

## Compatibility constraints

- Clava 3.5.3 depends on LARA `~3.5.0`; locked LARA 3.5.2 satisfies it.
  `clava-visualization` 1.0.5 depends on Clava `^3.0.5`. The clean
  installation compiled and passed the standard suite on retry; see the
  [baseline](modernization-baseline.md) for the initial timeout.
- TypeScript 7.1.2 is not a compatible target with the latest observed
  `ts-jest` (peer `<7`), TypeDoc (peer through `6.0.x`), or
  `@typescript-eslint` (peer `<6.1`). TypeScript 6.0.3 satisfies those
  declared ranges but has not been tested with this project.
- ESLint 10.17.0 requires Node `^22.13.0` on the Node 22 line. The package
  currently declares the whole Node 22 line, so selecting ESLint 10 would
  require narrowing that support. ESLint 9.39.5 is the latest observed 9.x
  release and is the candidate for retaining Node 22 support.
- Latest Jest and `@jest/globals` support Node 22; `ts-jest` 29.4.15 declares
  Jest 29 or 30 support. Upgrade and validate those packages as a group rather
  than assuming peer metadata proves compatibility.
- Latest Chalk requires Node 22 or newer; latest `cross-env` requires Node 20
  or newer. The latest versions of the other listed plugins declare Node 22
  support where they specify an engine. An absent engine declaration is not
  evidence of runtime compatibility.

No upgrade has been verified beyond the versions already selected by the
lockfile. Check the final peer graph, actual engines and full validation after
choosing targets.

An isolated TypeScript 6.0.3 experiment compiled source and test types after
adding explicit Node and Jest ambient types. However, the existing TypeDoc
0.26.11 requires TypeScript 4.6 through 5.6, and `npm ls` reported an invalid
peer graph. Upgrade TypeDoc and TypeScript as a compatible group; a successful
install alone does not establish peer compatibility. The experiment was not
applied to the repository.
