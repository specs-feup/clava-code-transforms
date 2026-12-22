import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { checkStableVersion, parseVersion } from "./check-stable.mjs";

const bump = process.argv[2];
if (!["1.9.0", "patch", "minor", "major"].includes(bump)) {
    throw new Error(`Invalid stable bump: ${bump}`);
}

const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
const packageName = packageJson.name;
const current = packageJson.version;
if (typeof packageName !== "string" || !packageName) {
    throw new Error("Package name is missing from package.json");
}

const currentVersion = parseVersion(current);
if (currentVersion.prerelease || currentVersion.metadata) {
    throw new Error(`Expected a plain stable package version: ${current}`);
}
const [major, minor, patch] = currentVersion.parts;
if (bump === "1.9.0" && (major > 1n || (major === 1n && minor >= 9n))) {
    throw new Error(`The 1.9.0 target must be newer than the current version ${current}`);
}
const candidate = bump === "1.9.0"
    ? bump
    : bump === "major"
        ? `${major + 1n}.0.0`
        : bump === "minor"
            ? `${major}.${minor + 1n}.0`
            : `${major}.${minor}.${patch + 1n}`;

checkStableVersion(packageName, candidate);

function assertTagAbsent(args, absentStatus, description) {
    const result = spawnSync("git", args, { stdio: ["ignore", "ignore", "inherit"] });
    if (result.error) {
        throw new Error(`Unable to check ${description}: ${result.error.message}`, { cause: result.error });
    }
    if (result.status === 0) throw new Error(`Refusing existing ${description}`);
    if (result.status !== absentStatus) throw new Error(`Unable to check ${description}: git status ${result.status}`);
}

const tag = `refs/tags/v${candidate}`;
assertTagAbsent(["show-ref", "--verify", "--quiet", tag], 1, `local tag ${tag}`);
assertTagAbsent(["ls-remote", "--exit-code", "--tags", "origin", tag], 2, `remote tag ${tag}`);
execFileSync("npm", ["version", candidate, "-m", "chore: release %s"], { stdio: "inherit" });
