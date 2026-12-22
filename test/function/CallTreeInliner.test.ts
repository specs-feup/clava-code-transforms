import { Call, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { jest } from "@jest/globals";
import { CallTreeInliner } from "../../src/CallTreeInliner.js";
import { registerFile, registerSourceCode } from "../utils.js";

describe("CallTreeInliner", () => {
    registerFile("test/inputs/inliner_test.cpp", "c++11");

    it("inlines a simple call tree and reports a successful rebuild", () => {
        const main = Query.search(FunctionJp, { name: "main" }).first();
        expect(main).toBeDefined();

        expect(new CallTreeInliner(true).inlineCallTree(main!)).toBe(true);
        const rebuiltMain = Query.search(FunctionJp, { name: "main" }).first();
        expect(rebuiltMain).toBeDefined();
        expect(Query.searchFrom(rebuiltMain!, Call, { name: "add" }).get()).toHaveLength(0);
    });

});

describe("CallTreeInliner when rebuilding fails", () => {
    registerSourceCode("int main() { return 0; }");

    it("reports a false rebuild result as failure", () => {
        const main = Query.search(FunctionJp, { name: "main" }).first();
        expect(main).toBeDefined();
        const rebuild = jest.spyOn(Clava, "rebuild").mockReturnValue(false);
        try {
            expect(new CallTreeInliner(true).inlineCallTree(main!)).toBe(false);
        } finally {
            rebuild.mockRestore();
        }
    });
});

describe("CallTreeInliner with unsupported calls", () => {
    registerSourceCode(`
        int add_one(int n) { return n + 1; }
        int main() { return add_one(2); }
    `);

    it("reports failure when an eligible call cannot be inlined", () => {
        const main = Query.search(FunctionJp, { name: "main" }).first();
        expect(main).toBeDefined();
        expect(new CallTreeInliner(true).inlineCallTree(main!)).toBe(false);

        const rebuiltMain = Query.search(FunctionJp, { name: "main" }).first();
        expect(rebuiltMain).toBeDefined();
        expect(Query.searchFrom(rebuiltMain!, Call, { name: "add_one" }).get()).toHaveLength(1);
    });
});
