"use client";

import { useState } from "react";
import { ApiError, apiDelete } from "@/lib/api";

/** Asked in place of what was pressed, because a deleted session can't be brought back. */
export function ConfirmDelete({ id, token, onDeleted, onKeep }: { id: string; token: string; onDeleted: () => void; onKeep: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiDelete(`/v1/interview/${id}`, token);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) { // already gone is what was asked for
        setError(e instanceof ApiError ? e.message : "Slate couldn’t delete it.");
        setBusy(false);
        return;
      }
    }
    onDeleted();
  };
  return (
    <div className="sure" role="group" aria-label="Delete this session" onKeyDown={(e) => e.key === "Escape" && !busy && onKeep()}>
      <p>{error ? <span role="alert">{error}</span> : "Delete this session for good, with its answers and score?"}</p>
      <div>
        <button type="button" className="word" onClick={remove} disabled={busy}>{busy ? "Deleting…" : "Delete it"}</button>
        <button type="button" className="word" onClick={onKeep} disabled={busy} autoFocus>Keep it</button>
      </div>
    </div>
  );
}
