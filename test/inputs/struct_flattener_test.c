typedef struct Point {
    int x;
    int y;
} Point;

int selected(Point point) {
    return point.x + point.y;
}

int untouched(Point point) {
    return point.x - point.y;
}
