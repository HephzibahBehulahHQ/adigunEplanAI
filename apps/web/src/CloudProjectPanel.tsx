import { useEffect, useMemo, useRef, useState } from "react";
import {
  CloudError,
  CloudProjects,
  CloudProjectSnapshots,
  type CloudProjectCodec,
  type CloudProjectSummary,
  type CloudRevision,
} from "../../../packages/project-storage/cloud.ts";
import { accountStorageKey } from "../../../packages/project-storage/repository.ts";
import {
  serializeProject,
  type Project,
} from "../../../packages/electrical-model/project.ts";
import type { MessageKey } from "../../../packages/localization";
import { supabasePublishableKey, supabaseUrl } from "./publicBackendConfig";
import type { Account } from "./useAccount";
import {
  readDeviceSnapshot,
  saveDeviceSnapshot,
} from "../../../packages/project-storage/device-snapshot.ts";
import type { NativeProjects } from "./useNativeProjects";

export type CloudWorkspace<T> = {
  codec?: CloudProjectCodec<T>;
  scope?: string;
  filePicker?: boolean;
  download?: (
    project: T,
  ) => void | Promise<"saved" | "requested" | "cancelled">;
  saved?: (project: T) => void;
  ownDraftName?: () => string | undefined;
  guestDraftName?: () => string | undefined;
  restoreDraft?: (
    kind: "own" | "guest",
    confirmReplace: () => boolean,
  ) => Promise<boolean>;
  getProject: () => T | null;
  id: (project: T) => string;
  name: (id: string) => string | undefined;
  load: (
    project: T,
    confirmReplace: () => boolean,
  ) => boolean | Promise<boolean>;
};
type Props<T> = {
  account: Account;
  workspace: CloudWorkspace<T>;
  createClient: (
    options: ConstructorParameters<typeof CloudProjects>[0],
  ) => CloudProjectSnapshots<T>;
  t: (key: MessageKey) => string;
};
const messages = {
  conflict: "cloudConflict",
  unavailable: "cloudUnavailable",
  denied: "cloudDenied",
  signedOut: "cloudDenied",
  accountChanged: "cloudAccountChanged",
  invalidResponse: "cloudInvalid",
} as const;
export function CloudProjectPanel({
  account,
  native,
  t,
}: {
  account: Account;
  native: NativeProjects;
  t: Props<Project>["t"];
}) {
  return (
    <CloudWorkspacePanel
      account={account}
      t={t}
      createClient={(options) => new CloudProjects(options)}
      workspace={{
        getProject: () => native.project ?? null,
        id: (project) => project.id,
        name: (id) =>
          native.projects.find((project) => project.id === id)?.name,
        load: (project, confirmReplace) =>
          native.importText(serializeProject(project), confirmReplace),
      }}
    />
  );
}
export function CloudWorkspacePanel<T>({
  account,
  workspace,
  createClient,
  t,
}: Props<T>) {
  const ownerId = account.user!.id;
  const pendingKey = `${accountStorageKey(ownerId)}.pending-cloud${workspace.codec?.namespace ?? ""}`;
  const recoveryKey = `${pendingKey}.recovery`;
  const [recovery, setRecovery] = useState<T | null>(() => {
    if (!workspace.codec) return null;
    try {
      const saved = localStorage.getItem(recoveryKey);
      return saved ? workspace.codec.decode(JSON.parse(saved)) : null;
    } catch {
      return null;
    }
  });
  const [recoveryOnDisk, setRecoveryOnDisk] = useState(true);
  const [device, setDevice] = useState<T | null>(() => {
    if (!workspace.codec) return null;
    try {
      return readDeviceSnapshot(localStorage, ownerId, workspace.codec);
    } catch {
      return null;
    }
  });
  const cloud = useMemo(
    () =>
      createClient({
        projectRef: new URL(supabaseUrl).hostname.split(".")[0],
        publishableKey: supabasePublishableKey,
        ownerId,
        session: account.cloudSession,
      }),
    [ownerId, account.cloudSession, createClient],
  );
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [items, setItems] = useState<CloudProjectSummary[]>([]);
  const [more, setMore] = useState(false);
  const [history, setHistory] = useState<{
    id: string;
    items: CloudRevision[];
    more: boolean;
  } | null>(null);
  const [bases, setBases] = useState<Record<string, number | null>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>(() => {
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem(pendingKey) ?? "[]",
      );
      return Array.isArray(value)
        ? value
            .filter(
              (id): id is string =>
                typeof id === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(id),
            )
            .slice(0, 100)
        : [];
    } catch {
      return [];
    }
  });
  const updatePending = (id: string, add: boolean) => {
    setPending((previous) => {
      const next = add
        ? [...new Set([...previous, id])].slice(0, 100)
        : previous.filter((value) => value !== id);
      try {
        localStorage.setItem(pendingKey, JSON.stringify(next));
      } catch {
        /* Local project save status remains visible independently. */
      }
      return next;
    });
  };
  const run = async (operation: () => Promise<void>) => {
    if (running.current || !account.verified) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await operation();
    } catch (error) {
      if (active.current)
        setMessage(
          error instanceof CloudError ? messages[error.code] : "cloudInvalid",
        );
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  };
  const list = (append = false) =>
    run(async () => {
      const result = await cloud.list(append ? items.length : 0);
      if (!active.current) return;
      setItems(append ? [...items, ...result.items] : result.items);
      setMore(result.hasMore);
    });
  const load = (id: string, revision?: number) =>
    run(async () => {
      const snapshot =
        revision === undefined
          ? await cloud.load(id)
          : await cloud.loadRevision(id, revision);
      if (!active.current) return;
      if (!snapshot) {
        setMessage("cloudMissing");
        return;
      }
      if (
        await workspace.load(snapshot.project, () =>
          window.confirm(t("cloudReplaceLocal")),
        )
      ) {
        if (!active.current) return;
        setBases((previous) => ({ ...previous, [id]: snapshot.revision }));
        setConflict(null);
        updatePending(id, false);
        setMessage(
          revision === undefined ? "cloudLoaded" : "cloudHistoryLoaded",
        );
      }
    });
  const save = (replace = false) =>
    run(async () => {
      const project = workspace.getProject();
      if (!project) return;
      const id = workspace.id(project);
      let expectedRevision = bases[id] ?? null;
      if (replace) {
        const latest = await cloud.load(id);
        if (!active.current) return;
        if (!window.confirm(t("cloudReplaceRemote"))) return;
        expectedRevision = latest?.revision ?? null;
      }
      try {
        const result = await cloud.save(project, expectedRevision);
        if (!active.current) return;
        setBases((previous) => ({
          ...previous,
          [id]: result.revision,
        }));
        updatePending(id, false);
        setConflict(null);
        workspace.saved?.(project);
        setMessage("cloudSaved");
      } catch (error) {
        if (active.current && error instanceof CloudError) {
          if (error.code === "conflict") setConflict(id);
          if (error.code === "unavailable" || error.code === "conflict") {
            if (error.code === "unavailable") updatePending(id, true);
            if (workspace.codec) {
              const encoded = JSON.stringify(workspace.codec.encode(project));
              setRecovery(workspace.codec.decode(JSON.parse(encoded)));
              try {
                localStorage.setItem(recoveryKey, encoded);
                setRecoveryOnDisk(true);
              } catch {
                setRecoveryOnDisk(false);
              }
            }
          }
        }
        throw error;
      }
    });
  const review = (id: string) =>
    run(async () => {
      const latest = await cloud.load(id);
      if (!active.current) return;
      if (latest) {
        setConflict(id);
        setMessage("cloudConflict");
      } else {
        setBases((previous) => ({ ...previous, [id]: null }));
        updatePending(id, false);
        setMessage("cloudRetryReady");
      }
    });
  const showHistory = (id: string, append = false) =>
    run(async () => {
      const result = await cloud.history(
        id,
        append && history?.id === id ? history.items.length : 0,
      );
      if (active.current)
        setHistory({
          id,
          items:
            append && history?.id === id
              ? [...history.items, ...result.items]
              : result.items,
          more: result.hasMore,
        });
    });
  const saveOnDevice = () => {
    const currentProject = workspace.getProject();
    if (!currentProject || !workspace.codec || running.current) return;
    try {
      setDevice(
        saveDeviceSnapshot(
          localStorage,
          ownerId,
          workspace.codec,
          currentProject,
        ),
      );
      workspace.saved?.(currentProject);
      setMessage("accountDeviceSaved");
    } catch {
      setMessage("accountDeviceFailure");
    }
  };
  const openDevice = () =>
    run(async () => {
      if (!device || !workspace.codec) return;
      const snapshot = readDeviceSnapshot(
        localStorage,
        ownerId,
        workspace.codec,
      );
      if (
        snapshot &&
        (await workspace.load(snapshot, () =>
          window.confirm(t("cloudReplaceLocal")),
        ))
      )
        if (active.current) setMessage("accountDeviceOpened");
    });
  const project = workspace.getProject();
  const projectId = project ? workspace.id(project) : null;
  return (
    <section className="account-cloud" aria-label={t("cloudProjects")}>
      <h3>{t("cloudProjects")}</h3>
      <p>{workspace.scope ?? t("cloudScope")}</p>
      {message && <p role="status">{t(message)}</p>}
      <div className="account-actions">
        <button
          disabled={busy || !account.verified}
          onClick={() => void list()}
        >
          {t("cloudRefresh")}
        </button>
        <button
          disabled={
            busy ||
            !account.verified ||
            !projectId ||
            pending.includes(projectId)
          }
          onClick={() => void save()}
        >
          {t("cloudSave")}
        </button>
      </div>
      {workspace.codec && (
        <section className="account-device" aria-label={t("accountDeviceSave")}>
          <p>{t("accountDestinations")}</p>
          <div className="account-actions">
            <button
              disabled={busy || !account.verified || !projectId}
              onClick={saveOnDevice}
            >
              {t("accountDeviceSave")}
            </button>
            <button
              disabled={busy || !account.verified || !device}
              onClick={() => void openDevice()}
            >
              {t("accountDeviceOpen")}
            </button>
            {workspace.download && (
              <button
                disabled={busy || !account.verified || !projectId}
                onClick={async () => {
                  const snapshot = workspace.getProject();
                  if (!snapshot) return;
                  try {
                    const result = await workspace.download!(snapshot);
                    if (!active.current) return;
                    setMessage(
                      result === "cancelled"
                        ? "accountFileCancelled"
                        : result === "saved"
                          ? "accountFileSaved"
                          : "accountDownloadStarted",
                    );
                  } catch {
                    setMessage("accountFileFailure");
                  }
                }}
              >
                {t(
                  workspace.filePicker
                    ? "accountFileSave"
                    : "accountDownloadFile",
                )}
              </button>
            )}
          </div>
        </section>
      )}
      {workspace.restoreDraft && (
        <section aria-label={t("accountOwnedRecovery")}>
          <p>{t("accountOwnedRecoveryScope")}</p>
          {workspace.ownDraftName?.() && (
            <button
              disabled={busy || !account.verified}
              onClick={() =>
                void run(async () => {
                  if (
                    await workspace.restoreDraft!("own", () =>
                      window.confirm(t("cloudReplaceLocal")),
                    )
                  )
                    setMessage("accountOwnDraftOpened");
                })
              }
            >
              {t("accountOpenOwnDraft")}: {workspace.ownDraftName()}
            </button>
          )}
          {workspace.guestDraftName?.() && (
            <button
              disabled={busy || !account.verified}
              onClick={() =>
                void run(async () => {
                  if (
                    await workspace.restoreDraft!("guest", () =>
                      window.confirm(t("cloudReplaceLocal")),
                    )
                  )
                    setMessage("accountGuestDraftImported");
                })
              }
            >
              {t("accountImportBoundGuest")}: {workspace.guestDraftName()}
            </button>
          )}
        </section>
      )}
      {conflict && (
        <div
          className="cloud-conflict"
          role="group"
          aria-label={t("cloudConflict")}
        >
          <p>{t("cloudConflict")}</p>
          <button
            disabled={busy || !account.verified}
            onClick={() => void load(conflict)}
          >
            {t("cloudLoadLatest")}
          </button>
          {projectId === conflict && (
            <button
              disabled={busy || !account.verified}
              onClick={() => void save(true)}
            >
              {t("cloudReplaceButton")}
            </button>
          )}
        </div>
      )}
      {pending.length > 0 && (
        <section aria-label={t("cloudPending")}>
          <h4>{t("cloudPending")}</h4>
          <p>{t("cloudPendingScope")}</p>
          <ul>
            {pending.map((id) => (
              <li key={id}>
                {workspace.name(id) ?? id}{" "}
                <button
                  disabled={busy || !account.verified}
                  onClick={() => void review(id)}
                >
                  {t("cloudReviewPending")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {recovery && (
        <div>
          <p>
            {recoveryOnDisk
              ? "The last failed save has a recovery copy in this browser."
              : "Browser storage is unavailable. Reopen the recovery copy and save a local file before closing this tab."}
          </p>
          <button
            disabled={busy || !account.verified}
            onClick={() =>
              void run(async () => {
                await workspace.load(recovery, () =>
                  window.confirm(t("cloudReplaceLocal")),
                );
              })
            }
          >
            Reopen last failed save
          </button>
        </div>
      )}
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <strong>{item.name}</strong>{" "}
            <span>
              {t("cloudRevision")} {item.revision} ·{" "}
              <time dateTime={item.updatedAt}>
                {new Date(item.updatedAt).toLocaleString()}
              </time>
            </span>
            <button
              disabled={busy || !account.verified}
              onClick={() => void load(item.id)}
            >
              {t("cloudOpen")}: {item.name}
            </button>
            <button
              disabled={busy || !account.verified}
              onClick={() => void showHistory(item.id)}
            >
              {t("cloudHistory")}: {item.name}
            </button>
          </li>
        ))}
      </ul>
      {more && (
        <button
          disabled={busy || !account.verified}
          onClick={() => void list(true)}
        >
          {t("cloudMore")}
        </button>
      )}
      {history && (
        <section aria-label={t("cloudHistory")}>
          <h4>{t("cloudHistory")}</h4>
          <p>{t("cloudHistoryScope")}</p>
          <ul>
            {history.items.map((item) => (
              <li key={item.revision}>
                <span>
                  {t("cloudRevision")} {item.revision} ·{" "}
                  <time dateTime={item.updatedAt}>
                    {new Date(item.updatedAt).toLocaleString()}
                  </time>
                </span>
                <button
                  disabled={busy || !account.verified}
                  onClick={() => void load(history.id, item.revision)}
                >
                  {t("cloudRestore")} {item.revision}
                </button>
              </li>
            ))}
          </ul>
          {history.more && (
            <button
              disabled={busy || !account.verified}
              onClick={() => void showHistory(history.id, true)}
            >
              {t("cloudMore")}
            </button>
          )}
        </section>
      )}
    </section>
  );
}
