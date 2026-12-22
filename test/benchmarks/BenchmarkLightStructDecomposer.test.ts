import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { LightStructFlattener } from "../../src/LightStructFlattener.js";
import { StructFlattener } from "../../src/StructFlattener.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { registerDirectory } from "../utils.js";

describe("LightStructDecomposer", () => {
    registerDirectory("inputs/disparity", "c11");

    it("rejects allocation in the getDisparity call tree", () => {
        const startingPoint = Query.search(FunctionJp, { name: "getDisparity" }).get().filter(fun => fun.isImplementation)[0];
        const decomp = new StructFlattener(new LightStructFlattener());
        expect(() => decomp.flattenAll(startingPoint))
            .toThrow(/LightStructFlattener does not support malloc in selected function/);
    });
});
