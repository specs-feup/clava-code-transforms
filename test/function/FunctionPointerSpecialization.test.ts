import { Call, FileJp, FunctionJp, UnaryOp, Varref } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FunctionPointerSpecializer } from "../../src/FunctionPointerSpecializer.js";
import { registerDirectory, registerFile, registerSourceCode, snapshotProgramAST } from "../utils.js";

function runCpp(source: string, optimization: string): string {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "clava-specializer-"));
    try {
        const sourceFile = path.join(directory, "input.cpp");
        const executable = path.join(directory, "program");
        fs.writeFileSync(sourceFile, source);
        const compilation = spawnSync("c++", ["-std=c++11", optimization, sourceFile, "-o", executable], {
            encoding: "utf8",
        });
        if (compilation.error || compilation.status !== 0) {
            throw new Error(`Compilation failed: ${compilation.error ?? compilation.stderr}`);
        }
        const result = spawnSync(executable, [], { encoding: "utf8" });
        if (result.error || result.status !== 0) {
            throw new Error(`Execution failed: ${result.error ?? result.stderr}`);
        }
        return result.stdout;
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

function compareCTranslationUnits(before: Record<string, string>, after: Record<string, string>): void {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "clava-multitu-"));
    try {
        for (const optimization of ["-O0", "-O2"]) {
            const outputs: string[] = [];
            for (const [label, files] of [["before", before], ["after", after]] as const) {
                const sources: string[] = [];
                for (const [name, code] of Object.entries(files)) {
                    if (!name.endsWith(".c")) continue;
                    const destination = path.join(directory, `${label}-${path.basename(name)}`);
                    fs.writeFileSync(destination, code);
                    sources.push(destination);
                }
                expect(sources).toHaveLength(2);
                const executable = path.join(directory, `${label}-${optimization.slice(1)}`);
                const compile = spawnSync("cc", ["-std=c11", optimization, ...sources, "-o", executable], {
                    encoding: "utf8",
                });
                if (compile.error || compile.status !== 0) {
                    throw new Error(`Compilation failed: ${compile.error ?? compile.stderr}`);
                }
                const run = spawnSync(executable, [], { encoding: "utf8" });
                if (run.error || run.status !== 0) {
                    throw new Error(`Execution failed: ${run.error ?? run.stderr}`);
                }
                outputs.push(run.stdout);
            }
            expect(outputs[1]).toBe(outputs[0]);
        }
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

describe("FunctionPointerSpecializer - supplied fixture", () => {
    registerFile("inputs/function-pointers/FunctionPointer1.c", "c11");

    it("specializes a same-TU target and rewrites the eligible call", () => {
        const specializer = new FunctionPointerSpecializer(true);

        expect(specializer.specialize()).toBeGreaterThan(0);

        const sort = Query.search(FunctionJp, { name: "sort_items" }).first();
        expect(sort).toBeDefined();
        expect(Query.search(FunctionJp, { name: "sort_items_cmp_int" }).first()).toBeDefined();

        const generated = snapshotProgramAST();
        const cFile = Object.values(generated).find((code) => code.includes("sort_items"));
        expect(cFile).toBeDefined();
        expect(cFile).toContain("sort_items_cmp_int(data, n)");
        expect(cFile).toContain("static void sort_items_cmp_int");
        expect(cFile).not.toContain("sort_items_cmp_int(data, n, cmp_int)");

        const gcc = spawnSync("gcc", ["--version"], { encoding: "utf8" });
        if (gcc.error || gcc.status !== 0) {
            throw new Error(`gcc is required for differential tests: ${gcc.error ?? gcc.stderr}`);
        }
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clava-function-pointer-"));
        try {
            const original = fs.readFileSync("inputs/function-pointers/FunctionPointer1.c", "utf8");
            const originalFile = path.join(tempDir, "original.c");
            const transformedFile = path.join(tempDir, "transformed.c");
            fs.writeFileSync(originalFile, original);
            fs.writeFileSync(transformedFile, cFile!);
            const sources = [[originalFile, "original"], [transformedFile, "transformed"]];

            for (const optimization of ["-O0", "-O2", "-O1"]) {
                const outputs: string[] = [];
                const sanitized = optimization === "-O1";
                for (const [source, name] of sources) {
                    const executable = path.join(tempDir, `${name}-${optimization.slice(1)}`);
                    const flags = sanitized ? ["-fsanitize=address,undefined"] : [];
                    const compile = spawnSync("gcc", ["-std=c11", optimization, ...flags, source, "-o", executable], {
                        encoding: "utf8",
                    });
                    if (compile.error || compile.status !== 0) {
                        if (sanitized && name === "original") {
                            console.warn(`ASan/UBSan unavailable: ${compile.error ?? compile.stderr}`);
                            break;
                        }
                        throw new Error(`Compilation failed: ${compile.error ?? compile.stderr}`);
                    }
                    const run = spawnSync(executable, [], { encoding: "utf8" });
                    if (run.error || run.status !== 0) {
                        throw new Error(`Execution failed: ${run.error ?? run.stderr}`);
                    }
                    outputs.push(run.stdout);
                }
                if (outputs.length > 0) {
                    expect(outputs).toHaveLength(2);
                    expect(outputs[0]).toBe(outputs[1]);
                }
            }
        } finally {
            fs.rmSync(tempDir, { recursive: true, force: true });
        }
    });

    describe("FunctionPointerSpecializer - multiple targets", () => {
        registerSourceCode(`
    static int add(int a, int b) { return a + b; }
    static int sub(int a, int b) { return a - b; }

    static int apply(int (*op)(int, int), int a, int b) {
        return op(a, b);
    }

    int main(void) {
        extern int external_op(int, int);
        int (*dynamic)(int, int) = external_op;
        apply(dynamic, 4, 2);
        apply(add, 4, 2);
        apply(sub, 4, 2);
        return 0;
    }
    `, "c++11");

        it("creates separate clones and preserves dynamic calls", () => {
            const specializer = new FunctionPointerSpecializer(true);
            expect(specializer.specialize()).toBe(2);

            expect(Query.search(FunctionJp, { name: "apply_add" }).first()).toBeDefined();
            expect(Query.search(FunctionJp, { name: "apply_sub" }).first()).toBeDefined();

            const generated = snapshotProgramAST();
            const cFile = Object.values(generated).find((code) => code.includes("apply("));
            expect(cFile).toContain("apply_add");
            expect(cFile).toContain("apply_sub");
        });
    });
});

describe("FunctionPointerSpecializer - scoped entry points", () => {
    registerSourceCode(`
static int add(int a, int b) { return a + b; }
static int sub(int a, int b) { return a - b; }

static int apply(int (*op)(int, int), int a, int b) {
    return op(a, b);
}

int main(void) {
    apply(add, 4, 2);
    apply(sub, 4, 2);
    return 0;
}
`, "c++11");

    it("specializes all occurrences in a given file", () => {
        const file = Query.search(FileJp).first();
        expect(file).toBeDefined();

        const count = new FunctionPointerSpecializer(true).specializeFile(file!);
        expect(count).toBe(2);
        expect(Query.search(FunctionJp, { name: "apply_add" }).first()).toBeDefined();
        expect(Query.search(FunctionJp, { name: "apply_sub" }).first()).toBeDefined();
    });
});

describe("FunctionPointerSpecializer - function scope", () => {
    registerSourceCode(`
static int add(int a, int b) { return a + b; }
static int sub(int a, int b) { return a - b; }
static int apply(int (*op)(int, int), int a, int b) { return op(a, b); }
int main(void) {
    apply(add, 4, 2);
    apply(sub, 4, 2);
    return 0;
}
`, "c++11");

    it("specializes all occurrences on the given function", () => {
        const apply = Query.search(FunctionJp, { name: "apply" }).first();
        expect(apply).toBeDefined();

        expect(new FunctionPointerSpecializer(true).specializeFunction(apply!)).toBe(2);
    });
});

describe("FunctionPointerSpecializer - call scope", () => {
    registerSourceCode(`
static int add(int a, int b) { return a + b; }
static int sub(int a, int b) { return a - b; }
static int apply(int (*op)(int, int), int a, int b) { return op(a, b); }
int main(void) {
    apply(add, 4, 2);
    apply(sub, 4, 2);
    return 0;
}
`, "c++11");

    it("specializes only the validated given call", () => {
        const calls = Query.search(Call, { name: "apply" }).get();
        expect(calls).toHaveLength(2);

        expect(new FunctionPointerSpecializer(true).specializeCall(calls[0])).toBe(1);
        expect(Query.search(FunctionJp, { name: "apply_add" }).first()).toBeDefined();
        expect(Query.search(FunctionJp, { name: "apply_sub" }).first()).toBeUndefined();
    });
});

describe("FunctionPointerSpecializer - abstention", () => {
    registerSourceCode(`
static int cmp(int a, int b) { return a - b; }
static int (*get_cmp(void))(int, int) { return cmp; }

static void apply(int (*cmp)(int, int), int a, int b) {
    if (cmp == 0) {
        return;
    }
    cmp(a, b);
}

int main(void) {
    int (*dynamic)(int, int) = get_cmp();
    apply(dynamic, 1, 2);
    apply(cmp, 1, 2);
    return cmp(1, 2);
}
`, "c++11");

    it("retains the generic function for identity-sensitive and dynamic uses", () => {
        const specializer = new FunctionPointerSpecializer(true);
        const before = snapshotProgramAST();
        expect(specializer.specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);

        const apply = Query.search(FunctionJp, { name: "apply" }).first();
        expect(apply).toBeDefined();
        expect(apply!.params).toHaveLength(3);

        const refs = Query.search(Varref).get();
        expect(refs.some((ref) => ref.name === "cmp" && ref.parent instanceof UnaryOp)).toBe(false);

        const dynamicCall = Query.search(Call, { name: "apply" }).get()[0];
        expect(dynamicCall).toBeDefined();
        expect(new FunctionPointerSpecializer(true).specializeCall(dynamicCall)).toBe(0);
    });
});

describe("FunctionPointerSpecializer - rebuild failure", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`);

    it("reports failure rather than returning a successful count", () => {
        class FailingSpecializer extends FunctionPointerSpecializer {
            protected override rebuildAfterTransform(): boolean {
                return false;
            }
        }
        expect(() => new FailingSpecializer(true).specialize()).toThrow(
            "Function-pointer specialization produced code that could not be rebuilt.",
        );
    });
});

describe("FunctionPointerSpecializer - pointer identity inside a call argument", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) {
    return op(op == 0 ? 0 : value);
}
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`);

    it("does not specialize an identity-sensitive use nested in the indirect call", () => {
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe.each([
    ["an incompatible cast of the parameter", `
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) {
    return ((int (*)(double))op)((double)value);
}
int main(void) { if (0) apply(plus, 4); return 0; }
`],
    ["an incompatible cast of the target", `
static long plus(long value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { if (0) apply((int (*)(int))plus, 4); return 0; }
`],
    ["a conditional target expression", `
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { if (0) apply(0 ? plus : (int (*)(int))0, 4); return 0; }
`],
    ["a stored pointer parameter", `
static int plus(int value) { return value + 1; }
static int (*saved)(int);
static int apply(int (*op)(int), int value) { saved = op; return op(value); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`],
    ["a forwarded pointer parameter", `
static int plus(int value) { return value + 1; }
static int relay(int (*op)(int), int value) { return op(value); }
static int apply(int (*op)(int), int value) { return relay(op, value); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`],
    ["an explicitly address-taken target", `
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { return apply(&plus, 4) == 5 ? 0 : 1; }
`],
    ["a target forwarded to a storing function", `
static int plus(int value) { return value + 1; }
static int (*saved)(int);
static void remember(int (*op)(int)) { saved = op; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { remember(plus); return apply(plus, 4) == 5 ? 0 : 1; }
`],
    ["a variadic function pointer", `
static int plus(int value, ...) { return value + 1; }
static int apply(int (*op)(int, ...), int value) { return op(value, 1); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`],
    ["a non-default calling convention", `
static int __attribute__((ms_abi)) plus(int value) { return value + 1; }
static int apply(int (__attribute__((ms_abi)) *op)(int), int value) { return op(value); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`],
])("FunctionPointerSpecializer - abstains from %s", (_description, source) => {
    registerSourceCode(source);

    it("leaves the program unchanged through both entry points", () => {
        const before = snapshotProgramAST();
        const call = Query.search(Call, { name: "apply" }).first();
        expect(call).toBeDefined();
        expect(new FunctionPointerSpecializer(true).specializeCall(call!)).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe("FunctionPointerSpecializer - repeated concrete target", () => {
    registerSourceCode(`
#include <stdio.h>
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { printf("%d %d\\n", apply(plus, 4), apply(plus, 5)); return 0; }
`);

    it("specializes multiple eligible calls without treating them as escapes", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(2);
        const after = Object.values(snapshotProgramAST())[0];
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - nested calls", () => {
    registerSourceCode(`
#include <stdio.h>
static int plus(int value) { return value + 1; }
static int minus(int value) { return value - 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) {
    int a = apply(plus, apply(minus, 4));
    int b = apply(minus, apply(plus, 4));
    printf("%d %d\\n", a, b);
    return 0;
}
`);

    it("rewrites every nested occurrence and preserves behavior", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(4);
        const main = Query.search(FunctionJp, { name: "main" }).first();
        expect(main).toBeDefined();
        expect(Query.searchFrom(main!, Call, { name: "apply" }).get()).toHaveLength(0);
        const after = Object.values(snapshotProgramAST())[0];
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - nested different callees", () => {
    registerSourceCode(`
#include <stdio.h>
static int plus(int value) { return value + 1; }
static int minus(int value) { return value - 1; }
static int apply(int (*op)(int), int value) { return op(value); }
static int transform(int (*op)(int), int value) { return op(value); }
int main(void) { printf("%d\\n", apply(plus, transform(minus, 4))); return 0; }
`);

    it("rewrites inner calls before outer calls across specializations", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(2);
        const main = Query.search(FunctionJp, { name: "main" }).first();
        expect(main).toBeDefined();
        expect(Query.searchFrom(main!, Call, { name: "apply" }).get()).toHaveLength(0);
        expect(Query.searchFrom(main!, Call, { name: "transform" }).get()).toHaveLength(0);
        const after = Object.values(snapshotProgramAST())[0];
        expect(runCpp(after, "-O0")).toBe(runCpp(before, "-O0"));
    });
});

describe("FunctionPointerSpecializer - parenthesized concrete target", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { return apply(((plus)), 4) == 5 ? 0 : 1; }
`);

    it("accepts parentheses without accepting arbitrary target expressions", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        expect(runCpp(after, "-O0")).toBe(runCpp(before, "-O0"));
    });
});

describe("FunctionPointerSpecializer - overloaded callees", () => {
    registerSourceCode(`
#include <stdio.h>
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
static int apply(int (*op)(int), double value) { return op((int)value) + 100; }
int main(void) { printf("%d\\n", apply(plus, 1.5)); return 0; }
`);

    it("does not rewrite a call to a different overload", () => {
        const fun = Query.search(FunctionJp, { name: "apply" }).get()
            .find((candidate) => candidate.params[1].type.code === "int");
        expect(fun).toBeDefined();
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specializeFunction(fun!)).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe("FunctionPointerSpecializer - overloaded concrete target", () => {
    registerSourceCode(`
static int convert(int value) { return value + 1; }
static int convert(double value) { return (int)value + 100; }
static int apply(int (*op)(int), double value) { return op(value); }
int main(void) { return apply(convert, 1.5) == 2 ? 0 : 1; }
`);

    it("does not change overload resolution when replacing the indirect call", () => {
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe("FunctionPointerSpecializer - shadowed pointer parameter", () => {
    registerSourceCode(`
#include <stdio.h>
static int hits;
static int plus(int value) { hits++; return value + 1; }
static int other(int value) { hits += 10; return value + 10; }
static int apply(int (*op)(int), int value) {
    int result = op(value);
    { int (*op)(int) = other; result += op(value); }
    return result;
}
int main(void) { int result = apply(plus, 2); printf("%d %d\\n", result, hits); return 0; }
`);

    it("preserves calls through an unrelated shadowed pointer", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - shadowed concrete target", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) {
    int plus = value;
    return op(plus);
}
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`);

    it("does not introduce a call hidden by a local declaration", () => {
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe("FunctionPointerSpecializer - enum shadows concrete target", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) {
    enum { plus = 3 };
    return op(value) + plus;
}
int main(void) { return apply(plus, 4) == 8 ? 0 : 1; }
`);

    it("does not introduce a call hidden by an enum constant", () => {
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(0);
        expect(snapshotProgramAST()).toEqual(before);
    });
});

describe("FunctionPointerSpecializer - cast on the call result", () => {
    registerSourceCode(`
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return (int)op(value); }
int main(void) { return apply(plus, 4) == 5 ? 0 : 1; }
`);

    it("still specializes when the cast is outside the indirect callee", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        expect(runCpp(after, "-O0")).toBe(runCpp(before, "-O0"));
    });
});

describe("FunctionPointerSpecializer - multiple pointer parameters", () => {
    registerSourceCode(`
#include <stdio.h>
static int plus(int value) { return value + 1; }
static int minus(int value) { return value - 1; }
static int apply(int (*first)(int), int (*second)(int), int value) {
    return first(value) + second(value);
}
int main(void) { printf("%d\\n", apply(plus, minus, 4)); return 0; }
`);

    it("counts a rewritten call once and allows subsequent specialization", () => {
        const before = Object.values(snapshotProgramAST())[0];
        const specializer = new FunctionPointerSpecializer(true);
        expect(specializer.specialize()).toBe(1);
        expect(specializer.specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - namespaced target", () => {
    registerSourceCode(`
namespace helpers { int plus(int value) { return value + 1; } }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { return apply(helpers::plus, 4) == 5 ? 0 : 1; }
`);

    it("preserves the target's qualified name in the clone", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        expect(after).toContain("::helpers::plus");
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - clone name collision", () => {
    registerSourceCode(`
#include <stdio.h>
static int apply_plus = 100;
static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }
int main(void) { printf("%d\\n", apply(plus, 4) + apply_plus); return 0; }
`);

    it("avoids a collision with an existing non-function declaration", () => {
        const before = Object.values(snapshotProgramAST())[0];
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = Object.values(snapshotProgramAST())[0];
        expect(after).toContain("apply_plus_2");
        for (const optimization of ["-O0", "-O2"]) {
            expect(runCpp(after, optimization)).toBe(runCpp(before, optimization));
        }
    });
});

describe("FunctionPointerSpecializer - separate translation units", () => {
    registerDirectory("test/inputs/function-pointer-multitu", "c11");

    it("specializes the local call but retains and links the external call", () => {
        const before = snapshotProgramAST();
        const externalCall = Query.search(Call, { name: "apply" }).get().find((call) => {
            const file = call.getAncestor("file");
            return file instanceof FileJp && file.name === "consumer.c";
        });
        expect(externalCall).toBeDefined();
        expect(new FunctionPointerSpecializer(true).specializeCall(externalCall!)).toBe(0);
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(1);
        const after = snapshotProgramAST();
        const consumer = Object.entries(after).find(([name]) => name.endsWith("consumer.c"))?.[1];
        expect(consumer).toContain("apply(plus, 2)");

        compareCTranslationUnits(before, after);
    });
});

describe("FunctionPointerSpecializer - duplicate local names in different translation units", () => {
    registerDirectory("test/inputs/function-pointer-duplicate-names", "c11");

    it("specializes each file's own functions without crossing identities", () => {
        const before = snapshotProgramAST();
        expect(new FunctionPointerSpecializer(true).specialize()).toBe(2);
        const after = snapshotProgramAST();
        compareCTranslationUnits(before, after);
    });
});
