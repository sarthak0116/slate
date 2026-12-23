import { Blank, paperKind, Words } from "../Sheet";

const MOST = 20;

/** The paper while Slate reads it: the resume's own lines, and the chalk running along them, over and over.
 *  Decorative: the slate says what is happening in words. */
export function Scanner({ lines }: { lines: string[] | null }) {
  return (
    <div className="paper first__paper scanner" aria-hidden="true">
      {lines?.length ? (
        lines.slice(0, MOST).map((line, i) => {
          const kind = paperKind(line, i);
          return <div key={i} className={`pl pl--${kind}`}>{kind !== "gap" && <Words line={line} kind={kind} skills={[]} />}</div>;
        })
      ) : (
        <Blank />
      )}
      <span className="scanner__down"><i className="scanner__chalk" /></span>
    </div>
  );
}
