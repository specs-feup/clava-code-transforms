import ClavaJoinPoints from "@specs-feup/clava/api/clava/ClavaJoinPoints.js";
import { Call, Cast, Expression, FileJp, FunctionJp, FunctionType, Joinpoint, NamedDecl, Param, ParenExpr, PointerType, StorageClass, Varref } from "@specs-feup/clava/api/Joinpoints.js";
import Query from "@specs-feup/lara/api/weaver/Query.js";
import { AdvancedTransform } from "./AdvancedTransform.js";

export interface FunctionPointerSpecializationResult {
    specializedCalls: number;
    specializedParameters: number;
}

interface SpecializationPlan {
    fun: FunctionJp;
    paramIndex: number;
    param: Param;
    target: FunctionJp;
    calls: Call[];
}

export class FunctionPointerSpecializer extends AdvancedTransform {
    constructor(silent: boolean = false) {
        super("FunctionPointerSpecializer", silent);
    }

    public specialize(): number {
        const functions = Query.search(FunctionJp).get()
            .filter((fun) => fun.isImplementation);
        return this.specializeFunctions(functions, Query.search(Call).get());
    }

    /**
     * Specializes eligible function-pointer occurrences in a file.
     * @param file - The FileJp that defines the specialization scope.
     */
    public specializeFile(file: FileJp): number {
        if (!(file instanceof FileJp)) {
            this.logWarning("Cannot specialize: the provided file is not a FileJp");
            return 0;
        }

        const functions = Query.search(FunctionJp).get().filter((fun) =>
            fun.isImplementation && this.belongsToFile(fun, file));
        const calls = Query.search(Call).get().filter((call) =>
            this.belongsToFile(call, file));
        return this.specializeFunctions(functions, calls);
    }

    /**
     * Specializes all eligible calls to one higher-order function.
     * @param fun - The higher-order FunctionJp to specialize.
     */
    public specializeFunction(fun: FunctionJp): number {
        if (!(fun instanceof FunctionJp) || !fun.isImplementation) {
            this.logWarning("Cannot specialize: the provided function is not an implementation");
            return 0;
        }
        return this.specializeFunctions([fun], Query.search(Call).get());
    }

    /**
     * Specializes one concrete call to an eligible higher-order function.
     * @param call - The direct call to specialize.
     */
    public specializeCall(call: Call): number {
        if (!(call instanceof Call)) {
            this.logWarning("Cannot specialize: the provided call is not a Call");
            return 0;
        }

        const fun = call.function?.canonical ?? call.definition?.canonical;
        if (!(fun instanceof FunctionJp) || !fun.isImplementation) {
            this.logWarning("Cannot specialize call: its callee is not an implementation");
            return 0;
        }
        const file = fun.getAncestor("file") as FileJp | null;
        if (!file || !this.belongsToFile(call, file)) {
            this.logWarning("Cannot specialize call outside the callee's translation unit");
            return 0;
        }

        for (let paramIndex = 0; paramIndex < fun.params.length; paramIndex++) {
            const param = fun.params[paramIndex];
            if (!this.isFunctionPointerParameter(param) ||
                paramIndex >= call.argList.length ||
                !this.isSafeToSpecialize(fun, param)) {
                continue;
            }

            const target = this.getEligibleTarget(fun, param, paramIndex, call);
            if (!target) {
                continue;
            }

            const count = this.specializeTarget(fun, paramIndex, param, target, [call]);
            if (count > 0 && !this.rebuildAfterTransform()) {
                throw new Error("Function-pointer specialization produced code that could not be rebuilt.");
            }
            return count;
        }

        this.logWarning(`Cannot specialize call to ${fun.name}: no validated concrete function-pointer argument`);
        return 0;
    }

