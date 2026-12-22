import { registerSourceCode } from "../utils.js";
import { AllocatorInliner } from "../../src/AllocatorInliner.js";

const code = `
#include <stdlib.h>

typedef struct F2D {
    int height;
    int width;
} F2D;

F2D *fMallocHandle(int rows, int cols)
{
    F2D *out;
    out = (F2D *)malloc(100);
    out->height = rows;
    out->width = cols;
    return out;
}

int main()
{
    int myRows = 10;
    int myCols = 20;
    F2D *image = fMallocHandle(myRows, myCols);
    free(image);
    return 0;
}
`;

describe("AllocatorInliner", () => {
    registerSourceCode(code);

    it("should inline allocator functions", () => {
        const allocInliner = new AllocatorInliner();
        const allocatorFuns = allocInliner.findAllAllocatorFunctions();

        expect(allocatorFuns.length).toBeGreaterThan(0);

        let totalInlined = 0;
        for (const fun of allocatorFuns) {
            totalInlined += allocInliner.inlineAllocatorFunction(fun);
        }

        expect(totalInlined).toBeGreaterThan(0);
    });
});
