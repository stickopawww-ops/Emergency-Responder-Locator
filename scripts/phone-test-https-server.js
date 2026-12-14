"use strict";

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const port = Number(process.env.PHONE_TEST_HTTPS_PORT || 5500);
const certificatePort = Number(process.env.PHONE_TEST_CERT_PORT || 5502);
const pfxPath = process.env.PHONE_TEST_TLS_PFX;
const caPath = process.env.PHONE_TEST_CA_CERT;
const passphrase = process.env.PHONE_TEST_TLS_PASSWORD;

if (!pfxPath || !caPath || !passphrase) {
  throw new Error("Set PHONE_TEST_TLS_PFX, PHONE_TEST_CA_CERT, and PHONE_TEST_TLS_PASSWORD.");
}

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json"
};

function proxyToBackend(request, response) {
  const upstream = http.request({
    hostname: "127.0.0.1",
    port: 8080,
    method: request.method,
    path: request.url,
    headers: { ...request.headers, host: "127.0.0.1:8080" }
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
    upstreamResponse.pipe(response);
  });
  upstream.on("error", (error) => {
    console.error("Backend request failed:", error.message);
    if (!response.headersSent) response.writeHead(502);
    response.end("The local backend is unavailable.");
  });
  request.pipe(upstream);
}

function serveStatic(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "https://localhost").pathname);
  } catch (error) {
    response.writeHead(400).end("Bad request");
    return;
  }

  const file = path.resolve(root, `.${pathname}`);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  const relativePath = path.relative(root, file);
  const pathParts = relativePath.split(path.sep);
  if (pathParts.some((part) =>
    part.startsWith(".") ||
    ["backend", "data", "scripts", "node_modules"].includes(part.toLowerCase())
  ) || /\.(?:db|sqlite|mv\.db|trace\.db|p12|pfx|key|pem|log)$/i.test(file)) {
    response.writeHead(404).end("Not found");
    return;
  }

  fs.stat(file, (statError, stat) => {
    const target = !statError && stat.isDirectory() ? path.join(file, "index.html") : file;
    if (path.basename(target).toLowerCase().startsWith(".")) {
      response.writeHead(404).end("Not found");
      return;
    }
    fs.readFile(target, (readError, body) => {
      if (readError) {
        response.writeHead(404).end("Not found");
        return;
      }

      const extension = path.extname(target).toLowerCase();
      response.setHeader("Content-Type", contentTypes[extension] || "application/octet-stream");
      if (extension === ".html") {
        const html = body.toString("utf8").replace(
          /<\/head>/i,
          '<script>window.EMERGENCY_API_BASE_URL=window.location.origin;</script></head>'
        );
        response.end(html);
        return;
      }
      response.end(body);
    });
  });
}

const server = https.createServer({
  pfx: fs.readFileSync(pfxPath),
  passphrase
}, (request, response) => {
  if (request.url === "/phone-test-ca.cer") {
    response.writeHead(200, {
      "Content-Type": "application/pkix-cert",
      "Content-Disposition": 'attachment; filename="emergency-responder-phone-test-ca.cer"',
      "Cache-Control": "no-store"
    });
    fs.createReadStream(caPath).pipe(response);
    return;
  }

  if (request.url === "/api" || request.url.startsWith("/api/")) {
    proxyToBackend(request, response);
    return;
  }
  serveStatic(request, response);
});

server.on("upgrade", (request, clientSocket, clientHead) => {
  if (!request.url.startsWith("/ws/")) {
    clientSocket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    return;
  }

  const upstream = http.request({
    hostname: "127.0.0.1",
    port: 8080,
    method: "GET",
    path: request.url,
    headers: { ...request.headers, host: "127.0.0.1:8080" }
  });

  upstream.on("upgrade", (response, upstreamSocket, upstreamHead) => {
    clientSocket.write(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\n`);
    for (let index = 0; index < response.rawHeaders.length; index += 2) {
      clientSocket.write(`${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}\r\n`);
    }
    clientSocket.write("\r\n");
    if (upstreamHead.length) clientSocket.write(upstreamHead);
    if (clientHead.length) upstreamSocket.write(clientHead);
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
    clientSocket.on("close", () => upstreamSocket.destroy());
    upstreamSocket.on("close", () => clientSocket.destroy());
  });

  upstream.on("response", (response) => {
    clientSocket.end(
      `HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\nConnection: close\r\n\r\n`
    );
  });
  upstream.on("error", (error) => {
    console.error("Backend WebSocket connection failed:", error.message);
    clientSocket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
  });
  upstream.end();
});

const certificateServer = http.createServer((request, response) => {
  if (request.url !== "/phone-test-ca.cer") {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, {
    "Content-Type": "application/pkix-cert",
    "Content-Disposition": 'attachment; filename="emergency-responder-phone-test-ca.cer"',
    "Cache-Control": "no-store"
  });
  fs.createReadStream(caPath).pipe(response);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Phone test server listening on https://0.0.0.0:${port}`);
  console.log(`Download the phone trust certificate over local HTTP on port ${certificatePort}.`);
});
certificateServer.listen(certificatePort, "0.0.0.0", () => {
  console.log(`Phone trust certificate available at http://0.0.0.0:${certificatePort}/phone-test-ca.cer`);
});
