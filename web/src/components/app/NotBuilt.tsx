import Link from "next/link";

/** A place whose agent is not built yet: the plain words. */
export function NotBuilt({ place, text, children }: { place: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="place">
      <div className="place__words">
        <h1 className="t-h2">{place}</h1>
        <p className="status">
          <i className="dot dot--wait" aria-hidden="true" />
          Not built yet
        </p>
        <p className="place__text">{text}</p>
        {children}
        <Link className="btn btn--secondary" href="/app">
          Back to Home
        </Link>
      </div>
    </div>
  );
}
