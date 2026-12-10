/** The desk's first row: the pinned resume and role. Nothing can be pinned in this step, so both are plain text. */
export function ContextBar() {
  return (
    <div className="ctx" role="group" aria-label="Resume and role">
      <p className="ctx__item">
        <span className="ctx__label">Resume</span>
        <span className="ctx__value">No resume yet</span>
      </p>
      <span className="ctx__rule" aria-hidden="true" />
      <p className="ctx__item">
        <span className="ctx__label">Aiming at</span>
        <span className="ctx__value">No role yet</span>
      </p>
    </div>
  );
}
