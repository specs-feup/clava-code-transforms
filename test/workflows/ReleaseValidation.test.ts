import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const checks = [
    "run build",
    "run check:package",
    "run lint",
    "run typecheck:test",
    "test -- --runInBand",
];
const script = path.resolve("scripts/validate-release.sh");
const describePosix = process.platform === "win32" ? describe.skip : describe;

describe("release validation", () => {
    let tempDir: string;
    let callsFile: string;

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-release-validation-"));
        callsFile = path.join(tempDir, "calls");
        fs.writeFileSync(
            path.join(tempDir, "npm"),
            '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS_FILE"\n' +
                '[ "$*" != "${FAIL_GATE:-}" ] || exit 23\n',
            { mode: 0o755 },
        );
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    function runValidation(failGate = "") {
        const result = spawnSync("sh", [script], {
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                CALLS_FILE: callsFile,
                FAIL_GATE: failGate,
            },
            encoding: "utf8",
        });
        if (result.error) {
            throw result.error;
        }
        return {
            status: result.status,
            calls: fs.existsSync(callsFile)
                ? fs.readFileSync(callsFile, "utf8").trim().split("\n")
                : [],
        };
    }

    it("runs every required gate in order", () => {
        expect(runValidation()).toEqual({ status: 0, calls: checks });
    });

    it.each(checks)("stops immediately when %s fails", (gate) => {
        expect(runValidation(gate)).toEqual({
            status: 23,
            calls: checks.slice(0, checks.indexOf(gate) + 1),
        });
    });

    it.each(["nightly.yml", "preview.yml", "release.yml"])(
        "%s validates after installation and before any push or publish",
        (workflow) => {
            const text = fs.readFileSync(path.join(".github/workflows", workflow), "utf8");
            const install = text.indexOf("run: npm ci");
            const validate = text.indexOf("run: sh scripts/validate-release.sh");
            const push = workflow === "release.yml"
                ? text.indexOf("run: sh scripts/push-stable.sh")
                : text.indexOf("git push");
            const publish = workflow === "release.yml"
                ? text.indexOf("run: sh scripts/publish-stable.sh")
                : workflow === "nightly.yml"
                    ? text.indexOf("run: sh scripts/publish-nightly.sh")
                    : text.indexOf("npm publish");

            expect(install).toBeGreaterThanOrEqual(0);
            expect(validate).toBeGreaterThan(install);
            expect(publish).toBeGreaterThan(validate);
            if (push !== -1) {
                expect(push).toBeGreaterThan(validate);
                expect(publish).toBeGreaterThan(push);
            }
            expect(text).not.toMatch(/continue-on-error\s*:/);
        },
    );

    it("serializes release channels and verifies the default branch", () => {
        for (const workflow of ["nightly.yml", "preview.yml", "release.yml"]) {
            const text = fs.readFileSync(path.join(".github/workflows", workflow), "utf8");
            expect(text).toMatch(/group:\s*clava-code-transforms-release/);
            expect(text).toMatch(/cancel-in-progress:\s*false/);
            expect(text).toMatch(/Verify default branch/);
        }
    });

    it.each(["nightly.yml", "release.yml"])(
        "%s retains its packed artifact before irreversible operations",
        (workflow) => {
            const text = fs.readFileSync(path.join(".github/workflows", workflow), "utf8");
            const pack = text.indexOf("npm pack --pack-destination release-artifacts --json");
            const retain = text.indexOf("uses: actions/upload-artifact@v4");
            const publish = text.indexOf(workflow === "release.yml"
                ? "run: sh scripts/publish-stable.sh"
                : "run: sh scripts/publish-nightly.sh");
            expect(pack).toBeGreaterThanOrEqual(0);
            expect(retain).toBeGreaterThan(pack);
            expect(publish).toBeGreaterThan(retain);
            if (workflow === "release.yml") {
                expect(text.indexOf("run: sh scripts/push-stable.sh")).toBeGreaterThan(retain);
            }
        },
    );

    it("protects nightly and stable channel versioning", () => {
        expect(fs.existsSync("scripts/prepare-nightly.sh")).toBe(true);
        expect(fs.existsSync("scripts/check-nightly.mjs")).toBe(true);
        expect(fs.existsSync("scripts/prepare-stable.mjs")).toBe(true);
        expect(fs.existsSync("scripts/push-stable.sh")).toBe(true);
        expect(fs.existsSync("scripts/publish-stable.sh")).toBe(true);

        const nightly = fs.readFileSync("scripts/publish-nightly.sh", "utf8");
        expect(nightly).toContain("scripts/check-nightly.mjs preflight");
        expect(nightly).toContain("scripts/check-nightly.mjs verify");
        expect(nightly).not.toMatch(/npm publish[^\n]*\|\|/);

        const stable = fs.readFileSync("scripts/check-stable.mjs", "utf8");
        expect(stable).toContain('dist-tags.latest');
        expect(stable).toContain("published.includes(candidate)");
    });
});

