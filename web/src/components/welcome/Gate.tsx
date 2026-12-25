"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import { useMe, useUpdateMe } from "@/lib/me";
import { rememberWelcomed } from "@/lib/welcome";

const Wait = () => <div className="sl wl wl--wait" aria-hidden="true"><div className="wl__slate"><i className="wl__rim" /><div className="wl__board" /></div></div>;
/** Only new people see it, so only they load it. */
const load = () => import("./Welcome").then((m) => m.Welcome);
const Welcome = dynamic(load, { loading: Wait });

/** Whoever Slate has not met is welcomed first, whichever page of the app they came to; everyone else gets the app.
 *  Until the API has said which, an empty slate covers it, unless somebody who has been welcomed uses this browser. */
export function WelcomeGate({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const update = useUpdateMe();
  // Who is being welcomed. It is kept until they come in, whatever a newer answer about them says meanwhile.
  const [guest, setGuest] = useState<{ id: string; token: string } | null>(null);
  const [enters, setEnters] = useState(false);
  const app = useRef<HTMLDivElement>(null);

  if (me.state === "ready") {
    if (guest?.id === me.me.id ? guest.token !== me.token : me.me.welcomed === false) setGuest({ id: me.me.id, token: me.token });
    else if (guest && guest.id !== me.me.id) setGuest(null);
  }
  const welcoming = guest !== null && (me.state === "error" || (me.state === "ready" && me.me.id === guest.id));
  const known = me.state === "ready" ? me.me.welcomed !== false : null;

  useEffect(() => {
    if (known !== null) rememberWelcomed(known);
  }, [known]);

  // Nobody who has been welcomed uses this browser: it is fetched while the API says who this is.
  useEffect(() => {
    if (!("welcomed" in document.documentElement.dataset)) void load().catch(() => {});
  }, []);

  // The rail comes down as they come in. By its place, not a transform: the phone's tabs are fixed inside it.
  useLayoutEffect(() => {
    const rail = app.current?.querySelector(".rail");
    if (!enters || !rail || lessMotion()) return;
    const down = gsap.from(rail, { top: -90, duration: 0.7, ease: "power3.out", clearProps: "top" });
    return () => void down.revert();
  }, [enters]);

  if (welcoming) {
    return (
      <Welcome
        key={guest.id}
        token={guest.token}
        onDone={(met) => {
          update(met);
          setGuest(null);
          setEnters(true);
        }}
      />
    );
  }
  return (
    <>
      <div ref={app} style={{ display: "contents" }}>{children}</div>
      {me.state === "loading" && <Wait />}
    </>
  );
}
