import Query from "@specs-feup/lara/api/weaver/Query.js";
import ClavaJoinPoints from "@specs-feup/clava/api/clava/ClavaJoinPoints.js"
import { ArrayAccess, ArrayType, BinaryOp, Call, DeclStmt, Expression, Field, FileJp, FunctionJp, MemberAccess, Param, Statement, UnaryOp, Vardecl, VariableArrayType, Varref, Cast, ExprStmt, ImplicitValue, InitList, IntLiteral, Literal, Struct, UnaryExprOrType } from "@specs-feup/clava/api/Joinpoints.js";
import Clava from "@specs-feup/clava/api/clava/Clava.js";
import { StructFlatteningAlgorithm } from "./LightStructFlattener.js";

export class LegacyStructFlattener extends StructFlatteningAlgorithm {
    constructor(silent: boolean = false) {
        super("LegacyStructFlattener", silent);
    }

    public flatten(fields: Field[], name: string, functions: FunctionJp[]): void {
        this.log(`Decomposing struct "${name}" with ${fields.length} field(s)`);
        this.logWarning("LegacyStructFlattener is deprecated. Consider using a more recent implementation.");
        this.logWarning("LegacyStructFlattener is always applied over all functions in the codebase (ignoring the provided function list).");

        const decls = this.getAllDeclsOfStruct(name);
        this.log(`Found ${decls.length} declarations for struct "${name}"`);

        for (const decl of decls) {
            this.decomposeDeclAndRefs(decl, fields);
        }
        this.logLine();

        const params = this.getAllParamsOfStruct(name);
        this.log(`Found ${params.length} params for struct "${name}"`);

        for (const param of params) {
            this.decomposeParam(param, fields);
        }
    }

    // -----------------------------------------------------------------------
    private getAllDeclsOfStruct(name: string): Vardecl[] {
        const decls = [];

        for (const decl of Query.search(Vardecl)) {
            const file = decl.getAncestor("file") as FileJp | undefined;
            if (file !== undefined && file.isHeader) {
                continue;
            }

            const type = decl.type;
            const typeName = this.simpleType(type);

            if (typeName.startsWith(name) && !decl.isParam) {
                decls.push(decl);
            }
        }
        return decls;
    }

    private decomposeDeclAndRefs(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        // First, decompose the decl
        const fieldDecls = this.decomposeDecl(decl, fields);

        // Then, find all references to the decl and replace them
        // local decl: the parent scope
        // global decl: the entire program (though there may be naming conflicts)
        const startJp = decl.isGlobal ? decl.root : decl.getAncestor("scope")!;
        const refs: Varref[] = [];

        for (const varref of Query.searchFrom(startJp, Varref)) {
            if (varref.name === decl.name) {
                refs.push(varref);
            }
        }
        for (const varref of refs) {
            this.replaceRef(varref, fieldDecls);
        }

        decl.getAncestor("declStmt").detach();
        return fieldDecls;
    }

    private decomposeDecl(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] =
            this.isInitialized(decl) ?
                this.createNewVarsWithInit(decl, fields) :
                this.createNewVarsNoInit(decl, fields);

        for (const [_, newVar] of newVars.reverse()) {
            const parentStmt = decl.getAncestor("declStmt") as DeclStmt;
            const wrappedDecl = ClavaJoinPoints.declStmt(newVar);
            parentStmt.insertAfter(wrappedDecl);
        }

