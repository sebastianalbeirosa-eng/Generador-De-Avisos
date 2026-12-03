/**
 * Limpieza anual de avisos (> 365 días) · /api/purge
 * - Borra únicamente avisos CERRADOS o RESUELTOS con más de 365 días y sus fotos en Storage.
 * - NUNCA borra avisos ABIERTOS o EN PROCESO con más de 365 días; en modo cron envía un correo
 *   de alerta para que se les dé cierre antes de poder eliminarlos.
 *
 * Modos de ejecución:
 *  1) Manual (desde panel Admin): POST { token, days: 365 }
 *  2) Automático mensual (GitHub Actions): POST con header `x-cron-secret: <CLEANUP_CRON_SECRET>`
 */

const DEFAULT_SUPABASE_URL = "https://duqdlzvyaioypximdgmu.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_w-rX1DNw-OyA10Mco7A0rA_-XSX9Pl2";
const BUCKET = "avisos-fotos";

function escHtml(val) {
  return String(val == null ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function deleteStorageObjects(supabaseUrl, serviceKey, paths) {
  if (!serviceKey || !Array.isArray(paths) || !paths.length) {
    return { deletedFiles: 0, skipped: !serviceKey };
  }
  let deletedFiles = 0;
  // Borrar en lotes de hasta 100 archivos vía Supabase Storage API
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const r = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prefixes: chunk })
    });
    if (r.ok) deletedFiles += chunk.length;
    else console.warn("[Purge Storage] HTTP", r.status, await r.text().catch(() => ""));
  }
  return { deletedFiles, skipped: false };
}

async function sendPendingAlertEmail(openReports, baseUrl, supabaseUrl, supabaseKey) {
  if (!Array.isArray(openReports) || !openReports.length) return { sent: false, count: 0 };

  // Obtener correos de supervisores registrados
  const supRes = await fetch(`${supabaseUrl}/rest/v1/supervisors?select=email`, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: "application/json" }
  });
  const sups = supRes.ok ? await supRes.json() : [];
  const emails = Array.from(new Set(
    (Array.isArray(sups) ? sups : [])
      .map(s => String((s && s.email) || "").trim().toLowerCase())
      .filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
  ));
  if (!emails.length) return { sent: false, count: 0, reason: "Sin destinatarios con correo." };

  const cleanBase = (baseUrl || "").replace(/\/$/, "");
  const rowsHtml = openReports.map(r => {
    const link = cleanBase ? `${cleanBase}/#/gestion/${encodeURIComponent(r.code)}` : `#/gestion/${encodeURIComponent(r.code)}`;
    return `<tr>
      <td style="padding:8px;border-bottom:1px solid #e4e0d8;font-weight:700;"><a href="${escHtml(link)}" style="color:#0d2137;">${escHtml(r.code)}</a></td>
      <td style="padding:8px;border-bottom:1px solid #e4e0d8;">${escHtml(r.equipment)}</td>
      <td style="padding:8px;border-bottom:1px solid #e4e0d8;">${escHtml(r.status)}</td>
      <td style="padding:8px;border-bottom:1px solid #e4e0d8;">${escHtml(String(r.created_at || "").slice(0, 10))}</td>
    </tr>`;
  }).join("");

  const subject = `[AVISO EN LÍNEA] ${openReports.length} aviso(s) con más de 1 año pendientes de cierre`;
  const html = `
    <div style="font-family:Segoe UI,Roboto,Arial,sans-serif;background:#f7f6f3;padding:24px;color:#0d2137;">
      <div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e4e0d8;border-radius:14px;overflow:hidden;">
        <div style="background:#b45309;color:#fff;padding:18px 22px;">
          <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;">AVISO EN LÍNEA · CONTROL ANUAL</div>
          <h1 style="margin:6px 0 0;font-size:19px;">Avisos con más de 1 año sin cerrar</h1>
        </div>
        <div style="padding:20px 22px;font-size:13.5px;line-height:1.5;">
          <p>El mantenimiento mensual detectó <strong>${openReports.length} aviso(s)</strong> con más de 365 días que siguen <strong>abiertos o en proceso</strong>.</p>
          <p>Por seguridad, <strong>no se borraron automáticamente</strong>. Por favor revisalos y dales cierre en la plataforma:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
            <thead><tr style="background:#f1efea;text-align:left;">
              <th style="padding:8px;">Código</th><th style="padding:8px;">Sector</th><th style="padding:8px;">Estado</th><th style="padding:8px;">Fecha</th>
            </tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>`;

  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM || "AVISO EN LINEA <onboarding@resend.dev>";
  const sheetsUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const preferGmail = String(process.env.EMAIL_VIA_GMAIL || "").toLowerCase() === "true";

  if (sheetsUrl && (preferGmail || !resendKey)) {
    const r = await fetch(sheetsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.GOOGLE_SHEETS_SECRET || "",
        action: "reminder",
        email: { to: emails, subject, html }
      })
    });
    return { sent: r.ok, count: emails.length, provider: "gmail" };
  }

  if (resendKey) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: resendFrom, to: emails, subject, html })
    });
    return { sent: r.ok, count: emails.length, provider: "resend" };
  }

  return { sent: false, count: 0, reason: "Sin proveedor de correo configurado." };
}

