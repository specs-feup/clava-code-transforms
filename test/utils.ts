import * as fs from "fs";
import * as path from "path";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import ClavaJoinPoints from "@specs-feup/clava/api/clava/ClavaJoinPoints.js";

export function rebuildTestProgram(): void {
    if (!Clava.rebuild()) {
        throw new Error("Failed to rebuild the test program");
    }
}

/**
 * Registers all C/C++ source files in a given directory into the Clava AST.
 * This is designed to be used inside a describe() block for Jest tests.
 *
 * @param dirPath The path to the directory containing the source files, relative to package root.
 * @param standard The C/C++ standard to use (e.g., "c11", "c++11").
 */
export function registerDirectory(dirPath: string, standard: string = "c11"): void {
    beforeAll(() => {
        Clava.getProgram().push();
        Clava.getData().setStandard(standard);

        function walkDir(currentPath: string) {
            const entries = fs.readdirSync(currentPath, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(currentPath, entry.name);
                if (entry.isDirectory()) {
                    walkDir(fullPath);
                } else if (entry.isFile() && /\.(c|cpp|h|hpp)$/.test(entry.name)) {
                    // addExistingFile expects absolute path or relative to execution context
                    // Using path.resolve to ensure absolute path.
                    Clava.addExistingFile(path.resolve(fullPath));
                }
            }
        }

        walkDir(dirPath);
        rebuildTestProgram();
    });

    afterAll(() => {
        Clava.getProgram().pop();
    });
}

/**
 * Registers a single C/C++ source file into the Clava AST.
 * This is designed to be used inside a describe() block for Jest tests.
 *
 * @param filePath The path to the source file, relative to package root.
 * @param standard The C/C++ standard to use (e.g., "c11", "c++11").
 */
export function registerFile(filePath: string, standard: string = "c11"): void {
    beforeAll(() => {
        Clava.getProgram().push();
        Clava.getData().setStandard(standard);
        Clava.addExistingFile(path.resolve(filePath));
        rebuildTestProgram();
    });

    afterAll(() => {
        Clava.getProgram().pop();
    });
}

/**
 * Registers a source string with an explicit language standard.
 *
 * @param code Source code to add to the Clava program.
 * @param standard The C/C++ standard to use (e.g., "c11", "c++11").
 */
export function registerSourceCode(code: string, standard: string = "c++11"): void {
    beforeAll(() => {
        Clava.getProgram().push();
        Clava.getData().setStandard(standard);
        Clava.getProgram().addFile(ClavaJoinPoints.fileWithSource("dummyFile.cpp", code));
        rebuildTestProgram();
    });

    afterAll(() => {
        Clava.getProgram().pop();
    });
}

/**
 * Snapshots the entire Clava AST program by writing it to a temporary directory
 * and reading it back into a JavaScript object. This avoids passing a massive
 * C++ string across the Java/Node IPC bridge, which causes V8 OOM errors.
 */
export function snapshotProgramAST(): Record<string, string> {
    const outDir = path.resolve("test_output_" + Math.random().toString(36).substring(7));
    fs.mkdirSync(outDir, { recursive: true });

    // Write directly from Java to disk, bypassing Node.js string IPC for the full AST
    Clava.writeCode(outDir);

    const result: Record<string, string> = {};
    function walk(dir: string) {
        for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, file.name);
            if (file.isDirectory()) {
                walk(p);
            } else {
                // Read chunks of text directly into V8 cleanly
                result[path.relative(outDir, p).replace(/\\/g, "/")] = fs.readFileSync(p, "utf-8");
            }
        }
    }

    walk(outDir);
    fs.rmSync(outDir, { recursive: true, force: true });
    return result;
}
