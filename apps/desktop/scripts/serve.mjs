import {direct} from './direct.mjs';
const native = process.platform === 'win32' || process.platform === 'darwin';
import { localPeer } from './local-peer.mjs';
import { persistentVMs } from "./persistent-vms.mjs";
import { temporaryVMs } from "./temporary-vms.mjs";
import { resources } from "./resources.mjs";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes } from "node:crypto";
if (process.getuid?.() === 0) throw Error("Run Veyra as your desktop user.");
const exec = promisify(execFile);
const root = path.resolve(fileURLToPath(new URL("../dist/", import.meta.url)));
const port = Number(process.env.VEYRA_PORT || 1422),
  origin = `http://127.0.0.1:${port}`,
  token = randomBytes(32).toString("hex");
async function virsh(...args) {
  if (process.platform !== "linux")
    throw new Error("Live VM control currently requires Linux and libvirt.");
  return (
    await exec("/usr/bin/virsh", ["--connect", "qemu:///system", ...args], {
      timeout: args[0] === "vol-upload" ? 900000 : 15000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, LC_ALL: "C" },
    })
  ).stdout.trim();
}
// Serialize host mutations so attachment checks cannot race resource removal.
let mutationQueue = Promise.resolve();
function mutate(operation) {
  const result = mutationQueue.then(operation);
  mutationQueue = result.catch(() => {});
  return result;
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const json = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  if (
    req.headers.host !== `127.0.0.1:${port}` ||
    (req.headers.origin && req.headers.origin !== origin) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return json(403, { error: "Local requests only" });
  try {
    if (req.url?.startsWith('/api/')) {
      if (native ? req.headers["x-veyra-key"] !== token : !(await localPeer(req.socket))) return json(403,{error:'The browser and Veyra must use the same Linux account.'});
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        return json(403,{error:'Open Veyra directly.'});
      if (req.method !== 'GET' && req.headers.origin !== origin)
        return json(403,{error:'Invalid request origin'});
    }
    if(native){
      if(req.method==='GET'){
        if(req.url==='/api/session')return json(200,{token});
        if(req.url==='/api/host/inventory')return json(200,await direct('inventory'));
        if(req.url==='/api/persistent-vms')return json(200,await direct('list'));
      }
      const route=req.url.match(/^\/api\/(?:persistent-vms|vms)\/([a-f0-9-]{36})\/(start|shutdown|reboot|eject|remove)$/);
      if(req.method==='POST' && (route||req.url==='/api/persistent-vms') && req.headers['x-veyra-token']===token){
        let body='';
        req.setEncoding('utf8');
        for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'})}
        return json(200,await mutate(()=>direct(route?.[2]||'create',route?.[1],JSON.parse(body||'{}'))));
      }
      if(req.url.startsWith('/api/'))return json(404,{error:'Unavailable on this platform'});
    }
    const host = req.url?.match(
      /^\/api\/host\/(inventory|network|remove-network|disk|attach|detach|remove-disk)$/,
    );
    if (host) {
      const read = host[1] === "inventory";
      if (req.method !== (read ? "GET" : "POST"))
        return json(405, { error: "Invalid method" });
      if (
        !read &&
        (req.headers["x-veyra-token"] !== token ||
          req.headers.origin !== origin)
      )
        return json(403, { error: "Invalid session" });
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192)
          return json(413, { error: "Request too large" });
      }
      const operation = async () =>
        JSON.parse(
          (
            await exec(
              "/usr/bin/python3",
              [
                fileURLToPath(new URL("./host.py", import.meta.url)),
                host[1],
                body || "{}",
              ],
              { timeout: 30000 },
            )
          ).stdout,
        );
      return json(200, await (read ? operation() : mutate(operation)));
    }
    const persistent = req.url?.match(
      /^\/api\/persistent-vms(?:\/([a-f0-9-]{36})\/(start|shutdown|reboot|console|eject|remove))?$/,
    );
    if (persistent) {
      if (req.method === "GET" && !persistent[1])
        return json(200, await persistentVMs("list", null, null, virsh));
      if (req.method !== "POST")
        return json(405, { error: "Unsupported method" });
      if (
        req.headers["x-veyra-token"] !== token ||
        req.headers.origin !== origin
      )
        return json(403, { error: "Invalid session" });
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192)
          return json(413, { error: "Request too large" });
      }
      return json(
        200,
        await mutate(() =>
          persistentVMs(
            persistent[2] || "create",
            persistent[1],
            JSON.parse(body || "{}"),
            virsh,
          ),
        ),
      );
    }
    const vmRoute = req.url?.match(
      /^\/api\/temporary-vms(?:\/([a-f0-9-]{36}))?$/,
    );
    if (vmRoute) {
      if (!["GET", "POST", "DELETE"].includes(req.method))
        return json(405, { error: "Unsupported method" });
      if (req.method !== "GET" && req.headers["x-veyra-token"] !== token)
        return json(403, { error: "Invalid session" });
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) throw Error("Request too large");
      }
      const operation = () =>
        temporaryVMs(
          req.method,
          vmRoute[1],
          body ? JSON.parse(body) : {},
          virsh,
          resources,
        );
      return json(
        200,
        await (req.method === "GET" ? operation() : mutate(operation)),
      );
    }
    const resourceRoute = req.url?.match(
      /^\/api\/resources\/(network|disk)(?:\/([a-f0-9-]{36}))?$/,
    );
    if (resourceRoute) {
      if (!["GET", "POST", "DELETE"].includes(req.method))
        return json(405, { error: "Unsupported method" });
      if (req.method !== "GET" && req.headers["x-veyra-token"] !== token)
        return json(403, { error: "Invalid session" });
      const operation = () =>
        resources(req.method, resourceRoute[1], resourceRoute[2], virsh);
      return json(
        200,
        await (req.method === "GET" ? operation() : mutate(operation)),
      );
    }
    if (req.url === "/api/session" && req.method === "GET")
      return json(200, { token });
    if (req.url === "/api/vms" && req.method === "GET") {
      const ids = (await virsh("list", "--all", "--uuid"))
        .split("\n")
        .filter(Boolean);
      const rows = await Promise.all(
        ids.map(async (id) => ({
          id,
          name: await virsh("domname", id),
          state: await virsh("domstate", id),
        })),
      );
      return json(200, rows);
    }
    const match = req.url?.match(
      /^\/api\/vms\/([a-f0-9-]{36})\/(start|shutdown)$/,
    );
    if (match && req.method === "POST") {
      if (req.headers["x-veyra-token"] !== token)
        return json(403, { error: "Invalid session" });
      await mutate(() => virsh(match[2], match[1]));
      return json(200, { accepted: true });
    }
    if (req.url?.startsWith("/api/"))
      return json(404, { error: "Unknown operation" });
    if (req.method !== "GET") return json(405, { error: "Method not allowed" });
    const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    const file = path.resolve(
      root,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!file.startsWith(root + path.sep))
      return json(403, { error: "Invalid path" });
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type":
        {
          ".html": "text/html",
          ".js": "text/javascript",
          ".css": "text/css",
          ".svg": "image/svg+xml",
        }[path.extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    res.end(data);
  } catch (error) {
    json(500, { error: error.stderr?.trim() || error.message });
  }
});
function openBrowser() {
  const url = native ? origin + "/#" + token : origin;
  const [bin, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [origin]];
  exec(bin, args).catch((error) =>
    console.error("Open", origin, error.message),
  );
}
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  console.log(`Veyra: ${origin}`);
  if (!process.argv.includes("--no-open")) openBrowser();
});
