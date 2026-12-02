import assert from "node:assert/strict";
import { test } from "node:test";
import i18next from "i18next";

test("i18next resource bundle deep merge cannot corrupt inherited built-ins", async () => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    resources: { en: { translation: {} } },
  });

  const hasOwnProperty = Object.prototype.hasOwnProperty;
  const hadOwnCall = Object.hasOwn(hasOwnProperty, "call");
  let corruptedCall = false;

  try {
    instance.addResourceBundle(
      "en",
      "translation",
      { hasOwnProperty: { call: "corrupted" } },
      true,
      true,
    );
    corruptedCall =
      !hadOwnCall &&
      Object.hasOwn(hasOwnProperty, "call") &&
      Object.getOwnPropertyDescriptor(hasOwnProperty, "call")?.value ===
        "corrupted";
  } finally {
    if (!hadOwnCall && Object.hasOwn(hasOwnProperty, "call")) {
      Reflect.deleteProperty(hasOwnProperty, "call");
    }
  }

  assert.equal(
    corruptedCall,
    false,
    "deep merge must not write through inherited function properties",
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call({ toString: "value" }, "toString"),
    true,
  );
});