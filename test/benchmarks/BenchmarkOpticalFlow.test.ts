import Query from "@specs-feup/lara/api/weaver/Query.js";
import { ArrayFlattener } from "../../src/ArrayFlattener.js";
import { FoldingPropagationCombiner } from "../../src/FoldingPropagationCombiner.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import { StructFlattener } from "../../src/StructFlattener.js";
import { LegacyStructFlattener } from "../../src/LegacyStructFlattener.js";
import { registerDirectory, snapshotProgramAST } from "../utils.js";

describe("BenchmarkOpticalFlow", () => {
    registerDirectory("inputs/optical-flow", "c++11");

    it("should successfully apply transformations", () => {
        const arrayFlattener = new ArrayFlattener();
        arrayFlattener.flattenAll();



        const folder = new FoldingPropagationCombiner();
        for (const fun of Query.search(FunctionJp)) {
            folder.doPassesUntilStop(fun);
        }



        const structs = [
            "gradient_t",
            "tensor_t",
            "outer_t",
            "velocity_t"
        ];

        const structDecomp = new StructFlattener(new LegacyStructFlattener());
        for (const struct of structs) {
            structDecomp.flattenByName(struct);
        }

        expect(snapshotProgramAST()).toMatchSnapshot();
    });
});
