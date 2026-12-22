import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const expectedVersion = process.argv[2] ?? manifest.version;
const entries = JSON.parse(readFileSync("release-artifacts/pack.json", "utf8"));
if (!Array.isArray(entries) || entries.length !== 1) {
    throw new Error("Expected metadata for exactly one packed release");
}
const [pack] = entries;
if (pack.name !== manifest.name || pack.version !== expectedVersion ||
    typeof pack.filename !== "string" || basename(pack.filename) !== pack.filename ||
    !pack.filename.endsWith(".tgz") || typeof pack.integrity !== "string") {
    throw new Error("Packed metadata does not match the release manifest");
}
const tarballs = readdirSync("release-artifacts").filter((file) => file.endsWith(".tgz"));
if (tarballs.length !== 1 || tarballs[0] !== pack.filename) {
    throw new Error("Expected exactly the tarball identified by pack.json");
}
const tarball = join("release-artifacts", pack.filename);
const integrity = `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
if (integrity !== pack.integrity) {
    throw new Error("Retained tarball integrity does not match pack.json");
}
console.log(`./${tarball}`);
