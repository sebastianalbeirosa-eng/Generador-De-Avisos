/**
 * Netlify Function · /.netlify/functions/purge (mapeada desde /api/purge via netlify.toml)
 */
const { processPurge } = require("../../api/purge");

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ok: false, error: "Method not allowed" })
    };
  }

  let body = {};
  if (event.body) {
    try {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body;
      body = JSON.parse(raw);
    } catch (e) {
      body = {};
    }
  }

  const headers = event.headers || {};
  const host = headers["x-forwarded-host"] || headers.host || "";
  const originHeader = headers.origin || (host ? `https://${host}` : "");
  const cronSecret = headers["x-cron-secret"] || headers["X-Cron-Secret"] || "";

  const result = await processPurge({
    action: body.action || "",
    code: body.code || "",
    token: body.token || "",
    days: body.days || 365,
    cronSecret,
    originHeader
  });

  return {
    statusCode: result.status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(result.payload)
  };
};
