import type { Route } from "./+types/media.$key";

export async function loader({ params, context }: Route.LoaderArgs) {
  const key = params.key;
  if (!key) {
    return new Response("Not Found", { status: 404 });
  }

  const bucket = context.cloudflare.env.MEDIA_BUCKET;
  if (!bucket) {
    return new Response("Media storage (R2) is not configured.", { status: 503 });
  }

  const object = await bucket.get(key);
  if (!object) {
    return new Response("Not Found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/octet-stream");
  }
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  if (object.httpEtag) {
    headers.set("ETag", object.httpEtag);
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
}
