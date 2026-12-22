# MallocHoister: limitations and future direction

Reviewed against the current worktree on 2026-12-22. This is an assessment of
the existing implementation, not a specification of supported inputs. No
generally safe subset has been formally defined or verified. The transformation
can report success while emitting invalid code or changing program behavior;
inspect and independently validate its output before using it.

## What it currently does

[`MallocHoister`](../../src/MallocHoister.ts) optionally inlines the target's
call tree, finds calls named `malloc` or `calloc`, adds a parameter to the
target function, replaces the allocation's enclosing binary operation's
right-hand side with that parameter, and inserts an allocation before calls
found by the target's name. `hoistAllMallocs` then removes `free` calls from
the target and rewrites declarations. `hoistMalloc` does not perform those
last two steps.

The existing condition check in [`AHoister`](../../src/AHoister.ts) checks
whether the call occurs in the target's function chain; it does not establish
that moving the allocation or changing the signature preserves behavior.

## Confirmed defects

- **Size:** `getSize` uses the first argument only when it is an integer
  literal. Otherwise, it uses an immediately preceding wrapper's `max=...`
  value if found, or silently falls back to 16. Thus a computed allocation
  size is not generally preserved. For `calloc`, both arguments determine the
  size, but the second is ignored.
- **Initialization:** the emitted allocation is always `malloc`, even when
  the original call was `calloc`, so zero-initialization is lost.
- **Ownership and failure:** `hoistAllMallocs` comments out every `free` call
  in the target, including unrelated calls and calls remaining after a failed
  hoist; it does this even when no allocations were found. It does not insert
  a corresponding caller-side `free`. This can leak memory and change other
  effects of the removed statement.
- **Repeated callers:** the same generated local variable name is inserted
  before each call. Two calls in the same scope can therefore produce
  redeclarations and fail compilation.
- **Success reporting:** the hoist can return success even when no caller was
  rewritten. The existing smoke test uses a function with no callers and does
  not compile the result or check allocation behavior.

These are not merely theoretical: temporary focused fixtures with
`skipInlining=true` showed a `calloc(4, 1)` rewritten as `malloc(4)`, and two
calls in the same scope produced a compiler error for a redeclared generated
variable. Another fixture with no allocations still had its `free(nullptr)`
commented out. The temporary exploratory tests were not retained as passing
regressions; the underlying implementation was not changed by this review.

## Additional unverified or unsafe assumptions

- **Allocation expression and control flow:** the implementation takes an
  enclosing `BinaryOp` without proving that it is the intended assignment,
  replaces its entire right-hand side, and inserts allocation before the caller
  call. Conditional execution, loops, early returns, intervening side effects,
  evaluation order, allocation failure, and expressions using local state
  therefore require analysis; moving an allocation is not automatically
  semantics-preserving.
- **Call sites and declarations:** callers and declarations are selected by
  name, not proven identity. External callers, function pointers, overloads,
  recursion, other translation units, headers, and declarations visible
  outside the loaded program are not proven to be updated consistently.
  The code assumes a call's parent can be used as an expression statement
  insertion point. The direct `hoistMalloc` entry point does not perform the
  declaration rewrite used by `hoistAllMallocs`.
- **Preliminary inlining:** an inlining failure prevents subsequent hoisting,
  but the inliner may already have modified the AST. It also rebuilds the AST.
  `hoistAllMallocs` reacquires its target by name after a successful rebuild;
  `hoistMalloc` continues with its original joinpoints. Identity after rebuild
  and rollback on failure are not established.
- **C and C++ details:** linkage, types and casts, variable scope, object
  lifetime, exceptions, custom allocators, and allocator interposition have not
  been comprehensively analyzed. The transformation recognizes calls by the
  names `malloc` and `calloc`; this is not general allocator support.

These points are evidence of missing guarantees, not a complete list of
unsupported forms or a claim that every listed case fails.

## Decision deferred

Two directions remain open; neither is selected by this document:

1. **Formally defined subset:** specify the allowed allocation expressions,
   control flow, call graph, linkage, ownership and language constructs.
   Implement an applicability analysis that proves the conditions before
   mutation, reports why an input cannot be handled, and leaves rejected
   programs unchanged. Expand the subset only with evidence.
2. **Broader general-purpose transformation:** define the desired semantics
   and incrementally support more allocation, ownership, control-flow and
   interprocedural cases, with explicit diagnostics where proof or rewriting
   is not possible. Even a general-purpose tool needs a stated contract and
   cannot assume arbitrary programs or unavailable callers are safe to rewrite.

Before choosing, determine whether the intent is only to move each allocation
to its caller or also to enable allocation reuse, and specify who owns and
frees the resulting memory. Decide how to handle allocation timing and failure,
public APIs and separately compiled callers, partial transformations, and
whether failed preliminary inlining must be transactional. Any intentionally
incompatible behavior change requires the plan's approval and migration policy.

For either direction, add durable C and C++ tests covering literal and
computed sizes, `calloc` zeroing, repeated and nested calls, unrelated and
failed-hoist frees, conditional/loop execution, indirect and external callers,
declarations across translation units, and inlining/rebuild failures. Compile
and compare defined behavior before and after at `-O0` and `-O2`; use
sanitizers where available. Tests should verify generated code and diagnostics,
not just the reported hoist count.
