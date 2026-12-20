import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { MessageKey } from "../../../packages/localization";
import { AccountRequestError, profileName, type Account } from "./useAccount";
import type { NativeProjects } from "./useNativeProjects";
import { CloudProjectPanel } from "./CloudProjectPanel";
import {
  readVerificationProgress,
  saveVerificationProgress,
  clearVerificationProgress,
  verificationStorage,
} from "./verificationProgress";
import { validateAvatarFile } from "../../../packages/project-storage/avatar.ts";

type Props = {
  account: Account;
  native?: NativeProjects;
  cloud?: ReactNode;
  onDismiss?: () => void;
  draft?: {
    hasUnsavedChanges: () => boolean;
    download: () => void | Promise<"saved" | "requested" | "cancelled">;
    saveDevice: () => void;
  };
  dialog: RefObject<HTMLDialogElement | null>;
  t: (key: MessageKey) => string;
};
export function AccountPanel({
  account,
  native,
  cloud,
  onDismiss,
  draft,
  dialog,
  t,
}: Props) {
  const [restoredVerification] = useState(() =>
    readVerificationProgress(verificationStorage()),
  );
  const [mode, setMode] = useState<"signIn" | "register" | "reset">(
    restoredVerification?.mode ?? "signIn",
  );
  const [codePending, setCodePending] = useState(Boolean(restoredVerification));
  const verificationOwner = useRef<string | null>(
    restoredVerification?.ownerId ?? null,
  );
  const clearPending = () => {
    clearVerificationProgress(verificationStorage());
    verificationOwner.current = null;
    setCodePending(false);
  };
  useEffect(() => {
    const clear = () => clearPending();
    window.addEventListener("adigun-account-signed-out", clear);
    return () => window.removeEventListener("adigun-account-signed-out", clear);
  }, []);
  useEffect(() => {
    if (
      account.verified &&
      account.user &&
      codePending &&
      verificationOwner.current !== account.user.id
    )
      clearPending();
  }, [account.verified, account.user?.id, codePending]);
  const [signOutChoice, setSignOutChoice] = useState(false);
  const [waitingForSignIn, setWaitingForSignIn] = useState(false);
  const [credentialEmail, setCredentialEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [section, setSection] = useState<"profile" | "projects" | "security">(
    "profile",
  );
  useEffect(() => {
    const projects = () => setSection("projects");
    window.addEventListener("adigun-studio-save-destinations", projects);
    return () =>
      window.removeEventListener("adigun-studio-save-destinations", projects);
  }, []);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const retrySeconds = retryAt
    ? Math.max(0, Math.ceil((retryAt - now) / 1000))
    : 0;
  const [message, setMessage] = useState<MessageKey | null>(null);
  const active = useRef(true);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const previewUrl = useRef<string | null>(null);
  const previewOwner = useRef<string | undefined>(undefined);
  const visiblePreview =
    previewOwner.current === account.user?.id ? preview : null;
  const avatarInput = useRef<HTMLInputElement>(null);
  const pickVersion = useRef(0);
  const clearPreview = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    previewOwner.current = undefined;
    setAvatarFile(null);
    setPreview(null);
  };
  useEffect(() => {
    // Invalidate queued image decodes when a different account replaces this one.
    ++pickVersion.current;
    clearPreview();
    if (avatarInput.current) avatarInput.current.value = "";
    setPasswordVisible(false);
    setCredentialEmail("");
    setSection("profile");
    setSignOutChoice(false);
  }, [account.user?.id]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);
  useEffect(() => {
    if (!waitingForSignIn) return;
    if (account.verified) {
      setWaitingForSignIn(false);
      dialog.current?.close();
    } else if (account.error && !account.checking) {
      setWaitingForSignIn(false);
    }
  }, [
    account.checking,
    account.error,
    account.verified,
    dialog,
    waitingForSignIn,
  ]);
  const perform = async (
    operation: () => Promise<void | MessageKey>,
    success: MessageKey | null,
  ) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await operation();
      if (active.current) setMessage(result ?? success);
    } catch (error) {
      if (!active.current) return;
      const key = error instanceof Error ? error.message : "";
      if (error instanceof AccountRequestError && error.retryAt !== null) {
        setRetryAt(error.retryAt);
        setNow(Date.now());
      }
      if (
        key === "email-code-request-required" ||
        key === "product-account-not-authorized"
      )
        clearPending();
      setMessage(
        key === "invalid-or-expired-email-code"
          ? "accountInvalidCode"
          : key === "wait-and-retry"
            ? "accountCodeWait"
            : key === "email-code-request-required"
              ? "accountCodeRestart"
              : key === "invalid-product-credentials"
                ? "accountInvalidCredentials"
                : "accountFailure",
      );
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  };
  const modeLabel =
    mode === "signIn"
      ? "accountSignIn"
      : mode === "register"
        ? "accountRegister"
        : "accountReset";
  const dismiss = () => {
    onDismiss?.();
    dialog.current?.close();
  };
  return (
    <dialog
      ref={dialog}
      className="account-dialog"
      aria-label={t("account")}
      onCancel={() => onDismiss?.()}
      onClose={() => {
        if (!dialog.current?.open) onDismiss?.();
      }}
    >
      <header>
        <h2>{t(account.user ? "account" : modeLabel)}</h2>
        <button type="button" onClick={dismiss}>
          {t("close")}
        </button>
      </header>
      <p>{t("accountLocalScope")}</p>
      {(account.checking || waitingForSignIn || account.error) && (
        <p role="status">
          {t(
            account.checking || waitingForSignIn
              ? "accountChecking"
              : "accountFailure",
          )}
        </p>
      )}
      {message && (
        <p role="status">
          {t(message)}
          {retrySeconds > 0 && <> {retrySeconds} s</>}
        </p>
      )}
      {!account.verified && account.error && (
        <button
          disabled={busy || account.checking}
          onClick={() => void perform(account.retryVerification, null)}
        >
          {t("accountRetryVerify")}
        </button>
      )}
      {codePending ? (
        <form
          aria-label={t("accountEmailCode")}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void perform(async () => {
              const result = await account.verify(
                String(data.get("code") ?? ""),
              );
              clearPending();
              setMode("signIn");
              if (result === "signed-in") {
                setWaitingForSignIn(true);
                return;
              }
              return result === "registered"
                ? "accountRegistered"
                : "accountPasswordSaved";
            }, null);
          }}
        >
          <label>
            {t("accountEmailCode")}
            <input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              required
            />
          </label>
          <div className="account-actions">
            <button disabled={busy}>{t("accountVerifyCode")}</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearPending();
                setMessage(null);
              }}
            >
              {t("accountStartAgain")}
            </button>
          </div>
        </form>
      ) : account.checking || waitingForSignIn ? null : account.user ? (
        <section className="account-private">
          <p>{account.user.email}</p>
          {!account.verified && <p>{t("accountOffline")}</p>}
          <nav
            hidden={signOutChoice}
            className="account-actions account-view-tabs"
            aria-label={t("account")}
          >
            {(["profile", "projects", "security"] as const).map((value) => (
              <button
                type="button"
                key={value}
                data-account-view={value}
                aria-pressed={section === value}
                onClick={() => {
                  setSection(value);
                  setMessage(null);
                }}
              >
                {t(
                  value === "profile"
                    ? "accountProfileView"
                    : value === "projects"
                      ? "accountProjectsView"
                      : "accountSecurityView",
                )}
              </button>
            ))}
          </nav>
          <section hidden={signOutChoice || section !== "profile"}>
            <form
              aria-label={t("avatarUpload")}
              onSubmit={(event) => {
                event.preventDefault();
                if (avatarFile)
                  void perform(async () => {
                    await account.uploadAvatar(avatarFile);
                    if (active.current) {
                      clearPreview();
                      if (avatarInput.current) avatarInput.current.value = "";
                    }
                  }, "avatarSaved");
              }}
            >
              {(visiblePreview || account.avatarUrl) && (
                <img
                  className="account-avatar-preview"
                  src={visiblePreview ?? account.avatarUrl!}
                  alt={t("avatarPreview")}
                />
              )}
              <label>
                {t("avatarChoose")}
                <input
                  ref={avatarInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy || !account.verified}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    const version = ++pickVersion.current;
                    clearPreview();
                    setMessage(null);
                    if (!file) return;
                    void (async () => {
                      try {
                        await validateAvatarFile(file);
                        const bitmap = await createImageBitmap(file);
                        bitmap.close();
                        if (!active.current || version !== pickVersion.current)
                          return;
                        const url = URL.createObjectURL(file);
                        previewUrl.current = url;
                        previewOwner.current = account.user?.id;
                        setPreview(url);
                        setAvatarFile(file);
                      } catch {
                        if (active.current && version === pickVersion.current)
                          setMessage("avatarInvalid");
                      }
                    })();
                  }}
                />
              </label>
              <button
                disabled={
                  busy ||
                  !account.verified ||
                  !avatarFile ||
                  previewOwner.current !== account.user?.id
                }
              >
                {t("avatarUpload")}
              </button>
              {account.avatarPath && (
                <button
                  type="button"
                  disabled={busy || !account.verified}
                  onClick={() =>
                    void perform(account.removeAvatar, "avatarRemoved")
                  }
                >
                  {t("avatarRemove")}
                </button>
              )}
            </form>
            <p>{t("avatarScope")}</p>
            <form
              aria-label={t("accountProfile")}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const name = String(new FormData(form).get("name"));
                void perform(
                  () => account.updateProfile(name),
                  "accountProfileSaved",
                );
              }}
            >
              <label>
                {t("accountDisplayName")}
                <input
                  key={profileName(account.user)}
                  name="name"
                  defaultValue={profileName(account.user)}
                  maxLength={160}
                  required
                  autoComplete="name"
                />
              </label>
              <button disabled={busy || !account.verified}>
                {t("accountProfile")}
              </button>
            </form>
          </section>
          <section hidden={signOutChoice || section !== "security"}>
            <form
              aria-label={t("accountPasswordUpdate")}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const password = String(new FormData(form).get("password"));
                void perform(async () => {
                  if (!account.user?.email) throw new Error("accountFailure");
                  await account.begin(
                    "reset-password",
                    account.user.email,
                    password,
                  );
                  setCredentialEmail(account.user.email);
                  form.reset();
                  verificationOwner.current = account.user.id;
                  saveVerificationProgress(
                    verificationStorage(),
                    "reset",
                    account.user.id,
                  );
                  setMode("reset");
                  setCodePending(true);
                }, "accountEnterCode");
              }}
            >
              <label>
                {t("accountNewPassword")}
                <input
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  minLength={12}
                  maxLength={256}
                  required
                  autoComplete="new-password"
                />
              </label>
              <button disabled={busy || !account.verified}>
                {t("accountPasswordUpdate")}
              </button>
            </form>
          </section>
          <section hidden={signOutChoice || section !== "projects"}>
            {cloud ??
              (native && (
                <CloudProjectPanel account={account} native={native} t={t} />
              ))}
          </section>
          {signOutChoice && (
            <section aria-label={t("accountUnsavedTitle")}>
              <h3>{t("accountUnsavedTitle")}</h3>
              <p>{t("accountUnsavedScope")}</p>
              <div className="account-actions">
                <button
                  disabled={busy || !draft || !account.verified}
                  onClick={() =>
                    void perform(async () => {
                      if ((await draft!.download()) === "cancelled") return;
                      await account.signOut();
                    }, null)
                  }
                >
                  {t("accountDownloadSignOut")}
                </button>
                <button
                  disabled={busy || !draft || !account.verified}
                  onClick={() =>
                    void perform(async () => {
                      draft!.saveDevice();
                      await account.signOut();
                    }, null)
                  }
                >
                  {t("accountDeviceSignOut")}
                </button>
                <button
                  disabled={busy}
                  onClick={() => void perform(account.signOut, null)}
                >
                  {t("accountSignOutWithoutSave")}
                </button>
                <button disabled={busy} onClick={() => setSignOutChoice(false)}>
                  {t("cancel")}
                </button>
              </div>
            </section>
          )}
          <button
            hidden={signOutChoice}
            disabled={busy}
            onClick={() => {
              if (draft?.hasUnsavedChanges()) {
                setSignOutChoice(true);
                setMessage(null);
              } else void perform(account.signOut, null);
            }}
          >
            {t("accountSignOut")}
          </button>
        </section>
      ) : (
        <>
          <div className="account-actions account-modes">
            {(["signIn", "register", "reset"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => {
                  setMode(value);
                  setPasswordVisible(false);
                  setMessage(null);
                }}
              >
                {t(
                  value === "signIn"
                    ? "accountSignIn"
                    : value === "register"
                      ? "accountRegister"
                      : "accountReset",
                )}
              </button>
            ))}
          </div>
          <form
            key={mode}
            aria-label={t("accountCredentials")}
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              const email = String(data.get("email"));
              const password = String(data.get("password") ?? "");
              void perform(async () => {
                const intent =
                  mode === "signIn"
                    ? "sign-in"
                    : mode === "reset"
                      ? "reset-password"
                      : "register";
                await account.begin(intent, email, password);
                setCredentialEmail(email);
                form.reset();
                verificationOwner.current = null;
                saveVerificationProgress(verificationStorage(), mode, null);
                setCodePending(true);
              }, "accountEnterCode");
            }}
          >
            <label>
              {t("accountEmail")}
              <input
                name="email"
                type="email"
                maxLength={254}
                defaultValue={credentialEmail}
                required
                autoComplete="email"
              />
            </label>
            <label>
              {t(mode === "reset" ? "accountNewPassword" : "accountPassword")}
              <input
                name="password"
                type={passwordVisible ? "text" : "password"}
                minLength={12}
                maxLength={256}
                required
                autoComplete={
                  mode === "signIn" ? "current-password" : "new-password"
                }
              />
            </label>
            <button
              type="button"
              className="account-password-toggle"
              aria-pressed={passwordVisible}
              onClick={() => setPasswordVisible((value) => !value)}
            >
              {t(
                passwordVisible ? "accountHidePassword" : "accountShowPassword",
              )}
            </button>
            <button
              className="account-primary"
              disabled={busy || account.checking || retrySeconds > 0}
            >
              {t(modeLabel)}
            </button>
          </form>
        </>
      )}
    </dialog>
  );
}
