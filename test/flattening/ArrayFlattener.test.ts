import { registerSourceCode } from "../utils.js";
import { ArrayFlattener } from "../../src/ArrayFlattener.js";

const code = `
#include <stdio.h>
#include <stdlib.h>

#define SIZE1 256
#define SIZE2 128

int globalA[SIZE1][SIZE2];

int sum2DArray(int arr[SIZE1][SIZE2])
{
    int sum = 0;
    for (int i = 0; i < SIZE1; i++)
    {
        for (int j = 0; j < SIZE2; j++)
        {
            sum += arr[i][j];
        }
    }
    return sum;
}

int main()
{
    int arr2D[SIZE1][SIZE2];
    int sum = sum2DArray(arr2D);
    return 0;
}
`;

describe("ArrayFlattener", () => {
    registerSourceCode(code);

    it("should flatten multidimensional arrays without throwing", () => {
        const arrayFlattener = new ArrayFlattener();
        // flattenAll doesn't return anything or throw if successful
        arrayFlattener.flattenAll();
    });
});
