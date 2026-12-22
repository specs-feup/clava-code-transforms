import { FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { LightStructFlattener } from "../../src/LightStructFlattener.js";
import { StructFlattener } from "../../src/StructFlattener.js";
import {
    LegacyStructDecomposer,
    LegacyStructFlattener,
} from "../../src/LegacyStructFlattener.js";
import { registerFile, registerSourceCode } from "../utils.js";

const fixtures = [
    { file: "test/inputs/struct_flattener_test.c", standard: "c11" },
    { file: "test/inputs/struct_flattener_test.cpp", standard: "c++11" },
];

function functionParams(name: string): string[] {
    const fun = Query.search(FunctionJp, { name }).first();
    expect(fun).toBeDefined();
    return fun!.params.map((param) => param.name);
}

describe.each(fixtures)("struct strategies for $standard", ({ file, standard }) => {
    describe("default strategy", () => {
        registerFile(file, standard);

        it("uses the light strategy and leaves unrelated functions unchanged", () => {
            const selected = Query.search(FunctionJp, { name: "selected" }).first();
            expect(selected).toBeDefined();
            const flattener = new StructFlattener();
            expect(flattener.flattenByName("Point", selected!)).toBe(true);
            expect(functionParams("selected")).toEqual(["point_x", "point_y"]);
            expect(functionParams("untouched")).toEqual(["point"]);
        });
    });

    describe("light strategy", () => {
        registerFile(file, standard);

        it("flattens the selected function without changing an unrelated function", () => {
            const selected = Query.search(FunctionJp, { name: "selected" }).first();
            expect(selected).toBeDefined();
            const flattener = new StructFlattener(new LightStructFlattener(true), true);
            expect(flattener.flattenByName("Point", selected!)).toBe(true);
            expect(functionParams("selected")).toEqual(["point_x", "point_y"]);
            expect(functionParams("untouched")).toEqual(["point"]);
        });
    });

    describe("historical strategy", () => {
        registerFile(file, standard);

        it("keeps the legacy alias and reports successful flattening", () => {
            expect(LegacyStructDecomposer).toBe(LegacyStructFlattener);
            const flattener = new StructFlattener(new LegacyStructDecomposer(true), true);
            const selected = Query.search(FunctionJp, { name: "selected" }).first();
            expect(selected).toBeDefined();

            expect(flattener.flattenByName("Point", selected!)).toBe(true);
            expect(functionParams("selected")).toEqual(["point_x", "point_y"]);
            expect(functionParams("untouched")).toEqual(["point_x", "point_y"]);
        });
    });

});

describe.each([
    ["dynamic malloc", "void *buffer = malloc(point.x);"],
    ["constant malloc", "void *buffer = malloc(16);"],
    ["calloc", "void *buffer = calloc(point.x, 4);"],
    ["realloc", "void *buffer = realloc(nullptr, point.x);"],
    ["new", "int *buffer = new int[point.x];"],
])("light strategy allocation boundary: %s", (_description, allocation) => {
    registerSourceCode(`
        #include <stdlib.h>
        struct Point { int x; int y; };
        int selected(Point point) {
            ${allocation}
            return point.x;
        }
    `);

    it("rejects allocation before modifying the function", () => {
        const selected = Query.search(FunctionJp, { name: "selected" }).first();
        expect(selected).toBeDefined();
        const originalCode = selected!.code;
        const flattener = new StructFlattener();

        expect(() => flattener.flattenByName("Point", selected!))
            .toThrow(/LightStructFlattener does not support .* in selected function selected/);
        expect(selected!.code).toBe(originalCode);
        expect(functionParams("selected")).toEqual(["point"]);
    });
});

describe("C++ struct discovery", () => {
    registerFile("test/inputs/struct_flattener_test.cpp", "c++11");

    it("discovers named structs without treating classes as structs", () => {
        const selected = Query.search(FunctionJp, { name: "selected" }).first();
        expect(selected).toBeDefined();
        const flattener = new StructFlattener(new LightStructFlattener(true), true);

        expect(flattener.flattenAll(selected!)).toEqual(["Point"]);
        expect(functionParams("class_member")).toEqual(["value"]);
    });
});
