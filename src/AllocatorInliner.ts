import { BinaryOp, Call, Decl, Expression, FunctionJp, ReturnStmt, Statement, Vardecl, Varref } from "@specs-feup/clava/api/Joinpoints.js";
import { AdvancedTransform } from "./AdvancedTransform.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import NormalizeToSubset from "@specs-feup/clava/api/clava/opt/NormalizeToSubset.js";
import IdGenerator from "@specs-feup/lara/api/lara/util/IdGenerator.js";
import { Inliner } from "./Inliner.js";

export class AllocatorInliner extends Inliner {
    constructor(silent: boolean = false) {
        super(silent);
        this.setTransformName("AllocatorInliner");
    }

    public findAllAllocatorFunctions(): FunctionJp[] {

        const funs = [];

        for (const fun of Query.search(FunctionJp, { isImplementation: true })) {
            console.log("Checking function: " + fun.name);
            console.log("Return type: " + fun.returnType.joinPointType + " - " + fun.returnType.code);
            // Return type must be a struct pointer
            if (!this.isStructPointer(fun.returnType)) {
                console.log("Not a struct pointer! " + fun.returnType.code);
                if (fun.returnType.joinPointType === "pointerType") {
                   const pt = fun.returnType as any;
                   console.log("Pointee type: " + pt.pointee.joinPointType + " - " + pt.pointee.code);
                   if (pt.pointee.joinPointType === "typedefType") {
                       console.log("Base type: " + pt.pointee.desugarAll.joinPointType + " - " + pt.pointee.desugarAll.code);
                   }
                }
                continue;
            }
            console.log("Is struct pointer!");

            // must have exactly one allocator call to a declared pointer
            const assignedPointer = this.getDeclOfAlloc(fun) as Vardecl;
            if (!assignedPointer) {
                console.log("No assigned pointer found!");
                continue;
            }

            funs.push(fun);
            this.log(`Found allocator function ${fun.name} with return ${assignedPointer.type.code} ${assignedPointer.name}`);
        }
        return funs;
    }

    public inlineAllocatorFunction(fun: FunctionJp): number {
        if (!fun.isImplementation || !this.getDeclOfAlloc(fun)) {
            this.logWarning(`Function ${fun.name} is not a supported allocator`);
            return 0;
        }

        const calls = Query.search(Call, (c) => c.name === fun.name).get();
        this.log(`Inlining ${calls.length} calls to allocator function ${fun.name}`);

        let cnt = 0;
        for (const call of calls) {
            const ok = this.inlineCall(call, fun);
            if (ok) {
                cnt++;
            }
            else {
                this.logWarning(`Failed to inline call to allocator function ${fun.name} at ${call.location}`);
            }
        }
        if (cnt == calls.length) {
            this.log(`Successfully inlined all ${cnt} calls to allocator function ${fun.name}`);
            fun.detach();
        }
        else {
            this.logWarning(`Inlined only ${cnt} out of ${calls.length} calls to allocator function ${fun.name}`);
        }
        return cnt;
    }

    private getDeclOfAlloc(fun: FunctionJp): Decl | null {
        const allocatorNames = ["malloc", "calloc"];
        const calls = Query.searchFrom(fun, Call).get();
        if (calls.length == 1 && allocatorNames.includes(calls[0].name)) {
            const call = calls[0];

            // return of allocation must assign to a variable
            const assign = call.getAncestor("binaryOp") as BinaryOp;
            if (!assign || assign.operator !== "=") {
                return null;
            }
            const lhs = assign.left;
            // we may have multiple varrefs in the lhs, one of them ought to match the return varref
            const varrefs = Query.searchFromInclusive(lhs, Varref).get();

            const returnStmts = Query.searchFrom(fun.body, ReturnStmt).get();
            if (returnStmts.length === 0) {
                return null;
            }
            const returnVarrefs = [];
            for (const returnStmt of returnStmts) {
                returnVarrefs.push(...Query.searchFromInclusive(returnStmt, Varref).get());
            }

            // check if any of the return varrefs matches any of the lhs varrefs
            for (const retVarref of returnVarrefs) {
                for (const lhsVarref of varrefs) {
                    if (retVarref.name === lhsVarref.name) {
                        return lhsVarref.decl;
                    }
                }
            }
        }
        return null;
    }

    private inlineCall(call: Call, fun: FunctionJp): boolean {
        const normalized = this.ensureNormalization(call);
        if (!normalized) {
            return false;
        }
        const parentStmt = call.getAncestor("statement") as Statement;
        const assignment = Query.searchFromInclusive(parentStmt, BinaryOp, (b) => b.operator === "=").first();
        if (!assignment) {
            this.logError(`Could not find assignment statement for allocator call at ${call.location}`);
            return false;
        }
        const outerVarref = Query.searchFromInclusive(assignment.left, Varref).first();
        if (!outerVarref) {
            this.logError(`Could not find variable reference on LHS of assignment for allocator call at ${call.location}`);
            return false;
        }

        const lineNo = call.line;
        const cloneName = `${fun.name}_${lineNo}`;
        const clone = fun.clone(cloneName);

        const stmts = this.transformStatementsWithReturn(outerVarref, call, clone);
        if (stmts === undefined) {
            clone.detach();
            return false;
        }
        for (const stmt of stmts) {
            parentStmt.insertBefore(stmt);
        }

        parentStmt.detach();
        clone.detach();
        return true;
    }

    private transformStatementsWithReturn(outerVarref: Varref, call: Call, fun: FunctionJp): Statement[] | undefined {
        const transformedStmts: Statement[] = [];
        const id = IdGenerator.next("_i");
        const innerDecl = this.getDeclOfAlloc(fun) as Vardecl;
        if (!innerDecl) {
            this.logError(`Could not find declaration assigned to allocator call in function ${fun.name}`);
            return undefined;
        }

        const argsToParams = new Map<string, Expression>();
        for (let i = 0; i < fun.params.length; i++) {
            const param = fun.params[i];
            const arg = call.args[i];
            argsToParams.set(param.name, arg);
        }

        for (const varref of Query.searchFrom(fun.body, Varref)) {
            if (argsToParams.has(varref.name)) {
                const arg = argsToParams.get(varref.name)!;
                varref.replaceWith(arg.deepCopy());
            }
            else if (varref.name === innerDecl.name) {
                varref.setName(outerVarref.name);
            }
            else if (varref.isFunctionCall) {
                continue;
            }
            else {
                // rename local variables to avoid name clashes
                const newName = `${varref.name}${id}`;
                varref.setName(newName);
            }
        }

        for (const vardecl of Query.searchFrom(fun.body, Vardecl).get()) {
            if (vardecl.name === innerDecl.name) {
                const parentStmt = vardecl.getAncestor("statement") as Statement;
                parentStmt.detach();
            }
            else {
                vardecl.setName(`${vardecl.name}${id}`);
            }
        }

        for (const stmt of fun.body.stmts) {
            if (stmt instanceof ReturnStmt) {
                continue;
            }
            transformedStmts.push(stmt);
        }
        return transformedStmts;
    }
}