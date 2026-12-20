import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  dictionaries,
  isLanguage,
  type MessageKey,
} from "../../../packages/localization";
import { AccountPanel } from "./AccountPanel";
import { saveDeviceSnapshot } from "../../../packages/project-storage/device-snapshot.ts";
import { CloudWorkspacePanel } from "./CloudProjectPanel";
import { CloudProjectSnapshots } from "../../../packages/project-storage/cloud.ts";
import {
  studioProjectCodec,
  type StudioProject,
} from "../../../packages/project-storage/studio-cloud.ts";
import "./compactPanelEstimates.ts";
import "./compactComponentLibrary.ts";
import { rasterizeDrawingSvg } from "./drawingPng.ts";
import { compactDrawingDxf } from "./compactDrawingDxf.ts";
import { requestGuestTrial, useAccount } from "./useAccount";
import { StudioHostedHelp } from "./StudioHostedHelp";
import "./account.css";
import "./copiedInterfaceAccount.css";

Object.assign(window, {
  AdigunRasterizeDrawing: rasterizeDrawingSvg,
  AdigunCompactDrawingDxf: compactDrawingDxf,
});

const trialMarker = "adiguneplanai.guest-started.v1";
const workspace = document.querySelector<HTMLElement>("#app")!;
const toolbarAccount = document.querySelector<HTMLButtonElement>(
  "#eplan-account-button",
)!;
const compact = window as unknown as {
  AdigunCADEngine: Parameters<typeof studioProjectCodec>[0];
  AdigunCompactCloud: {
    cancelNamedSave: (owner: string) => void;
    completeNamedSave: (owner: string, project: StudioProject) => void;
    getOwnDraftName: (owner: string) => string | undefined;
    getGuestDraftName: (owner: string) => string | undefined;
    restoreDraft: (
      owner: string,
      kind: "own" | "guest",
      confirmReplace: () => boolean,
    ) => Promise<boolean>;
    hasUnsavedChanges: (owner: string) => boolean;
    supportsFilePicker: () => boolean;
    downloadProject: (
      owner: string,
    ) => Promise<"saved" | "requested" | "cancelled">;
    getProject: (owner: string) => StudioProject | null;
    loadProject: (
      owner: string,
      project: StudioProject,
      confirmReplace: () => boolean,
    ) => Promise<boolean>;
  };
};
const createStudioCloud = (
  options: ConstructorParameters<typeof CloudProjectSnapshots>[0],
) =>
  new CloudProjectSnapshots(
    options,
    studioProjectCodec(compact.AdigunCADEngine),
  );

