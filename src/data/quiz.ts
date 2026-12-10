/** Data for /quiz. services.json is a copy of research/services.json (tests/quiz.test.ts fails if they drift; refresh
 * with `cp research/services.json src/data/quiz/services.json`). Provider ownership is resolved on the server so the
 * ownership snapshot is not sent to the browser. */
import type { OwnershipSnapshot } from "../domain/ownership";
import { quizProviders, type ProviderOwnership, type QuizData } from "../domain/quiz";
import ownershipJson from "./insights/snapshots/ownership.json";
import servicesJson from "./quiz/services.json";

export const quizData = servicesJson as unknown as QuizData;
export const quizOwnershipRetrieved = (ownershipJson as unknown as OwnershipSnapshot).retrieved;

let cached: Record<string, ProviderOwnership> | null = null;
export function loadQuizProviders(): Record<string, ProviderOwnership> {
  cached ??= quizProviders(quizData, ownershipJson as unknown as OwnershipSnapshot);
  return cached;
}
