#include <stdio.h>

int first_result(void);
static int plus(int value) { return value + 10; }
static int apply(int (*op)(int), int value) { return op(value); }

int main(void) {
    printf("%d %d\n", first_result(), apply(plus, 2));
    return 0;
}
