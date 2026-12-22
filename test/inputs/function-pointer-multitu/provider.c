int plus(int value) { return value + 1; }

int apply(int (*op)(int), int value) { return op(value); }

int provider_run(void) { return apply(plus, 1); }
