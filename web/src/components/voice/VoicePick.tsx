"use client";

import { NATURAL, pickVoice, type Aloud } from "@/lib/aloud";
import { Chevron, useMenu } from "../app/ContextBar";

const DEVICE_VOICES = 3; // the best of a list that can be dozens long

/** "Daniel (English (United Kingdom))" is "Daniel". */
const nameOf = (voice: SpeechSynthesisVoice) => voice.name.replace(/\s*\(.*$/, "");

/** Who reads the questions, or nobody. It can be changed at any time: a question being read starts again in the new voice. */
export function VoicePick({ aloud }: { aloud: Aloud }) {
  const { reader, natural, voices, failed } = aloud;
  const { open, setOpen, root, button, menu, mounted } = useMenu();

  const own = voices.find((v) => v.voiceURI === reader);
  // Beside the natural voices one of the device's is enough, for whoever wants no service to read.
  const device = natural.length ? [own ?? voices[0]].filter(Boolean) : voices.slice(0, DEVICE_VOICES);
  if (own && !device.includes(own)) device.push(own);
  const options = [
    ...natural.map((n) => ({ id: NATURAL + n, label: n })),
    ...device.map((v) => ({ id: v.voiceURI, label: natural.length ? "Device voice" : nameOf(v) })),
    { id: "off", label: "Off" },
  ];
  if (reader === undefined || options.length === 1) return null;
  const now = reader ?? "off";

  return (
    <div className="vox" ref={root}>
      <button ref={button} type="button" className="vox__now" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" className="chk" aria-hidden="true">
          <path d={now === "off" ? "M4 9.5v5h3.5l5 4v-13l-5 4zM16.5 9.5l5 5M21.5 9.5l-5 5" : "M4 9.5v5h3.5l5 4v-13l-5 4zM16 9q2.2 3 0 6M18.8 6.5q4 5.5 0 11"} />
        </svg>
        <span><span className="sr-only">Chalk’s voice: </span>{failed ? "Device voice" : options.find((o) => o.id === now)?.label}</span>
        <Chevron />
      </button>
      {mounted && (
        <div ref={menu} className="ctx__list" role="menu" aria-label="Chalk’s voice" inert={!open}>
          {failed && <p className="vox__note">{failed} can’t speak right now, so your device’s voice reads.</p>}
          {options.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={now === id}
              className="ctx__option"
              onClick={() => {
                if (id !== now) {
                  aloud.hush();
                  pickVoice(id);
                }
                setOpen(false);
                button.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
