import { StructFlattener } from "../../src/StructFlattener.js";
import { LegacyStructFlattener } from "../../src/LegacyStructFlattener.js";
import { registerDirectory } from "../utils.js";

describe("LegacyStructDecomposer - C11", () => {
    registerDirectory("inputs/structdecomp", "c11");

    it("should successfully flatten all structs", () => {
        const decomp = new StructFlattener(new LegacyStructFlattener());
        expect(() => decomp.flattenAll()).not.toThrow();
    });
});

describe("LegacyStructDecomposer - C++11", () => {
    registerDirectory("inputs/structdecomp-cpp", "c++11");

    it("should successfully flatten all structs", () => {
        const decomp = new StructFlattener(new LegacyStructFlattener());
        expect(() => decomp.flattenAll()).not.toThrow();
    });
});
