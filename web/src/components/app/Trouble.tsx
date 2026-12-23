import type { ReactNode } from "react";
import { Slate } from "./Slate";

/** What the slate says when something could not be loaded, and the way to try again. */
export function Trouble({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <Slate
      mood="missing"
      role="alert"
      className="slab--half"
      say={
        <>
          <h1>{children}</h1>
          <p className="slab__lead">Nothing you saved is lost.</p>
          {onRetry && <button type="button" className="sl-btn sl-btn--big" onClick={onRetry}>Try again</button>}
        </>
      }
    />
  );
}
