import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const npm = process.env.npm_execpath;
if (!npm) {
    throw new Error("Run this check through npm so the npm CLI can be located");
}

const [pack] = JSON.parse(execFileSync(process.execPath, [
    npm, "pack", "--dry-run", "--json", "--ignore-scripts",
], { encoding: "utf8" }));
const packaged = new Set(pack.files.map((file) => file.path));
const sources = new Set(readdirSync("src", { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts"))
    .map((entry) => entry.name.slice(0, -3)));
const errors = [];

for (const source of sources) {
    for (const extension of [".js", ".js.map", ".d.ts", ".d.ts.map"]) {
        const path = `dist/src/${source}${extension}`;
        if (!packaged.has(path)) errors.push(`Missing built package file: ${path}`);
    }
}

for (const file of packaged) {
    if (!file.startsWith("dist/src/")) continue;
    const relative = file.slice("dist/src/".length);
    const match = relative.match(/^([^/]+?)(?:\.js|\.d\.ts)(?:\.map)?$/);
    if (!match || !sources.has(match[1])) {
        errors.push(`Stale or unexpected package file: ${file}`);
    } else if (file.endsWith(".map")) {
        const map = JSON.parse(readFileSync(file, "utf8"));
        if (!Array.isArray(map.sources) || map.sources.length === 0 ||
            (map.sourceRoot !== undefined && typeof map.sourceRoot !== "string")) {
            errors.push(`Invalid source map: ${file}`);
            continue;
        }
        for (const source of map.sources) {
            if (typeof source !== "string" || /^[a-z][a-z\d+.-]*:/i.test(source) ||
                posix.isAbsolute(source) || posix.isAbsolute(map.sourceRoot || "")) {
                errors.push(`Unsupported source map reference in ${file}: ${source}`);
                continue;
            }
            const path = posix.normalize(posix.join(posix.dirname(file), map.sourceRoot || "", source));
            if (!packaged.has(path)) errors.push(`Missing source for ${file}: ${path}`);
        }
    }
}

for (const [name, target] of Object.entries(manifest.exports)) {
    if (typeof target !== "string" || !target.startsWith("./") || !target.endsWith(".js")) {
        errors.push(`Unsupported export target for ${name}`);
        continue;
    }
    if (!packaged.has(target.slice(2))) errors.push(`Missing export ${name}: ${target}`);
    const declaration = target.slice(2).replace(/\.js$/, ".d.ts");
    if (!packaged.has(declaration)) errors.push(`Missing declaration for ${name}: ${declaration}`);
}

if (errors.length > 0) {
    console.error(errors.join("\n"));
    console.error("Build the project and ensure source-map sources are included before packaging.");
    console.error("If generated files are stale, npm run clean:build removes dist; then rebuild.");
    process.exitCode = 1;
} else {
    console.log(`Package contents verified: ${sources.size} source modules, ${Object.keys(manifest.exports).length} exports.`);
}
