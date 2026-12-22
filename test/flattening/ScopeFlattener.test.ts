import { registerFile } from "../utils.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { ScopeFlattener } from "../../src/ScopeFlattener.js";

describe("ScopeFlattener", () => {
    registerFile("test/inputs/scope_test.cpp", "c++11");

    it("should flatten scopes without throwing", () => {
        const sf = new ScopeFlattener();

        const fun = Query.search(FunctionJp, { name: "testScope" }).first();
        expect(fun).toBeDefined();

        const n = sf.flattenAllInFunction(fun as FunctionJp, true, "_scope");
        expect(n).toBeGreaterThan(0);
    });
});
