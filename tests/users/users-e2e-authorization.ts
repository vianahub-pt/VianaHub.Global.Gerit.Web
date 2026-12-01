import { isExactQaApiTarget, isValidUsersQaMutationApproval, USERS_QA_API_ORIGIN } from "../../scripts/e2e/mutating-capabilities.mjs";

export { USERS_QA_API_ORIGIN };

export function authorizeUsersQaMutations(apiBaseUrl: string | undefined, perRunApproval: string | undefined) {
  if (!apiBaseUrl) throw new Error("GERIT_API_BASE_URL must explicitly identify the Users QA API.");
  if (!isExactQaApiTarget(apiBaseUrl)) {
    throw new Error("Users mutations are permitted only against the exact QA origin " + USERS_QA_API_ORIGIN + ".");
  }
  if (!isValidUsersQaMutationApproval(perRunApproval)) {
    throw new Error("Set E2E_USERS_QA_MUTATION_APPROVAL to a new UUID for this explicitly authorized QA run.");
  }
  return { target: USERS_QA_API_ORIGIN };
}