        return newVars;
    }

    private isInitialized(decl: Vardecl) {
        if (!decl.hasInit) {
            return false;
        }
        if (decl.children.length == 1) {
            const child = decl.children[0];
            if (child instanceof Varref) {
                return true;
            }
            if ((child instanceof Expression) && child.children.length == 0) {
                return false;
            }
        }
        return true;
    }

    private createNewVarsNoInit(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];
        const declName = decl.name;

        for (const field of fields) {
            const fieldName = field.name;
            const newVarName = `${declName}_${fieldName}`;

            let fieldType = field.type;
            if (decl.type.kind == "PointerType") {
                fieldType = ClavaJoinPoints.pointer(fieldType);
            }

            // This only works for one-dimensional arrays
            if (decl.type.isArray && !(decl.type instanceof VariableArrayType)) {
                const arrayType = decl.type as ArrayType;
                const arraySize = ClavaJoinPoints.exprLiteral(String(arrayType.arraySize));
                const newType = ClavaJoinPoints.variableArrayType(field.type, arraySize);

                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, newType);
                newVars.push([fieldName, newVar]);

            }
            else if (decl.type.isArray && decl.type instanceof VariableArrayType) {
                this.logWarning("Variable array type not supported: " + decl.code);
            }
            else {
                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, fieldType);
                newVars.push([fieldName, newVar]);
            }
        }

        return newVars;
    }

    private createNewVarsWithInit(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        let initVars: [string, Vardecl][] = [];

        const decomposers: StructDeclFlattener[] = [
            new DirectListDecl(),
            new PointerListDecl(),
            new MallocDecl(),
            new StructToStructDecl(),
            new ArrayOfStructsDecl()
        ];
        for (const decomposer of decomposers) {
            if (decomposer.validate(decl)) {
                return decomposer.decompose(decl, fields);
            }
        }

        this.logWarning("Could not decompose init: " + decl.code);
        return initVars;
    }

    private replaceRef(ref: Varref, fieldDecls: [string, Vardecl][]): void {
        // If it's part of a decl struct-to-struct assignment, decompose it later
        if (ref.getAncestor("vardecl") != null) {
            const decl = ref.getAncestor("vardecl") as Vardecl;
            const declType = this.simpleType(decl.type);
            const refType = this.simpleType(ref.type);

            if (declType === refType) {
                return;
            }
        }
        // If the varref is a member access, replace it with a ref to the field decl
        if (ref.parent instanceof MemberAccess) {
            this.replaceRefByField(ref, fieldDecls);
        }
        // Varref is a member access in an array of structs, e.g., foo[0].bar
        else if (ref.parent instanceof ArrayAccess && ref.parent.getAncestor("memberAccess") != null) {
            this.replaceArrayRefByField(ref, fieldDecls);
        }
        // Struct-to-struct assignment, e.g., foo = bar
        else if (ref.getAncestor("binaryOp") != null) {
            const binaryOp = ref.getAncestor("binaryOp") as BinaryOp;

            if (binaryOp.kind === "assign") {
                const leftRef = Query.searchFromInclusive(binaryOp.left, Varref).first() as Varref;
                const rightRef = Query.searchFromInclusive(binaryOp.right, Varref).first() as Varref;

                const isLeft = leftRef.name === ref.name;
                this.replaceStructToStructAssignment(leftRef, rightRef, fieldDecls, isLeft);

                binaryOp.parent.detach();
                return;

            }
        }
        // Struct-to-struct assignment using operator=
        const parentCall = ref.getAncestor("call") == null ? null : ref.getAncestor("call") as Call;
        if (parentCall != null && parentCall.name.includes("operator=")) {
            const leftRef = Query.searchFromInclusive(parentCall.args[0], Varref).first() as Varref;
            const rightRef = Query.searchFromInclusive(parentCall.args[1], Varref).first() as Varref;
            const isLeft = leftRef.name === ref.name;

            this.replaceStructToStructAssignment(leftRef, rightRef, fieldDecls, isLeft);

            parentCall.parent.detach();
            return;
        }

        // Struct passed as argument to a function, e.g., doSomething(bar)
        else if (ref.isFunctionArgument) {
            this.replaceRefArg(ref, fieldDecls);
        }
        // Unknown case
        else {
            //this.logWarning(`Could not replace ref: ${ref.code}`);
        }
    }

    private replaceRefByField(ref: Varref, fieldDecls: [string, Vardecl][]): void {
        const fieldAccess = ref.parent as MemberAccess;
        const fieldName = fieldAccess.name;

        const nameAndVardecl = fieldDecls.find(([name, _]) => name === fieldName)!;
        const newVar = nameAndVardecl[1];
        const newRef = ClavaJoinPoints.varRef(newVar);

        // foo.bar
        if (!fieldAccess.arrow) {
            fieldAccess.replaceWith(newRef);
        }
        else {
            const derefRef = ClavaJoinPoints.unaryOp("*", newRef);

            // a + foo->bar
            if (fieldAccess.parent instanceof BinaryOp && fieldAccess.parent.rightJp == fieldAccess) {
                const parenthesis = ClavaJoinPoints.parenthesis(derefRef);
                fieldAccess.replaceWith(parenthesis);
            }
            // foo->bar
            else {
                fieldAccess.replaceWith(derefRef);
            }
        }
    }

    private replaceStructToStructAssignment(leftRef: Varref, rightRef: Varref, fieldDecls: [string, Vardecl][], isLeft: boolean): void {
        const newExprs: Statement[] = [];

        const decomposers = [
            new ScalarToScalarAssignment(),
            new ArrayToArrayAssignment(),
            new PointerToScalarAssignment(),
            new PointerToPointerAssignment(),
            new DerefToScalarAssignment(),
            new StructToArrayPositionAssignment()
        ];

        for (const decomposer of decomposers) {
            if (decomposer.validate(leftRef, rightRef)) {
                const fieldExprs = decomposer.decompose(leftRef, rightRef, fieldDecls, isLeft);
                newExprs.push(...fieldExprs);
                break;
            }
        }

        if (newExprs.length == 0) {
            this.logWarning(`Could not decompose struct assignment with l-value ${leftRef.code} and r-value ${rightRef.code}`);
            return;
        }

        for (const expr of newExprs) {
            leftRef.parent.insertAfter(expr);
        }
    }

    private replaceArrayRefByField(ref: Varref, fieldDecls: [string, Vardecl][]): void {
        const arrayAccess = ref.parent as ArrayAccess;
        const arrayIndex = arrayAccess.children[1].copy() as Expression;
        const memberAccess = ref.parent.getAncestor("memberAccess") as MemberAccess;

        const fieldName = memberAccess.name;
        const fieldArray = fieldDecls.find(([name, _]) => name === fieldName)![1];

        const newVar = fieldArray.varref();
        const arrAccess = ClavaJoinPoints.arrayAccess(newVar, arrayIndex);

        memberAccess.replaceWith(arrAccess);
    }

    private replaceRefArg(ref: Varref, fieldDecls: [string, Vardecl][]): void {
        const call = ref.getAncestor("call") as Call;
        let refIndex = -1;
        const newArgs: Expression[] = [];

        for (let i = 0; i < call.args.length; i++) {
            const arg = call.args[i] as Expression;

            // doSomething(Data bar) -> Data bar; doSomething(bar)
            // doSomething(Data *bar) -> Data *bar; doSomething(bar)
            if (arg instanceof Varref && arg.name === ref.name) {
                for (const [_, newVar] of fieldDecls) {
                    const newArg = ClavaJoinPoints.varRef(newVar);
                    newArgs.push(newArg);
                }
                refIndex = i;
            }
            // doSomething(Data bar) -> Data *bar; doSomething(*bar)
            else if (arg instanceof UnaryOp && arg.kind === "deref" && arg.children[0] instanceof Varref) {
                for (const [_, newVar] of fieldDecls) {
                    const newRef = ClavaJoinPoints.varRef(newVar);
                    const newArg = ClavaJoinPoints.unaryOp("*", newRef);
                    newArgs.push(newArg);
                }
                refIndex = i;
            }
            // doSomething(Data *bar) -> Data bar; doSomething(&bar)
            else if (arg instanceof UnaryOp && arg.kind === "addr_of" && arg.children[0] instanceof Varref) {
                for (const [_, newVar] of fieldDecls) {
                    const newRef = ClavaJoinPoints.varRef(newVar);
                    const newArg = ClavaJoinPoints.unaryOp("&", newRef);
                    newArgs.push(newArg);
                }
                refIndex = i;
            }
        }
        const prologue = call.args.slice(0, refIndex) as Expression[];
        const reversedArgs = newArgs.reverse();
        const epilogue = call.args.slice(refIndex + 1) as Expression[];
        const fullArgs = [...prologue, ...reversedArgs, ...epilogue];

        const newCall = ClavaJoinPoints.call(call.function, ...fullArgs);
        call.replaceWith(newCall);
    }

    private getAllParamsOfStruct(name: string): Param[] {
        const params = [];

        for (const decl of Query.search(Param)) {
            const type = decl.type;
            const typeName = this.simpleType(type);
            const parentFun = decl.getAncestor("function") as FunctionJp;
            const hasParentFunction = parentFun != undefined && parentFun.isImplementation;

            if (typeName === name && decl.isParam && hasParentFunction) {
                params.push(decl);
            }
        }
        return params;
    }

    private decomposeParam(param: Param, fields: Field[]): void {
        const fun = param.getAncestor("function") as FunctionJp;
        const scope = fun.body;

        const fieldParams = this.replaceParamByFields(param, fields);

        for (const varref of Query.searchFrom(scope, Varref)) {
            if (varref.name === param.name) {
                this.replaceRef(varref, fieldParams);
            }
        }
    }

    private replaceParamByFields(param: Param, fields: Field[]): [string, Param][] {
        const newVars = this.createNewVarsNoInit(param, fields);
        const newParams: [string, Param][] = [];

        for (const [fieldName, newVar] of newVars) {
            const newParam = ClavaJoinPoints.param(newVar.name, newVar.type);
            newParams.push([fieldName, newParam]);
        }

        const fun = param.parent as FunctionJp;
        const newFunParams: Param[] = [];

        for (const funParam of fun.params) {
            if (funParam.name === param.name) {
                newParams.forEach(([_, newParam]) => newFunParams.push(newParam));
            }
            else {
                newFunParams.push(funParam);
            }
        }
        fun.setParams(newFunParams);
        this.updateFunctionDeclarations(fun);

        return newParams;
    }

    private updateFunctionDeclarations(fun: FunctionJp): void {
        for (const f of Query.search(FunctionJp, { name: fun.name })) {
            if (!f.isImplementation) {
                const funDeclStr = `${fun.getDeclaration(true)};`;
                const newFunDecl = ClavaJoinPoints.stmtLiteral(funDeclStr);
                f.replaceWith(newFunDecl);
            }
        }
    }
}

