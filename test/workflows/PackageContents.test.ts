import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

describe("package content validation", () => {
    let dir: string;

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), "clava-package-check-"));
        mkdirSync(join(dir, "scripts"));
        mkdirSync(join(dir, "src"));
        mkdirSync(join(dir, "dist", "src"), { recursive: true });
        copyFileSync(resolve("scripts/check-package-contents.mjs"), join(dir, "scripts/check-package-contents.mjs"));
        writeFileSync(join(dir, "package.json"), JSON.stringify({
            name: "clava-package-test",
            version: "1.0.0",
            scripts: { "check:package": "node scripts/check-package-contents.mjs" },
            files: ["dist/src", "src"],
            exports: { "./Example": "./dist/src/Example.js" },
        }));
        writeFileSync(join(dir, "src/Example.ts"), "export const example = 1;");
        writeFileSync(join(dir, "dist/src/Example.js"), "export const example = 1;");
        writeFileSync(join(dir, "dist/src/Example.d.ts"), "export declare const example: number;");
        for (const extension of [".js", ".d.ts"]) {
            writeFileSync(join(dir, `dist/src/Example${extension}.map`), JSON.stringify({
                version: 3,
                sources: ["../../src/Example.ts"],
            }));
        }
    });

    afterEach(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    function pack() {
        const npm = process.env.npm_execpath;
        if (!npm) throw new Error("Run this test through npm");
        const result = spawnSync(process.execPath, [npm, "run", "check:package"], {
            cwd: dir,
            encoding: "utf8",
        });
        if (result.error) throw result.error;
        return { status: result.status, output: result.stdout + result.stderr };
    }

    it("allows packages with matching source, exports, and declarations", () => {
        expect(pack().status).toBe(0);
    });

    it("rejects stale outputs left by a previous build", () => {
        mkdirSync(join(dir, "dist/src/old"));
        writeFileSync(join(dir, "dist/src/old/Example.js"), "old code");
        const result = pack();
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Stale or unexpected package file: dist/src/old/Example.js");
    });

    it("rejects a package missing generated declarations", () => {
        rmSync(join(dir, "dist/src/Example.d.ts"));
        const result = pack();
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Missing built package file: dist/src/Example.d.ts");
    });

    it("rejects source maps whose referenced sources are not packaged", () => {
        writeFileSync(join(dir, "package.json"), JSON.stringify({
            name: "clava-package-test",
            version: "1.0.0",
            scripts: { "check:package": "node scripts/check-package-contents.mjs" },
            files: ["dist/src"],
            exports: { "./Example": "./dist/src/Example.js" },
        }));
        const result = pack();
        expect(result.status).not.toBe(0);
        expect(result.output).toContain("Missing source for dist/src/Example.js.map: src/Example.ts");
    });
});
