import { registerSourceCode } from "../utils.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { FoldingPropagationCombiner } from "../../src/FoldingPropagationCombiner.js";

const code = `
#include <stdio.h>

int globalO;
const int globalN = 55;
int globalM = 16;
const int globalL = 55 * 16;
int globalK = 880 * 131;

float intAndFloat(int a, float b)
{
    int c = 2;
    int d = 3;
    float e = 2 + 3.4;
    b = e + e;
    intAndFloat(b, e);

    for (int i = 0; i < globalN; i++)
    {
        b = b + 1;
    }
    return b;
}

int intAndInt(int a, int b)
{
    int c = 2;
    int d = 3;
    int e = 2 + 3;
    a = b + e;
    b = e + e;
    a = b + 3;
    int f = a + a;
    c = 2;
    int X[3000] = {0};
    X[globalM] = c;
    X[c] = 12;
    X[d] = c;
    intAndFloat(X[d], 1.3);

    if (c == 2)
    {
        int x = a + b;
        a = 44;
        int y = a + b;
        f = x + y;
    }
    return f;
}
`;

describe("ConstantPropagator", () => {
    registerSourceCode(code);

    it("should propagate and fold constants without throwing", () => {
        const funs: string[] = ["intAndInt", "intAndFloat"];
        const constPropComb = new FoldingPropagationCombiner(false);

        for (const funName of funs) {
            const fun = Query.search(FunctionJp, { name: funName }).first();
            expect(fun).toBeDefined();
            const originalCode = fun!.code;

            // Perform constant propagation and folding
            constPropComb.doPassesUntilStop(fun as FunctionJp);
            expect(fun!.code).not.toBe(originalCode);
        }
    });
});
