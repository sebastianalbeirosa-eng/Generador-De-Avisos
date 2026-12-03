/**
 * Vercel Serverless Function · /api/notify
 * Envía alertas por Email (Resend) y sincroniza la fila en Google Sheets (Apps Script)
 * desde el servidor, sin exponer API Keys ni Webhooks en el navegador.
 *
 * Variables de entorno recomendadas en Vercel:
 *  - RESEND_API_KEY
 *  - RESEND_FROM              (ej: "AVISO EN LINEA <avisos@tudominio.com>")
 *  - GOOGLE_SHEETS_WEBHOOK_URL
 *  - GOOGLE_SHEETS_SECRET     (opcional, debe coincidir con google-apps-script.gs)
 *  - SUPABASE_URL             (opcional; usa la del proyecto por defecto)
 *  - SUPABASE_ANON_KEY        (opcional; usa la publishable key por defecto)
 *  - PUBLIC_APP_URL           (ej: "https://tu-app.vercel.app")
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

function formatDateAR(isoStr) {
  if (!isoStr) return "";
  try {
    return new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/San_Juan",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(isoStr));
  } catch (e) {
    return String(isoStr);
  }
}

async function sbSelect(supabaseUrl, supabaseKey, path) {
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      Accept: "application/json"
    }
  });
  if (!res.ok) return null;
  return res.json();
}

function buildEmailHtml(report, trackingUrl, photoUrls, action) {
  const typeLabels = { mantenimiento: "Mantenimiento", "5s": "5S / Orden", seguridad: "Seguridad" };
  const sevLabels = { baja: "Baja", media: "Media", alta: "Alta", critica: "Crítica" };
  const sevColors = { baja: "#64748b", media: "#0284c7", alta: "#d97706", critica: "#dc2626" };
  const statusLabels = { abierto: "Abierto", en_proceso: "En proceso", resuelto: "Resuelto", cerrado: "Cerrado" };

  const typeText = typeLabels[report.type] || report.type;
  const sevText = sevLabels[report.severity] || report.severity;
  const sevColor = sevColors[report.severity] || "#14304e";
  const isClosed = action === "updated" && (report.status === "cerrado" || report.status === "resuelto");
  const headerTitle = isClosed
    ? `Aviso ${statusLabels[report.status] || report.status} · ${report.code}`
    : `Nuevo aviso de ${typeText} · ${report.code}`;
  const headerBg = isClosed ? "#065f46" : "#0d2137";

  const resolutionBlock = isClosed
    ? `<div style="margin-top:16px;padding:12px 14px;background:#ecfdf5;border-radius:10px;border:1px solid #a7f3d0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#047857;margin-bottom:4px;">Resolución / Cierre${report.assigned_to ? " · " + escHtml(report.assigned_to) : ""}</div>
        <div style="font-size:14px;line-height:1.5;color:#064e3b;white-space:pre-line;">${escHtml(report.resolution || "Sin observaciones adicionales.")}</div>
      </div>`
    : "";

  const photosBlock = photoUrls.length
    ? `<div style="margin-top:16px;">
        <p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#4b5563;text-transform:uppercase;">Evidencia fotográfica</p>
        ${photoUrls.map((u, i) => `<a href="${escHtml(u)}" target="_blank" rel="noopener" style="display:inline-block;margin:0 8px 8px 0;"><img src="${escHtml(u)}" alt="Foto ${i + 1}" style="width:180px;height:130px;object-fit:cover;border-radius:8px;border:1px solid #d2ccc0;" /></a>`).join("")}
      </div>`
    : "";

  return `
  <div style="font-family:Segoe UI,Roboto,Arial,sans-serif;background:#f7f6f3;padding:24px;color:#0d2137;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e0d8;border-radius:14px;overflow:hidden;">
      <div style="background:${headerBg};color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#ffbe45;font-weight:800;">AVISO EN LÍNEA · CERÁMICA SAN LORENZO</div>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.2;">${escHtml(headerTitle)}</h1>
      </div>
      <div style="padding:20px 22px;">
        <div style="margin-bottom:14px;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:${sevColor};color:#ffffff;">Prioridad: ${escHtml(sevText)}</span>
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#f1efea;color:#0d2137;margin-left:6px;">${escHtml(report.equipment)}</span>
          ${isClosed ? `<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#ecfdf5;color:#047857;margin-left:6px;">${escHtml(statusLabels[report.status] || report.status)}</span>` : ""}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:7px 0;color:#64748b;width:150px;border-bottom:1px solid #f1efea;">Sector del evento</td><td style="padding:7px 0;font-weight:700;border-bottom:1px solid #f1efea;">${escHtml(report.equipment)}${report.location ? " · " + escHtml(report.location) : ""}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;border-bottom:1px solid #f1efea;">Reportado por</td><td style="padding:7px 0;font-weight:600;border-bottom:1px solid #f1efea;">${escHtml(report.employee_name)} (Legajo ${escHtml(report.employee_id)})</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;border-bottom:1px solid #f1efea;">Sector / Turno</td><td style="padding:7px 0;font-weight:600;border-bottom:1px solid #f1efea;">${escHtml(report.operator_sector)} · ${escHtml(report.shift)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;border-bottom:1px solid #f1efea;">Fecha de carga</td><td style="padding:7px 0;font-weight:600;border-bottom:1px solid #f1efea;">${escHtml(formatDateAR(report.created_at))}</td></tr>
          ${isClosed && report.resolved_at ? `<tr><td style="padding:7px 0;color:#64748b;border-bottom:1px solid #f1efea;">Fecha de cierre</td><td style="padding:7px 0;font-weight:600;border-bottom:1px solid #f1efea;">${escHtml(formatDateAR(report.resolved_at))}</td></tr>` : ""}
        </table>
        <div style="margin-top:16px;padding:12px 14px;background:#f7f6f3;border-radius:10px;border:1px solid #e4e0d8;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;margin-bottom:4px;">Detalle del hallazgo</div>
          <div style="font-size:14px;line-height:1.5;white-space:pre-line;">${escHtml(report.description)}</div>
        </div>
        ${resolutionBlock}
        ${photosBlock}
        <div style="margin-top:20px;">
          <a href="${escHtml(trackingUrl)}" style="display:inline-block;background:#ffbe45;color:#0d2137;font-weight:800;text-decoration:none;padding:11px 18px;border-radius:10px;font-size:13px;">${isClosed ? "Ver cierre en AVISO EN LÍNEA" : "Ver y gestionar aviso en AVISO EN LÍNEA"}</a>
        </div>
      </div>
      <div style="background:#f1efea;padding:12px 22px;font-size:11px;color:#64748b;">
        Planta San Juan · Notificación automática del sistema AVISO EN LÍNEA.
      </div>
    </div>
  </div>`;
}

async function processNotify({ code, action, originHeader }) {
  if (!/^PR-\d{4}-\d{4,8}$/.test(code)) {
    return { status: 400, payload: { ok: false, error: "Código de aviso inválido." } };
  }

  const supabaseUrl = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY;

  try {
    // 1. Verificar existencia real del aviso en Supabase (anti-spam / anti-open-relay)
    const rows = await sbSelect(supabaseUrl, supabaseKey, `reports?code=eq.${encodeURIComponent(code)}&select=*&limit=1`);
    if (!Array.isArray(rows) || !rows.length) {
      return { status: 404, payload: { ok: false, error: "Aviso no encontrado en Supabase." } };
    }
    const report = rows[0];

    // Permitir email al crear (<30 min) o al cerrar/resolver (<10 min desde actualización)
    const createdAgeMs = Date.now() - new Date(report.created_at).getTime();
    const updatedAgeMs = Date.now() - new Date(report.updated_at || report.created_at).getTime();
    const isClosedUpdate = action === "updated" && (report.status === "cerrado" || report.status === "resuelto");
    const allowEmail =
      (action === "created" && createdAgeMs >= -60000 && createdAgeMs <= 30 * 60 * 1000) ||
      (isClosedUpdate && updatedAgeMs >= -60000 && updatedAgeMs <= 10 * 60 * 1000);

    // 2. Obtener fotos y supervisores registrados en DB
    const [photos, supervisors] = await Promise.all([
      sbSelect(supabaseUrl, supabaseKey, `report_photos?report_id=eq.${encodeURIComponent(report.id)}&select=storage_path,kind`),
      sbSelect(supabaseUrl, supabaseKey, `supervisors?select=id,name,email,area`)
    ]);

    const photoUrls = Array.isArray(photos)
      ? photos.map(p => `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${p.storage_path}`)
      : [];

    const baseUrl = (process.env.PUBLIC_APP_URL || originHeader || "").replace(/\/$/, "");
    const trackingUrl = baseUrl ? `${baseUrl}/#/aviso/${encodeURIComponent(report.code)}` : `#/aviso/${encodeURIComponent(report.code)}`;

    // Resolver emails ÚNICAMENTE desde los supervisores registrados en Supabase que coincidan con report.recipients
    const supEmailMap = new Map();
    if (Array.isArray(supervisors)) {
      supervisors.forEach(s => {
        if (s && s.id && s.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email)) {
          supEmailMap.set(String(s.id), String(s.email).trim().toLowerCase());
        }
      });
    }

    const recipientsArr = Array.isArray(report.recipients) ? report.recipients : [];
    const targetEmails = Array.from(new Set(
      recipientsArr
        .map(r => supEmailMap.get(String(r && r.id ? r.id : "")))
        .filter(Boolean)
    ));

    const results = {
      emailSent: false,
      emailCount: 0,
      emailProvider: "",
      targetEmailsCount: targetEmails.length,
      emailError: "",
      sheetsSynced: false
    };
    const jobs = [];

    const typeNames = { mantenimiento: "Mantenimiento", "5s": "5S / Orden", seguridad: "Seguridad" };
    const emailSubject = isClosedUpdate
      ? `[${report.code}] Aviso ${report.status === "cerrado" ? "CERRADO" : "RESUELTO"} · ${report.equipment}`
      : `[${report.code}] Aviso de ${typeNames[report.type] || report.type} · ${report.equipment} (${String(report.severity).toUpperCase()})`;
    const emailHtml = (allowEmail && targetEmails.length)
      ? buildEmailHtml(report, trackingUrl, photoUrls, action)
      : "";

    // 3. Envío de correo: Resend (si RESEND_API_KEY está configurado y no se fuerza Gmail) o Gmail vía Apps Script
    const resendKey = process.env.RESEND_API_KEY;
    const resendFrom = process.env.RESEND_FROM || "AVISO EN LINEA <onboarding@resend.dev>";
    const sheetsUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
    const preferGmail = String(process.env.EMAIL_VIA_GMAIL || "").toLowerCase() === "true";
    const useGmailViaAppsScript = !!sheetsUrl && (preferGmail || !resendKey);

    if (action === "created" || isClosedUpdate) {
      if (!allowEmail) {
        results.emailError = "Aviso fuera de ventana de envío.";
      } else if (!targetEmails.length) {
        results.emailError = "Ningún destinatario seleccionado tiene correo válido en Supabase.";
      } else if (!resendKey && !sheetsUrl) {
        results.emailError = "Falta configurar RESEND_API_KEY o GOOGLE_SHEETS_WEBHOOK_URL en Netlify.";
      }
    }

    if (allowEmail && targetEmails.length && resendKey && !useGmailViaAppsScript) {
      jobs.push(
        fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: resendFrom,
            to: targetEmails,
            subject: emailSubject,
            html: emailHtml
          })
        }).then(async r => {
          if (r.ok) {
            results.emailSent = true;
            results.emailCount = targetEmails.length;
            results.emailProvider = "resend";
          } else {
            const errTxt = await r.text().catch(() => "");
            console.warn("[Resend] error:", r.status, errTxt);
            try {
              const errJson = JSON.parse(errTxt);
              results.emailError = errJson.message || errJson.name || ("Resend HTTP " + r.status);
            } catch (e) {
              results.emailError = errTxt || ("Resend HTTP " + r.status);
            }
          }
        }).catch(err => {
          console.warn("[Resend] exception:", err);
          results.emailError = err && err.message ? err.message : "Error de red con Resend.";
        })
      );
    }

    // 4. Sincronización automática con Google Sheets (y envío de email por Gmail si corresponde)
    if (sheetsUrl) {
      const sheetPayload = {
        secret: process.env.GOOGLE_SHEETS_SECRET || "",
        action,
        report: {
          code: report.code,
          createdAt: formatDateAR(report.created_at),
          updatedAt: formatDateAR(report.updated_at),
          status: report.status,
          severity: report.severity,
          type: report.type,
          equipment: report.equipment,
          location: report.location || "",
          description: report.description,
          employeeName: report.employee_name,
          employeeId: report.employee_id,
          operatorSector: report.operator_sector,
          shift: report.shift,
          assignedTo: report.assigned_to || "",
          resolution: report.resolution || "",
          resolvedAt: formatDateAR(report.resolved_at),
          trackingUrl,
          photos: photoUrls.join(" | ")
        },
        email: (useGmailViaAppsScript && allowEmail && targetEmails.length)
          ? { to: targetEmails, subject: emailSubject, html: emailHtml }
          : null
      };

      jobs.push(
        fetch(sheetsUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sheetPayload)
        }).then(async r => {
          results.sheetsSynced = r.ok;
          if (!r.ok) {
            console.warn("[Sheets] webhook status:", r.status);
            if (useGmailViaAppsScript && allowEmail && targetEmails.length) {
              results.emailError = "Error HTTP " + r.status + " al conectar con Google Apps Script.";
            }
            return;
          }
          const gsData = await r.json().catch(() => null);
          if (useGmailViaAppsScript && allowEmail && targetEmails.length) {
            if (gsData && gsData.emailSent) {
              results.emailSent = true;
              results.emailCount = gsData.emailCount || targetEmails.length;
              results.emailProvider = "gmail";
            } else if (gsData && gsData.emailError) {
              results.emailError = gsData.emailError;
            }
          }
        }).catch(err => {
          console.warn("[Sheets] exception:", err);
          if (useGmailViaAppsScript && allowEmail && targetEmails.length) {
            results.emailError = err && err.message ? err.message : "Error de red con Google Apps Script.";
          }
        })
      );
    }

    await Promise.all(jobs);
    return { status: 200, payload: Object.assign({ ok: true }, results) };
  } catch (err) {
    console.error("[notify] error:", err);
    return { status: 500, payload: { ok: false, error: "Error interno de notificación." } };
  }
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

  const code = String(body.code || "").trim().toUpperCase();
  const action = body.action === "updated" ? "updated" : "created";
  const originHeader = req.headers.origin || (req.headers.host ? `https://${req.headers.host}` : "");

  const result = await processNotify({ code, action, originHeader });
  res.status(result.status).json(result.payload);
}

module.exports = handler;
module.exports.processNotify = processNotify;
