#!/usr/bin/env node
// summarize-har.mjs: turn HAR recordings into an API endpoint catalogue.
//
// Usage:
//   node summarize-har.mjs [--host <host>]... [--json] <file.har>...
//
// Groups requests by method and normalised path (ids become {id}), then infers the
// shape of query strings, request bodies and response bodies from every recorded
// sample. Only field names, types and formats are printed, never values, so the
// output is safe to commit. The HAR files themselves are not: they hold live
// session tokens.
//
// --host keeps one host and its subdomains (repeatable). Without it, all hosts
// except known analytics and static assets are kept, and the hosts table at the
// top shows what to filter on.

import { readFileSync } from "node:fs";
import { basename } from "node:path";

const NOISE_HOSTS = [
  "google-analytics.com", "googletagmanager.com", "doubleclick.net", "google.com",
  "gstatic.com", "googleapis.com", "facebook.com", "facebook.net", "hotjar.com",
  "hotjar.io", "segment.io", "segment.com", "sentry.io", "datadoghq.com",
  "intercom.io", "intercomcdn.com", "clarity.ms", "mixpanel.com", "amplitude.com",
  "posthog.com", "cloudflareinsights.com", "stripe.network", "youtube.com", "gvt1.com",
];
const STATIC_EXT = /\.(js|mjs|css|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|eot|mp4|webm|mp3)$/i;
const MAX_DEPTH = 8;
const MAX_ARRAY_SAMPLES = 50;

function parseArgs(argv) {
  const opts = { hosts: [], json: false, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--host") opts.hosts.push(argv[++i]);
    else if (a.startsWith("--host=")) opts.hosts.push(a.slice(7));
    else if (a === "--json") opts.json = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else opts.files.push(a);
  }
  return opts;
}

const hostMatches = (host, wanted) => host === wanted || host.endsWith("." + wanted);

// ---------- path normalisation ----------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function normalizeSegment(s) {
  let d = s;
  try { d = decodeURIComponent(s); } catch {}
  if (/^\d+$/.test(d)) return "{id}";
  if (UUID.test(d)) return "{uuid}";
  if (/^[0-9a-f]{16,}$/i.test(d)) return "{id}";
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) return "{date}";
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d)) return "{email}";
  if (d.length >= 20 && /\d/.test(d) && /[a-z]/i.test(d) && !d.includes("-")) return "{id}";
  return s;
}
const normalizePath = (p) => p.split("/").map((s) => (s ? normalizeSegment(s) : s)).join("/") || "/";

// ---------- shape inference ----------

