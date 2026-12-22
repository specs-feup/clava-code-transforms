import { registerFile } from "../utils.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Call } from "@specs-feup/clava/api/Joinpoints.js";
import { Inliner } from "../../src/Inliner.js";

describe("Inliner", () => {
    registerFile("test/inputs/inliner_test.cpp", "c++11");

    it("should inline a function call without throwing", () => {
        const inliner = new Inliner();
        const call = Query.search(Call, { name: "add" }).first();
        expect(call).toBeDefined();

        const success = inliner.inline(call as Call);
        expect(success).toBe(true);
    });
});
