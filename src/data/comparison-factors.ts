/** Sourced conversion factors (Ofgem typical home, DUKES peak demand, Hinkley Point C), typed. */
import factors from "./insights/snapshots/comparison-factors.json";
import type { ComparisonFactors } from "../domain/homes";

export const comparisonFactors = factors as ComparisonFactors;
