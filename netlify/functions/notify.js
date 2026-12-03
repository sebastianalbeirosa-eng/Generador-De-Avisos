/**
 * Netlify Function · /.netlify/functions/notify (mapeada desde /api/notify via netlify.toml)
 * Reutiliza la lógica central de api/notify.js para enviar correos con Resend y sincronizar Google Sheets.
 */
const { processNotify } = require("../../api/notify");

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

  const code = String(body.code || "").trim().toUpperCase();
  const action = body.action === "updated" ? "updated" : "created";

  const result = await processNotify({ code, action, originHeader });
  return {
    statusCode: result.status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(result.payload)
  };
};