    private specializeFunctions(functions: FunctionJp[], calls: Call[]): number {
        const plans: SpecializationPlan[] = [];
        const reservedCalls = new Set<string>();

        for (const fun of functions) {
            for (let paramIndex = 0; paramIndex < fun.params.length; paramIndex++) {
                const param = fun.params[paramIndex];
                if (!this.isFunctionPointerParameter(param) ||
                    !this.isSafeToSpecialize(fun, param)) {
                    continue;
                }

                const callsByTarget = this.groupEligibleCalls(fun, paramIndex, calls);
                for (const groupedCalls of callsByTarget.values()) {
                    const eligibleCalls = groupedCalls.filter((call) => !reservedCalls.has(call.astId));
                    if (eligibleCalls.length === 0) {
                        continue;
                    }
                    const target = this.getConcreteTarget(eligibleCalls[0].argList[paramIndex]);
                    if (!target) {
                        continue;
                    }
                    plans.push({ fun, paramIndex, param, target, calls: eligibleCalls });
                    eligibleCalls.forEach((call) => reservedCalls.add(call.astId));
                }
            }
        }

        const rewrites: { call: Call; clone: FunctionJp; paramIndex: number; depth: number }[] = [];
        for (const plan of plans) {
            const clone = this.createSpecializedClone(plan.fun, plan.paramIndex, plan.param, plan.target);
            if (!clone) {
                continue;
            }
            for (const call of plan.calls) {
                rewrites.push({ call, clone, paramIndex: plan.paramIndex, depth: call.depth });
            }
        }

        rewrites.sort((left, right) => right.depth - left.depth);
        for (const rewrite of rewrites) {
            this.rewriteCall(rewrite.call, rewrite.clone, rewrite.paramIndex);
        }

        const specializedCalls = rewrites.length;
        if (specializedCalls > 0 && !this.rebuildAfterTransform()) {
            throw new Error("Function-pointer specialization produced code that could not be rebuilt.");
        }
        return specializedCalls;
    }

    private specializeTarget(
        fun: FunctionJp,
        paramIndex: number,
        param: Param,
        target: FunctionJp,
        calls: Call[],
    ): number {
        const clone = this.createSpecializedClone(fun, paramIndex, param, target);
        if (!clone) {
            return 0;
        }
        for (const call of calls) {
            this.rewriteCall(call, clone, paramIndex);
        }
        return calls.length;
    }

    private createSpecializedClone(
        fun: FunctionJp,
        paramIndex: number,
        param: Param,
        target: FunctionJp,
    ): FunctionJp | undefined {
        const targetName = target.name;
        const cloneName = this.generateCloneName(fun.name, targetName);
        const clone = fun.clone(cloneName);
        if (!clone) {
            this.logWarning(`Could not clone ${fun.name} for ${targetName}`);
            return undefined;
        }

        const qualifiedName = target.qualifiedName;
        const callName = qualifiedName.includes("::")
            ? `::${qualifiedName.replace(/^::/, "")}`
            : target.name;
        // Clava's clone retains references to the original parameter until rebuild.
        for (const ref of Query.searchFrom(clone, Varref).get()) {
            if (this.refersToParameter(ref, param)) {
                const indirectCall = ref.getAncestor("call") as Call | null;
                if (indirectCall instanceof Call) {
                    indirectCall.setName(callName);
                }
            }
        }
        clone.setParams(clone.params.filter((_, index) => index !== paramIndex));
        clone.setStorageClass(StorageClass.STATIC);

        this.log(`Specialized ${fun.name}'s parameter ${param.name} for ${targetName}`);
        return clone;
    }

    private rewriteCall(call: Call, clone: FunctionJp, paramIndex: number): void {
        const args = call.argList
            .filter((_, index) => index !== paramIndex)
            .map((arg) => arg.copy() as Expression);
        const specializedCall = ClavaJoinPoints.call(clone, ...args);
        call.replaceWith(specializedCall);
    }

    private isFunctionPointerParameter(param: Param): boolean {
        if (!(param.type instanceof PointerType)) {
            return false;
        }
        const pointee = (param.type as PointerType).pointee.desugarAll;
        return pointee instanceof FunctionType || pointee.joinPointType === "functionType";
    }

