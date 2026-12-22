import { registerFile } from "../utils.js";
import { Amalgamator } from "../../src/Amalgamator.js";

describe("Amalgamator", () => {
    registerFile("test/inputs/amalgamator_test.c", "c11");

    it("should amalgamate files without throwing", () => {
        const amalg = new Amalgamator();
        const amalgamatedFileName = "merged";
        const [amalgamatedFile, userIncludes] = amalg.amalgamate(amalgamatedFileName);

        expect(amalgamatedFile).toBeDefined();
        expect(userIncludes).toBeDefined();
    });
});
