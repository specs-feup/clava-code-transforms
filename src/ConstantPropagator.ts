import Query from "@specs-feup/lara/api/weaver/Query.js";
import { Call, ArrayAccess, BinaryOp, DeclStmt, ExprStmt, FileJp, FunctionJp, If, Literal, Loop, ReturnStmt, Statement, Vardecl, Varref } from "@specs-feup/clava/api/Joinpoints.js"
import { AdvancedTransform } from "./AdvancedTransform.js";

interface PropagationPass {
    doPass(): number;
}

export class GlobalConstantPropagator extends AdvancedTransform implements PropagationPass {
    constructor(silent: boolean = false) {
        super("FoldingPropagation-GlobalProp", silent);
    }

    public doPass(): number {
        let replacements = 0;
        const globalVars = this.getGlobalVars();
        const constGlobals = this.getConstantGlobals(globalVars);

        for (const [name, lit] of constGlobals.entries()) {
            replacements += this.replaceRefs(name, lit);
        }

        return replacements;
    }

    private getGlobalVars(): Map<string, Literal> {
        const globalVars: Map<string, Literal> = new Map();

        for (const vardecl of Query.search(Vardecl)) {
            const file = vardecl.getAncestor("file") as FileJp | undefined;
            if (file !== undefined && file.isHeader) {
                continue;
            }

            if (vardecl.children.length == 0 || !vardecl.isGlobal) {
                continue;
            }

            if (vardecl.children[0] instanceof Literal) {
                const lit = vardecl.children[0] as Literal;

                globalVars.set(vardecl.name, lit);
            }
        }
        return globalVars;
    }

    private getConstantGlobals(globalVars: Map<string, Literal>): Map<string, Literal> {
        const constGlobals: Map<string, Literal> = new Map();

        for (const [name, value] of globalVars.entries()) {
            let changed = false;

            for (const varref of Query.search(Varref, { name: name })) {
                changed = this.isAssignment(varref);
            }
            if (!changed) {
                constGlobals.set(name, value);
            }
        }
        return constGlobals;
    }

    private isAssignment(varref: Varref): boolean {
        const parentOp = varref.getAncestor("binaryOp") as BinaryOp;
        if (parentOp == undefined) {
            return false;
        }
        if (parentOp.kind != "assign") {
            return false;
        }
        if (varref.parent instanceof ArrayAccess) {
            return false;
        }

        const isOnRight = Query.searchFrom(parentOp.right, Varref, { name: varref.name }).first() != null;
        if (isOnRight) {
            return false;
        }

        return true;
    }

    private replaceRefs(name: string, literal: Literal): number {
        const toReplace: Varref[] = [];

        for (const varref of Query.search(Varref, { name: name })) {
            toReplace.push(varref);
        }

        for (const varref of toReplace) {
            varref.replaceWith(literal.copy());
        }
        return toReplace.length;
    }
}

export class FunctionConstantPropagator extends AdvancedTransform implements PropagationPass {
    private fun: FunctionJp;

    constructor(fun: FunctionJp, silent: boolean = false) {
        super("FoldingPropagation-FunctionProp", silent);
        this.fun = fun;
    }

    public doPass(): number {
        let replacements = 0;

        const body = this.fun.body;
        if (body == null) {
            return replacements;
        }

        for (const stmt of body.stmts) {
            if (this.isSimpleAssignment(stmt)) {
                const region = this.getPostAssignmentRegion(stmt, body.stmts);
                replacements += this.propagateInRegion(region, stmt);
            }
        }
        return replacements;
    }

    private isSimpleAssignment(stmt: Statement): boolean {
        if (stmt instanceof DeclStmt) {
            const cond1 = stmt.children[0] instanceof Vardecl;
            const cond2 = stmt.children[0].children[0] instanceof Literal;

            return cond1 && cond2;
        }
        if (stmt instanceof ExprStmt) {
            const cond1 = stmt.children[0] instanceof BinaryOp && stmt.children[0].kind == "assign";
            const cond2 = (stmt.children[0] as BinaryOp).left instanceof Varref;
            const cond3 = (stmt.children[0] as BinaryOp).right instanceof Literal;

            return cond1 && cond2 && cond3;
        }
        return false;
    }

