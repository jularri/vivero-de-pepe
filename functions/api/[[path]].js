// Parte de servidor del panel (Cloudflare Pages Functions).
// Comprueba el usuario y la contraseña y habla con GitHub, para que la clave
// de GitHub nunca llegue al navegador. En Cloudflare hay que definir, como
// secretos: ADMIN_USER, ADMIN_PASSWORD (12 caracteres o más) y GITHUB_TOKEN.

const REPO = "jularri/vivero-de-pepe";
const COOKIE = "vivero-sesion";
const HOUR = 3600;
const MIN_PASSWORD = 12;

// Lo único que el panel puede pedir a GitHub
const ALLOWED = {
  GET: /^(contents\/plantas\.json|git\/ref\/heads\/main|git\/(commits|trees)\/[0-9a-f]{40})$/,
  POST: /^git\/(blobs|trees|commits)$/,
  PATCH: /^git\/refs\/heads\/main$/,
};

const encoder = new TextEncoder();

const reply = (status, body = {}, headers = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const setCookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict${maxAge === null ? "" : `; Max-Age=${maxAge}`}`;

// Al cambiar la contraseña o la clave de GitHub se cierran todas las sesiones
const signingKey = (env) => crypto.subtle.importKey("raw",
  encoder.encode(`${env.ADMIN_PASSWORD}\n${env.GITHUB_TOKEN}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

const toHex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));

// Compara sin revelar, por el tiempo que tarda, cuánto se ha acertado
async function sameSecret(key, a, b) {
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(a));
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode(b));
}

async function login(request, env, key) {
  const { user, password, remember } = await request.json().catch(() => null) || {};
  const userOk = await sameSecret(key, String(user), env.ADMIN_USER);
  const passwordOk = await sameSecret(key, String(password), env.ADMIN_PASSWORD);
  if (!userOk || !passwordOk) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return reply(401);
  }
  const duration = remember === true ? 30 * 24 * HOUR : 12 * HOUR;
  const expires = String(Math.floor(Date.now() / 1000) + duration);
  const signature = toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(`sesion:${expires}`)));
  return reply(200, {}, { "Set-Cookie": setCookie(`${expires}.${signature}`, remember === true ? duration : null) });
}

async function hasSession(request, key) {
  const match = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|; )${COOKIE}=(\\d+)\\.([0-9a-f]{64})(?:;|$)`));
  if (!match || Number(match[1]) < Date.now() / 1000) return false;
  return crypto.subtle.verify("HMAC", key, fromHex(match[2]), encoder.encode(`sesion:${match[1]}`));
}

async function github(request, env, path, search) {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}${search}`, {
    method: request.method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "User-Agent": "web-admin-panel",
    },
    body: request.method === "GET" ? undefined : await request.arrayBuffer(),
  });
  // 401 queda reservado para la sesión del panel
  if (response.status === 401) return reply(502);
  return new Response(response.body, {
    status: response.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function onRequest({ request, env }) {
  if (!env.ADMIN_USER || !env.GITHUB_TOKEN || (env.ADMIN_PASSWORD || "").length < MIN_PASSWORD) return reply(503);

  const url = new URL(request.url);
  const { method } = request;
  const path = url.pathname.replace(/^\/api\//, "");
  // Solo se aceptan cambios pedidos desde la propia web
  if (method !== "GET" && request.headers.get("Origin") !== url.origin) return reply(403);

  const key = await signingKey(env);
  if (path === "login" && method === "POST") return login(request, env, key);
  if (path === "logout" && method === "POST") return reply(200, {}, { "Set-Cookie": setCookie("", 0) });
  if (!await hasSession(request, key)) return reply(401);

  const target = path.replace(/^github\//, "");
  if (target === path || !ALLOWED[method]?.test(target)) return reply(404);
  return github(request, env, target, url.search);
}