describePosix("nightly release preflight", () => {
    const script = path.resolve("scripts/check-nightly.mjs");
    const candidate = "1.2.0-nightly.20261222140000.100.1";
    let tempDir: string;

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-nightly-"));
        fs.writeFileSync(
            path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: "1.2.0" }),
        );
        fs.writeFileSync(
            path.join(tempDir, "npm"),
            [
                "#!/bin/sh",
                'printf "%s\\n" "$*" >> "$CALLS_FILE"',
                "case \"$*\" in",
                '  "view @example/transforms dist-tags --json")',
                '    [ "${FAIL_TAGS:-}" != "1" ] || exit 23',
                '    if [ -f "$PUBLISHED_FILE" ]; then',
                '      printf "%s\\n" "$PUBLISHED_TAGS"',
                "    else",
                '      printf "%s\\n" "$REGISTRY_TAGS"',
                "    fi ;;",
                '  "view @example/transforms versions --json")',
                '    [ "${FAIL_VERSIONS:-}" != "1" ] || exit 23',
                '    if [ -f "$PUBLISHED_FILE" ]; then printf "%s\\n" "$PUBLISHED_VERSIONS"; else printf "%s\\n" "$REGISTRY_VERSIONS"; fi ;;',
                '  "view @example/transforms@"*" dist.integrity --json")',
                '    printf "%s\\n" "$PUBLISHED_INTEGRITY" ;;',
                '  "publish ./release-artifacts/package.tgz --tag nightly --access public")',
                '    [ "${FAIL_PUBLISH:-}" != "1" ] || exit 23',
                '    : > "$PUBLISHED_FILE" ;;',
                '  "--no-git-tag-version version "*) exit 0 ;;',
                '  *) echo "Unexpected npm command: $*" >&2; exit 24 ;;',
                "esac",
                "",
            ].join("\n"),
            { mode: 0o755 },
        );
        fs.writeFileSync(path.join(tempDir, "gh"), '#!/bin/sh\nprintf "main\\n"\n', { mode: 0o755 });
        fs.writeFileSync(
            path.join(tempDir, "git"),
            '#!/bin/sh\ncase "$*" in\n' +
                '  "fetch --quiet origin refs/heads/main") exit 0 ;;\n' +
                '  "rev-parse HEAD") printf "%s\\n" "$SOURCE_HEAD" ;;\n' +
                '  "rev-parse --verify HEAD^{commit}") printf "%s\\n" "$SOURCE_HEAD" ;;\n' +
                '  "rev-parse FETCH_HEAD") printf "%s\\n" "$REMOTE_HEAD" ;;\n' +
                '  "diff --quiet"|"diff --cached --quiet") exit 0 ;;\n' +
                '  *) exit 24 ;;\nesac\n',
            { mode: 0o755 },
        );
        fs.mkdirSync(path.join(tempDir, "scripts"));
        fs.copyFileSync(script, path.join(tempDir, "scripts/check-nightly.mjs"));
        fs.copyFileSync(path.resolve("scripts/check-release-artifact.mjs"), path.join(tempDir, "scripts/check-release-artifact.mjs"));
        fs.mkdirSync(path.join(tempDir, "release-artifacts"));
        fs.writeFileSync(path.join(tempDir, "release-artifacts/package.tgz"), "nightly fixture");
        fs.writeFileSync(path.join(tempDir, "release-artifacts/source-commit.txt"), "current\n");
        fs.writeFileSync(path.join(tempDir, "release-artifacts/pack.json"), JSON.stringify([{
            name: "@example/transforms",
            version: candidate,
            filename: "package.tgz",
            integrity: `sha512-${createHash("sha512").update("nightly fixture").digest("base64")}`,
        }]));
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    function run(command: string, args: string[], env: Record<string, string>) {
        const result = spawnSync(command, args, {
            cwd: tempDir,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                REGISTRY_TAGS: JSON.stringify({ nightly: "1.0.1-nightly.202504250452.47" }),
                REGISTRY_VERSIONS: JSON.stringify(["1.2.0"]),
                PUBLISHED_TAGS: JSON.stringify({ nightly: candidate }),
                PUBLISHED_VERSIONS: JSON.stringify(["1.2.0", candidate]),
                PUBLISHED_INTEGRITY: JSON.stringify(`sha512-${createHash("sha512").update("nightly fixture").digest("base64")}`),
                PUBLISHED_FILE: path.join(tempDir, "published"),
                CALLS_FILE: path.join(tempDir, "calls"),
                SOURCE_HEAD: "current",
                REMOTE_HEAD: "current",
                GITHUB_REPOSITORY: "example/transforms",
                GITHUB_REF: "refs/heads/main",
                ...env,
            },
        });
        if (result.error) {
            throw result.error;
        }
        return result;
    }

    function check(mode: string, env: Record<string, string>) {
        return run(process.execPath, [script, mode, candidate, "release-artifacts/package.tgz"], env);
    }

    it("accepts a new nightly after the historical channel version", () => {
        expect(check("preflight", {}).status).toBe(0);
    });

    it.each([
        ["newer channel", { REGISTRY_TAGS: JSON.stringify({ nightly: "1.2.0-nightly.20261222150000.101.1" }) }],
        ["existing version", { REGISTRY_VERSIONS: JSON.stringify([candidate]) }],
        ["unrecognized channel", { REGISTRY_TAGS: JSON.stringify({ nightly: "1.2.0-preview.1" }) }],
        ["registry failure", { FAIL_TAGS: "1" }],
        ["version lookup failure", { FAIL_VERSIONS: "1" }],
        ["malformed registry data", { REGISTRY_TAGS: "not-json" }],
    ])("refuses %s without publishing", (_reason, env) => {
        expect(check("preflight", env).status).not.toBe(0);
    });

    it("verifies the published channel points to the exact candidate", () => {
        expect(check("verify", {
            REGISTRY_TAGS: JSON.stringify({ nightly: candidate }),
        }).status).toBe(0);
        expect(check("verify", {}).status).not.toBe(0);
    });

    it("preflights the generated version before changing package metadata", () => {
        const result = run("sh", [path.resolve("scripts/prepare-nightly.sh")], {
            GITHUB_RUN_ID: "100",
            GITHUB_RUN_ATTEMPT: "2",
        });
        expect(result.status).toBe(0);
        const calls = fs.readFileSync(path.join(tempDir, "calls"), "utf8");
        expect(calls).toMatch(/--no-git-tag-version version 1\.2\.0-nightly\.\d{14}\.100\.2/);
    });

    it("does not change package metadata if the registry preflight fails", () => {
        const result = run("sh", [path.resolve("scripts/prepare-nightly.sh")], {
            GITHUB_RUN_ID: "100",
            FAIL_TAGS: "1",
        });
        expect(result.status).not.toBe(0);
        const calls = fs.readFileSync(path.join(tempDir, "calls"), "utf8");
        expect(calls).not.toContain("--no-git-tag-version version");
    });

    it.each([
        ["non-default branch", { GITHUB_REF: "refs/heads/topic" }, false, 1],
        ["stale source", { REMOTE_HEAD: "newer" }, false, 1],
        ["publish failure", { FAIL_PUBLISH: "1" }, true, 23],
        ["tag verification failure", { PUBLISHED_TAGS: "{}" }, true, 1],
        ["successful publish", {}, true, 0],
    ])("%s is handled without a success-shaped fallback", (_reason, env, publishExpected, status) => {
        fs.writeFileSync(
            path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: candidate }),
        );
        const result = run("sh", [path.resolve("scripts/publish-nightly.sh")], env);
        const callsFile = path.join(tempDir, "calls");
        const calls = fs.existsSync(callsFile) ? fs.readFileSync(callsFile, "utf8") : "";

        expect(calls.includes("publish ./release-artifacts/package.tgz --tag nightly --access public")).toBe(publishExpected);
        expect(result.status).toBe(status);
        if (_reason === "successful publish") {
            expect(calls.trim().split("\n")).toEqual([
                "view @example/transforms dist-tags --json",
                "view @example/transforms versions --json",
                "publish ./release-artifacts/package.tgz --tag nightly --access public",
                "view @example/transforms dist-tags --json",
                `view @example/transforms@${candidate} dist.integrity --json`,
            ]);
        }
    });

    it("recovers an absent nightly using its retained artifact", () => {
        const result = run("sh", [path.resolve("scripts/recover-nightly.sh")], {});
        expect(result.status).toBe(0);
        expect(fs.readFileSync(path.join(tempDir, "calls"), "utf8"))
            .toContain("publish ./release-artifacts/package.tgz --tag nightly");
    });

    it("verifies an existing nightly without publishing it again", () => {
        fs.writeFileSync(path.join(tempDir, "published"), "");
        const result = run("sh", [path.resolve("scripts/recover-nightly.sh")], {});
        expect(result.status).toBe(0);
        expect(fs.readFileSync(path.join(tempDir, "calls"), "utf8")).not.toContain("publish ");
    });

    it.each([
        ["a stale source commit", { REMOTE_HEAD: "newer" }, false],
        ["an uncertain registry lookup", { FAIL_VERSIONS: "1" }, false],
        ["a conflicting published artifact", { PUBLISHED_INTEGRITY: JSON.stringify("sha512-conflict") }, true],
    ])("refuses recovery for %s", (_reason, env, published) => {
        if (published) fs.writeFileSync(path.join(tempDir, "published"), "");
        const result = run("sh", [path.resolve("scripts/recover-nightly.sh")], env);
        expect(result.status).not.toBe(0);
        const calls = fs.existsSync(path.join(tempDir, "calls")) ? fs.readFileSync(path.join(tempDir, "calls"), "utf8") : "";
        expect(calls).not.toContain("publish ");
    });
});