    private getPostAssignmentRegion(stmt: Statement, stmts: Statement[]): Statement[] {
        const region: Statement[] = [];

        let found = false;
        for (const postStmt of stmts) {
            if (postStmt.astId === stmt.astId) {
                found = true;
                continue;
            }
            if (found) {
                region.push(postStmt);
            }
        }
        return region;
    }

    private propagateInRegion(region: Statement[], stmt: Statement): number {
        let replacements = 0;
        let varName: string = "";
        let lit: Literal;

        if (stmt instanceof DeclStmt) {
            varName = (stmt.children[0] as Vardecl).name;
            lit = (stmt.children[0].children[0] as Literal);
        }
        else if (stmt instanceof ExprStmt) {
            const op = stmt.children[0] as BinaryOp;
            varName = (op.left as Varref).name;
            lit = op.right as Literal;
        }
        else {
            return replacements;
        }

        for (const postStmt of region) {
            const [replaced, canContinue] = this.propagate(postStmt, varName, lit);
            replacements += replaced;
            if (!canContinue) {
                break;
            }
        }

        return replacements;
    }

    private propagate(stmt: Statement, varName: string, lit: Literal): [number, boolean] {
        if (stmt instanceof ExprStmt) {
            return this.propagateInExpr(stmt, varName, lit);
        }
        else if (stmt instanceof DeclStmt) {
            return this.propagateInDecl(stmt, varName, lit);
        }
        else if (stmt instanceof ReturnStmt) {
            return this.propagateInReturn(stmt, varName, lit);
        }
        else if (stmt instanceof If) {
            return this.propagateInIf(stmt, varName, lit);
        }
        else if (stmt instanceof Loop) {
            return this.propagateInLoop(stmt, varName, lit);
        }
        else {
            this.log(`Unsupported statement type: ${stmt.constructor.name}`);
            return [0, true];
        }
    }

    private propagateInExpr(stmt: ExprStmt, varName: string, lit: Literal): [number, boolean] {
        const exprProp = new ExpressionPropagation();
        return exprProp.propagate(stmt, varName, lit);
    }

    private propagateInDecl(stmt: DeclStmt, varName: string, lit: Literal): [number, boolean] {

        return [0, true];
    }

    private propagateInReturn(stmt: ReturnStmt, varName: string, lit: Literal): [number, boolean] {

        return [0, true];
    }

    private propagateInIf(stmt: If, varName: string, lit: Literal): [number, boolean] {

        return [0, true];
    }

    private propagateInLoop(stmt: Loop, varName: string, lit: Literal): [number, boolean] {

        return [0, true];
    }
}

interface ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean];
}

export class ExpressionPropagation extends AdvancedTransform {
    constructor(silent: boolean = false) {
        super("FoldingPropagation-ExpressionProp", silent);
    }

    public propagate(stmt: ExprStmt, varName: string, lit: Literal): [number, boolean] {
        const exprTypes: ExpressionType[] = [
            new ExprSimpleAssignment(),
            new ExprArithmeticAssignment(),
            new ExprLiteralAssignment(),
            new ExprArrayAssignment(),
            new ExprCall()
        ];

        let atLeastOneMatch = false;
        let replacements = 0;
        let canContinue = true;

        for (const exprType of exprTypes) {
            const result = exprType.propagateInExprType(stmt, varName, lit);

            if (result[0]) {
                atLeastOneMatch = true;
                replacements += result[1];
                canContinue = canContinue && result[2];
            }
        }
        if (!atLeastOneMatch) {
            this.log("No match for statement " + stmt.code.replace(/\n/g, " "));
        }
        return [replacements, canContinue];
    }
}

