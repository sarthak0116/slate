// The design kit in public/assets is linked as it comes, but these pages reach a small part of its CSS. This writes that
// part to public/kit.css, in the kit's own order: `node scripts/kit.mjs`. tests/unit/kit.test.ts fails when it is out of date.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const SHEETS = ["system.css", "ui/cards.css", "motion/motion.css", "layout/layout.css"];

/** Every word in the app's code, and the starts of names that it puts together (`is-${mark}`). */
function wordsOf(source) {
  const words = new Set(source.match(/[\w-]+/g));
  for (const [, name] of source.matchAll(/dataset\.(\w+)/g)) words.add(`data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
  const starts = [...source.matchAll(/([\w-]+-)\$\{/g)].map((m) => m[1]);
  return (word) => words.has(word) || starts.some((s) => word.startsWith(s));
}

/** Splits at `mark`, outside brackets. */
function split(text, mark) {
  const parts = [""];
  let deep = 0;
  for (const c of text) {
    if (c === "(" || c === "[") deep++;
    if (c === ")" || c === "]") deep--;
    if (c === mark && !deep) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts;
}

/** Whether a selector names only what the code has. What is inside :not(), :is(), :where() and :has() is not looked at. */
function reached(selector, has) {
  let s = selector;
  for (let was = ""; was !== s; ) [was, s] = [s, s.replace(/:[\w-]+\([^()]*\)/g, "")];
  const values = [...s.matchAll(/\[([\w-]+)[~|^$*]?=?["']?([^"'\]]*)["']?\]/g)];
  const names = [...s.replace(/\[[^\]]*\]/g, "").matchAll(/[.#]([\w-]+)/g)].map((m) => m[1]);
  return names.every(has) && values.every(([, name, value]) => !name.startsWith("data-") || (has(name) && (value.match(/[a-z][\w-]*/gi) ?? []).every(has)));
}

function trim(css, has) {
  let out = "";
  for (let at = 0; ; ) {
    const open = css.indexOf("{", at);
    if (open < 0) return out;
    let end = open + 1;
    for (let deep = 1; deep; end++) deep += css[end] === "{" ? 1 : css[end] === "}" ? -1 : 0;
    const head = css.slice(at, open).trim();
    const body = css.slice(open + 1, end - 1).trim();
    at = end;
    if (/^@(media|container|supports|starting-style|layer)/.test(head)) {
      const inner = trim(body, has);
      if (inner) out += `${head}{${inner}}`;
    } else {
      const kept = head.startsWith("@") ? [head] : split(head, ",").filter((s) => reached(s, has));
      if (kept.length) out += `${kept.map((s) => s.trim()).join(",")}{${body}}\n`;
    }
  }
}

export function kit() {
  const code = readdirSync(`${web}src`, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  const has = wordsOf(code.map((f) => readFileSync(`${web}src/${f}`, "utf8")).join("\n"));
  const css = SHEETS.map((f) => readFileSync(`${web}public/assets/${f}`, "utf8")).join("\n");
  return trim(css.replace(/\/\*[^]*?\*\//g, "").replace(/\s+/g, " "), has);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(`${web}public/kit.css`, kit());