export class StructDecomposerUtil {
    public static generateMemcpy(dest: Expression, source: Expression, size: Expression): Statement {
        const retType = ClavaJoinPoints.type("void*");
        const call = ClavaJoinPoints.callFromName("memcpy", retType, dest, source, size);

        if (Clava.isCxx()) {
            call.setName("std::memcpy");
            for (const file of Clava.getProgram().files) {
                file.addInclude("cstring", true);
            }
        }
        return ClavaJoinPoints.exprStmt(call);
    }
}

interface StructDeclFlattener {
    validate(decl: Vardecl): boolean;
    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][];
}

/**
 * Decomposes struct initializations that are done by direct list assignment,
 * of AST structure like:
 * >vardecl
 * ->initList
 * -->intLiteral
 * -->floatLiteral
 * -->literal
 * Examples:
 * Data dataInit1 = {102, 98.9, "Sample Data 1"}
 * Data dataInit2 = {.id = 103, .value = 97.9, .name = "Sample Data 2"}
 * Data dataInit3 = {.value = 96.9, .id = 104, .name = "Sample Data 3"}
 * Data dataInit4 = {5}
 * Data dataInit5 = {.id = 105}
 */
class DirectListDecl implements StructDeclFlattener {
    validate(decl: Vardecl): boolean {
        const cond1 = decl.children.length != 1;
        const cond2 = decl.type.isArray;
        if (cond1 || cond2) {
            return false;
        }
        return decl.children[0] instanceof InitList;
    }

    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];

        const initList = decl.children[0] as InitList;

        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            const fieldName = field.name;
            const fieldInit = initList.children[i];
            const newVarName = `${decl.name}_${fieldName}`;

            if (fieldInit instanceof ImplicitValue) {
                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, field.type);
                newVars.push([fieldName, newVar]);
            }
            else if (fieldInit instanceof Literal) {
                const newVar = ClavaJoinPoints.varDecl(newVarName, fieldInit.copy());
                newVars.push([fieldName, newVar]);
            }
            else {
                console.log(`[DirectListAssignment] Unknown init ${fieldInit}`);
                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, field.type);
                newVars.push([fieldName, newVar]);
            }
        }

        return newVars;
    }
}

