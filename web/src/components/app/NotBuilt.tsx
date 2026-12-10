import Link from "next/link";

/** A place whose agent is not built yet: the outline of its main object (if it has one), then the plain words. */
export function NotBuilt({
  place,
  text,
  outline,
  children,
}: {
  place: string;
  text: string;
  outline?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={outline ? "place place--object" : "place"}>
      {outline && (
        <div className="sheet-outline place__outline">
          <p>{outline}</p>
        </div>
      )}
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
