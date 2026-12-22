import { registerSourceCode } from "../utils.js";
import { Pragma, Statement, WrapperStmt } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Outliner } from "../../src/Outliner.js";

const code = `
void someFunction() {
    int a = 0;
    #pragma begin_outline
    {
        a = a + 1;
    }
    #pragma end_outline
    a = a * 2;
}
`;

describe("Outliner", () => {
    registerSourceCode(code);

    it("should outline region without throwing", () => {
        const beginPragma = Query.search(Pragma, { "name": "begin_outline" }).first()!;
        const endPragma = Query.search(Pragma, { "name": "end_outline" }).first()!;

        expect(beginPragma).toBeDefined();
        expect(endPragma).toBeDefined();

        const beginWrapper = beginPragma.parent as WrapperStmt;
        const endWrapper = endPragma.parent as WrapperStmt;

        const begin = beginWrapper.siblingsRight[0] as Statement; // Stmt immediately before the first pragma
        const end = endWrapper.siblingsLeft[endWrapper.siblingsLeft.length - 1] as Statement; // Stmt immediately after the last pragma

        beginWrapper.detach();
        endWrapper.detach();

        const outliner = new Outliner();
        const success = outliner.outline(begin, end);

        expect(success).toBeDefined();
    });
});
