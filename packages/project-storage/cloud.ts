import {
  parseProject,
  serializeProject,
  type Project,
} from "../electrical-model/project.ts";

export type CloudSession = {
  userId: string;
  accessToken: string;
  epoch?: number;
  signal?: AbortSignal;
};
export type CloudSnapshot<T = Project> = {
  project: T;
  revision: number;
  updatedAt: string;
};
export type CloudProjectSummary = {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
};
export type CloudRevision = { revision: number; updatedAt: string };
export class CloudError extends Error {
  readonly code:
    | "signedOut"
    | "accountChanged"
    | "conflict"
    | "invalidResponse"
    | "unavailable"
    | "denied";
  constructor(
    code:
      | "signedOut"
      | "accountChanged"
      | "conflict"
      | "invalidResponse"
      | "unavailable"
      | "denied",
  ) {
    super(code);
    this.code = code;
  }
}
type Options = {
  projectRef: string;
  publishableKey: string;
  session: () => Promise<CloudSession | null>;
  ownerId?: string;
  fetch?: typeof fetch;
};

export type CloudProjectCodec<T> = {
  namespace?: string;
  id: (project: T) => string;
  encode: (project: T) => unknown;
  decode: (payload: unknown) => T;
};

/** Auth is supplied by the session client; server RLS remains authoritative. */
export class CloudProjectSnapshots<T> {
  private readonly url: string;
  private readonly request: typeof fetch;
  private readonly options: Options;
  private readonly codec: CloudProjectCodec<T>;
  constructor(options: Options, codec: CloudProjectCodec<T>) {
    this.options = options;
    this.codec = codec;
    if (
      !/^[a-z]{20}$/.test(options.projectRef) ||
      !/^sb_publishable_[\w-]+$/.test(options.publishableKey)
    )
      throw new Error(
        "A Supabase project reference and publishable key are required",
      );
    this.url = `https://${options.projectRef}.supabase.co/rest/v1`;
    this.request = options.fetch ?? globalThis.fetch.bind(globalThis);
  }
  private idAllowed(id: string): boolean {
    const prefix = this.codec.namespace ?? "studio:";
    return (
      /^[A-Za-z0-9_.:-]{1,128}$/.test(id) &&
      (this.codec.namespace ? id.startsWith(prefix) : !id.startsWith(prefix))
    );
  }
  private async session() {
    const session = await this.options.session();
    if (
      !session?.accessToken ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        session.userId,
      )
    )
      throw new CloudError("signedOut");
    if (this.options.ownerId && session.userId !== this.options.ownerId)
      throw new CloudError("accountChanged");
    return session;
  }
  private async send(
    method: string,
    query: URLSearchParams,
    body?: unknown,
    table: "projects" | "project_history" = "projects",
  ) {
    const session = await this.session();
    query.set("owner_id", `eq.${session.userId}`);
    let response: Response;
    try {
      response = await this.request(`${this.url}/${table}?${query}`, {
        method,
        redirect: "error",
        signal: AbortSignal.any([
          AbortSignal.timeout(15000),
          ...(session.signal ? [session.signal] : []),
        ]),
        headers: {
          apikey: this.options.publishableKey,
          Authorization: `Bearer ${session.accessToken}`,
          "Accept-Profile": "adiguneplanai",
          "Content-Profile": "adiguneplanai",
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new CloudError("unavailable");
    }
    const afterRequest = await this.options.session();
    if (
      afterRequest?.userId !== session.userId ||
      afterRequest?.epoch !== session.epoch
    )
      throw new CloudError("accountChanged");
    if (response.status === 409) throw new CloudError("conflict");
    if (response.status === 401 || response.status === 403)
      throw new CloudError("denied");
    if (!response.ok) throw new CloudError("unavailable");
    let rows: unknown;
    try {
      rows = await response.json();
    } catch {
      throw new CloudError("invalidResponse");
    }
    if (!Array.isArray(rows)) throw new CloudError("invalidResponse");
    const afterParsing = await this.options.session();
    if (
      afterParsing?.userId !== session.userId ||
      afterParsing?.epoch !== session.epoch
    )
      throw new CloudError("accountChanged");
    return { rows, owner: session.userId };
  }
  async list(
    offset = 0,
  ): Promise<{ items: CloudProjectSummary[]; hasMore: boolean }> {
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new Error("Invalid cloud list offset");
    const { rows, owner } = await this.send(
      "GET",
      new URLSearchParams({
        select:
          "owner_id,native_project_id,name:payload->>name,revision,updated_at",
        order: "updated_at.desc,native_project_id.asc",
        limit: "51",
        offset: String(offset),
        native_project_id: this.codec.namespace
          ? `like.${this.codec.namespace}*`
          : "not.like.studio:*",
      }),
    );
    if (rows.length > 51) throw new CloudError("invalidResponse");
    const seen = new Set<string>();
    const items = rows.map((row) => {
      if (!row || typeof row !== "object")
        throw new CloudError("invalidResponse");
      const r = row as Record<string, unknown>;
      if (
        r.owner_id !== owner ||
        typeof r.native_project_id !== "string" ||
        !this.idAllowed(r.native_project_id) ||
        seen.has(r.native_project_id) ||
        typeof r.name !== "string" ||
        !r.name.trim() ||
        r.name.length > 160 ||
        !Number.isSafeInteger(r.revision) ||
        Number(r.revision) < 1 ||
        typeof r.updated_at !== "string" ||
        !Number.isFinite(Date.parse(r.updated_at))
      )
        throw new CloudError("invalidResponse");
      seen.add(r.native_project_id);
      return {
        id: r.native_project_id,
        name: r.name,
        revision: Number(r.revision),
        updatedAt: r.updated_at,
      };
    });
    return { items: items.slice(0, 50), hasMore: items.length > 50 };
  }
  async history(
    id: string,
    offset = 0,
  ): Promise<{ items: CloudRevision[]; hasMore: boolean }> {
    if (!this.idAllowed(id)) throw new CloudError("invalidResponse");
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new Error("Invalid history offset");
    const { rows, owner } = await this.send(
      "GET",
      new URLSearchParams({
        native_project_id: `eq.${id}`,
        select: "owner_id,native_project_id,revision,updated_at",
        order: "revision.desc",
        limit: "51",
        offset: String(offset),
      }),
      undefined,
      "project_history",
    );
    if (rows.length > 51) throw new CloudError("invalidResponse");
    const seen = new Set<number>();
    const items = rows.map((row) => {
      if (!row || typeof row !== "object")
        throw new CloudError("invalidResponse");
      const r = row as Record<string, unknown>;
      if (
        r.owner_id !== owner ||
        r.native_project_id !== id ||
        !Number.isSafeInteger(r.revision) ||
        Number(r.revision) < 1 ||
        seen.has(Number(r.revision)) ||
        typeof r.updated_at !== "string" ||
        !Number.isFinite(Date.parse(r.updated_at))
      )
        throw new CloudError("invalidResponse");
      seen.add(Number(r.revision));
      return { revision: Number(r.revision), updatedAt: r.updated_at };
    });
    return { items: items.slice(0, 50), hasMore: items.length > 50 };
  }
  async loadRevision(
    id: string,
    revision: number,
  ): Promise<CloudSnapshot<T> | null> {
    if (!this.idAllowed(id)) throw new CloudError("invalidResponse");
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new Error("Invalid history revision");
    const { rows, owner } = await this.send(
      "GET",
      new URLSearchParams({
        native_project_id: `eq.${id}`,
        revision: `eq.${revision}`,
        select: "*",
        limit: "2",
      }),
      undefined,
      "project_history",
    );
    if (rows.length > 1) throw new CloudError("invalidResponse");
    if (!rows.length) return null;
    const snapshot = this.snapshot(rows[0], owner, id);
    if (snapshot.revision !== revision) throw new CloudError("invalidResponse");
    return snapshot;
  }
  private snapshot(row: unknown, owner: string, id: string): CloudSnapshot<T> {
    if (!row || typeof row !== "object")
      throw new CloudError("invalidResponse");
    const r = row as Record<string, unknown>;
    if (
      r.owner_id !== owner ||
      r.native_project_id !== id ||
      !Number.isSafeInteger(r.revision) ||
      Number(r.revision) < 1 ||
      typeof r.updated_at !== "string" ||
      !Number.isFinite(Date.parse(r.updated_at))
    )
      throw new CloudError("invalidResponse");
    try {
      const project = this.codec.decode(r.payload);
      if (this.codec.id(project) !== id) throw new Error("Identity mismatch");
      return { project, revision: Number(r.revision), updatedAt: r.updated_at };
    } catch {
      throw new CloudError("invalidResponse");
    }
  }
  async load(id: string): Promise<CloudSnapshot<T> | null> {
    if (!this.idAllowed(id)) throw new CloudError("invalidResponse");
    const { rows, owner } = await this.send(
      "GET",
      new URLSearchParams({
        native_project_id: `eq.${id}`,
        select: "*",
        limit: "2",
      }),
    );
    if (rows.length > 1) throw new CloudError("invalidResponse");
    return rows.length ? this.snapshot(rows[0], owner, id) : null;
  }
  async save(
    project: T,
    expectedRevision: number | null,
  ): Promise<CloudSnapshot<T>> {
    // Serialize before any network operation: invalid native models never leave the device.
    const id = this.codec.id(project);
    if (!this.idAllowed(id)) throw new CloudError("invalidResponse");
    const payload = this.codec.encode(project);
    if (
      expectedRevision !== null &&
      (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1)
    )
      throw new Error("Invalid expected revision");
    const query = new URLSearchParams({ select: "*" });
    if (expectedRevision !== null) {
      query.set("native_project_id", `eq.${id}`);
      query.set("revision", `eq.${expectedRevision}`);
    }
    const { rows, owner } = await this.send(
      expectedRevision === null ? "POST" : "PATCH",
      query,
      expectedRevision === null
        ? { native_project_id: id, payload }
        : { payload },
    );
    if (rows.length === 0) throw new CloudError("conflict");
    if (rows.length !== 1) throw new CloudError("invalidResponse");
    const snapshot = this.snapshot(rows[0], owner, id);
    if (
      snapshot.revision !==
      (expectedRevision === null ? 1 : expectedRevision + 1)
    )
      throw new CloudError("invalidResponse");
    return snapshot;
  }
}

export class CloudProjects extends CloudProjectSnapshots<Project> {
  constructor(options: Options) {
    super(options, {
      id: (project) => project.id,
      encode: (project) => JSON.parse(serializeProject(project)),
      decode: (payload) => parseProject(JSON.stringify(payload)).project,
    });
  }
}
