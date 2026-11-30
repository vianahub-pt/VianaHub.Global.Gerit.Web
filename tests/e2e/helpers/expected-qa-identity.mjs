function positiveSafeInteger(value) {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? value : null;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function matchesExpectedQaIdentity(userId, tenantId, expectedUserId, expectedTenantId) {
  const actualUserId = positiveSafeInteger(userId);
  const actualTenantId = positiveSafeInteger(tenantId);
  const approvedUserId = positiveSafeInteger(expectedUserId);
  const approvedTenantId = positiveSafeInteger(expectedTenantId);

  return actualUserId !== null && actualTenantId !== null &&
    approvedUserId !== null && approvedTenantId !== null &&
    actualUserId === approvedUserId && actualTenantId === approvedTenantId;
}

export function matchesSessionClaimsIdentity({
  sessionUserId,
  sessionTenantId,
  sessionEmail,
  tokenUserId,
  tokenTenantId,
  tokenEmail,
  configuredEmail,
}) {
  const userId = positiveSafeInteger(sessionUserId);
  const tenantId = positiveSafeInteger(sessionTenantId);
  const claimedUserId = positiveSafeInteger(tokenUserId);
  const claimedTenantId = positiveSafeInteger(tokenTenantId);
  const expectedEmail = typeof configuredEmail === "string" ? configuredEmail.trim().toLowerCase() : "";
  const storedEmail = typeof sessionEmail === "string" ? sessionEmail.trim().toLowerCase() : "";
  const claimedEmailMatches = tokenEmail === undefined ||
    (typeof tokenEmail === "string" && tokenEmail.trim().toLowerCase() === expectedEmail);

  return userId !== null && tenantId !== null && claimedUserId !== null && claimedTenantId !== null &&
    expectedEmail.length > 0 && storedEmail === expectedEmail && claimedEmailMatches &&
    userId === claimedUserId && tenantId === claimedTenantId;
}