    private isSafeToSpecialize(fun: FunctionJp, param: Param): boolean {
        const paramRefs = Query.searchFrom(fun, Varref).get()
            .filter((ref) => this.refersToParameter(ref, param));

        if (paramRefs.length === 0) {
            return false;
        }

        for (const ref of paramRefs) {
            const parentCall = ref.parent instanceof Call
                ? ref.parent
                : ref.getAncestor("call") as Call | null;
            if (!(parentCall instanceof Call) || parentCall.name !== param.name ||
                parentCall.argList.some((arg) =>
                    Query.searchFromInclusive(arg, Varref).get().some((candidate) => candidate.astId === ref.astId)) ||
                this.hasCastBeforeCall(ref, parentCall)) {
                this.logWarning(`Abstaining from ${fun.name}.${param.name}: pointer escapes, is compared, or is cast`);
                return false;
            }
        }

        const pointerType = param.type as PointerType;
        const pointee = pointerType.pointee.desugarAll as FunctionType;
        if (pointee.code.includes("...") || fun.functionType.code.includes("...")) {
            this.logWarning(`Abstaining from ${fun.name}.${param.name}: variadic signature`);
            return false;
        }
        if (this.hasUnsupportedCallingConvention(pointerType.code, pointerType.pointee.code,
            pointee.code, fun.functionType.code)) {
            this.logWarning(`Abstaining from ${fun.name}.${param.name}: calling convention`);
            return false;
        }

        const indirectCalls = Query.searchFrom(fun, Call).get()
            .filter((call) => call.name === param.name);
        if (indirectCalls.length === 0) {
            return false;
        }
        return true;
    }

    private hasCastBeforeCall(ref: Varref, call: Call): boolean {
        let parent: Joinpoint | undefined = ref.parent;
        while (parent && parent.astId !== call.astId) {
            if (parent instanceof Cast) {
                return true;
            }
            parent = parent.parent;
        }
        return false;
    }

    private hasUnsupportedCallingConvention(...types: string[]): boolean {
        return types.some((type) =>
            /__attribute|__declspec|__cdecl|__stdcall|__fastcall|__vectorcall|__thiscall|__regcall/.test(type));
    }

    private refersToParameter(ref: Varref, param: Param): boolean {
        return ref.name === param.name && ref.declaration?.astId === param.astId;
    }

    private belongsToFile(joinpoint: Call | FunctionJp, file: FileJp): boolean {
        const ancestor = joinpoint.getAncestor("file") as FileJp | null;
        return ancestor?.astId === file.astId;
    }

    private groupEligibleCalls(fun: FunctionJp, paramIndex: number, calls: Call[]):
        Map<string, Call[]> {
        const result = new Map<string, Call[]>();
        const param = fun.params[paramIndex];
        const file = fun.getAncestor("file") as FileJp | null;
        if (!file) {
            return result;
        }

        for (const call of calls) {
            if (!this.belongsToFile(call, file)) {
                continue;
            }
            const callee = call.function?.canonical ?? call.definition?.canonical;
            if (callee?.astId !== fun.canonical.astId) {
                continue;
            }
            if (paramIndex >= call.argList.length) {
                continue;
            }

            const target = this.getEligibleTarget(fun, param, paramIndex, call);
            if (!target) {
                continue;
            }

            const calls = result.get(target.astId) ?? [];
            calls.push(call);
            result.set(target.astId, calls);
        }

        return result;
    }

    private getEligibleTarget(fun: FunctionJp, param: Param, paramIndex: number, call: Call):
        FunctionJp | undefined {
        const arg = call.argList[paramIndex];
        if (!arg) {
            return undefined;
        }
        const target = this.getConcreteTarget(arg);
        if (!target || target.canonical.astId === fun.canonical.astId ||
            !target.isImplementation ||
            !this.targetsSameTranslationUnit(fun, target) ||
            !this.targetTypeMatchesParameter(param, target) ||
            this.targetHasOverloads(target) ||
            this.targetNameIsShadowed(fun, target) ||
            this.targetAddressIsTaken(target, call)) {
            return undefined;
        }
        return target;
    }

