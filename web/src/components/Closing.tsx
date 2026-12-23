import { Chalk, ChalkMark } from "./Chalk";
import { LightField } from "./LightField";

/** footer.closing: close-word (dealt) over footer-statement (dealt) on the lit ground. */
export function Closing() {
  return (
    <footer className="closing footer footer--statement" id="contact" aria-labelledby="close-h">
      <LightField />
      <div className="wrap">
        <div className="closing__cta close--word">
          <div className="section-head--split">
            <div>
              <h2 id="close-h">Start with the resume you have</h2>
              <p className="t-lead">Upload a PDF up to 5 MB or paste the text.</p>
            </div>
            <a className="btn btn--primary" href="/start">
              Start with your resume
              <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
                <path className="m-arrow__stem" d="M1 6h8" />
                <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
              </svg>
            </a>
          </div>
          <div className="closing__name">
            <p className="close__word" aria-hidden="true" translate="no">Slate</p>
            <Chalk mood="idle" roams={false} />
          </div>
        </div>
        <div className="closing__links">
          <div className="grid">
            <div className="span-4 stack-4">
              <a className="nav__logo" translate="no" href="#top">
                <ChalkMark />
                Slate
              </a>
              <p className="footer__lede">Placement prep that only claims what your resume proves.</p>
            </div>
            <div className="span-2 footer__col">
              <h3>Product</h3>
              <ul>
                <li><a href="#fit">Fit</a></li>
                <li><a href="#skills">Skills</a></li>
                <li><a href="#interview">Interview</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col">
              <h3>Checks</h3>
              <ul>
                <li><a href="#drafts">Drafts</a></li>
                <li><a href="#promises">Promises</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col">
              <h3>Help</h3>
              <ul>
                <li><a href="#questions">Questions</a></li>
              </ul>
            </div>
            <div className="span-2 footer__col">
              <h3>Account</h3>
              <ul>
                <li><a href="/signin">Sign in</a></li>
                <li><a href="/start">Create account</a></li>
              </ul>
            </div>
          </div>
          <div className="footer__legal">
            <span>&copy; 2026 Slate</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
