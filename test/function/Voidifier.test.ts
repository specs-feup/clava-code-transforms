import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { Voidifier } from "../../src/Voidifier.js";
import { registerSourceCode } from "../utils.js";

const code = `
int add(int a, int b) {
    return a + b;
}
`;

describe("Voidifier", () => {
    registerSourceCode(code);

    it("should voidify a function with a return value", () => {
        const fun = Query.search(FunctionJp, { name: "add" }).first() as FunctionJp;
        expect(fun).toBeDefined();

        const voidifier = new Voidifier();
        voidifier.voidify(fun, "rtr_val");

        expect(fun.returnType.code).toBe("void");

        // Ensure new param was added
        const params = fun.params;
        expect(params.length).toBe(3);
        expect(params[2].name).toBe("rtr_val");
        expect(params[2].type.code).toBe("int *");
    });
});