    private getConcreteTarget(arg: Expression): FunctionJp | undefined {
        let expression = arg;
        while (expression instanceof ParenExpr) {
            expression = expression.subExpr;
        }
        if (!(expression instanceof Varref)) {
            return undefined;
        }
        const declaration = expression.declaration;
        return declaration instanceof FunctionJp ? declaration : undefined;
    }

    private targetsSameTranslationUnit(left: FunctionJp, right: FunctionJp): boolean {
        const leftFile = left.getAncestor("file") as FileJp | null;
        const rightFile = right.getAncestor("file") as FileJp | null;
        if (!leftFile || !rightFile) {
            return false;
        }
        return leftFile.astId === rightFile.astId;
    }

    private targetTypeMatchesParameter(param: Param, target: FunctionJp): boolean {
        if (!(param.type instanceof PointerType)) {
            return false;
        }
        if (this.hasUnsupportedCallingConvention(target.functionType.code)) {
            this.logWarning(`Abstaining from ${target.name}: calling convention`);
            return false;
        }
        const pointee = (param.type as PointerType).pointee.desugarAll;
        if (!(pointee instanceof FunctionType)) {
            return false;
        }

        const pointerTypes = pointee.paramTypes.map((type) => type.code.replace(/\s+/g, " ").trim());
        const targetTypes = target.params.map((targetParam) =>
            targetParam.type.code.replace(/\s+/g, " ").trim());
        if (pointerTypes.length !== targetTypes.length) {
            return false;
        }

        if (pointee.returnType.code.replace(/\s+/g, " ").trim() !==
            target.returnType.code.replace(/\s+/g, " ").trim()) {
            return false;
        }
        return pointerTypes.every((type, index) => type === targetTypes[index]);
    }

    private targetNameIsShadowed(fun: FunctionJp, target: FunctionJp): boolean {
        const shadowed = fun.params.some((param) => param.name === target.name) ||
            Query.searchFrom(fun, NamedDecl).get().some((decl) => decl.name === target.name);
        if (shadowed) {
            this.logWarning(`Abstaining from ${fun.name}: target name ${target.name} is shadowed`);
        }
        return shadowed;
    }

    private targetHasOverloads(target: FunctionJp): boolean {
        const overloaded = Query.search(FunctionJp, { name: target.name }).get().some((candidate) =>
            candidate.qualifiedName === target.qualifiedName &&
            this.targetsSameTranslationUnit(candidate, target) &&
            candidate.canonical.astId !== target.canonical.astId);
        if (overloaded) {
            this.logWarning(`Abstaining from overloaded target ${target.qualifiedName}`);
        }
        return overloaded;
    }

    private targetAddressIsTaken(target: FunctionJp, eligibleCall: Call): boolean {
        const targetId = target.canonical.astId;
        const calleeId = eligibleCall.function?.canonical.astId;
        const eligibleIndex = eligibleCall.argList.findIndex((arg) =>
            this.getConcreteTarget(arg)?.canonical.astId === targetId);

        for (const ref of Query.search(Varref, { name: target.name }).get()) {
            const declaration = ref.declaration;
            if (!(declaration instanceof FunctionJp) || declaration.canonical.astId !== targetId) {
                continue;
            }
            const call = ref.getAncestor("call");
            if (!(call instanceof Call)) {
                return true;
            }
            const argIndex = call.argList.findIndex((arg) =>
                Query.searchFromInclusive(arg, Varref).get().some((candidate) => candidate.astId === ref.astId));
            if (argIndex < 0) {
                if (call.function?.canonical.astId !== targetId) {
                    return true;
                }
            } else if (argIndex !== eligibleIndex || call.function?.canonical.astId !== calleeId ||
                this.getConcreteTarget(call.argList[argIndex])?.canonical.astId !== targetId) {
                return true;
            }
        }
        return false;
    }

    private generateCloneName(functionName: string, targetName: string): string {
        const base = `${functionName}_${targetName}`;
        const names = new Set(Query.search(NamedDecl).get().map((decl) => decl.name));
        if (!names.has(base)) {
            return base;
        }
        let suffix = 2;
        while (names.has(`${base}_${suffix}`)) {
            suffix++;
        }
        return `${base}_${suffix}`;
    }
}
