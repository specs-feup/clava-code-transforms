import Clava from "@specs-feup/clava/api/clava/Clava.js";
import { jest } from "@jest/globals";
import { StructFlattener } from "../../src/StructFlattener.js";
import { rebuildTestProgram, registerSourceCode } from "../utils.js";

describe("StructFlattener rebuild failure", () => {
    registerSourceCode("int main() { return 0; }");

    it("does not return a successful struct list when rebuilding fails", () => {
        const rebuild = jest.spyOn(Clava, "rebuild").mockReturnValue(false);
        try {
            expect(() => new StructFlattener().flattenAll()).toThrow(/rebuild/i);
        } finally {
            rebuild.mockRestore();
        }
    });

    it("reports failure when the requested struct does not exist", () => {
        expect(new StructFlattener().flattenByName("Missing")).toBe(false);
    });

    it("rejects a failed input rebuild instead of running tests on an invalid program", () => {
        const rebuild = jest.spyOn(Clava, "rebuild").mockReturnValue(false);
        try {
            expect(rebuildTestProgram).toThrow("Failed to rebuild the test program");
        } finally {
            rebuild.mockRestore();
        }
    });
});

describe("StructFlattener named rebuild failure", () => {
    registerSourceCode("struct Point { int x; }; int main() { return 0; }");

    it("reports failure when rebuilding a named struct fails", () => {
        const rebuild = jest.spyOn(Clava, "rebuild").mockReturnValue(false);
        try {
            expect(new StructFlattener().flattenByName("Point")).toBe(false);
        } finally {
            rebuild.mockRestore();
        }
    });
});