describePosix("stable publication", () => {
    let tempDir: string;

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-stable-publish-"));
        fs.writeFileSync(
            path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: "2.0.0" }),
        );
        fs.mkdirSync(path.join(tempDir, "release-artifacts"));
        fs.writeFileSync(path.join(tempDir, "release-artifacts/package.tgz"), "fixture");
        fs.writeFileSync(path.join(tempDir, "release-artifacts/pack.json"), JSON.stringify([{
            name: "@example/transforms",
            version: "2.0.0",
            filename: "package.tgz",
            integrity: `sha512-${createHash("sha512").update("fixture").digest("base64")}`,
        }]));
        fs.writeFileSync(
            path.join(tempDir, "npm"),
            '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS_FILE"\ncase "$*" in\n' +
                '  "view @example/transforms dist-tags.latest --json") ' +
                'if [ -f "${PUBLISHED_FILE:-}" ]; then printf "%s\\n" "$PUBLISHED_LATEST"; else printf "%s\\n" "$LATEST"; fi ;;\n' +
                '  "view @example/transforms versions --json") ' +
                'if [ -f "${PUBLISHED_FILE:-}" ]; then printf "%s\\n" "$PUBLISHED_VERSIONS"; else printf "%s\\n" "$VERSIONS"; fi ;;\n' +
                '  "view @example/transforms@2.0.0 dist.integrity --json") printf "%s\\n" "$PUBLISHED_INTEGRITY" ;;\n' +
                '  "publish "*) [ "${PUBLISH_STATUS:-0}" = "0" ] || exit "$PUBLISH_STATUS"; : > "$PUBLISHED_FILE" ;;\n' +
                '  *) exit 24 ;;\nesac\n',
            { mode: 0o755 },
        );
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it("does not mistake a failed publish for success when a version exists", () => {
        const callsFile = path.join(tempDir, "calls");
        const result = spawnSync("sh", [path.resolve("scripts/publish-stable.sh")], {
            cwd: tempDir,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                PUBLISH_STATUS: "23",
                CALLS_FILE: callsFile,
                LATEST: JSON.stringify("1.1.0"),
                VERSIONS: JSON.stringify(["1.1.0"]),
            },
        });
        if (result.error) {
            throw result.error;
        }
        expect(result.status).toBe(23);
        expect(fs.readFileSync(callsFile, "utf8").trim().split("\n")).toEqual([
            "view @example/transforms dist-tags.latest --json",
            "view @example/transforms versions --json",
            "publish ./release-artifacts/package.tgz --tag latest --access public",
        ]);
    });

    it("refuses publication when a newer stable version appears", () => {
        const callsFile = path.join(tempDir, "calls");
        const result = spawnSync("sh", [path.resolve("scripts/publish-stable.sh")], {
            cwd: tempDir,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                CALLS_FILE: callsFile,
                LATEST: JSON.stringify("1.1.0"),
                VERSIONS: JSON.stringify(["1.1.0", "2.0.1"]),
            },
        });
        if (result.error) throw result.error;
        expect(result.status).not.toBe(0);
        expect(fs.readFileSync(callsFile, "utf8")).not.toContain("publish ");
    });

    it.each([
        ["matching registry metadata", JSON.stringify("2.0.0"), JSON.stringify(`sha512-${createHash("sha512").update("fixture").digest("base64")}`), 0],
        ["incorrect latest tag", JSON.stringify("1.1.0"), JSON.stringify(`sha512-${createHash("sha512").update("fixture").digest("base64")}`), 1],
        ["different registry artifact", JSON.stringify("2.0.0"), JSON.stringify("sha512-conflict"), 1],
    ])("checks %s after publication", (_reason, latest, integrity, status) => {
        const result = spawnSync("sh", [path.resolve("scripts/publish-stable.sh")], {
            cwd: tempDir,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                CALLS_FILE: path.join(tempDir, "calls"),
                PUBLISHED_FILE: path.join(tempDir, "published"),
                LATEST: JSON.stringify("1.1.0"),
                VERSIONS: JSON.stringify(["1.1.0"]),
                PUBLISHED_LATEST: latest,
                PUBLISHED_VERSIONS: JSON.stringify(["1.1.0", "2.0.0"]),
                PUBLISHED_INTEGRITY: integrity,
            },
        });
        if (result.error) throw result.error;
        expect(result.status).toBe(status);
    });
});

