import { MicCheck } from "./voice/MicCheck";
import { VoiceHorizon } from "./voice/VoiceHorizon";

/** The mock interview, tried on the page: the visitor's own voice, measured the way the app measures it. */
export function VoiceSection() {
  return (
    <section className="section" id="interview" aria-labelledby="interview-h">
      <VoiceHorizon />
      <div className="wrap">
        <div className="section-head">
          <h2 id="interview-h">Practise the interview out loud</h2>
        </div>
        <div className="grid voice-grid">
          <div className="span-7">
            <MicCheck />
          </div>
          <div className="span-5 lens-copy">
            <p className="t-lead">
              Slate asks questions for the role you want, scores each answer out of 5 and says what to fix. The spots you
              were weak on come back first next time.
            </p>
            <p className="muted">
              Prefer typing? Every question can be answered in writing too. Scores follow fixed rules: they check for a
              clear action, evidence and detail, not whether you would get the job.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
