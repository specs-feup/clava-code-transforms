import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const describePosix = process.platform === "win32" ? describe.skip : describe;

describePosix("stable release push", () => {
    let tempDir: string;
    let project: string;
    let remote: string;
    let env: NodeJS.ProcessEnv;
    let baseCommit: string;
    let releaseCommit: string;

    function git(cwd: string, ...args: string[]) {
        const result = spawnSync("git", args, { cwd, env, encoding: "utf8" });
        if (result.error) throw result.error;
        if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
        return result.stdout.trim();
    }

    function push() {
        const result = spawnSync("sh", [path.resolve("scripts/push-stable.sh")], {
            cwd: project,
            env,
            encoding: "utf8",
        });
        if (result.error) throw result.error;
        return result;
    }

    function recover() {
        const result = spawnSync("sh", [path.resolve("scripts/recover-stable.sh")], {
            cwd: project,
            env,
            encoding: "utf8",
        });
        if (result.error) throw result.error;
        return result;
    }

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-stable-git-"));
        project = path.join(tempDir, "project");
        remote = path.join(tempDir, "remote.git");
        const bin = path.join(tempDir, "bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "gh"), '#!/bin/sh\nprintf "main\\n"\n', { mode: 0o755 });
        fs.writeFileSync(
            path.join(bin, "npm"),
            '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CALLS_FILE"\ncase "$*" in\n' +
                '  "view @example/transforms dist-tags.latest --json") ' +
                'if [ -f "$PUBLISHED_FILE" ]; then printf "%s\\n" "$PUBLISHED_LATEST"; else printf "%s\\n" "$LATEST"; fi ;;\n' +
                '  "view @example/transforms versions --json") ' +
                '[ "${FAIL_LOOKUP:-}" != "1" ] || exit 23; ' +
                'if [ -f "$PUBLISHED_FILE" ]; then printf "%s\\n" "$PUBLISHED_VERSIONS"; else printf "%s\\n" "$VERSIONS"; fi ;;\n' +
                '  "view @example/transforms@2.0.0 dist.integrity --json") printf "%s\\n" "$PUBLISHED_INTEGRITY" ;;\n' +
                '  "publish "*) [ "${FAIL_PUBLISH:-}" != "1" ] || exit 23; : > "$PUBLISHED_FILE" ;;\n' +
                '  "version 2.0.0 -m chore: release %s") exit 0 ;;\n' +
                '  *) exit 24 ;;\nesac\n',
            { mode: 0o755 },
        );
        env = {
            ...process.env,
            HOME: tempDir,
            XDG_CONFIG_HOME: tempDir,
            GIT_CONFIG_NOSYSTEM: "1",
            GIT_TERMINAL_PROMPT: "0",
            PATH: `${bin}${path.delimiter}${process.env.PATH}`,
            GITHUB_REPOSITORY: "example/transforms",
            GITHUB_REF: "refs/heads/main",
            LATEST: JSON.stringify("1.2.0"),
            VERSIONS: JSON.stringify(["1.2.0"]),
            CALLS_FILE: path.join(tempDir, "calls"),
            PUBLISHED_FILE: path.join(tempDir, "published"),
            PUBLISHED_LATEST: JSON.stringify("2.0.0"),
            PUBLISHED_VERSIONS: JSON.stringify(["1.2.0", "2.0.0"]),
            PUBLISHED_INTEGRITY: JSON.stringify(`sha512-${createHash("sha512").update("fixture").digest("base64")}`),
        };
        git(tempDir, "init", "--bare", "--initial-branch=main", remote);
        git(tempDir, "init", "--initial-branch=main", project);
        git(project, "config", "user.name", "Release Test");
        git(project, "config", "user.email", "release-test@example.invalid");
        fs.writeFileSync(path.join(project, "package.json"), '{"name":"@example/transforms","version":"1.2.0"}\n');
        git(project, "add", "package.json");
        git(project, "commit", "-m", "base");
        baseCommit = git(project, "rev-parse", "HEAD");
        git(project, "remote", "add", "origin", remote);
        git(project, "push", "origin", "HEAD:refs/heads/main");
        fs.writeFileSync(path.join(project, "package.json"), '{"name":"@example/transforms","version":"2.0.0"}\n');
        git(project, "commit", "-am", "release");
        git(project, "tag", "-a", "v2.0.0", "-m", "release");
        releaseCommit = git(project, "rev-parse", "HEAD");
        fs.mkdirSync(path.join(project, "release-artifacts"));
        fs.writeFileSync(path.join(project, "release-artifacts/package.tgz"), "fixture");
        fs.writeFileSync(path.join(project, "release-artifacts/pack.json"), JSON.stringify([{
            name: "@example/transforms",
            version: "2.0.0",
            filename: "package.tgz",
            integrity: `sha512-${createHash("sha512").update("fixture").digest("base64")}`,
        }]));
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it("pushes the validated commit and tag together", () => {
        expect(push().status).toBe(0);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(releaseCommit);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/tags/v2.0.0^{commit}")).toBe(releaseCommit);
    });

    it("does not advance the branch when the remote tag already exists", () => {
        git(tempDir, "--git-dir", remote, "update-ref", "refs/tags/v2.0.0", baseCommit);
        expect(push().status).not.toBe(0);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(baseCommit);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/tags/v2.0.0")).toBe(baseCommit);
    });

    it("does not publish the tag when the branch head is stale", () => {
        git(project, "push", "origin", "HEAD:refs/heads/main");
        expect(push().status).not.toBe(0);
        const tag = spawnSync("git", ["--git-dir", remote, "show-ref", "--verify", "--quiet", "refs/tags/v2.0.0"], {
            cwd: tempDir,
            env,
        });
        expect(tag.status).toBe(1);
    });

    it("does not push when the registry has a newer stable release", () => {
        env.VERSIONS = JSON.stringify(["1.2.0", "2.0.1"]);
        expect(push().status).not.toBe(0);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(baseCommit);
    });

    it("does not push if the retained tarball was changed", () => {
        fs.writeFileSync(path.join(project, "release-artifacts/package.tgz"), "different artifact");
        expect(push().status).not.toBe(0);
        expect(git(tempDir, "--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(baseCommit);
        expect(fs.existsSync(env.CALLS_FILE!)).toBe(false);
    });

    it("accepts absent local and remote tags during version preflight", () => {
        fs.writeFileSync(path.join(project, "package.json"), '{"name":"@example/transforms","version":"1.2.1"}\n');
        git(project, "tag", "-d", "v2.0.0");
        const result = spawnSync(process.execPath, [path.resolve("scripts/prepare-stable.mjs"), "major"], {
            cwd: project,
            env,
            encoding: "utf8",
        });
        if (result.error) throw result.error;
        expect(result.status).toBe(0);
    });

    it("recovers an absent publication using the retained tarball", () => {
        expect(push().status).toBe(0);
        const result = recover();
        expect(result.status).toBe(0);
        expect(fs.readFileSync(env.CALLS_FILE!, "utf8")).toContain("publish ./release-artifacts/package.tgz");
    });

    it("verifies an already-published artifact without republishing", () => {
        expect(push().status).toBe(0);
        fs.writeFileSync(env.PUBLISHED_FILE!, "");
        const result = recover();
        expect(result.status).toBe(0);
        expect(fs.readFileSync(env.CALLS_FILE!, "utf8")).not.toContain("publish ");
    });

    it("refuses recovery for a conflicting published artifact", () => {
        expect(push().status).toBe(0);
        fs.writeFileSync(env.PUBLISHED_FILE!, "");
        env.PUBLISHED_INTEGRITY = JSON.stringify("sha512-conflict");
        const result = recover();
        expect(result.status).not.toBe(0);
        expect(fs.readFileSync(env.CALLS_FILE!, "utf8")).not.toContain("publish ");
    });

    it("refuses recovery if the registry status is unknown", () => {
        expect(push().status).toBe(0);
        env.FAIL_LOOKUP = "1";
        const result = recover();
        expect(result.status).not.toBe(0);
        expect(fs.readFileSync(env.CALLS_FILE!, "utf8")).not.toContain("publish ");
    });

    it("refuses recovery when the release tag was not pushed", () => {
        const result = recover();
        expect(result.status).not.toBe(0);
        expect(fs.existsSync(env.CALLS_FILE!)).toBe(false);
    });
});
