import { curve, PLAIN, type Point } from "@/lib/smile";
import type { Goal } from "@/lib/welcome";
import { WORN } from "./WelcomeFace";

const [WIDE, HIGH] = [1080, 1350];

/** A picture of somebody's own Slate, drawn in the browser in the colours of the page it is on. */
export async function drawPicture(page: Element, { name, smile, mine, worn }: { name: string; smile: Point[] | null; mine: boolean; worn: Goal | null }): Promise<File> {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [WIDE, HIGH];
  const c = canvas.getContext("2d")!;
  const css = getComputedStyle(page);
  const colour = (token: string) => css.getPropertyValue(token).trim();
  const font = (token: string) => css.getPropertyValue(token).trim() || "sans-serif";
  const [display, text] = [font("--font-funnel-display"), font("--font-funnel-sans")];
  const box = (x: number, y: number, w: number, h: number, r: number | number[], fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };

  c.fillStyle = colour("--ground");
  c.fillRect(0, 0, WIDE, HIGH);
  for (const x of [330, 680]) box(x, 846, 70, 70, [0, 0, 35, 35], colour("--wood-2"));
  box(170, 170, 740, 700, 140, colour("--wood"));
  box(170, 170, 740, 682, 140, colour("--sand"));
  box(206, 206, 668, 564, 106, colour("--board"));
  box(690, 792, 112, 24, 9, "#fffdf6");
  box(690, 792, 52, 24, 9, colour("--wood-2"));

  c.save();
  const unit = 4.9;
  c.translate(540 - 60 * unit, 494 - (worn === "intern" ? 55 : worn === "entry" ? 70 : 62) * unit);
  c.scale(unit, unit);
  c.strokeStyle = c.fillStyle = colour("--chalk");
  c.lineCap = c.lineJoin = "round";
  for (const x of [43, 77]) {
    c.beginPath();
    c.arc(x, 52, 8, 0, 2 * Math.PI);
    c.fill();
  }
  c.lineWidth = 5;
  c.stroke(new Path2D(curve(smile ?? PLAIN)));
  if (worn === "entry") {
    // The tie's place, as in WORN.
    c.translate(60, 91);
    c.scale(0.78, 0.78);
    c.translate(-60, -92);
  }
  for (const { d, w } of worn ? WORN[worn].strokes : []) {
    c.lineWidth = w ?? 3.6;
    c.stroke(new Path2D(d));
  }
  c.restore();

  await Promise.all([document.fonts.load(`600 100px ${display}`), document.fonts.load(`500 40px ${text}`)]);
  c.textAlign = "center";
  const line = (words: string, y: number, size: number, weight: number, family: string, fill: string, tight = 0) => {
    c.fillStyle = fill;
    for (let s = size; ; s -= 4) {
      c.font = `${weight} ${s}px ${family}`;
      if ("letterSpacing" in c) c.letterSpacing = `${s * tight}px`;
      if (s <= 40 || c.measureText(words).width <= 920) break;
    }
    c.fillText(words, WIDE / 2, y);
  };
  line(name ? `${name}’s Slate` : "My Slate", 1080, 128, 600, display, colour("--on"), -0.045);
  line(mine ? `Smile drawn by ${name || "me"}` : "Getting ready for my first job", 1152, 40, 500, text, colour("--on-2"));
  line(mine ? "Draw yours on Slate" : "Meet yours on Slate", 1276, 38, 600, display, colour("--on"));

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("The browser made no picture.");
  return new File([blob], "my-slate.png", { type: "image/png" });
}

/** Offers it to the phone's own share sheet, else saves it. */
export async function sharePicture(file: File): Promise<"shared" | "saved"> {
  if (!matchMedia("(hover: hover)").matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {}); // closed without sharing
    return "shared";
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  return "saved";
}
