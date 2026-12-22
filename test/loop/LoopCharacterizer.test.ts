import { registerFile } from "../utils.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Loop } from "@specs-feup/clava/api/Joinpoints.js";
import { LoopCharacterizer } from "../../src/LoopCharacterizer.js";

describe("LoopCharacterizer", () => {
    registerFile("test/inputs/loop_test.cpp", "c++11");

    it("should characterize a simple loop", () => {
        const loop = Query.search(Loop).first() as Loop;
        expect(loop).toBeDefined();

        const characterizer = new LoopCharacterizer();
        const result = characterizer.characterize(loop);

        expect(result.isValid).toBe(true);
        expect(result.inductionVar).toBe("i");
        expect(Number(result.initialVal)).toBe(0);
        expect(Number(result.bound)).toBe(100);
        expect(Number(result.increment)).toBe(1);
        expect(Number(result.tripCount)).toBe(100);
    });
});