// Expression type: foo = var, var = foo, foo[] = var;
class ExprSimpleAssignment implements ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean] {
        if (stmt.children[0] instanceof BinaryOp && stmt.children[0].kind == "assign") {
            const op = stmt.children[0] as BinaryOp;

            if (op.right instanceof Varref && op.left instanceof Varref) {
                const leftVarref = op.left as Varref;
                const rightVarref = op.right as Varref;

                if (rightVarref.name === varName && leftVarref.name !== varName) {
                    rightVarref.replaceWith(lit.copy());
                    return [true, 1, true];   // foo = var;
                }
                else if (rightVarref.name === varName) {
                    return [true, 0, false];  // var = _;
                }
                else {
                    return [true, 0, true];   // _ = _;
                }
            }
            else if (op.right instanceof Varref && op.left instanceof ArrayAccess) {
                const rightVarref = op.right as Varref;

                if (rightVarref.name === varName) {
                    rightVarref.replaceWith(lit.copy());
                    return [true, 1, true];  // foo[] = var;
                }
            }
        }
        return [false, 0, true];
    }
}

// Expression type: a = b op *;
class ExprArithmeticAssignment implements ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean] {
        if (stmt.children[0] instanceof BinaryOp && stmt.children[0].kind == "assign") {
            const op = stmt.children[0] as BinaryOp;

            if (op.left instanceof Varref && op.right instanceof BinaryOp) {
                const subOperand = op.right as BinaryOp;
                let replacements = 0;

                const toReplace: Varref[] = [];
                for (const varref of Query.searchFrom(subOperand, Varref, { name: varName })) {
                    toReplace.push(varref);
                    replacements++;
                }
                toReplace.forEach((varref) => { varref.replaceWith(lit); });

                return [true, replacements, true];
            }
        }
        return [false, 0, true];
    }
}

// Expression type: a = lit;
class ExprLiteralAssignment implements ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean] {
        if (stmt.children[0] instanceof BinaryOp && stmt.children[0].kind == "assign") {
            const op = stmt.children[0] as BinaryOp;

            if (op.left instanceof Varref && op.right instanceof Literal) {
                const leftVarref = op.left as Varref;
                if (leftVarref.name === varName) {
                    return [true, 0, false];
                }
                else {
                    return [true, 0, true];
                }
            }
        }
        return [false, 0, true];
    }
}

// Expression type: a[var][var][...] = _
class ExprArrayAssignment implements ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean] {
        if (stmt.children[0] instanceof BinaryOp && stmt.children[0].kind == "assign") {
            const op = stmt.children[0] as BinaryOp;

            if (op.left instanceof ArrayAccess) {
                const arrayAccess = op.left as ArrayAccess;
                const leftVarref = arrayAccess.children[0] as Varref;
                const indexes = arrayAccess.children.slice(1);
                let replacements = 0;

                if (leftVarref.name === varName) {
                    return [true, 0, false];
                }
                else {
                    for (const index of indexes) {
                        if (index instanceof Varref && index.name === varName) {
                            index.replaceWith(lit.copy());
                            replacements++;
                        }
                    }
                    return [true, replacements, true];
                }
            }
        }
        return [false, 0, true];
    }
}

class ExprCall implements ExpressionType {
    propagateInExprType(stmt: ExprStmt, varName: string, lit: Literal): [boolean, number, boolean] {
        if (stmt.children[0] instanceof Call) {
            const call = stmt.children[0] as Call;
            let replacements = 0;

            for (const arg of call.args) {
                if (arg instanceof Varref && arg.name === varName) {
                    arg.replaceWith(lit.copy());
                    replacements++;
                }
                if (arg instanceof ArrayAccess) {
                    const arrayAccess = arg as ArrayAccess;
                    const indexes = arrayAccess.children.slice(1);

                    for (const index of indexes) {
                        if (index instanceof Varref && index.name === varName) {
                            index.replaceWith(lit.copy());
                            replacements++;
                        }
                    }
                }
            }
            return [true, replacements, true];
        }
        return [false, 0, true];
    }
}