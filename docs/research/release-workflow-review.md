# Release workflow review

Reviewed 2026-12-22. Registry observations are a snapshot, not assumptions that
future runs may reuse; the workflows must query the registry at release time.
The default GitHub branch is currently `master`.

## Pre-change state

- The working tree deletes the three tracked `*-on-main.yml` workflows and
  contains untracked replacements: `nightly.yml`, `preview.yml`, and
  `release.yml`. Preserve these changes; deploying both sets would create
  competing publishers. The tracked workflows use Node 18. Their historical
  scripts reference `publish.js`, which is not present in the current tree or
  in the checked-out commit.
- The replacement workflows use Node 20. Nightly runs daily at 06:00 UTC and
  on manual dispatch, temporarily versions the package with a second-resolution
  timestamp, builds, and publishes to `nightly`. It does not run the remaining
  validation gates or protect against collisions, stale runs, or manual
  dispatches on another branch.
- Preview and stable runs are manual. Both run `npm version` and push version
  commits and Git tags before building or publishing. A failed build or publish
  can therefore leave a Git release without a corresponding npm version.
  Neither workflow runs the remaining validation gates. Preview publishes to
  `preview`; stable publishes to `latest`.
- `package.json` and both root version fields in `package-lock.json` say
  `1.2.0`. The public registry already has stable `1.2.1` under `latest`.
  Therefore a patch bump from this worktree would collide with an immutable
  published version. The `gitHead` recorded for `1.2.1` is not present in the
  local Git object database; this alone does not establish why. Investigate its
  provenance before any actual release rather than reusing its version or tag.
- The public `nightly` tag points to `1.0.1-nightly.202504250452.47`. The
  public `staging` tag points to `1.0.1-staging.202505290258.34`; no `preview`
  tag was returned. README describes `staging`, whereas the replacement
  workflow publishes `preview`. Preserve the existing `preview` workflow
  behavior and leave `staging` untouched unless a separate change is approved.
  Documentation must distinguish these channels rather than imply they are the
  same.

## Implementation status

The replacement workflows now select Node 22 and JDK 25 and run
`scripts/validate-release.sh` on the versioned tree before any Git push or npm
publication. The script runs build, a package-content check, lint, test
type-check, and standard tests, and stops at the first failure. Local tests
simulate each gate failure without calling Git or the registry. Preview still
publishes the `preview` tag.

Nightly preparation and publication query registry tags and versions, reject
collisions and channel regression, recheck the default-branch head, retain the
packed tarball and metadata, and verify both the resulting tag and artifact
integrity. Recovery checks the recorded source commit and remote branch and
either publishes the retained absent version or verifies an existing one.
Registry errors and uncertain state fail visibly. These paths are locally
tested; hosted execution remains unverified.

Stable preflight now checks the candidate against `latest`, all published
stable versions, and local and remote Git tags. The push uses atomic updates
with expected branch and absent-tag leases; isolated Git tests cover stale
heads and tag collisions. Stable publication fails visibly when npm reports an
error instead of assuming an existing version is the intended artifact.
Registry state is rechecked before Git push and before publication. The exact
tarball and npm pack metadata are retained for 30 days; publication verifies
the registry's integrity and `latest`. Recovery checks the remote tag and
branch before publishing an absent version or verifying an existing one.
Hosted verification remains pending; the user has accepted breaking changes.
Passing validation alone does not make the release process safe. All channels
rely on coordinated publishers: npm
dist-tag updates have no compare-and-swap, so external publishers can race the
checks.

## Migration design

1. Use Node 22 and install from the lockfile. On the default branch, run clean
   install, build, lint, test type-check, and the standard tests before any
   publication or Git push. Reject manual release or nightly runs on other
   branches. Verify the checked-out source is still the expected remote default
   branch head before performing irreversible work.
2. Serialize all three workflows that mutate npm or Git with one shared
   concurrency group and do not cancel the running job. GitHub Actions
   concurrency is not a FIFO queue: pending jobs may be replaced, and this
   mechanism does not exclude external publishers. Restrict registry writes to
   the coordinated release process or explicitly coordinate any manual
   maintenance. Fail stale runs rather than relying on queue order. npm and Git
   have no joint transaction, and npm dist-tag updates have no compare-and-swap;
   independent external writes can still race with a check.
