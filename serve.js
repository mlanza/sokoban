const MIME = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".sok", "text/plain; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
]);

function contentType(path) {
  const dot = path.lastIndexOf(".");
  return dot >= 0 ? MIME.get(path.slice(dot)) || "application/octet-stream" : "application/octet-stream";
}

Deno.serve({ port: 8080 }, async req => {
  const pathname = decodeURIComponent(new URL(req.url).pathname);
  const rel = pathname === "/" ? "/index.html" : pathname;

  if (rel.includes("..")) {
    return new Response("Not found", { status: 404 });
  }

  const filePath = `.${rel}`;

  try {
    const file = await Deno.readFile(filePath);
    return new Response(file, {
      headers: {
        "content-type": contentType(filePath),
        "cache-control": "no-cache",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
});

console.log("Serving http://localhost:8080/");
