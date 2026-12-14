/** The paper while Slate's agent reads it: the resume's text fades in, then a scan line sweeps down it and
 *  starts again. Decorative: the form says what is happening in words. */
export function Scanner({ lines }: { lines: string[] }) {
  const rows = lines.length ? lines.slice(0, 60) : null;
  return (
    <div className="paper scanner" aria-hidden="true">
      <span className="scanner__line" />
      {rows
        ? rows.map((line, i) => (
            <div key={i} className="paper__line">
              {line}
            </div>
          ))
        : [62, 44, 0, 78, 0, 36, 70, 84, 58, 0, 48, 66].map((w, i) => (
            <span key={i} className="skel skel--line" style={{ width: `${w}%`, opacity: w ? undefined : 0 }} />
          ))}
    </div>
  );
}
