export function matchesExpectedQaIdentity(
  userId: unknown,
  tenantId: unknown,
  expectedUserId: unknown,
  expectedTenantId: unknown,
): boolean;

export function matchesSessionClaimsIdentity(input: {
  sessionUserId: unknown;
  sessionTenantId: unknown;
  sessionEmail: unknown;
  tokenUserId: unknown;
  tokenTenantId: unknown;
  tokenEmail?: unknown;
  configuredEmail: unknown;
}): boolean;