const FORMATS = [
  ["date-time", /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/],
  ["date", /^\d{4}-\d{2}-\d{2}$/],
  ["time", /^\d{2}:\d{2}(:\d{2})?$/],
  ["uuid", UUID],
  ["email", /^[^@\s]+@[^@\s]+\.[^@\s]+$/],
  ["uri", /^https?:\/\//],
];

const newShape = () => ({ types: new Set(), formats: new Set(), props: null, objects: 0, items: null });

function addValue(shape, v, depth = 0) {
  if (v === null) { shape.types.add("null"); return shape; }
  if (Array.isArray(v)) {
    shape.types.add("array");
    shape.items ??= newShape();
    if (depth < MAX_DEPTH) for (const x of v.slice(0, MAX_ARRAY_SAMPLES)) addValue(shape.items, x, depth + 1);
    return shape;
  }
  switch (typeof v) {
    case "object": {
      shape.types.add("object");
      shape.props ??= new Map();
      shape.objects++;
      if (depth >= MAX_DEPTH) return shape;
      for (const [k, x] of Object.entries(v)) {
        const p = shape.props.get(k) ?? { seen: 0, shape: newShape() };
        p.seen++;
        addValue(p.shape, x, depth + 1);
        shape.props.set(k, p);
      }
      return shape;
    }
    case "string": {
      shape.types.add("string");
      for (const [name, re] of FORMATS) if (re.test(v)) { shape.formats.add(name); break; }
      return shape;
    }
    case "number": shape.types.add(Number.isInteger(v) ? "integer" : "number"); return shape;
    default: shape.types.add(typeof v); return shape;
  }
}

const IDENT = /^[A-Za-z_$][\w$]*$/;
function render(shape, indent = "") {
  const parts = [];
  const types = [...shape.types];
  if (types.includes("integer") && types.includes("number")) types.splice(types.indexOf("integer"), 1);
  for (const t of types) {
    if (t === "object") {
      if (!shape.props || shape.props.size === 0) { parts.push("{}"); continue; }
      const inner = indent + "  ";
      const lines = [...shape.props].map(([k, p]) => {
        const key = IDENT.test(k) ? k : JSON.stringify(k);
        const opt = p.seen < shape.objects ? "?" : "";
        return `${inner}${key}${opt}: ${render(p.shape, inner)}`;
      });
      parts.push(`{\n${lines.join("\n")}\n${indent}}`);
    } else if (t === "array") {
      const it = shape.items && shape.items.types.size ? render(shape.items, indent) : "unknown";
      parts.push(shape.items && shape.items.types.size > 1 ? `(${it})[]` : `${it}[]`);
    } else if (t === "string" && shape.formats.size) {
      parts.push(`string (${[...shape.formats].join(" or ")})`);
    } else parts.push(t);
  }
  return parts.join(" | ") || "unknown";
}

function shapeToJSON(shape) {
  const out = { type: [...shape.types] };
  if (shape.formats.size) out.format = [...shape.formats];
  if (shape.props) {
    out.properties = {};
    out.required = [];
    for (const [k, p] of shape.props) {
      out.properties[k] = shapeToJSON(p.shape);
      if (p.seen === shape.objects) out.required.push(k);
    }
  }
  if (shape.items && shape.items.types.size) out.items = shapeToJSON(shape.items);
  return out;
}

// ---------- HAR reading ----------

function bodyText(content) {
  if (!content || typeof content.text !== "string") return null;
  if (content.encoding === "base64") {
    try { return Buffer.from(content.text, "base64").toString("utf8"); } catch { return null; }
  }
  return content.text;
}

function tryJSON(text) {
  if (text == null || text === "") return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

const mimeOf = (m) => (m || "").split(";")[0].trim().toLowerCase();
const headerNames = (hs) => (hs || []).map((h) => h.name.toLowerCase());

function isApiCall(e, url) {
  if (STATIC_EXT.test(url.pathname)) return false;
  const rt = (e._resourceType || "").toLowerCase();
  if (rt === "xhr" || rt === "fetch") return true;
  const mime = mimeOf(e.response?.content?.mimeType);
  if (/json|graphql/.test(mime)) return true;
  return e.request.method !== "GET" && e.request.method !== "HEAD" && e.request.method !== "OPTIONS";
}

function graphqlOperation(e, url, reqJSON) {
  if (!/graphql/i.test(url.pathname)) return null;
  return reqJSON?.operationName || url.searchParams.get("operationName") || null;
}

// ---------- main ----------

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || opts.files.length === 0) {
    console.error("usage: node summarize-har.mjs [--host <host>]... [--json] <file.har>...");
    process.exit(opts.help ? 0 : 2);
  }

  const hostCounts = new Map();
  const endpoints = new Map();
  const sequences = [];

  for (const file of opts.files) {
    const har = JSON.parse(readFileSync(file, "utf8"));
    const seq = { file: basename(file), calls: [] };
    sequences.push(seq);

    for (const e of har.log?.entries ?? []) {
      let url;
      try { url = new URL(e.request.url); } catch { continue; }
      if (!/^https?:$/.test(url.protocol)) continue;
      const host = url.hostname;
      if (NOISE_HOSTS.some((n) => hostMatches(host, n))) continue;
      if (opts.hosts.length && !opts.hosts.some((h) => hostMatches(host, h))) continue;
      if (!isApiCall(e, url)) continue;
      hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);

      const method = e.request.method;
      const reqMime = mimeOf(e.request.postData?.mimeType);
      const reqText = e.request.postData?.text ?? null;
      const reqJSON = /json/.test(reqMime) || /^[\[{]/.test((reqText || "").trim()) ? tryJSON(reqText) : undefined;
      const op = graphqlOperation(e, url, reqJSON);
      const path = normalizePath(url.pathname);
      const key = `${method} ${host}${path}${op ? ` (${op})` : ""}`;
      const status = e.response?.status ?? 0;
      seq.calls.push(`${method} ${host}${path}${op ? ` (${op})` : ""} -> ${status}`);

      const ep = endpoints.get(key) ?? {
        method, host, path, operation: op, calls: 0, statuses: new Map(),
        query: { samples: 0, keys: new Map() }, requestMimes: new Set(), request: newShape(),
        requestFields: new Set(), authHeaders: new Set(), cookieNames: new Set(),
        responses: new Map(),
      };
      ep.calls++;
      ep.statuses.set(status, (ep.statuses.get(status) ?? 0) + 1);

      ep.query.samples++;
      for (const k of new Set(url.searchParams.keys())) ep.query.keys.set(k, (ep.query.keys.get(k) ?? 0) + 1);

      if (reqText != null || e.request.postData?.params) {
        if (reqMime) ep.requestMimes.add(reqMime);
        if (reqJSON !== undefined) addValue(ep.request, reqJSON);
        else if (e.request.postData?.params?.length) for (const p of e.request.postData.params) ep.requestFields.add(p.name);
        else if (/x-www-form-urlencoded/.test(reqMime) && reqText) for (const k of new URLSearchParams(reqText).keys()) ep.requestFields.add(k);
      }

      for (const h of e.request.headers ?? []) {
        const n = h.name.toLowerCase();
        if (n === "cookie") for (const c of h.value.split(";")) { const name = c.split("=")[0].trim(); if (name) ep.cookieNames.add(name); }
        else if (n === "authorization") ep.authHeaders.add(`authorization (${(h.value.split(" ")[0] || "").toLowerCase()})`);
        else if (n.startsWith("x-") || n.includes("csrf") || n.includes("xsrf")) ep.authHeaders.add(n);
      }

      const bucket = status >= 200 && status < 300 ? "2xx" : String(status);
      const r = ep.responses.get(bucket) ?? { mimes: new Set(), shape: newShape(), samples: 0, missing: 0, setCookies: new Set() };
      const resMime = mimeOf(e.response?.content?.mimeType);
      if (resMime) r.mimes.add(resMime);
      const resJSON = /json/.test(resMime) ? tryJSON(bodyText(e.response?.content)) : undefined;
      if (resJSON !== undefined) { addValue(r.shape, resJSON); r.samples++; }
      else if (!bodyText(e.response?.content) && (e.response?.content?.size ?? 0) > 0) r.missing++;
      for (const n of headerNames(e.response?.headers)) if (n === "set-cookie") {
        for (const h of e.response.headers) if (h.name.toLowerCase() === "set-cookie") r.setCookies.add(h.value.split("=")[0].trim());
      }
      ep.responses.set(bucket, r);
      endpoints.set(key, ep);
    }
  }

  const list = [...endpoints.values()].sort((a, b) =>
    a.host.localeCompare(b.host) || a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

  if (opts.json) {
    console.log(JSON.stringify({
      files: opts.files.map((f) => basename(f)),
      hosts: Object.fromEntries(hostCounts),
      endpoints: list.map((ep) => ({
        method: ep.method, host: ep.host, path: ep.path, operation: ep.operation,
        calls: ep.calls, statuses: Object.fromEntries(ep.statuses),
        query: [...ep.query.keys].map(([k, n]) => ({ name: k, required: n === ep.query.samples })),
        auth: { headers: [...ep.authHeaders], cookies: [...ep.cookieNames] },
        request: ep.request.types.size ? { mime: [...ep.requestMimes], schema: shapeToJSON(ep.request) }
          : ep.requestFields.size ? { mime: [...ep.requestMimes], fields: [...ep.requestFields] } : null,
        responses: Object.fromEntries([...ep.responses].map(([b, r]) => [b, {
          mime: [...r.mimes], setCookies: [...r.setCookies], bodiesNotRecorded: r.missing,
          schema: r.shape.types.size ? shapeToJSON(r.shape) : null,
        }])),
      })),
      sequences,
    }, null, 2));
    return;
  }

  const out = [];
  out.push(`# API endpoints`, ``, `From ${opts.files.map((f) => `\`${basename(f)}\``).join(", ")}. Values are never shown, only names and types.`, ``);
  out.push(`| Host | API calls |`, `|---|---|`);
  for (const [h, n] of [...hostCounts].sort((a, b) => b[1] - a[1])) out.push(`| ${h} | ${n} |`);
  out.push(``);

  for (const ep of list) {
    out.push(`## ${ep.method} ${ep.path}${ep.operation ? ` (${ep.operation})` : ""}`, ``);
    const statuses = [...ep.statuses].map(([s, n]) => `${s} x${n}`).join(", ");
    out.push(`- Host: \`${ep.host}\``);
    out.push(`- Calls: ${ep.calls} (${statuses})`);
    if (ep.query.keys.size) out.push(`- Query: ${[...ep.query.keys].map(([k, n]) => `\`${k}${n < ep.query.samples ? "?" : ""}\``).join(", ")}`);
    const auth = [...ep.authHeaders].map((h) => `header \`${h}\``);
    if (ep.cookieNames.size) auth.push(`cookies ${[...ep.cookieNames].map((c) => `\`${c}\``).join(", ")}`);
    if (auth.length) out.push(`- Auth: ${auth.join(", ")}`);
    out.push(``);
    if (ep.request.types.size) {
      out.push(`Request (${[...ep.requestMimes].join(", ") || "json"}):`, "```ts", render(ep.request), "```", ``);
    } else if (ep.requestFields.size) {
      out.push(`Request (${[...ep.requestMimes].join(", ")}): fields ${[...ep.requestFields].map((f) => `\`${f}\``).join(", ")}`, ``);
    }
    for (const [bucket, r] of [...ep.responses].sort()) {
      const mime = [...r.mimes].join(", ") || "no body";
      const cookies = r.setCookies.size ? `, sets cookies ${[...r.setCookies].map((c) => `\`${c}\``).join(", ")}` : "";
      if (r.shape.types.size) out.push(`Response ${bucket} (${mime}${cookies}):`, "```ts", render(r.shape), "```", ``);
      else if (r.missing) out.push(`Response ${bucket} (${mime}${cookies}): body not recorded; wait a moment before \`network har stop\` and record it again`, ``);
      else out.push(`Response ${bucket}: ${mime}${cookies}`, ``);
    }
  }

  out.push(`## Call order`, ``);
  for (const s of sequences) {
    out.push(`\`${s.file}\`:`, ``);
    s.calls.forEach((c, i) => out.push(`${i + 1}. \`${c}\``));
    out.push(``);
  }
  console.log(out.join("\n"));
}

main();
