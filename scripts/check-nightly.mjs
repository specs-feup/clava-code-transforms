import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [mode, candidate, tarball] = process.argv.slice(2);
if (!["preflight", "verify", "status"].includes(mode) || !candidate || (mode === "verify" && !tarball)) {
    throw new Error("Usage: node scripts/check-nightly.mjs <preflight|status|verify> <version> [tarball]");
}

const { name: packageName } = JSON.parse(readFileSync("package.json", "utf8"));
if (typeof packageName !== "string" || !packageName) {
    throw new Error("Package name is missing from package.json");
}

function nightlyParts(version) {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-nightly\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?$/.exec(version);
    if (!match) {
        throw new Error(`Unsupported nightly version: ${version}`);
    }
    return match.slice(1).filter((part) => part !== undefined).map(BigInt);
}

function compare(left, right) {
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
        if (left[index] !== right[index]) {
            return left[index] < right[index] ? -1 : 1;
        }
    }
    return Math.sign(left.length - right.length);
}

function registryField(field) {
    let result;
    try {
        result = execFileSync("npm", ["view", packageName, field, "--json"], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
        });
    } catch (error) {
        throw new Error(`Unable to query npm ${field}: ${error.message}`, { cause: error });
    }
    try {
        return JSON.parse(result);
    } catch (error) {
        throw new Error(`Invalid npm ${field} response`, { cause: error });
    }
}

const candidateParts = nightlyParts(candidate);
if (candidateParts.length !== 6) {
    throw new Error(`Invalid new nightly version: ${candidate}`);
}

if (mode === "status") {
    const versions = registryField("versions");
    if (!Array.isArray(versions) || versions.some((version) => typeof version !== "string")) {
        throw new Error("Invalid npm versions response");
    }
    console.log(versions.includes(candidate) ? "published" : "absent");
    process.exit(0);
}

const tags = registryField("dist-tags");
if (!tags || typeof tags !== "object" || Array.isArray(tags)) {
    throw new Error("Invalid npm dist-tags response");
}
const current = tags.nightly;
if (current !== undefined && typeof current !== "string") {
    throw new Error("Invalid npm nightly dist-tag");
}

if (mode === "verify") {
    if (current !== candidate) {
        throw new Error(`Nightly tag verification failed: expected ${candidate}, received ${current}`);
    }
    const integrity = registryFieldForVersion(candidate);
    const expected = `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
    if (integrity !== expected) {
        throw new Error(`Published nightly artifact does not match retained tarball for ${candidate}`);
    }
    console.log(`Verified nightly tag and retained tarball: ${candidate}`);
} else {
    if (current !== undefined && compare(candidateParts, nightlyParts(current)) <= 0) {
        throw new Error(`Refusing to regress nightly: ${current} -> ${candidate}`);
    }
    const versions = registryField("versions");
    if (!Array.isArray(versions) || versions.some((version) => typeof version !== "string")) {
        throw new Error("Invalid npm versions response");
    }
    if (versions.includes(candidate)) {
        throw new Error(`Nightly version ${candidate} is already published`);
    }
    console.log(`Nightly preflight passed: ${candidate}`);
}

function registryFieldForVersion(version) {
    try {
        return JSON.parse(execFileSync("npm", ["view", `${packageName}@${version}`, "dist.integrity", "--json"], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "inherit"],
        }));
    } catch (error) {
        throw new Error(`Unable to query npm nightly integrity: ${error.message}`, { cause: error });
    }
}
