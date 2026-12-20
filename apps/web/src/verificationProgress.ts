export type VerificationMode = "signIn" | "register" | "reset";
export type VerificationProgress = {
  version: 1;
  mode: VerificationMode;
  startedAt: number;
  ownerId: string | null;
};
export const verificationProgressKey =
  "adiguneplanai.account-verification-progress.v1";
type ProgressStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function verificationStorage(): ProgressStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
export function clearVerificationProgress(storage: ProgressStorage | null) {
  try {
    storage?.removeItem(verificationProgressKey);
  } catch {
    // Storage can be disabled; memory state still clears without persisting secrets.
  }
}
export function readVerificationProgress(
  storage: ProgressStorage | null,
  now = Date.now(),
): VerificationProgress | null {
  try {
    const raw = storage?.getItem(verificationProgressKey);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (
      !p ||
      Object.keys(p).sort().join(",") !== "mode,ownerId,startedAt,version" ||
      p.version !== 1 ||
      !["signIn", "register", "reset"].includes(p.mode) ||
      !Number.isSafeInteger(p.startedAt) ||
      p.startedAt > now ||
      now - p.startedAt > 15 * 60 * 1000 ||
      !(
        p.ownerId === null ||
        (typeof p.ownerId === "string" &&
          /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
            p.ownerId,
          ))
      )
    ) {
      clearVerificationProgress(storage);
      return null;
    }
    return p;
  } catch {
    clearVerificationProgress(storage);
    return null;
  }
}
export function saveVerificationProgress(
  storage: ProgressStorage | null,
  mode: VerificationMode,
  ownerId: string | null,
  now = Date.now(),
) {
  // UI resume metadata only. Passwords, email addresses, codes and tokens never enter this record.
  try {
    if (!storage) return false;
    storage.setItem(
      verificationProgressKey,
      JSON.stringify({ version: 1, mode, startedAt: now, ownerId }),
    );
    return true;
  } catch {
    return false;
  }
}
