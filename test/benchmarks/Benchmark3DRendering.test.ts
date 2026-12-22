import { registerDirectory, snapshotProgramAST } from "../utils.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { ArrayFlattener } from "../../src/ArrayFlattener.js";
import { FoldingPropagationCombiner } from "../../src/FoldingPropagationCombiner.js";
import { FileJp, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import { StructFlattener } from "../../src/StructFlattener.js";
import { LegacyStructFlattener } from "../../src/LegacyStructFlattener.js";

describe("Benchmark3DRendering", () => {
    registerDirectory("inputs/3d-rendering", "c++11");

    it("should successfully apply transformations without throwing", () => {
        const arrayFlattener = new ArrayFlattener();
        arrayFlattener.flattenAll();



        const folder = new FoldingPropagationCombiner();
        for (const fun of Query.search(FunctionJp)) { const file = fun.getAncestor("file"); if (file instanceof FileJp && file.isHeader) continue;
            folder.doPassesUntilStop(fun);
        }



        const structs = [
            //"Triangle_3D",
            //"Triangle_2D",
            "CandidatePixel",
            //"Pixel"
        ];

        const structDecomp = new StructFlattener(new LegacyStructFlattener());
        for (const struct of structs) {
            structDecomp.flattenByName(struct);
        }

        expect(snapshotProgramAST()).toMatchSnapshot();
    });
});