3. Generate an uncommitted nightly prerelease version uniquely identifying the
   workflow run and attempt. Check registry availability and the current
   `nightly` before publishing; do not treat network, authorization, or
   ambiguous registry errors as “version missing.” Reject an older run or a
   candidate that would regress the channel. The comparison must handle the
   currently published historical nightly version during the first migration,
   not assume it follows the new numbering scheme. Do not modify `latest`,
   `preview`, `staging`, or Git for a nightly.
4. For a numbered release, select the explicit first target `1.9.0` or calculate
   the requested patch, minor, or major version without silently changing the
   requested bump. Compare it with all
   published stable versions and check the Git tag: refuse a collision, a
   conflicting tag, or a version that would make `latest` regress. In
   particular, do not release `1.2.1` from this worktree. The user chose
   `1.9.0` for the documented breaking default and failure-reporting changes,
   accepting an exception to SemVer compatibility expectations; the preparation
   script requires at least `1.9.0`. The user accepts breaking changes for this
   release. Ensure manifest,
   lockfile, Git commit/tag, and packed tarball all identify the same version
   and source. Validate the versioned tree and retain the exact packed tarball
   and its integrity metadata for retry.
5. After validation, atomically push the version commit and its specific tag
   together, failing if the branch has advanced or the remote rejects the
   update; do not use an unrestricted `--follow-tags` push. Then publish the
   retained tarball and verify the npm version, artifact integrity, and
   `latest`. Publishing must not occur if validation or the Git push fails.
   The workflow must fail visibly when any result cannot be verified.
6. Preserve preview's manual bump options and `preview` channel while applying
   the same gates and shared serialization. Do not repoint or delete the
   historical `staging` tag as a side effect.

## Recovery procedure

- **Validation or preflight failure:** no Git or registry change is expected.
  Fix the reported problem and start a fresh run. Resolve the existing `1.2.1`
  provenance and choose an appropriate non-conflicting version before the
  first numbered release.
- **Atomic Git push rejected or failed:** check the remote branch and tag
  explicitly before retrying. Do not publish until both identify the validated
  release commit. If the branch advanced, restart from the new head rather
  than forcing a push or replacing a tag.
- **Git push succeeded, publish failed or its response was lost:** restore the
  original workflow artifact to `release-artifacts/`, check out its release
  tag, and run `GITHUB_REPOSITORY=<owner>/<repo> sh scripts/recover-stable.sh`
  with normal npm authentication. The script checks remote Git state, then
  publishes only if the version is absent; otherwise it verifies the exact
  retained tarball and channel. Conflicts or uncertain responses require
  investigation. Never overwrite an immutable version or Git tag.
  Alternatively, dispatch the **Recover Stable Release** workflow with the
  release tag, original run ID and attempt. It checks the original workflow
  provenance, retrieves the retained artifact, and runs the current recovery
  scripts against the unchanged tagged release checkout.
- **Publish succeeded but tag verification failed:** inspect the exact
  version, artifact integrity, all stable versions, and current dist-tags.
  Only after confirming the artifact and coordinated publisher state should a
  maintainer repair a tag; never move `latest` to an older stable version or
  change `staging` implicitly. If the retained artifact is unavailable, stop
  and investigate rather than assuming a rebuilt package is identical.
- **Nightly retry or stale run:** restore the original artifact, check out its
  recorded source commit, and run
  `GITHUB_REPOSITORY=<owner>/<repo> sh scripts/recover-nightly.sh`. It refuses
  an advanced default branch, conflicting channel or artifact, and uncertain
  registry state. An existing version is verified, never republished; an absent
  version must pass a fresh preflight before the retained tarball is published.
  Older coordinated runs must not retag a newer nightly.

Implementation must exercise these paths against a fake registry and isolated
Git repositories, without real publishing, tag pushes, or release credentials.
