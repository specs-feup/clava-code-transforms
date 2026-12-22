import { StructFlattener } from "../../src/StructFlattener.js";
import { LegacyStructFlattener } from "../../src/LegacyStructFlattener.js";
import { registerDirectory } from "../utils.js";

describe("LegacyStructDecomposer - Optical Flow integration", () => {
    registerDirectory("inputs/optical-flow", "c++11");

    it("should successfully flatten all structs", () => {
        const decomp = new StructFlattener(new LegacyStructFlattener());
        expect(() => decomp.flattenAll()).not.toThrow();
    });
});
