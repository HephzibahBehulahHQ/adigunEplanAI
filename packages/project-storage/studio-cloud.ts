import type { CloudProjectCodec } from "./cloud.ts";

export type StudioProject = {
  projectId: string;
  project: string;
};

type StudioProjectEngine = {
  serializeProject: (project: StudioProject) => string;
  parseProject: (text: string) => { project: StudioProject | null };
};

const namespace = "studio:";

export function studioProjectCodec(
  engine: StudioProjectEngine,
): CloudProjectCodec<StudioProject> {
  const id = (project: StudioProject) => {
    if (
      typeof project.projectId !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,121}$/.test(project.projectId) ||
      typeof project.project !== "string" ||
      !project.project.trim() ||
      project.project.length > 160
    )
      throw new Error("Invalid Studio project identity");
    return namespace + project.projectId;
  };
  return {
    namespace,
    id,
    encode(project) {
      return {
        id: id(project),
        name: project.project,
        studio: JSON.parse(engine.serializeProject(project)),
      };
    },
    decode(payload) {
      if (!payload || typeof payload !== "object" || !("studio" in payload))
        throw new Error("Invalid Studio snapshot");
      const { project } = engine.parseProject(JSON.stringify(payload.studio));
      if (!project || !("id" in payload) || payload.id !== id(project))
        throw new Error("Studio snapshot identity mismatch");
      return project;
    },
  };
}