async function processPurge({ action, code, token, days, cronSecret, originHeader }) {
  const supabaseUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const safeDays = Math.max(365, Number(days) || 365);

  // Modo 0: Eliminación TOTAL de un único aviso por el Administrador (DB + fotos en Storage)
  if (action === "delete-single") {
    if (!token || !code) {
      return { status: 400, payload: { ok: false, error: "Token y código de aviso requeridos." } };
    }
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/rpc_delete_report`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ p_token: String(token), p_code: String(code) })
    });
    const rpcData = await rpcRes.json().catch(() => null);
    if (!rpcRes.ok || !rpcData || !rpcData.ok) {
      return { status: 403, payload: { ok: false, error: (rpcData && rpcData.error) || "No autorizado para eliminar." } };
    }
    const storagePaths = Array.isArray(rpcData.storage_paths) ? rpcData.storage_paths : [];
    const storageResult = await deleteStorageObjects(supabaseUrl, serviceKey, storagePaths);
    return {
      status: 200,
      payload: {
        ok: true,
        mode: "delete-single",
        deletedPhotos: storageResult.deletedFiles,
        storageSkipped: storageResult.skipped
      }
    };
  }

  // Modo 1: Cron mensual autorizado con CLEANUP_CRON_SECRET
  const expectedCron = process.env.CLEANUP_CRON_SECRET || "";
  if (cronSecret && expectedCron && cronSecret === expectedCron) {
    if (!serviceKey) {
      return { status: 500, payload: { ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY en Netlify para limpieza automática." } };
    }
    const cutoffIso = new Date(Date.now() - safeDays * 86400 * 1000).toISOString();
    const hdrs = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Accept: "application/json" };

    // 1) Buscar avisos cerrados/resueltos > 365 días
    const closedRes = await fetch(
      `${supabaseUrl}/rest/v1/reports?status=in.(cerrado,resuelto)&created_at=lt.${encodeURIComponent(cutoffIso)}&select=id,code`,
      { headers: hdrs }
    );
    const closedRows = closedRes.ok ? await closedRes.json() : [];
    const closedIds = (Array.isArray(closedRows) ? closedRows : []).map(r => r.id);

    let storagePaths = [];
    let deletedReports = 0;
    if (closedIds.length) {
      const idFilter = closedIds.join(",");
      const phRes = await fetch(
        `${supabaseUrl}/rest/v1/report_photos?report_id=in.(${idFilter})&select=storage_path`,
        { headers: hdrs }
      );
      const phRows = phRes.ok ? await phRes.json() : [];
      storagePaths = (Array.isArray(phRows) ? phRows : []).map(p => p.storage_path).filter(Boolean);

      const delRes = await fetch(
        `${supabaseUrl}/rest/v1/reports?id=in.(${idFilter})`,
        { method: "DELETE", headers: hdrs }
      );
      if (delRes.ok) deletedReports = closedIds.length;
    }

    const storageResult = await deleteStorageObjects(supabaseUrl, serviceKey, storagePaths);

    // 2) Detectar avisos ABIERTOS / EN PROCESO > 365 días (NO se borran; se avisa por email)
    const openRes = await fetch(
      `${supabaseUrl}/rest/v1/reports?status=in.(abierto,en_proceso)&created_at=lt.${encodeURIComponent(cutoffIso)}&select=code,equipment,status,created_at&order=created_at.asc&limit=50`,
      { headers: hdrs }
    );
    const openRows = openRes.ok ? await openRes.json() : [];
    const baseUrl = process.env.PUBLIC_APP_URL || originHeader || "";
    const alertResult = await sendPendingAlertEmail(openRows, baseUrl, supabaseUrl, serviceKey);

    return {
      status: 200,
      payload: {
        ok: true,
        mode: "cron",
        days: safeDays,
        deletedReports,
        deletedPhotos: storageResult.deletedFiles,
        openPendingCount: Array.isArray(openRows) ? openRows.length : 0,
        alertSent: !!alertResult.sent
      }
    };
  }

  // Modo 2: Manual desde el panel del Administrador (validado por RPC en Supabase)
  if (!token) {
    return { status: 401, payload: { ok: false, error: "No autorizado." } };
  }

  const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/rpc_admin_purge_old_reports`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ p_token: String(token), p_days: safeDays })
  });

  const rpcData = await rpcRes.json().catch(() => null);
  if (!rpcRes.ok || !rpcData || !rpcData.ok) {
    return { status: 403, payload: { ok: false, error: (rpcData && rpcData.error) || "No autorizado para ejecutar la limpieza." } };
  }

  const storagePaths = Array.isArray(rpcData.storage_paths) ? rpcData.storage_paths : [];
  const storageResult = await deleteStorageObjects(supabaseUrl, serviceKey, storagePaths);

  return {
    status: 200,
    payload: {
      ok: true,
      mode: "admin",
      days: safeDays,
      deletedReports: rpcData.deleted_reports || 0,
      deletedPhotos: storageResult.deletedFiles,
      storageSkipped: storageResult.skipped,
      openPendingCount: rpcData.open_pending_count || 0
    }
  };
}

async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};
  const originHeader = req.headers.origin || (req.headers.host ? `https://${req.headers.host}` : "");
  const result = await processPurge({
    action: body.action || "",
    code: body.code || "",
    token: body.token || "",
    days: body.days || 365,
    cronSecret: req.headers["x-cron-secret"] || "",
    originHeader
  });
  res.status(result.status).json(result.payload);
}

module.exports = handler;
module.exports.processPurge = processPurge;