/**
 * Decomposes struct initializations that are done by assigning a list to a pointer,
 * of AST structure like:
 * >vardecl
 * ->unaryOp  {kind: addr_of}
 * -->literal
 * --->initList
 * ---->intLiteral
 * ---->implicitValue
 * ---->implicitValue
 * Examples:
 * Data *dataInit6 = &(Data){106, 95.9, "Sample Data 6"}
 * Data *dataInit7 = &(Data){.id = 107, .value = 94.9, .name = "Sample Data 7"}
 * Data *dataInit8 = &(Data){.value = 93.9, .id = 108, .name = "Sample Data 8"}
 * Data *dataInit9 = &(Data){109}
 * Data *dataInit10 = &(Data){.id = 110}
 */
class PointerListDecl implements StructDeclFlattener {
    validate(decl: Vardecl): boolean {
        try {
            const cond1 = decl.children.length === 1;
            const cond2 = decl.children[0] instanceof UnaryOp && decl.children[0].kind === "addr_of";
            const cond3 = decl.children[0].children[0] instanceof Literal;
            const cond4 = decl.children[0].children[0].children[0] instanceof InitList;
            if (!(cond1 && cond2 && cond3 && cond4)) {
                return false;
            }
        } catch (e) {
            return false;
        }
        return true;
    }

    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];

        const initList = decl.children[0].children[0].children[0] as InitList;

        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            const fieldName = field.name;
            const fieldInit = initList.children[i];
            const newVarName = `${decl.name}_${fieldName}`;
            const pointerType = ClavaJoinPoints.pointer(field.type);

            if (fieldInit instanceof ImplicitValue) {
                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, pointerType);
                newVars.push([fieldName, newVar]);
            }
            else if (fieldInit instanceof Literal) {
                const initValName = `${newVarName}_init`;
                const initVal = ClavaJoinPoints.varDecl(initValName, fieldInit.copy());
                const addrOfInitVal = ClavaJoinPoints.unaryOp("&", initVal.varref());
                decl.insertBefore(initVal);

                const newVar = ClavaJoinPoints.varDecl(newVarName, addrOfInitVal);
                newVars.push([fieldName, newVar]);
            }
            else {
                console.log(`[DirectListAssignment] Unknown init ${fieldInit}`);
                const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, field.type);
                newVars.push([fieldName, newVar]);
            }
        }

        return newVars;
    }
}

