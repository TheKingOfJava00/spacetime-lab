import { massFromBody } from "./physics.js";

const scriptKinds = new Map([
  ["planet", "planet"], ["bhole", "blackhole"], ["star", "star"], ["asteroid", "asteroid"],
]);
const scriptProperties = ["name", "radius", "position", "speed", "velocity", "motion_vector"];
const scriptNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const localizedScriptNumber = /^[+-]?(?:(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?|,\d+)(?:e[+-]?\d+)?$/i;
const scriptIdentifier = String.raw`\p{L}[\p{L}\p{M}\p{N}_-]*(?:[ \t]+[\p{L}\p{M}\p{N}_-]+)*`;
const scriptStatement = String.raw`(${scriptIdentifier})[ \t]*\.[ \t]*(${scriptIdentifier})(?:[ \t]*\(([^()]*)\))?(?=[ \t]*(?:;|\r?\n|\/\/|$))`;
const scriptNamePattern = new RegExp(`^${scriptIdentifier}$`, "u");
const reservedScriptNames = new Set(["create", "creat", "delete"]);
const scriptKey = value => value.trim().normalize("NFC").toLowerCase().replace(/[ \t]+/g, " ");

function parseScriptNumber(value) {
  if (localizedScriptNumber.test(value)) return Number(value.replaceAll(".", "").replace(",", "."));
  return scriptNumber.test(value) ? Number(value) : NaN;
}

export function sceneScriptHelp() {
  return [
    "Komande skripte",
    ...[...scriptKinds.keys()].map(kind => `create.${kind}();`),
    "(creat je sinonim za create.)",
    "",
    "planet1.name(Earth);               preimenuje telo",
    "earth.radius(12500);               poluprečnik u km",
    "earth.position(33495, 3434, 0);    X, Y i Z u km",
    "earth.speed(25);                   početna brzina u km/s",
    "earth.velocity(-0,5);              konstantno ubrzanje u km/s² (minus koči)",
    "earth.motion_vector(0, 1, 0);      smer kretanja",
    "delete.earth;                      briše telo",
    "delete.earth();                    isti efekat",
    "",
    "Nakon preimenovanja koristi novo ime. Velika i mala slova su ravnopravna.",
    "Ime počinje slovom i može sadržati brojeve, razmake, crtice i donje crte.",
    "Brojevi: 5.000.000, 5,25, 1.250,5",
    "Uz decimalni zarez odvoji koordinate tačkom-zarezom.",
    "planet1.position(5.000.000; 5,25; 1.250,5);",
    "// započinje komentar.",
    "Klikni broj reda u editoru da odatle pokreneš skriptu.",
  ].join("\n");
}

export function nextScriptName(kind, bodies, absorbed = []) {
  const prefix = kind === "blackhole" ? "bhole" : kind;
  const used = new Set();
  for (const body of bodies) used.add(body.scriptName);
  for (const body of absorbed) used.add(body.scriptName);
  let index = 1;
  while (used.has(prefix + index)) index++;
  return prefix + index;
}

export function sceneScriptSuggestions(source, caret, bodies, absorbed = [], startLine = 1, resumeOffset) {
  const before = source.slice(0, caret);
  if (before.slice(before.lastIndexOf("\n") + 1).includes("//")) return null;
  const code = before.replace(/\/\/[^\r\n]*/g, "");
  if (code.lastIndexOf("(") > code.lastIndexOf(")")) return null;
  const fragment = before.slice(Math.max(before.lastIndexOf("\n"), before.lastIndexOf(";")) + 1).trimStart();
  const match = new RegExp(String.raw`^(${scriptIdentifier})(?:[ \t]*\.[ \t]*([\p{L}\p{M}\p{N}_-]*(?:[ \t]+[\p{L}\p{M}\p{N}_-]+)*))?$`, "iu").exec(fragment);
  if (!match) return null;
  const receiver = scriptKey(match[1]);
  const member = match[2] === undefined ? undefined : scriptKey(match[2]);
  const token = match[2] ?? match[1];
  const prefix = scriptKey(token);
  const start = caret - token.length;
  const right = /^[\p{L}\p{M}\p{N}_-]*/u.exec(source.slice(caret))[0];
  const end = caret + right.length;
  const suffix = source.slice(end);
  let candidates;
  if (member !== undefined && ["create", "creat"].includes(receiver)) {
    candidates = [...scriptKinds.keys()].map(name => ({ name, tail: "()" }));
  } else if (member !== undefined && receiver !== "delete") {
    candidates = scriptProperties.map(name => ({ name, tail: "()", cursorInside: true }));
  } else {
    // Include the names that preceding create, delete and rename commands leave
    // available before this cursor, using the same numbering as execution.
    const names = new Map(bodies.filter(body => body.scriptName).map(body => [body.scriptName, body]));
    const prior = before.slice(resumeOffset ?? before.split("\n").slice(0, startLine - 1).reduce((offset, row) => offset + row.length + 1, 0)).replace(/\/\/[^\r\n]*/g, "");
    const completed = new RegExp(String.raw`(?:^|[;\n])[ \t]*${scriptStatement}`, "giu");
    for (const [, action, name, args] of prior.matchAll(completed)) {
      const target = scriptKey(action), key = scriptKey(name);
      if (target === "delete") names.delete(key);
      else if ((target === "create" || target === "creat") && scriptKinds.has(key)) {
        const scriptName = nextScriptName(scriptKinds.get(key), [...names.values()], absorbed);
        names.set(scriptName, { scriptName });
      } else if (key === "name" && names.has(target) && args && scriptNamePattern.test(args.trim())) {
        const renamed = scriptKey(args);
        if (renamed !== target && !reservedScriptNames.has(renamed) && !names.has(renamed) &&
          ![...absorbed].some(body => body.scriptName === renamed)) {
          names.delete(target);
          names.set(renamed, { scriptName: renamed });
        }
      }
    }
    candidates = [...names.keys()].sort().map(name => ({ name, tail: member === undefined ? "." : "" }));
    if (member === undefined) candidates.unshift({ name: "create", tail: "." }, { name: "delete", tail: "." });
  }
  const options = candidates.filter(({ name }) => name.startsWith(prefix))
    .slice(0, 9)
    .map(({ name, tail, cursorInside }) => {
      const existingTail = tail === "()" ? /^[ \t]*\(/.test(suffix) : tail === "." && /^[ \t]*\./.test(suffix);
      const text = name + (existingTail ? "" : tail);
      return { label: name + tail, text, cursor: text.length - (cursorInside && !existingTail ? 1 : 0) };
    });
  return options.length ? { start, end, options } : null;
}

// Yield one validated command at a time. The caller applies it before the
// next lookup, so a recently freed name can be reused within the same script.
export function* sceneCommands(source, lookup, startLine = 1, absorbed = [], resumeOffset) {
  const statement = new RegExp(scriptStatement, "giyu");
  const separator = /(?:[\s;]|\/\/[^\r\n]*)*/y;
  let position = resumeOffset ?? source.split("\n").slice(0, startLine - 1).reduce((offset, row) => offset + row.length + 1, 0);
  let line = resumeOffset === undefined ? startLine : source.slice(0, position).split("\n").length;
  while (position < source.length) {
    separator.lastIndex = position;
    line += separator.exec(source)[0].split("\n").length - 1;
    position = separator.lastIndex;
    if (position === source.length) break;
    const commandLine = line;
    const fail = message => { throw new Error(`Linija ${commandLine} · ${message}`); };
    statement.lastIndex = position;
    const match = statement.exec(source);
    if (!match) fail("Očekivana je komanda oblika objekat.svojstvo(...).");
    position = statement.lastIndex;
    line += match[0].split("\n").length - 1;
    const located = command => ({ ...command, line: commandLine, endLine: line, end: position });
    const [, receiver, member, raw] = match;
    const target = scriptKey(receiver), property = scriptKey(member);
    if (target === "create" || target === "creat") {
      const kind = scriptKinds.get(property);
      if (!kind || raw === undefined || raw.trim()) fail("Koristi create.planet(), create.bhole(), create.star() ili create.asteroid().");
      yield located({ type: "create", kind });
      continue;
    }
    if (target === "delete") {
      if (raw?.trim()) fail("Komanda delete ne prima argumente.");
      const body = lookup(property);
      if (!body) fail(`Objekat ${property} ne postoji.`);
      yield located({ type: "delete", body });
      continue;
    }
    const body = lookup(target);
    if (!body) fail(`Objekat ${target} ne postoji.`);
    if (property === "name") {
      const name = raw?.trim();
      if (!name || name.length > 64 || !scriptNamePattern.test(name))
        fail("Ime mora početi slovom i može imati do 64 znaka: slova, brojeve, razmake, crtice i donje crte.");
      const scriptName = scriptKey(name);
      if (reservedScriptNames.has(scriptName)) fail(`Ime ${name} je rezervisano.`);
      const existing = lookup(scriptName);
      if ((existing && existing !== body) || [...absorbed].some(item => item !== body && item.scriptName === scriptName))
        fail(`Ime ${name} već pripada drugom telu.`);
      yield located({ body, name, scriptName });
      continue;
    }
    const vector = property === "position" || property === "motion_vector";
    const args = !raw?.trim() ? [] : vector ? raw.split(raw.includes(";") ? ";" : ",") : [raw];
    if (vector && args.length !== 3)
      fail(`${property} očekuje tri broja. Uz decimalni zarez koristi (x; y; z).`);
    const values = args.map(value => parseScriptNumber(value.trim()));
    if (!values.every(Number.isFinite))
      fail("Argumenti moraju biti konačni brojevi. Primer zapisa: 1.250,5.");
    if (property === "radius") {
      if (values.length !== 1 || values[0] < 0.0000005) fail("radius očekuje pozitivan poluprečnik u km.");
      const diameter = values[0] * 2;
      if (!Number.isFinite(diameter) || !Number.isFinite(massFromBody({ ...body, diameter, mass: null })))
        fail("Poluprečnik je izvan podržanog opsega.");
      yield located({ body, diameter });
    } else if (vector) {
      if (property === "position") yield located({ body, position: values });
      else {
        const length = Math.hypot(...values);
        if (!length || !Number.isFinite(length)) fail("Vektor kretanja mora imati konačnu dužinu veću od nule.");
        yield located({ body, offset: values });
      }
    } else if (property === "speed") {
      if (values.length !== 1 || values[0] < 0) fail("speed očekuje nenegativnu brzinu u km/s.");
      yield located({ body, speed: values[0] });
    } else if (property === "velocity") {
      if (values.length !== 1) fail("velocity očekuje konstantno ubrzanje u km/s².");
      yield located({ body, acceleration: values[0] });
    } else {
      fail(`Nepoznato svojstvo ${property}.`);
    }
  }
}
