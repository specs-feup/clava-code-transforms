static int plus(int value) { return value + 1; }
static int apply(int (*op)(int), int value) { return op(value); }

int first_result(void) { return apply(plus, 1); }
