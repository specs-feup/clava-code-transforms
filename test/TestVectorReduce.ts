import { VectorReduceSimplificator } from '../src/VectorReduceSimplification.js';

const vrs: VectorReduceSimplificator = new VectorReduceSimplificator();

const res = vrs.simplify();

console.log(`Performed ${res} modifications`);