/**
 * Decomposes struct initializations that are done by assigning a list to a pointer,
 * of AST structure like:
 * >vardecl
 * ->cast
 * -->call  {fun: malloc}
 * --->varref  {name: malloc}  {type: functionType}
 * --->unaryExprOrType
 * or
 * >vardecl
 * ->call  {fun: malloc}
 * -->varref  {name: malloc}  {type: functionType}
 * -->unaryExprOrType
 * Examples:
 * Data *dataInit12 = malloc(sizeof(Data))
 * Data *dataInit13 = (Data *) malloc(sizeof(Data))
 * Data *dataInit15 = (Data *) calloc(1, sizeof(Data))
 *
 */
class MallocDecl implements StructDeclFlattener {
    validate(decl: Vardecl): boolean {
        const cond1 = decl.children.length === 1;
        if (!cond1) {
            return false;
        }
        const possibleCall = decl.children[0] instanceof Cast ? decl.children[0].children[0] : decl.children[0];

        if (possibleCall instanceof Call) {
            const cond2 = [/*"calloc",*/ "malloc"].includes(possibleCall.name);
            if (!cond2) {
                if (possibleCall.name == "calloc") {
                    console.log(`[MallocAssignment] calloc is not supported yet`);
                }
                return false;
            }

            const lastArg = possibleCall.args[possibleCall.args.length - 1];
            if (lastArg instanceof UnaryExprOrType) {

                const isSizeof = lastArg.kind === "sizeof";
                if (!isSizeof) {
                    return false;
                }
                const simpleDeclType = decl.type.code.replace("*", "").replace("struct ", "").trim();
                const simpleLastArgType = lastArg.argType.code.replace("*", "").replace("struct ", "").trim();

                if (simpleDeclType !== simpleLastArgType) {
                    console.log(`[MallocAssignment] Different types in malloc/calloc: ${decl.type.code} and ${lastArg.argType.code}`);
                    return false;
                }
                return true;
            }
            else if (lastArg instanceof IntLiteral) {
                const val = lastArg.value;
                const structName = decl.type.code.replace("*", "").replace("struct ", "").trim();
                console.log(`[MallocAssignment] malloc/calloc size with constant size ${val}, assuming this is enough for struct type ${structName}`);
                return true;
            }
            else if (lastArg instanceof BinaryOp) {
                const lhs = lastArg.left;
                const rhs = lastArg.right;

                const sizeof = (lhs instanceof UnaryExprOrType && lhs.kind === "sizeof") ?
                    lhs : (rhs instanceof UnaryExprOrType && rhs.kind === "sizeof") ? rhs : undefined;
                const factor = (lhs instanceof IntLiteral) ? lhs : (rhs instanceof IntLiteral) ? rhs : undefined;

                if (sizeof === undefined || factor === undefined || factor.astId == sizeof.astId) {
                    console.log(`[MallocAssignment] Unknown malloc/calloc size given by binary op`);
                    return false;
                }

                const simpleDeclType = decl.type.code.replace("*", "").replace("struct ", "").trim();
                const simpleLastArgType = sizeof.argType.code.replace("*", "").replace("struct ", "").trim();

                if (simpleDeclType !== simpleLastArgType) {
                    console.log(`[MallocAssignment] Different types in malloc/calloc: ${decl.type.code} and ${sizeof.argType.code}`);
                    return false;
                }
                return true;
            }
            else {
                console.log(`[MallocAssignment] Unknown malloc/calloc size given by JP type ${lastArg.joinPointType}`);
                return false;
            }
        }
        else {
            return false;
        }
    }

    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];

        for (let i = 0; i < fields.length; i++) {
            const type = fields[i].type;
            const pointerType = ClavaJoinPoints.pointer(type);
            const fieldName = fields[i].name;
            const newVarName = `${decl.name}_${fieldName}`;

            const lastArg = Query.searchFrom(decl, Call).first()!.args[0];
            let sizeofArg: Expression;

            if (lastArg instanceof BinaryOp) {
                const lhs = lastArg.left;
                const rhs = lastArg.right;

                const factor = (lhs instanceof IntLiteral) ? lhs : (rhs instanceof IntLiteral) ? rhs : undefined;

                sizeofArg = ClavaJoinPoints.binaryOp("*", ClavaJoinPoints.exprLiteral(`sizeof(${type.code})`), factor!);
            }
            else {
                sizeofArg = ClavaJoinPoints.exprLiteral(`sizeof(${type.code})`);
            }

            const call = ClavaJoinPoints.callFromName("malloc", ClavaJoinPoints.type("void*"), sizeofArg);
            const cast = ClavaJoinPoints.cStyleCast(pointerType, call);

            const newVar = ClavaJoinPoints.varDecl(newVarName, cast);
            newVars.push([fieldName, newVar]);
        }

        return newVars;
    }
}

