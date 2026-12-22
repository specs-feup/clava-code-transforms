/*
 * Transformation: Same-TU Function-Pointer Specialization
 *
 * Clone a function taking a function-pointer parameter into a specialized
 * function that omits that parameter whenever a call site passes a concrete
 * function defined in the same translation unit (TU). Rewrite eligible direct
 * call sites to the clone while retaining the generic fallback for dynamic,
 * external, or non-specializable uses.
 *
 * Stress points & abstention criteria:
 * - Linkage/visibility: keep clones internal (static) unless ABI requires
 *   otherwise; retain fallback if external TUs or address-taken uses exist.
 * - ABI/type safety: abstain on incompatible function-pointer casts,
 *   mismatched calling conventions, or variadic mismatches.
 * - Escape/identity: abstain if the parameter is compared for equality,
 *   stored in globals/structs, or passed to another higher-order callee.
 * - Verification: differential outputs/side effects (-O0 vs -O2, ASan/UBSan)
 *   and absence of duplicate symbol definitions at link time.
 *
 * Expected output (after transformation):
 *
 *   #include <stddef.h>
 *   #include <stdio.h>
 *
 *   static int cmp_int(const void *a, const void *b) {
 *       int lhs = *(const int *)a;
 *       int rhs = *(const int *)b;
 *       return (lhs > rhs) - (lhs < rhs);
 *   }
 *
 *   static void sort_items_cmp_int(int *base, size_t n) {
 *       for (size_t i = 0; i < n; i++) {
 *           for (size_t j = i + 1; j < n; j++) {
 *               if (cmp_int(&base[i], &base[j]) > 0) {
 *                   int tmp = base[i];
 *                   base[i] = base[j];
 *                   base[j] = tmp;
 *               }
 *           }
 *       }
 *   }
 *
 *   static void sort_items(int *base, size_t n,
 *                          int (*cmp)(const void *, const void *)) {
 *       for (size_t i = 0; i < n; i++) {
 *           for (size_t j = i + 1; j < n; j++) {
 *               if (cmp(&base[i], &base[j]) > 0) {
 *                   int tmp = base[i];
 *                   base[i] = base[j];
 *                   base[j] = tmp;
 *               }
 *           }
 *       }
 *   }
 *
 *   int main(void) {
 *       int data[] = {4, 1, 3, 2};
 *       size_t n = sizeof(data) / sizeof(data[0]);
 *       sort_items_cmp_int(data, n);
 *       for (size_t i = 0; i < n; i++) {
 *           printf("%d%s", data[i], (i + 1 < n) ? " " : "\n");
 *       }
 *       return 0;
 *   }
 */

#include <stddef.h>
#include <stdio.h>

static int cmp_int(const void *a, const void *b)
{
    int lhs = *(const int *)a;
    int rhs = *(const int *)b;
    return (lhs > rhs) - (lhs < rhs);
}

static void sort_items(int *base, size_t n,
                       int (*cmp)(const void *, const void *))
{
    for (size_t i = 0; i < n; i++)
    {
        for (size_t j = i + 1; j < n; j++)
        {
            if (cmp(&base[i], &base[j]) > 0)
            {
                int tmp = base[i];
                base[i] = base[j];
                base[j] = tmp;
            }
        }
    }
}

int main(void)
{
    int data[] = {4, 1, 3, 2};
    size_t n = sizeof(data) / sizeof(data[0]);
    sort_items(data, n, cmp_int);
    for (size_t i = 0; i < n; i++)
    {
        printf("%d%s", data[i], (i + 1 < n) ? " " : "\n");
    }
    return 0;
}