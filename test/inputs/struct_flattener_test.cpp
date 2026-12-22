struct Point {
    int x;
    int y;
};

class PlainClass {
public:
    int x;
    int y;
};

int class_member(PlainClass value) {
    return value.x;
}

int selected(Point point) {
    return point.x + point.y;
}

int untouched(Point point) {
    return point.x - point.y;
}
