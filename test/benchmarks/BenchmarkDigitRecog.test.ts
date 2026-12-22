import Query from "@specs-feup/lara/api/weaver/Query.js";
import { ArrayFlattener } from "../../src/ArrayFlattener.js";
import { FoldingPropagationCombiner } from "../../src/FoldingPropagationCombiner.js";
import { FileJp, FunctionJp, InitList, Vardecl } from "@specs-feup/clava/api/Joinpoints.js";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import ClavaJoinPoints from "@specs-feup/clava/api/clava/ClavaJoinPoints.js";
import { registerDirectory, snapshotProgramAST } from "../utils.js";

function convertExprLit() {
    for (const decl of Query.search(Vardecl)) { const file = decl.getAncestor("file"); if (file instanceof FileJp && file.isHeader) continue;
        if (decl.children[0] instanceof InitList) {
            const initList = decl.children[0] as InitList;

            if (initList.children.length > 50) {
                const exprLit = ClavaJoinPoints.exprLiteral(initList.code);
                initList.removeChildren();
                initList.setFirstChild(exprLit);
            }
        }
    }
}

describe("BenchmarkDigitRecog", () => {
    registerDirectory("inputs/digit-recognition", "c++11");

    it("should successfully apply transformations", () => {
        const enableExprLit = true;

        if (enableExprLit) {
            convertExprLit();
        }

        const arrayFlattener = new ArrayFlattener();
        arrayFlattener.flattenAll();


        if (enableExprLit) {
            convertExprLit();
        }

        const folder = new FoldingPropagationCombiner();
        for (const fun of Query.search(FunctionJp)) { const file = fun.getAncestor("file"); if (file instanceof FileJp && file.isHeader) continue;
            folder.doPassesUntilStop(fun);
        }

        if (enableExprLit) {
            convertExprLit();
        }
        expect(snapshotProgramAST()).toMatchSnapshot();
    });
});