class StructToStructDecl implements StructDeclFlattener {
    validate(decl: Vardecl): boolean {
        if (decl.children.length !== 1) {
            return false;
        }
        const varref = Query.searchFrom(decl, Varref).first();
        if (varref == undefined) {
            return false;
        }
        const declBaseType = decl.type.code.replace("*", "").replace("struct ", "").trim();
        const varrefBaseType = varref.type.code.replace("*", "").replace("struct ", "").trim();

        return declBaseType === varrefBaseType;
    }

    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];

        const declName = decl.name;
        const rhsVarref = Query.searchFrom(decl, Varref).first()!;

        const rhsIsDeref = rhsVarref.parent instanceof UnaryOp && rhsVarref.parent.kind === "deref";
        const rhsIsAddrOf = rhsVarref.parent instanceof UnaryOp && rhsVarref.parent.kind === "addr_of";
        const rhsIsPointer = rhsVarref.type.isPointer;
        const lhsIsPointer = decl.type.isPointer;

        for (const field of fields) {
            const fieldName = field.name;
            const lhsVarName = `${declName}_${fieldName}`;
            const rhsVarName = `${rhsVarref.name}_${fieldName}`;

            if (!lhsIsPointer && !rhsIsPointer) {
                if (field.type.isPointer) {
                    const dest = ClavaJoinPoints.unaryOp("&", ClavaJoinPoints.varRef(lhsVarName, field.type));
                    const src = ClavaJoinPoints.unaryOp("&", ClavaJoinPoints.varRef(rhsVarName, field.type));

                    const sizeof1 = ClavaJoinPoints.exprLiteral(`sizeof(${rhsVarName})`);
                    const sizeof2 = ClavaJoinPoints.exprLiteral(`sizeof(${rhsVarName}[0])`);
                    const size = ClavaJoinPoints.binaryOp("/", sizeof1, sizeof2);

                    const memcpy = StructDecomposerUtil.generateMemcpy(dest, src, size);

                    const newLhs = ClavaJoinPoints.varDeclNoInit(lhsVarName, field.type);
                    decl.insertAfter(memcpy);

                    newVars.push([fieldName, newLhs]);
                }
                else {
                    const dummyRhs = ClavaJoinPoints.varRef(rhsVarName, field.type);
                    const newLhs = ClavaJoinPoints.varDecl(lhsVarName, dummyRhs);

                    newVars.push([fieldName, newLhs]);
                }
            }
            else if (!lhsIsPointer && rhsIsPointer && rhsIsDeref) {
                const pointerType = ClavaJoinPoints.pointer(field.type);
                const dummyRhs = ClavaJoinPoints.varRef(rhsVarName, pointerType);
                const derefRhs = ClavaJoinPoints.unaryOp("*", dummyRhs);
                const newLhs = ClavaJoinPoints.varDecl(lhsVarName, derefRhs);

                newVars.push([fieldName, newLhs]);
            }
            else if (lhsIsPointer && rhsIsPointer) {
                const pointerType = ClavaJoinPoints.pointer(field.type);
                const dummyRhs = ClavaJoinPoints.varRef(rhsVarName, pointerType);
                const newLhs = ClavaJoinPoints.varDecl(lhsVarName, dummyRhs);

                newVars.push([fieldName, newLhs]);
            }
            else if (lhsIsPointer && !rhsIsPointer && rhsIsAddrOf) {
                const dummyRhs = ClavaJoinPoints.varRef(rhsVarName, field.type);
                const addrOfRhs = ClavaJoinPoints.unaryOp("&", dummyRhs);
                const newLhs = ClavaJoinPoints.varDecl(lhsVarName, addrOfRhs);

                newVars.push([fieldName, newLhs]);
            }
        }

        return newVars;
    }
}

class ArrayOfStructsDecl implements StructDeclFlattener {
    validate(decl: Vardecl): boolean {
        const isArray = decl.type.isArray;
        if (!isArray) {
            return false;
        }
        if (decl.children.length !== 1) {
            return false;
        }
        if (!(decl.children[0] instanceof InitList)) {
            return false;
        }
        return true;
    }

