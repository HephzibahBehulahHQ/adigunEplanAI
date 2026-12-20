import test from "node:test";
import assert from "node:assert/strict";
import {
  saveVerificationProgress,
  readVerificationProgress,
  clearVerificationProgress,
  verificationProgressKey,
} from "../../apps/web/src/verificationProgress.ts";
const storage = () => {
  const map = new Map();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
};
test("verification UI restores only bounded mode/owner metadata without credentials or network", () => {
  const s = storage();
  assert.equal(saveVerificationProgress(s, "register", null, 1000), true);
  assert.deepEqual(JSON.parse(s.map.get(verificationProgressKey)), {
    version: 1,
    mode: "register",
    startedAt: 1000,
    ownerId: null,
  });
  assert.equal(readVerificationProgress(s, 1001).mode, "register");
  assert.equal(readVerificationProgress(s, 901001), null);
  assert.equal(s.map.size, 0);
});
test("corrupt or secret-bearing resume records are rejected without changing unrelated work", () => {
  for (const value of [
    "not json",
    JSON.stringify({
      version: 1,
      mode: "signIn",
      startedAt: 10,
      ownerId: null,
      code: "123456",
    }),
    JSON.stringify({
      version: 1,
      mode: "unknown",
      startedAt: 10,
      ownerId: null,
    }),
  ]) {
    const s = storage();
    s.map.set("guest-project", "preserve");
    s.map.set(verificationProgressKey, value);
    assert.equal(readVerificationProgress(s, 11), null);
    assert.equal(s.map.get("guest-project"), "preserve");
    assert.equal(s.map.has(verificationProgressKey), false);
  }
});
test("verification progress tolerates unavailable storage and explicit start-again clears", () => {
  assert.equal(saveVerificationProgress(null, "signIn", null), false);
  assert.equal(readVerificationProgress(null), null);
  const s = storage();
  saveVerificationProgress(
    s,
    "reset",
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    20,
  );
  assert.equal(readVerificationProgress(s, 21).mode, "reset");
  clearVerificationProgress(s);
  assert.equal(readVerificationProgress(s, 21), null);
});
