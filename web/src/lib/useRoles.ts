"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";
import { usePinnedResume } from "./pinnedResume";
import {
  isCurrent,
  toCards,
  type FitCheckDto,
  type JobCardDto,
  type RequestTag,
  type RoadmapDto,
  type RoleCard,
  type TargetDto,
  type TargetFullDto,
} from "./roles";

export type RolesState =
  | { state: "loading" }
  | { state: "error"; retry: () => void }
  | {
      state: "ready";
      cards: RoleCard[];
      /** The cards are those of the last search, until this one is answered. */
      searching: boolean;
      /** Fetch again (after adding or revising a job). */
      reload: () => Promise<void>;
      token: string;
      userId: string;
      resumeId: string | null;
    };

type Loaded = { tag: RequestTag; cards: RoleCard[] } | { tag: RequestTag; failed: true };

async function fetchCards(tag: RequestTag, token: string): Promise<Loaded> {
  const params = new URLSearchParams({ query: tag.query, location: tag.location });
  if (tag.resumeId) params.set("resumeId", tag.resumeId);
  const resume = tag.resumeId ? `?resumeId=${encodeURIComponent(tag.resumeId)}` : "";
  try {
    const [jobs, targets] = await Promise.all([
      apiFetch<JobCardDto[]>(`/v1/jobs?${params}`, token),
      apiFetch<TargetDto[]>(`/v1/targets${resume}`, token),
    ]);
    return { tag, cards: toCards(jobs, targets) };
  } catch {
    return { tag, failed: true };
  }
}

/** Listings and the person's own jobs for this search, matched against the pinned resume version. */
export function useRoles(query: string, location: string): RolesState {
  const pinned = usePinnedResume();
  const ready = pinned.state === "ready" ? pinned : null;
  const userId = ready?.userId ?? null;
  const token = ready?.token ?? null;
  const resumeId = ready?.pinnedId ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const current = useRef<RequestTag | null>(null);

  const apply = useCallback((result: Loaded) => {
    // A late answer for another person, resume version or search is dropped.
    if (current.current && isCurrent(result.tag, current.current)) setLoaded(result);
  }, []);

  const load = useCallback((tag: RequestTag, forToken: string) => fetchCards(tag, forToken).then(apply), [apply]);

  useEffect(() => {
    if (!userId || !token) return;
    const tag = { userId, resumeId, query, location };
    current.current = tag;
    void fetchCards(tag, token).then(apply);
  }, [userId, token, resumeId, query, location, apply]);

  if (pinned.state === "error") return { state: "error", retry: pinned.retry };
  if (!userId || !token || !loaded) return { state: "loading" };
  const tag = { userId, resumeId, query, location };
  const searching = !isCurrent(loaded.tag, tag);
  if (searching && ("failed" in loaded || !isCurrent({ ...loaded.tag, query, location }, tag))) return { state: "loading" };
  if ("failed" in loaded) return { state: "error", retry: () => void load(tag, token) };
  return { state: "ready", cards: loaded.cards, searching, reload: () => load(tag, token), token, userId, resumeId };
}

export type RoadmapBody = {
  resumeId: string;
  jobIds: string[];
  targetIds: string[];
  focusJobId?: string;
  focusTargetId?: string;
};

export function roadmap(token: string, body: RoadmapBody): Promise<RoadmapDto> {
  return apiFetch<RoadmapDto>("/v1/roadmap", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export type TargetBody = { title: string; organization: string; rawText: string; sourceUrl?: string | null };

export function createTarget(token: string, body: TargetBody): Promise<TargetFullDto> {
  return apiFetch<TargetFullDto>("/v1/targets", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function reviseTarget(token: string, id: string, body: TargetBody): Promise<TargetFullDto> {
  return apiFetch<TargetFullDto>(`/v1/targets/${encodeURIComponent(id)}/revise`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getTarget(token: string, id: string): Promise<TargetFullDto> {
  return apiFetch<TargetFullDto>(`/v1/targets/${encodeURIComponent(id)}`, token);
}

export function targetFromLink(token: string, url: string): Promise<TargetFullDto> {
  return apiFetch<TargetFullDto>("/v1/targets/from-link", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: url.trim() }),
  });
}

export function checkFit(token: string, targetId: string, resumeId: string): Promise<FitCheckDto> {
  const params = new URLSearchParams({ resumeId });
  return apiFetch<FitCheckDto>(`/v1/targets/${encodeURIComponent(targetId)}/check?${params}`, token);
}