    decompose(decl: Vardecl, fields: Field[]): [string, Vardecl][] {
        const newVars: [string, Vardecl][] = [];

        for (const field of fields) {
            const fieldName = field.name;
            const newVarName = `${decl.name}_${fieldName}`;

            const arrayType = decl.type as ArrayType;
            const arraySize = ClavaJoinPoints.exprLiteral(String(arrayType.arraySize));
            const newType = ClavaJoinPoints.variableArrayType(field.type, arraySize);

            const newVar = ClavaJoinPoints.varDeclNoInit(newVarName, newType);
            newVars.push([fieldName, newVar]);
        }

        const arrayAccesses: ExprStmt[] = [];
        const initMasterList = decl.children[0] as InitList;

        for (let i = 0; i < initMasterList.children.length; i++) {
            const initList = initMasterList.children[i] as InitList;
            const idx = ClavaJoinPoints.integerLiteral(i) as IntLiteral;

            for (let j = 0; j < fields.length; j++) {
                const arrayDecl = newVars[j][1];
                // alternative: actually create an ArrayAccess using the ref and idx
                const arrayAccess = ClavaJoinPoints.exprLiteral(`${arrayDecl.name}[${idx.value}]`);
                const fieldInit = initList.children[j];

                if (!(fieldInit instanceof ImplicitValue)) {
                    const binaryOp = ClavaJoinPoints.binaryOp("assign", arrayAccess, ClavaJoinPoints.exprLiteral(fieldInit.code));
                    const expr = ClavaJoinPoints.exprStmt(binaryOp);
                    arrayAccesses.push(expr);
                }
            }
        }
        for (const expr of arrayAccesses.reverse()) {
            decl.insertAfter(expr);
        }
        return newVars;
    }
}

abstract class StructRefFlattener {
    public abstract validate(leftRef: Varref, rightRef: Varref): boolean;

    public decompose(leftRef: Varref, rightRef: Varref, fieldDecls: [string, Vardecl][], isLeft: boolean): Statement[] {
        const newExprs: Statement[] = [];

        for (const [fieldName, fieldDecl] of fieldDecls) {
            const lhsVarName = `${leftRef.name}_${fieldName}`;
            const rhsVarName = `${rightRef.name}_${fieldName}`;

            const fieldExprs = this.decomposeField(leftRef, rightRef, fieldDecl, lhsVarName, rhsVarName, isLeft);
            newExprs.push(...fieldExprs);
        }

        return newExprs;
    }

    protected abstract decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[];
}

class ScalarToScalarAssignment extends StructRefFlattener {
    validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const lhsHasArrayAccess = leftRef.parent instanceof ArrayAccess;
        const rhsIsPointer = rightRef.type.isPointer;
        const rhsHasArrayAccess = rightRef.parent instanceof ArrayAccess;

        return !lhsIsPointer && !rhsIsPointer && !lhsHasArrayAccess && !rhsHasArrayAccess;
    }

    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const newExprs: Statement[] = [];

        if (fieldDecl.type.isArray) {
            const newLhs = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
            const newRhs = ClavaJoinPoints.varRef(rhsVarName, fieldDecl.type);
            const sizeof = ClavaJoinPoints.integerLiteral(fieldDecl.type.arraySize);
            const retType = ClavaJoinPoints.type("void*");
            const stmt = StructDecomposerUtil.generateMemcpy(newLhs, newRhs, sizeof);

            newExprs.push(stmt);
        }
        else {
            const newLhs = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
            const newRhs = ClavaJoinPoints.varRef(rhsVarName, fieldDecl.type);
            const assign = ClavaJoinPoints.binaryOp("=", newLhs, newRhs);
            const stmt = ClavaJoinPoints.exprStmt(assign);

            newExprs.push(stmt);
        }

        return newExprs;
    }
}

class ArrayToArrayAssignment extends StructRefFlattener {
    public validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const lhsHasArrayAccess = leftRef.parent instanceof ArrayAccess;
        const rhsIsPointer = rightRef.type.isPointer;
        const rhsHasArrayAccess = rightRef.parent instanceof ArrayAccess;

        return !lhsIsPointer && !rhsIsPointer && lhsHasArrayAccess && rhsHasArrayAccess;
    }

    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const lhsArrayAccess = leftRef.parent as ArrayAccess;
        const newLhsVar = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
        const newLhs = lhsArrayAccess.copy() as ArrayAccess;
        newLhs.setFirstChild(newLhsVar);

        const rhsArrayAccess = rightRef.parent as ArrayAccess;
        const newRhsVar = ClavaJoinPoints.varRef(rhsVarName, fieldDecl.type);
        const newRhs = rhsArrayAccess.copy() as ArrayAccess;
        newRhs.setFirstChild(newRhsVar);

        const binOp = ClavaJoinPoints.binaryOp("=", newLhs, newRhs);
        const stmt = ClavaJoinPoints.exprStmt(binOp);

        return [stmt];
    }
}

/**
 * foo = *bar
 */
class PointerToScalarAssignment extends StructRefFlattener {
    public validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const rhsIsPointer = rightRef.type.isPointer;
        const rhsIsDeref = rightRef.parent instanceof UnaryOp && rightRef.parent.kind === "deref";

