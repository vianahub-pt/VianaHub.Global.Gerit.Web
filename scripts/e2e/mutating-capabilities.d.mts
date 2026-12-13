export declare const MUTATING_QA_CAPABILITIES: readonly string[];
export declare const MUTATING_QA_APPROVAL_OPTIONS: Readonly<Record<string, string>>;
export declare const USERS_QA_API_ORIGIN: string;
export function isValidUsersQaMutationApproval(value: unknown): value is string;
export function isExactQaApiTarget(apiBaseUrl: string | undefined, expectedOrigin?: string): boolean;
export function authorizeCapabilityQaMutation(capability: string, config: Record<string, string | undefined>): { capability: string; apiOrigin: string };
export function isParameterizationPageWriteAllowed(capability: string, method: string, pathname: string): boolean;
