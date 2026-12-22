import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { CallTreeInliner } from "../../src/CallTreeInliner.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { registerDirectory } from "../utils.js";

describe("CallTreeInliner", () => {
    registerDirectory("inputs/disparity", "c11");

    it("should inline the call tree starting from getDisparity", () => {
        const topFunName = "getDisparity";
        const topFun = Query.search(FunctionJp, (f) => f.name == topFunName && f.isImplementation).get()[0];

        const callTreeInliner = new CallTreeInliner();
        expect(() => callTreeInliner.inlineCallTree(topFun, true)).not.toThrow();
    });
});
