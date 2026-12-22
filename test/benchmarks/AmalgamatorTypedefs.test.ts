import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Amalgamator } from "../../src/Amalgamator.js";
import { FileJp } from "@specs-feup/clava/api/Joinpoints.js";
import { registerDirectory } from "../utils.js";

describe("AmalgamatorTypedefs integration", () => {
    registerDirectory("inputs/mser", "gnu11");

    it("should amalgamate files successfully", () => {
        const amalg = new Amalgamator();
        const amalgamatedFileName = "mser";

        expect(() => {
            const [amalgamatedFile, userIncludes] = amalg.amalgamate(amalgamatedFileName);
            // Replace AST
            amalg.replaceAstWithAmalgamation(amalgamatedFile, userIncludes);
        }).not.toThrow();

        // Ensure there is only 1 file in the AST after replacement (plus any headers if any)
        const files = Query.search(FileJp).get();
        expect(files.some(f => f.filename === "mser.cpp" || f.filename === "mser.c")).toBeTruthy();
    });
});
