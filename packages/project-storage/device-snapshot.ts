import { accountStorageKey, type StorageAdapter } from "./repository.ts";
import type { CloudProjectCodec } from "./cloud.ts";

/** One explicitly saved, native-codec snapshot per owner and format in this browser. */
export function deviceSnapshotKey(owner: string, namespace = "native") {
  if (!/^[a-zA-Z0-9:_.-]{1,128}$/.test(namespace))
    throw new Error("Invalid snapshot format");
  return `${accountStorageKey(owner)}.device-snapshot.${namespace}`;
}
export function saveDeviceSnapshot<T>(
  storage: StorageAdapter,
  owner: string,
  codec: CloudProjectCodec<T>,
  project: T,
): T {
  const key = deviceSnapshotKey(owner, codec.namespace);
  const payload = codec.encode(project);
  const copy = codec.decode(payload);
  if (codec.id(copy) !== codec.id(project))
    throw new Error("Snapshot identity changed");
  const text = JSON.stringify({ owner: owner.toLowerCase(), payload });
  if (new TextEncoder().encode(text).length > 5 * 1024 * 1024)
    throw new Error("Device snapshot too large");
  // A failed/quota-limited write must never produce a Saved acknowledgement.
  storage.setItem(key, text);
  return copy;
}
export function readDeviceSnapshot<T>(
  storage: StorageAdapter,
  owner: string,
  codec: CloudProjectCodec<T>,
): T | null {
  const text = storage.getItem(deviceSnapshotKey(owner, codec.namespace));
  if (text === null) return null;
  if (new TextEncoder().encode(text).length > 5 * 1024 * 1024)
    throw new Error("Device snapshot too large");
  const value: unknown = JSON.parse(text);
  if (
    !value ||
    typeof value !== "object" ||
    !("owner" in value) ||
    value.owner !== owner.toLowerCase() ||
    !("payload" in value)
  )
    throw new Error("Invalid snapshot owner");
  return codec.decode(value.payload);
}
