import { ExprStmt, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import ClavaJoinPoints from "@specs-feup/clava/api/clava/ClavaJoinPoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionConstantFolder, GlobalConstantFolder } from "../../src/ConstantFolder.js";
import { ExpressionPropagation, FunctionConstantPropagator, GlobalConstantPropagator } from "../../src/ConstantPropagator.js";
import { registerSourceCode } from "../utils.js";

describe("individual constant passes", () => {
    describe("global folding", () => {
        registerSourceCode("int global_value = 2 + 3; int main() { return global_value; }");

        it("folds a global literal expression", () => {
            expect(new GlobalConstantFolder().doPass()).toBeGreaterThan(0);
        });
    });

    describe("function folding", () => {
        registerSourceCode("int main() { return 2 + 3; }");

        it("folds a function literal expression", () => {
            const fun = Query.search(FunctionJp, { name: "main" }).first();
            expect(fun).toBeDefined();
            expect(new FunctionConstantFolder(fun!).doPass()).toBeGreaterThan(0);
        });
    });

    describe("global propagation", () => {
        registerSourceCode("const int factor = 10; int main() { return factor; }");

        it("propagates a constant global reference", () => {
            expect(new GlobalConstantPropagator(true).doPass()).toBeGreaterThan(0);
        });
    });

    describe("function propagation", () => {
        registerSourceCode("int main() { int x = 4; int y = 0; y = x; return y; }");

        it("propagates a local literal assignment", () => {
            const fun = Query.search(FunctionJp, { name: "main" }).first();
            expect(fun).toBeDefined();
            expect(new FunctionConstantPropagator(fun!, true).doPass()).toBeGreaterThan(0);
        });
    });

    describe("expression propagation", () => {
        registerSourceCode("int main() { int x = 4; int y = 0; y = x; return y; }");

        it("replaces a variable in a simple assignment", () => {
            const stmt = Query.search(ExprStmt).first();
            expect(stmt).toBeDefined();
            const result = new ExpressionPropagation(true).propagate(
                stmt!, "x", ClavaJoinPoints.integerLiteral(7),
            );
            expect(result).toEqual([1, true]);
            expect(stmt!.code).toMatch(/y\s*=\s*7/);
        });
    });
});
