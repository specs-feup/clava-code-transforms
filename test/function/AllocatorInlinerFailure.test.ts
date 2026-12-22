import { Call, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { AllocatorInliner } from "../../src/AllocatorInliner.js";
import { registerSourceCode } from "../utils.js";

class FailingAllocatorInliner extends AllocatorInliner {
    protected override ensureNormalization(_joinpoint: Call | FunctionJp): boolean {
        return false;
    }
}

class PartiallyFailingAllocatorInliner extends AllocatorInliner {
    private attempts = 0;

    protected override ensureNormalization(joinpoint: Call | FunctionJp): boolean {
        this.attempts++;
        return this.attempts !== 1 && super.ensureNormalization(joinpoint);
    }
}

describe("AllocatorInliner failure reporting", () => {
    registerSourceCode(`
        #include <stdlib.h>
        typedef struct Item { int x; } Item;
        Item *allocate() {
            Item *item;
            item = (Item *)malloc(sizeof(Item));
            return item;
        }
        int main() {
            Item *item;
            item = allocate();
            return 0;
        }
    `);

    it("counts successful inlines, not calls that failed normalization", () => {
        const allocator = Query.search(FunctionJp, { name: "allocate" }).first();
        expect(allocator).toBeDefined();
        expect(new FailingAllocatorInliner(true).inlineAllocatorFunction(allocator!)).toBe(0);
        expect(Query.search(FunctionJp, { name: "allocate" }).first()).toBeDefined();
        expect(Query.search(Call, { name: "allocate" }).get()).toHaveLength(1);
    });
});

describe("AllocatorInliner with mixed results", () => {
    registerSourceCode(`
        #include <stdlib.h>
        typedef struct Item { int x; } Item;
        Item *allocate() {
            Item *item;
            item = (Item *)malloc(sizeof(Item));
            return item;
        }
        int main() {
            Item *first;
            Item *second;
            first = allocate();
            second = allocate();
            return 0;
        }
    `);

    it("retains the allocator and counts only the successful call", () => {
        const allocator = Query.search(FunctionJp, { name: "allocate" }).first();
        expect(allocator).toBeDefined();
        expect(new PartiallyFailingAllocatorInliner(true).inlineAllocatorFunction(allocator!)).toBe(1);
        expect(Query.search(FunctionJp, { name: "allocate" }).first()).toBeDefined();
        expect(Query.search(Call, { name: "allocate" }).get()).toHaveLength(1);
    });
});

describe("AllocatorInliner with a non-allocator", () => {
    registerSourceCode(`
        int compute() { return 5; }
        int main() {
            int value;
            value = compute();
            return value;
        }
    `);

    it("leaves the call in place and reports no successful inlines", () => {
        const fun = Query.search(FunctionJp, { name: "compute" }).first();
        expect(fun).toBeDefined();
        expect(new AllocatorInliner(true).inlineAllocatorFunction(fun!)).toBe(0);
        expect(Query.search(FunctionJp, { name: "compute" }).first()).toBeDefined();
        expect(Query.search(Call, { name: "compute" }).get()).toHaveLength(1);
    });
});