function WorkspaceAccount() {
  const account = useAccount();
  const [helpHost, setHelpHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const onHelp = (event: Event) =>
      setHelpHost((event as CustomEvent<HTMLElement | null>).detail);
    window.addEventListener("adigun-studio-bot-help", onHelp);
    return () => window.removeEventListener("adigun-studio-bot-help", onHelp);
  }, []);
  const [studioStarted, setStudioStarted] = useState(
    () =>
      document.documentElement.hasAttribute("data-studio") ||
      location.hash === "#studio" ||
      location.hash.startsWith("#studio/"),
  );
  useEffect(() => {
    const enterStudio = () => {
      if (location.hash === "#studio" || location.hash.startsWith("#studio/"))
        setStudioStarted(true);
    };
    enterStudio();
    window.addEventListener("hashchange", enterStudio);
    return () => window.removeEventListener("hashchange", enterStudio);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  const [access, setAccess] = useState<
    "checking" | "guest" | "required" | "expired"
  >("checking");
  const language = document.documentElement.lang;
  const dictionary = dictionaries[isLanguage(language) ? language : "en"];
  const t = (key: MessageKey) => dictionary[key];
  const allowed = account.verified || access === "guest";
  const [, refreshCloud] = useState(0);
  useEffect(() => {
    const open = () => {
      refreshCloud((value) => value + 1);
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    toolbarAccount.addEventListener("click", open);
    window.addEventListener("adigun-studio-save-destinations", open);
    return () => {
      toolbarAccount.removeEventListener("click", open);
      window.removeEventListener("adigun-studio-save-destinations", open);
    };
  }, []);
  useEffect(() => {
    if (!studioStarted) return;
    let active = true;
    let expiration: ReturnType<typeof setTimeout> | undefined;
    if (account.verified) {
      try {
        localStorage.setItem(trialMarker, "1");
      } catch {
        /* The verified session remains usable. */
      }
      setAccess("required");
    } else if (account.checking) {
      setAccess("checking");
    } else {
      const started = performance.now();
      void Promise.resolve()
        .then(() => requestGuestTrial(!localStorage.getItem(trialMarker)))
        .then((remaining) => {
          if (!active) return;
          localStorage.setItem(trialMarker, "1");
          const delay = remaining - (performance.now() - started);
          setAccess(delay > 0 ? "guest" : "expired");
          if (delay > 0)
            expiration = setTimeout(() => setAccess("expired"), delay);
        })
        .catch(() => {
          if (active) setAccess("required");
        });
    }
    return () => {
      active = false;
      clearTimeout(expiration);
    };
  }, [account.checking, account.verified, studioStarted]);
  useLayoutEffect(() => {
    workspace.inert = !allowed;
    if (!account.checking) {
      window.dispatchEvent(
        new CustomEvent("adigun-workspace-owner", {
          detail: account.verified
            ? account.user?.id
            : access === "guest"
              ? null
              : undefined,
        }),
      );
      if (allowed) window.dispatchEvent(new Event("adigun-studio-ready"));
    }
    if (!allowed) {
      for (const open of document.querySelectorAll<HTMLDialogElement>(
        "dialog[open]",
      )) {
        if (open !== dialog.current) open.close();
      }
    }
  }, [access, account.checking, account.user?.id, account.verified, allowed]);
  return (
    <>
      {helpHost &&
        createPortal(
          <StudioHostedHelp
            key={account.verified ? account.user?.id : "guest"}
            owner={account.verified ? account.user?.id : undefined}
            session={account.cloudSession}
          />,
          helpHost,
        )}
      {!allowed && (
        <section id="eplan-workspace-gate" aria-label={t("account")}>
          <div>
            <h1>adigunEplanAI</h1>
            <p role="status">
              {t(
                access === "checking"
                  ? "accountChecking"
                  : access === "expired"
                    ? "accountGuestExpired"
                    : "accountAccessRequired",
              )}
            </p>
            <button type="button" onClick={() => dialog.current?.showModal()}>
              {t("accountSignIn")}
            </button>
          </div>
        </section>
      )}
      <AccountPanel
        account={account}
        dialog={dialog}
        t={t}
        draft={
          account.verified && account.user
            ? {
                hasUnsavedChanges: () =>
                  compact.AdigunCompactCloud.hasUnsavedChanges(
                    account.user!.id,
                  ),
                download: () =>
                  compact.AdigunCompactCloud.downloadProject(account.user!.id),
                saveDevice: () => {
                  const project = compact.AdigunCompactCloud.getProject(
                    account.user!.id,
                  );
                  if (!project) throw new Error("accountFailure");
                  saveDeviceSnapshot(
                    localStorage,
                    account.user!.id,
                    studioProjectCodec(compact.AdigunCADEngine),
                    project,
                  );
                },
              }
            : undefined
        }
        cloud={
          account.verified && account.user && compact.AdigunCompactCloud ? (
            <StudioCloud
              owner={account.user.id}
              account={account}
              t={t}
              key={account.user.id}
            />
          ) : undefined
        }
      />
    </>
  );
}

function StudioCloud({
  owner,
  account,
  t,
}: {
  owner: string;
  account: ReturnType<typeof useAccount>;
  t: (key: MessageKey) => string;
}) {
  useEffect(() => {
    const modal = document.querySelector<HTMLDialogElement>(".account-dialog");
    const cancel = () => compact.AdigunCompactCloud.cancelNamedSave(owner);
    modal?.addEventListener("close", cancel);
    return () => {
      modal?.removeEventListener("close", cancel);
      cancel();
    };
  }, [owner]);
  const codec = studioProjectCodec(compact.AdigunCADEngine);
  const getProject = () => {
    const project = compact.AdigunCompactCloud.getProject(owner);
    if (!project) return null;
    try {
      codec.id(project);
      return project;
    } catch {
      return null;
    }
  };
  return (
    <CloudWorkspacePanel
      account={account}
      createClient={createStudioCloud}
      t={t}
      workspace={{
        codec,
        scope:
          "Studio keeps the current draft while this tab is open. Save a local file or explicitly save a private cloud snapshot to reopen it later.",
        getProject,
        saved: (project) =>
          compact.AdigunCompactCloud.completeNamedSave(owner, project),
        ownDraftName: () => compact.AdigunCompactCloud.getOwnDraftName(owner),
        guestDraftName: () =>
          compact.AdigunCompactCloud.getGuestDraftName(owner),
        restoreDraft: (kind, confirm) =>
          compact.AdigunCompactCloud.restoreDraft(owner, kind, confirm),
        filePicker: compact.AdigunCompactCloud.supportsFilePicker(),
        download: () => compact.AdigunCompactCloud.downloadProject(owner),
        id: codec.id,
        name: (id) => {
          const project = getProject();
          return project && codec.id(project) === id
            ? project.project
            : undefined;
        },
        load: (project, confirm) =>
          compact.AdigunCompactCloud.loadProject(owner, project, confirm),
      }}
    />
  );
}

createRoot(document.querySelector<HTMLElement>("#eplan-account-root")!).render(
  <WorkspaceAccount />,
);
