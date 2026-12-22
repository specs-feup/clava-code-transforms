import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Call, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import { MallocHoister } from "../../src/MallocHoister.js";
import { registerSourceCode } from "../utils.js";

const code = `
#include <stdlib.h>

void getDisparity() {
    int *arr;
    arr = (int *)malloc(10 * sizeof(int));
    for (int i = 0; i < 10; i++) {
        arr[i] = i;
    }
    free(arr);
}
`;

describe("MallocHoister", () => {
    registerSourceCode(code);

    it("should hoist mallocs without throwing", () => {
        const targetPoint = Query.search(FunctionJp, (f) => f.name === "getDisparity" && f.isImplementation).first();
        expect(targetPoint).toBeDefined();

        const mallocHoister = new MallocHoister();
        const n = mallocHoister.hoistAllMallocs(targetPoint as FunctionJp);

        expect(n).toBeGreaterThan(0);
    });

});

describe("MallocHoister when inlining fails", () => {
    registerSourceCode(`
        #include <stdlib.h>
        int get_count() { return 2; }
        void worker() {
            int count = get_count();
            int *buffer;
            buffer = (int *)malloc(32);
            free(buffer);
        }
    `);

    it("does not hoist or remove frees after an unsuccessful inline", () => {
        let target = Query.search(FunctionJp, { name: "worker" }).first();
        expect(target).toBeDefined();
        const hoister = new MallocHoister(true);

        expect(hoister.hoistAllMallocs(target!)).toBe(0);
        target = Query.search(FunctionJp, { name: "worker" }).first();
        expect(target).toBeDefined();
        let mallocs = Query.searchFrom(target!, Call, { name: "malloc" }).get();
        expect(mallocs).toHaveLength(1);
        expect(Query.searchFrom(target!, Call, { name: "free" }).get()).toHaveLength(1);

        expect(hoister.hoistMalloc(mallocs[0], target!)).toBe(false);
        target = Query.search(FunctionJp, { name: "worker" }).first();
        expect(target).toBeDefined();
        mallocs = Query.searchFrom(target!, Call, { name: "malloc" }).get();
        expect(mallocs).toHaveLength(1);
        expect(Query.searchFrom(target!, Call, { name: "free" }).get()).toHaveLength(1);
    });

});
