type Turnstile = {
  render: (box: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<Turnstile> | null = null;

function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve((window as unknown as { turnstile: Turnstile }).turnstile);
    script.onerror = () => {
      script.remove();
      loading = null; // so the next press tries again
      reject(new Error("captcha script did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** Shows Cloudflare's "are you human" check in `box` and gives its one-use token for Supabase.
 *  Without a site key there is no check and no token. */
export async function solveCaptcha(box: HTMLElement): Promise<string | undefined> {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!sitekey) return undefined;
  const turnstile = await load();
  let id = "";
  try {
    return await new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error("captcha failed"));
      id = turnstile.render(box, {
        sitekey,
        size: box.parentElement!.clientWidth < 300 ? "compact" : "flexible", // flexible is never under 300px
        callback: resolve,
        "error-callback": () => {
          fail();
          return true; // handled here, so Turnstile doesn't also log it
        },
        "timeout-callback": fail,
        "unsupported-callback": fail,
      });
    });
  } finally {
    if (id) turnstile.remove(id);
  }
}
