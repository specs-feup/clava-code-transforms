import { Call, FunctionJp } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { CallHoister } from "../../src/CallHoister.js";
import { registerSourceCode } from "../utils.js";

describe("CallHoister", () => {
    registerSourceCode(`
        void work() {}
        void caller() { work(); }
    `);

    it("reports failure rather than claiming an unimplemented hoist succeeded", () => {
        const target = Query.search(FunctionJp, { name: "caller" }).first();
        const call = Query.search(Call, { name: "work" }).first();
        expect(target).toBeDefined();
        expect(call).toBeDefined();
        const originalCode = target!.code;

        const hoister = new CallHoister(true);
        expect(hoister.hoistCall(call!, target!)).toBe(false);
        expect(hoister.hoistAll(call!.signature, target!)).toBe(0);
        expect(target!.code).toBe(originalCode);
    });
});
