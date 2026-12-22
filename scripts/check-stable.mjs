import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function parseVersion(version) {
    if (typeof version !== "string") throw new Error("Invalid SemVer value");
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
    if (!match) throw new Error(`Invalid SemVer: ${version}`);
    if (match[4]?.split(".").some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith("0"))) {
        throw new Error(`Invalid SemVer: ${version}`);
    }
    return { parts: match.slice(1, 4).map(BigInt), prerelease: Boolean(match[4]), metadata: Boolean(match[5]) };
}

function compare(a, b) {
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
}

export function checkStableVersion(packageName, candidate) {
    if (typeof packageName !== "string" || !packageName) {
        throw new Error("Package name is missing from package.json");
    }
    const candidateVersion = parseVersion(candidate);
    if (candidateVersion.prerelease || candidateVersion.metadata) {
        throw new Error(`Expected a plain stable version: ${candidate}`);
    }
    if (compare(candidateVersion.parts, [1n, 9n, 0n]) < 0) {
        throw new Error("The first modernized stable release must be at least 1.9.0");
    }

    let latest;
    let published;
    try {
        latest = JSON.parse(execFileSync("npm", ["view", packageName, "dist-tags.latest", "--json"], { encoding: "utf8" }));
        published = JSON.parse(execFileSync("npm", ["view", packageName, "versions", "--json"], { encoding: "utf8" }));
    } catch (error) {
        throw new Error(`Unable to query npm release state: ${error.message}`, { cause: error });
    }
    if (!Array.isArray(published) || published.length === 0) throw new Error("Invalid npm versions response");
    if (published.includes(candidate)) {
        throw new Error(`Refusing to replace immutable published version ${candidate}`);
    }

    const latestVersion = parseVersion(latest);
    if (latestVersion.prerelease || compare(candidateVersion.parts, latestVersion.parts) <= 0) {
        throw new Error(`Refusing to publish ${candidate}: latest is ${latest}`);
    }
    if (!published.includes(latest)) {
        throw new Error(`Inconsistent npm release state: latest ${latest} is not in published versions`);
    }
    for (const version of published) {
        const parsed = parseVersion(version);
        if (!parsed.prerelease && compare(candidateVersion.parts, parsed.parts) <= 0) {
            throw new Error(`Refusing to publish ${candidate}: stable version ${version} already exists`);
        }
    }
}

export function verifyStableVersion(packageName, candidate, tarball) {
    const parsedCandidate = parseVersion(candidate);
    if (parsedCandidate.prerelease || parsedCandidate.metadata) {
        throw new Error(`Expected a plain stable version: ${candidate}`);
    }
    const expected = `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
    let latest;
    let versions;
    let integrity;
    try {
        latest = JSON.parse(execFileSync("npm", ["view", packageName, "dist-tags.latest", "--json"], { encoding: "utf8" }));
        versions = JSON.parse(execFileSync("npm", ["view", packageName, "versions", "--json"], { encoding: "utf8" }));
        integrity = JSON.parse(execFileSync("npm", ["view", `${packageName}@${candidate}`, "dist.integrity", "--json"], { encoding: "utf8" }));
    } catch (error) {
        throw new Error(`Unable to verify npm release state: ${error.message}`, { cause: error });
    }
    if (latest !== candidate || !Array.isArray(versions) || !versions.includes(candidate)) {
        throw new Error(`Published release ${candidate} is missing or is not latest`);
    }
    for (const version of versions) {
        const parsed = parseVersion(version);
        if (!parsed.prerelease && compare(parsed.parts, parsedCandidate.parts) > 0) {
            throw new Error(`A newer stable version ${version} already exists`);
        }
    }
    if (integrity !== expected) {
        throw new Error(`Published artifact integrity does not match retained tarball for ${candidate}`);
    }
    console.log(`Verified published release ${candidate} and its retained tarball`);
}

function publishedStatus(packageName, candidate) {
    parseVersion(candidate);
    let versions;
    try {
        versions = JSON.parse(execFileSync("npm", ["view", packageName, "versions", "--json"], { encoding: "utf8" }));
    } catch (error) {
        throw new Error(`Unable to query npm versions: ${error.message}`, { cause: error });
    }
    if (!Array.isArray(versions) || versions.some((version) => typeof version !== "string")) {
        throw new Error("Invalid npm versions response");
    }
    console.log(versions.includes(candidate) ? "published" : "absent");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { name, version } = JSON.parse(readFileSync("package.json", "utf8"));
    if (process.argv[2] === "verify") {
        if (!process.argv[3] || !process.argv[4]) throw new Error("Usage: check-stable.mjs verify <version> <tarball>");
        verifyStableVersion(name, process.argv[3], process.argv[4]);
    } else if (process.argv[2] === "status") {
        if (!process.argv[3]) throw new Error("Usage: check-stable.mjs status <version>");
        publishedStatus(name, process.argv[3]);
    } else {
        checkStableVersion(name, process.argv[2] ?? version);
    }
}
