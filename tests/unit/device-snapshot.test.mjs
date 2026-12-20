import test from "node:test";
import assert from "node:assert/strict";
import {
  deviceSnapshotKey,
  readDeviceSnapshot,
  saveDeviceSnapshot,
} from "../../packages/project-storage/device-snapshot.ts";
const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const codec = {
  namespace: "studio:",
  id: (p) => p.id,
  encode: (p) => structuredClone(p),
  decode: (p) => {
    if (!p || typeof p.id !== "string") throw Error("invalid");
    return structuredClone(p);
  },
};
function adapter() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    m,
  };
}
test("explicit device snapshots remain owner-scoped and survive reloading without adopting guest data", () => {
  const s = adapter(),
    project = {
      id: "one",
      native: { wires: [{ id: "wire-a", from: "terminal1", to: "terminal2" }] },
    };
  s.setItem("adiguneplanai.projects.v1", JSON.stringify({ guest: true }));
  saveDeviceSnapshot(s, a, codec, project);
  assert.deepEqual(readDeviceSnapshot(s, a, codec), project);
  assert.equal(readDeviceSnapshot(s, b, codec), null);
  assert.notEqual(
    deviceSnapshotKey(a, "studio:"),
    deviceSnapshotKey(b, "studio:"),
  );
  assert.equal(JSON.parse(s.getItem("adiguneplanai.projects.v1")).guest, true);
  project.native.wires.length = 0;
  assert.equal(readDeviceSnapshot(s, a, codec).native.wires.length, 1);
});
test("device snapshots fail on invalid identity, wrong owner, quota or oversized data without overwriting an earlier save", () => {
  const s = adapter();
  saveDeviceSnapshot(s, a, codec, { id: "one" });
  const prior = s.getItem(deviceSnapshotKey(a, "studio:"));
  assert.throws(() =>
    saveDeviceSnapshot(
      {
        ...s,
        setItem() {
          throw Error("quota");
        },
      },
      a,
      codec,
      { id: "two" },
    ),
  );
  assert.equal(s.getItem(deviceSnapshotKey(a, "studio:")), prior);
  assert.throws(() =>
    saveDeviceSnapshot(s, a, codec, {
      id: "large",
      data: "x".repeat(6 * 1024 * 1024),
    }),
  );
  assert.equal(s.getItem(deviceSnapshotKey(a, "studio:")), prior);
  s.setItem(
    deviceSnapshotKey(a, "studio:"),
    JSON.stringify({ owner: b, payload: { id: "b" } }),
  );
  assert.throws(() => readDeviceSnapshot(s, a, codec));
  assert.throws(() => deviceSnapshotKey("email@example.invalid"));
});
