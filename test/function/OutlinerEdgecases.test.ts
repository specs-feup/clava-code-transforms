import { Outliner } from "../../src/Outliner.js";
import { WrapperStmt } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { registerDirectory, registerFile } from "../utils.js";

function applyOutliner() {
    let begin: WrapperStmt | undefined;
    let end: WrapperStmt | undefined;
    for (const stmt of Query.search(WrapperStmt)) {
        if (stmt.code.trim().includes("#pragma clava begin_outline")) {
            begin = stmt;
        }
        if (stmt.code.trim().includes("#pragma clava end_outline")) {
            end = stmt;
        }
    }

    if (begin && end) {
        const outliner = new Outliner();
        outliner.outlineWithWrappers(begin, end);
    }
}

describe("OutlinerEdgecases - All", () => {
    registerDirectory("inputs/outlining-edgecases", "c11");

    it("should successfully apply outliner to the directory", () => {
        expect(() => applyOutliner()).not.toThrow();
    });
});

describe("OutlinerEdgecases - Pointer Reassignment", () => {
    registerFile("inputs/outlining-edgecases/PointerReassignment.c", "c11");

    it("should successfully apply outliner to PointerReassignment.c", () => {
        expect(() => applyOutliner()).not.toThrow();
    });
});