        return !lhsIsPointer && rhsIsPointer && rhsIsDeref;
    }

    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const newLhs = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
        const pointerType = ClavaJoinPoints.pointer(fieldDecl.type);
        const newRhs = ClavaJoinPoints.varRef(rhsVarName, pointerType);
        const deref = ClavaJoinPoints.unaryOp("*", newRhs);
        const assign = ClavaJoinPoints.binaryOp("=", newLhs, deref);
        const stmt = ClavaJoinPoints.exprStmt(assign);

        return [stmt];
    }
}

class PointerToPointerAssignment extends StructRefFlattener {
    public validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const rhsIsPointer = rightRef.type.isPointer;

        return lhsIsPointer && rhsIsPointer;
    }
    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const pointerType = ClavaJoinPoints.pointer(fieldDecl.type);
        const newRhs = ClavaJoinPoints.varRef(rhsVarName, pointerType);
        const newLhs = ClavaJoinPoints.varRef(lhsVarName, pointerType);
        const assign = ClavaJoinPoints.binaryOp("=", newLhs, newRhs);
        const stmt = ClavaJoinPoints.exprStmt(assign);

        return [stmt];
    }
}

/**
 * foo = &bar, where foo is a pointer and bar is not
 */
class DerefToScalarAssignment extends StructRefFlattener {
    public validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const rhsIsPointer = rightRef.type.isPointer;
        const rhsIsAddrOf = rightRef.parent instanceof UnaryOp && rightRef.parent.kind === "addr_of";

        return lhsIsPointer && !rhsIsPointer && rhsIsAddrOf;
    }

    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const pointerType = ClavaJoinPoints.pointer(fieldDecl.type);
        const newRhs = ClavaJoinPoints.varRef(rhsVarName, fieldDecl.type);
        const addrOf = ClavaJoinPoints.unaryOp("&", newRhs);
        const newLhs = ClavaJoinPoints.varRef(lhsVarName, pointerType);
        const assign = ClavaJoinPoints.binaryOp("=", newLhs, addrOf);
        const stmt = ClavaJoinPoints.exprStmt(assign);

        return [stmt];
    }
}

/**
 * foo[i] = bar, where foo is an array of structs and bar is a struct
 * This only works if the array is 1D
 */
class StructToArrayPositionAssignment extends StructRefFlattener {
    public validate(leftRef: Varref, rightRef: Varref): boolean {
        const lhsIsPointer = leftRef.type.isPointer;
        const rhsIsPointer = rightRef.type.isPointer;
        const lhsIsArray = leftRef.type.isArray;
        const rhsIsArray = rightRef.type.isArray;

        return !lhsIsPointer && !rhsIsPointer && lhsIsArray && !rhsIsArray;
    }

    protected decomposeField(leftRef: Varref, rightRef: Varref, fieldDecl: Vardecl, lhsVarName: string, rhsVarName: string, isLeft: boolean): Statement[] {
        const statements: Statement[] = [];

        if (fieldDecl.type.isArray) {
            const lhsArrayAccess = leftRef.parent as ArrayAccess;
            const arrayIndexExpr = lhsArrayAccess.children[1] as Expression;

            const dest = fieldDecl.varref();

            const addrVarref = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
            const addrCalc = ClavaJoinPoints.binaryOp("+", addrVarref as Varref, arrayIndexExpr.copy() as Expression);
            const origin = ClavaJoinPoints.parenthesis(addrCalc);

            const sizeof = ClavaJoinPoints.integerLiteral(fieldDecl.type.arraySize);

            const stmt = StructDecomposerUtil.generateMemcpy(dest, origin, sizeof);
            statements.push(stmt);
        }
        else {
            const lhsArrayAccess = leftRef.parent as ArrayAccess;
            const arrayIndexExpr = lhsArrayAccess.children[1] as Expression;

            let newArrayAccess: Expression;
            if (isLeft) {
                const newLhsVarref = ClavaJoinPoints.varRef(lhsVarName, fieldDecl.type);
                newArrayAccess = ClavaJoinPoints.arrayAccess(newLhsVarref, arrayIndexExpr);
            }
            else {
                const arrayAccessStr = `${lhsVarName}[${arrayIndexExpr.code}]`;
                newArrayAccess = ClavaJoinPoints.exprLiteral(arrayAccessStr);
            }
            const newRhsVarref = ClavaJoinPoints.varRef(rhsVarName, fieldDecl.type);
            const assign = ClavaJoinPoints.binaryOp("=", newArrayAccess, newRhsVarref);
            const stmt = ClavaJoinPoints.exprStmt(assign);
            statements.push(stmt);
        }

        return statements;
    }
}

export { LegacyStructFlattener as LegacyStructDecomposer };
