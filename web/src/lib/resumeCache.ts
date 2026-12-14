import type { Resume } from "./resume";

export type ResumeCache = {
  get: (userId: string, id: string) => Resume | undefined;
  put: (userId: string, resume: Resume) => void;
};

/** Resume versions never change, so one seen once can be shown again at once. Holds one person at a time:
 *  a put for someone else drops everything before it, so nobody is shown another person's resume. */
export function createResumeCache(): ResumeCache {
  let owner: string | null = null;
  const byId = new Map<string, Resume>();
  return {
    get: (userId, id) => (userId === owner ? byId.get(id) : undefined),
    put: (userId, resume) => {
      if (userId !== owner) {
        byId.clear();
        owner = userId;
      }
      byId.set(resume.id, resume);
    },
  };
}
