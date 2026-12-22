import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { ArrayFlattener } from "../../src/ArrayFlattener.js";
import { FoldingPropagationCombiner } from "../../src/FoldingPropagationCombiner.js";
import { registerSourceCode } from "../utils.js";

const code = `
int values[2][3];

int readValue(int row) {
    int folded = 2 + 3;
    return values[row][1 + 1] + folded;
}
`;

describe("FlatteningConstant", () => {
    registerSourceCode(code);

    it("flattens multidimensional array access and folds constants", () => {
        const arrayFlattener = new ArrayFlattener(true);
        expect(arrayFlattener.flattenAll()).toBe(1);

        const fun = Query.search(FunctionJp, { name: "readValue" }).first();
        expect(fun).toBeDefined();

        new FoldingPropagationCombiner(true).doPassesUntilStop(fun as FunctionJp);

        expect(fun!.code).toContain("values[row * 3 + (1 + 1)]");
        expect(fun!.code).toContain("int folded = 5");
        expect(fun!.code).not.toContain("values[row][1 + 1]");
    });
});
