#include <stdio.h>

int plus(int value);
int apply(int (*op)(int), int value);
int provider_run(void);

int main(void) {
    printf("%d %d\n", provider_run(), apply(plus, 2));
    return 0;
}