describePosix("stable version preparation", () => {
    let tempDir: string;

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-stable-preflight-"));
        fs.writeFileSync(
            path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: "1.2.0" }),
        );
        fs.writeFileSync(
            path.join(tempDir, "npm"),
            [
                "#!/bin/sh",
                'printf "npm %s\\n" "$*" >> "$CALLS_FILE"',
                'case "$*" in',
                '  "view @example/transforms dist-tags.latest --json") printf "%s\\n" "$LATEST" ;;',
                '  "view @example/transforms versions --json")',
                '    [ "${FAIL_REGISTRY:-}" != "1" ] || exit 23',
                '    printf "%s\\n" "$VERSIONS" ;;',
                '  "version "*) exit 0 ;;',
                '  *) exit 24 ;;',
                "esac",
                "",
            ].join("\n"),
            { mode: 0o755 },
        );
        fs.writeFileSync(
            path.join(tempDir, "git"),
            '#!/bin/sh\nprintf "git %s\\n" "$*" >> "$CALLS_FILE"\n' +
                'case "$1" in show-ref) exit "${LOCAL_TAG_STATUS:-1}" ;; ' +
                'ls-remote) exit "${REMOTE_TAG_STATUS:-2}" ;; esac\nexit 24\n',
            { mode: 0o755 },
        );
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    function prepare(env: Record<string, string>, bump = "1.9.0") {
        const callsFile = path.join(tempDir, "calls");
        const result = spawnSync(process.execPath, [path.resolve("scripts/prepare-stable.mjs"), bump], {
            cwd: tempDir,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: `${tempDir}${path.delimiter}${process.env.PATH}`,
                CALLS_FILE: callsFile,
                LATEST: JSON.stringify("1.2.0"),
                VERSIONS: JSON.stringify(["1.2.0", "1.3.0-nightly.1.1.1"]),
                ...env,
            },
        });
        if (result.error) {
            throw result.error;
        }
        return {
            status: result.status,
            calls: fs.existsSync(callsFile) ? fs.readFileSync(callsFile, "utf8") : "",
        };
    }

    it("prepares the 1.9.0 target without treating prereleases as stable", () => {
        const result = prepare({});
        expect(result.status).toBe(0);
        expect(result.calls).toContain("npm version 1.9.0 -m chore: release %s");
    });

    it.each(["patch", "minor"])("refuses a %s release below the 1.9.0 minimum", (bump) => {
        const result = prepare({}, bump);
        expect(result.status).not.toBe(0);
        expect(result.calls).toBe("");
    });

    it("allows patch releases after 1.9.0", () => {
        fs.writeFileSync(path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: "1.9.0" }));
        const result = prepare({
            LATEST: JSON.stringify("1.9.0"),
            VERSIONS: JSON.stringify(["1.9.0"]),
        }, "patch");
        expect(result.status).toBe(0);
        expect(result.calls).toContain("npm version 1.9.1 -m chore: release %s");
    });

    it("still allows a major version bump", () => {
        const result = prepare({}, "major");
        expect(result.status).toBe(0);
        expect(result.calls).toContain("npm version 2.0.0 -m chore: release %s");
    });

    it.each(["1.9.0", "1.10.0", "2.0.0"])("refuses to target 1.9.0 from %s", (current) => {
        fs.writeFileSync(path.join(tempDir, "package.json"),
            JSON.stringify({ name: "@example/transforms", version: current }));
        const result = prepare({});
        expect(result.status).not.toBe(0);
        expect(result.calls).toBe("");
    });

    it.each([
        ["a newer stable version", { VERSIONS: JSON.stringify(["1.2.0", "1.9.1"]) }],
        ["a version collision", { VERSIONS: JSON.stringify(["1.2.0", "1.9.0"]) }],
        ["an invalid latest tag", { LATEST: JSON.stringify("1.2.0-nightly.1") }],
        ["inconsistent registry state", { LATEST: JSON.stringify("1.1.0") }],
        ["a registry error", { FAIL_REGISTRY: "1" }],
        ["an existing local tag", { LOCAL_TAG_STATUS: "0" }],
        ["an existing remote tag", { REMOTE_TAG_STATUS: "0" }],
        ["an uncertain remote lookup", { REMOTE_TAG_STATUS: "128" }],
    ])("refuses %s before changing the version", (_reason, env) => {
        const result = prepare(env);
        expect(result.status).not.toBe(0);
        expect(result.calls).not.toContain("npm version ");
    });
});
