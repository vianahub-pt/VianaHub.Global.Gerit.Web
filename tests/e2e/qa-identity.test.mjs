import test from "node:test";
import assert from "node:assert/strict";
import { matchesExpectedQaIdentity, matchesSessionClaimsIdentity } from "./helpers/expected-qa-identity.mjs";

test("QA identity pin accepts only the explicitly approved positive user and tenant IDs", () => {
  assert.equal(matchesExpectedQaIdentity(17, 23, "17", "23"), true);
});

test("QA identity pin rejects a different user or tenant", () => {
  assert.equal(matchesExpectedQaIdentity(18, 23, "17", "23"), false);
  assert.equal(matchesExpectedQaIdentity(17, 24, "17", "23"), false);
});

test("QA identity pin fails closed for absent, malformed, zero, or unsafe IDs", () => {
  assert.equal(matchesExpectedQaIdentity(17, 23, undefined, "23"), false);
  assert.equal(matchesExpectedQaIdentity(17, 23, "17", ""), false);
  assert.equal(matchesExpectedQaIdentity(17, 23, "17x", "23"), false);
  assert.equal(matchesExpectedQaIdentity(17, 23, "0", "23"), false);
  assert.equal(matchesExpectedQaIdentity(Number.MAX_SAFE_INTEGER + 1, 23, "17", "23"), false);
});

test("session and JWT identity accepts matching configured account and tenant", () => {
  assert.equal(matchesSessionClaimsIdentity({
    sessionUserId: 17, sessionTenantId: 23, sessionEmail: "qa@example.invalid",
    tokenUserId: "17", tokenTenantId: "23", tokenEmail: "QA@example.invalid",
    configuredEmail: "qa@example.invalid",
  }), true);
});

test("session and JWT identity rejects mismatched user, tenant, or configured account", () => {
  const base = {
    sessionUserId: 17, sessionTenantId: 23, sessionEmail: "qa@example.invalid",
    tokenUserId: "17", tokenTenantId: "23", configuredEmail: "qa@example.invalid",
  };
  assert.equal(matchesSessionClaimsIdentity({ ...base, tokenUserId: "18" }), false);
  assert.equal(matchesSessionClaimsIdentity({ ...base, tokenTenantId: "24" }), false);
  assert.equal(matchesSessionClaimsIdentity({ ...base, configuredEmail: "other@example.invalid" }), false);
  assert.equal(matchesSessionClaimsIdentity({ ...base, tokenEmail: "other@example.invalid" }), false);
  assert.equal(matchesSessionClaimsIdentity({ ...base, sessionUserId: 0 }), false);
});
