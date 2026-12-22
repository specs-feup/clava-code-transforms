import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const sourceRoot = join(root, "src");

function nestedFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) {
            return nestedFiles(path);
        }
        return directory === sourceRoot ? [] : [relative(sourceRoot, path)];
    });
}

describe("source layout", () => {
    it("keeps all source files directly under src", () => {
        expect(nestedFiles(sourceRoot)).toEqual([]);
    });

    it("points each public export at a top-level source file", () => {
        const { exports } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
        for (const target of Object.values(exports)) {
            expect(typeof target).toBe("string");
            if (typeof target !== "string") {
                throw new Error("Public export target is not a string");
            }
            expect(resolve(root, dirname(target))).toBe(join(root, "dist", "src"));
            const source = join(sourceRoot, target.split("/").at(-1)!.replace(/\.js$/, ".ts"));
            expect(existsSync(source)).toBe(true);
        }
    });
});
