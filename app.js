/* ==========================================================================
   AVISO EN LÍNEA · app.js
   App estática (HTML + CSS + JS).
   Sin servidor ni base de datos: los avisos se guardan en el dispositivo
   (localStorage para datos + IndexedDB para fotos) y se comparten por
   WhatsApp o con un link de importación.
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* 1. CONSTANTES                                                       */
  /* ------------------------------------------------------------------ */

  var LS_KEY = "prensaalerta.v1";
  var LS_OPERATOR = "prensaalerta.operario";
  var SS_SESSION = "prensaalerta.session";
  var DB_NAME = "prensaalerta";
  var DB_STORE = "fotos";
  var VERSION = 1;
  var SESSION_HOURS = 8;
  var MAX_PHOTOS = 2;

  var TYPES = {
    mantenimiento: {
      label: "Mantenimiento", short: "Mantenimiento", icon: "mant",
      desc: "Pérdidas de aceite, fugas, ruidos, fallas de equipos o frenos.",
      wa: "mantenimiento"
    },
    "5s": {
      label: "5S / Orden", short: "5S", icon: "5s",
      desc: "Polvo, desorden, pérdidas de material, limpieza y estándares.",
      wa: "5s"
    },
    seguridad: {
      label: "Seguridad", short: "Seguridad", icon: "seg",
      desc: "Riesgos de accidente, peldaños dañados, resguardos, señalización.",
      wa: "seguridad"
    }
  };

  var SEVERITIES = {
    baja: { label: "Baja", sla: 72, color: "#94a3b8", desc: "Se puede planificar" },
    media: { label: "Media", sla: 48, color: "#0ea5e9", desc: "Afecta el orden" },
    alta: { label: "Alta", sla: 24, color: "#f59e0b", desc: "Puede frenar la línea" },
    critica: { label: "Crítica", sla: 8, color: "#dc2626", desc: "Riesgo de parada / atender urgente" }
  };

  var STATUSES = {
    abierto: { label: "Abierto", cls: "b-abierto" },
    en_proceso: { label: "En proceso", cls: "b-proceso" },
    resuelto: { label: "Resuelto", cls: "b-resuelto" },
    cerrado: { label: "Cerrado", cls: "b-cerrado" }
  };
  var STATUS_ORDER = ["abierto", "en_proceso", "resuelto", "cerrado"];

  var ROLES = {
    admin: { label: "Administrador", desc: "Todo + configuración", types: "all" },
    mantenimiento: { label: "Mantenimiento", desc: "Cierra avisos de mantenimiento", types: ["mantenimiento"] },
    produccion: { label: "Producción", desc: "Cierra avisos de 5S / orden", types: ["5s"] },
    seguridad: { label: "Seguridad", desc: "Cierra avisos de seguridad", types: ["seguridad"] }
  };
  var ROLE_ORDER = ["admin", "mantenimiento", "produccion", "seguridad"];

  var SECTORS = [
    "Prensas y Secaderos", "Preparación de Esmaltes / Moliendas", "Esmaltado / Decorado", "Hornos y Selección", "Mantenimiento / Matricería", "Calidad / Laboratorio",
    "Logística / Almacén", "Seguridad e higiene", "Servicios generales", "Otro"
  ];

  var SHIFTS = ["Turno Mañana", "Turno Tarde", "Turno Noche", "Turno Central"];

  var TAGS = [
    "Pérdida de aceite", "Fuga de agua", "Pérdida de polvo", "Ruido anormal", "Vibración",
    "Fuga de aire comprimido", "Peldaño / escalón dañado", "Falta de señalización",
    "Resguardo fuera de lugar", "Cable expuesto", "Derrame / mancha", "Equipo fuera de servicio"
  ];

  var EQUIPMENT_GROUPS = [
    {
      group: "Prensas y Secaderos",
      items: ["Prensa 1", "Prensa 2", "Prensa 3", "Prensa 4", "Prensa 5", "Secadero 1", "Secadero 2",
        "Puente de prensas", "Tolvas de Polvo / Prensas", "Estación de cambio de moldes"]
    },
    {
      group: "Preparación de Esmaltes / Moliendas",
      items: ["Compostage", "Molinos Esmalte", "Piletas de Esmalte", "Molienda Húmeda", "Molienda Seca", "Molinos de Polvo", "Atomizadores", "Silos de polvo atomizado", "Cintas transportadoras de Polvo"]
    },
    {
      group: "Esmaltado / Decorado",
      items: ["Línea de esmaltado 1", "Línea de esmaltado 2", "Impresoras / Decoradoras", "Maxi SIMA / SITI", "Entrada de Hornos"]
    },
    {
      group: "Hornos y Selección",
      items: ["Horno 1", "Horno 2", "QNG / Clasificadores", "Líneas de clasificación", "Apiladoras automáticas", "Encartonadoras", "Robot paletizador", "OMS / Flejadora Automática"]
    },
    {
      group: "Mantenimiento / Matricería",
      items: ["Taller mecánico", "Taller eléctrico", "Área de matricería", "Banco de prueba", "Soldadura", "Depósito de aceite hidráulico"]
    },
    {
      group: "Calidad / Laboratorio",
      items: ["Laboratorio de barbotinas", "Laboratorio de esmaltes", "Mesa de rotura y flexión", "Control dimensional / Calibres"]
    },
    {
      group: "Logística / Almacén",
      items: ["Depósito de producto terminado", "Playa de carga y despacho", "Almacén de repuestos e insumos", "Zorra / Autoelevador"]
    },
    {
      group: "Seguridad e higiene",
      items: ["Pasarelas y accesos", "Salidas de emergencia", "Puntos de hidratación", "Estaciones de lavaojos / primeros auxilios", "Señalización y matafuegos"]
    },
    {
      group: "Servicios generales",
      items: ["Sala de compresores", "Subestación eléctrica", "Tratamiento y recuperación de agua", "Pasillos y accesos", "Taller de mantenimiento", "Comedor / Vestuarios", "Otros"]
    }
  ];
  var ALL_EQUIPMENT = EQUIPMENT_GROUPS.reduce(function (acc, g) { return acc.concat(g.items); }, []);

  var QR_EQUIPMENT = SECTORS.filter(function (s) { return s !== "Otro"; });

  var ACTION_LABEL = {
    creado: "Aviso creado",
    aviso: "Aviso enviado al área",
    asignacion: "Aviso recibido por el área",
    comentario: "Seguimiento del área",
    estado: "Actualización de estado",
    rechazo: "Resolución rechazada por el operario",
    evidencia: "Evidencia adjuntada",
    importado: "Importado desde link",
    compartido: "Link para el panel copiado"
  };

  /* ------------------------------------------------------------------ */
  /* 2. UTILIDADES                                                       */
  /* ------------------------------------------------------------------ */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, function (c) { return ESC_MAP[c]; });
  }

  function safeImgSrc(url) {
    var s = String(url || "").trim();
    if (!s) return FALLBACK_PHOTO;
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (/^https:\/\/duqdlzvyaioypximdgmu\.supabase\.co\/storage\/v1\/object\/public\/avisos-fotos\/[A-Za-z0-9_./-]+$/i.test(s)) return s;
    if (/^https:\/\/api\.qrserver\.com\/v1\/create-qr-code\/\?/i.test(s)) return s;
    return FALLBACK_PHOTO;
  }

  function uid() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID().slice(0, 18);
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function iso(date) { return (date instanceof Date ? date : new Date(date)).toISOString(); }
  function hoursAgo(h) { return iso(new Date(Date.now() - h * 3600 * 1000)); }
  function addHours(date, h) { return iso(new Date(new Date(date).getTime() + h * 3600 * 1000)); }

  var DT_FMT = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  var D_FMT = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" });
  function fmtDT(v) { return v ? DT_FMT.format(new Date(v)) : "—"; }
  function fmtD(v) { return v ? D_FMT.format(new Date(v)) : "—"; }
  function rel(v) {
    if (!v) return "—";
    var diff = Date.now() - new Date(v).getTime();
    var min = Math.round(diff / 60000);
    if (min < 1) return "ahora";
    if (min < 60) return "hace " + min + " min";
    var h = Math.round(min / 60);
    if (h < 24) return "hace " + h + " h";
    var d = Math.round(h / 24);
    if (d < 30) return "hace " + d + " d";
    return fmtD(v);
  }

  var BASE_SUPERVISOR_AREAS = {
    mantenimiento: { label: "Mantenimiento", badge: "b-mant" },
    "5s": { label: "Producción (5S)", badge: "b-5s" },
    seguridad: { label: "Seguridad e Higiene", badge: "b-seg" }
  };

  function getAreaInfo(areaKey) {
    if (BASE_SUPERVISOR_AREAS[areaKey]) return BASE_SUPERVISOR_AREAS[areaKey];
    var customs = (state && state.settings && Array.isArray(state.settings.customAreas)) ? state.settings.customAreas : [];
    var found = customs.filter(function (c) { return c.id === areaKey; })[0];
    if (found) return { label: found.label, badge: "b-proceso" };
    return { label: areaKey, badge: "b-neutral" };
  }

  function getAllAreaOptions() {
    var base = [
      { id: "mantenimiento", label: "Mantenimiento (Avisos de Mantenimiento)" },
      { id: "5s", label: "Producción (Avisos de 5S)" },
      { id: "seguridad", label: "Seguridad e Higiene (Avisos de Seguridad)" }
    ];
    var customs = (state && state.settings && Array.isArray(state.settings.customAreas)) ? state.settings.customAreas : [];
    customs.forEach(function (c) {
      base.push({ id: c.id, label: c.label });
    });
    return base;
  }

  function emptyState() {
    return {
      version: VERSION,
      settings: {
        planta: "Cerámica San Lorenzo · Planta San Juan",
        supervisors: [],
        customAreas: []
      },
      reports: [],
      meta: { nextId: 1, cleanStart1: true }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 3. ALMACENAMIENTO                                                   */
  /* ------------------------------------------------------------------ */

  var pendingCleanStart = false;
  var state = loadState();

  function loadState() {
    var base = emptyState();
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return base;
      var merged = {
        version: VERSION,
        settings: Object.assign({}, base.settings, parsed.settings || {}),
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        meta: Object.assign({ nextId: 1 }, parsed.meta || {})
      };
      // Eliminar cualquier credencial o PIN heredado en almacenamiento local
      delete merged.settings.pin;
      delete merged.settings.rolePins;
      delete merged.settings.wa;
      if (!Array.isArray(merged.settings.customAreas)) merged.settings.customAreas = [];
      if (!Array.isArray(merged.settings.supervisors)) {
        merged.settings.supervisors = [];
      } else {
        merged.settings.supervisors = merged.settings.supervisors.map(function (s) {
          if (s.area === "produccion") return Object.assign({}, s, { area: "5s" });
          if (s.area === "jefatura") {
            if (!merged.settings.customAreas.some(function (c) { return c.id === "cat-jefatura"; })) {
              merged.settings.customAreas.push({ id: "cat-jefatura", label: "Jefatura / Guardia" });
            }
            return Object.assign({}, s, { area: "cat-jefatura" });
          }
          return s;
        });
      }
      merged.reports = merged.reports.map(normalizeReport);
      delete merged.meta.seeded;
      // Arranque limpio (una sola vez): borra los avisos de prueba cargados durante el desarrollo
      if (!merged.meta.cleanStart1) {
        merged.reports = [];
        merged.meta.nextId = 1;
        merged.meta.cleanStart1 = true;
        pendingCleanStart = true;
        try {
          localStorage.removeItem(LS_OPERATOR);
          localStorage.setItem(LS_KEY, JSON.stringify(merged));
        } catch (cleanErr) { /* sin persistencia */ }
      }
      var maxId = merged.reports.reduce(function (acc, r) { return Math.max(acc, Number(r.id) || 0); }, 0);
      merged.meta.nextId = Math.max(Number(merged.meta.nextId) || 1, maxId + 1);
      return merged;
    } catch (err) {
      console.warn("[AvisoEnLinea] no se pudo leer el almacenamiento", err);
      return base;
    }
  }

  function normalizeReport(r) {
    var out = Object.assign({}, r);
    out.photos = Array.isArray(r.photos) ? r.photos : [];
    out.events = Array.isArray(r.events) ? r.events : [];
    out.recipients = Array.isArray(r.recipients) ? r.recipients : [];
    out.status = STATUSES[out.status] ? out.status : "abierto";
    out.type = TYPES[out.type] ? out.type : "mantenimiento";
    out.severity = SEVERITIES[out.severity] ? out.severity : "media";
    out.createdAt = out.createdAt || iso(new Date());
    out.updatedAt = out.updatedAt || out.createdAt;
    out.dueAt = out.dueAt || addHours(out.createdAt, SEVERITIES[out.severity].sla);
    return out;
  }

  function saveState(silent) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error("[AvisoEnLinea] almacenamiento lleno", err);
      toast("No pudimos guardar: el almacenamiento del navegador está lleno. Exportá un respaldo y liberá espacio.", "error");
      return false;
    }
  }

  /* -------------------------- IndexedDB (fotos) --------------------- */

  var idbPromise = null;
  var photoCache = {};
  var FALLBACK_PHOTO = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

  function idbOpen() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error("Este navegador no soporta IndexedDB")); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("No se pudo abrir IndexedDB")); };
    });
    return idbPromise;
  }

  function idbPut(key, value) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put(value, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function (err) { console.warn("[AvisoEnLinea] foto no guardada en IndexedDB", err); return false; });
  }

  function idbGet(key) {
    if (photoCache[key]) return Promise.resolve(photoCache[key]);
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, "readonly");
        var req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = function () {
          if (req.result) {
            photoCache[key] = req.result;
            resolve(req.result);
          } else {
            resolve("");
          }
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return ""; }).then(function (localVal) {
      if (localVal) return localVal;
      return sbGetPhotoUrl(key);
    });
  }

  function idbDel(key) {
    delete photoCache[key];
    return idbOpen().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).delete(key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  function idbClear() {
    photoCache = {};
    return idbOpen().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).clear();
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  /* -------------------------- Supabase (nube) ----------------------- */

  var SUPABASE_URL = "https://duqdlzvyaioypximdgmu.supabase.co";
  var SUPABASE_KEY = "sb_publishable_w-rX1DNw-OyA10Mco7A0rA_-XSX9Pl2";
  var SUPABASE_BUCKET = "avisos-fotos";
  var sb = (window.supabase && typeof window.supabase.createClient === "function")
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl || "").split(",");
    var mimeMatch = (parts[0] || "").match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    var bstr = atob(parts[1] || "");
    var n = bstr.length;
    var u8 = new Uint8Array(n);
    while (n--) u8[n] = bstr.charCodeAt(n);
    return new Blob([u8], { type: mime });
  }

  function sbPublicUrl(storagePath) {
    if (!sb || !storagePath) return "";
    var res = sb.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath);
    return (res && res.data && res.data.publicUrl) ? res.data.publicUrl : "";
  }

  function sbGetPhotoUrl(photoId) {
    if (!sb || !photoId) return Promise.resolve("");
    if (photoCache[photoId]) return Promise.resolve(photoCache[photoId]);
    return sb.from("report_photos").select("storage_path").eq("id", photoId).maybeSingle()
      .then(function (res) {
        if (res.error || !res.data || !res.data.storage_path) return "";
        var url = sbPublicUrl(res.data.storage_path);
        if (url) photoCache[photoId] = url;
        return url;
      }).catch(function () { return ""; });
  }

  function sbUploadPhoto(reportId, reportCode, photoId, kind, dataUrl) {
    if (!sb || !reportId || !dataUrl) return Promise.resolve(false);
    var path = String(reportCode || reportId) + "/" + photoId + ".jpg";
    var blob = dataUrlToBlob(dataUrl);
    var s = session();
    return sb.storage.from(SUPABASE_BUCKET).upload(path, blob, {
      contentType: blob.type || "image/jpeg",
      upsert: false
    }).then(function (upRes) {
      if (upRes.error) {
        console.error("[Supabase] upload error", upRes.error);
        toast("Error al subir foto a Storage: " + (upRes.error.message || "revisar políticas"), "error");
        return false;
      }
      return sb.rpc("rpc_attach_report_photo", {
        p_report_id: reportId,
        p_photo_id: photoId,
        p_kind: kind || "reporte",
        p_storage_path: path,
        p_token: s ? s.token : null
      }).then(function (dbRes) {
        if (dbRes.error || !dbRes.data || !dbRes.data.ok) {
          console.error("[Supabase] rpc_attach_report_photo error", dbRes.error || dbRes.data);
          toast("No se pudo registrar la foto: " + ((dbRes.data && dbRes.data.error) || (dbRes.error && dbRes.error.message) || ""), "error");
          return false;
        }
        var url = sbPublicUrl(path);
        if (url) photoCache[photoId] = url;
        return true;
      });
    }).catch(function (err) {
      console.error("[Supabase] photo exception", err);
      return false;
    });
  }

  function sbReportRowToLocal(row, eventsByReport, photosByReport) {
    var evs = (eventsByReport[row.id] || []).map(function (ev) {
      return {
        action: ev.action,
        author: ev.author,
        note: ev.note,
        toStatus: ev.to_status || null,
        at: ev.created_at
      };
    });
    var phs = (photosByReport[row.id] || []).map(function (ph) {
      var url = sbPublicUrl(ph.storage_path);
      if (url) photoCache[ph.id] = url;
      return {
        id: ph.id,
        kind: ph.kind || "reporte",
        caption: ph.kind === "cierre" ? "Evidencia de cierre" : "",
        storagePath: ph.storage_path
      };
    });
    return normalizeReport({
      _sbId: row.id,
      id: row.id,
      code: row.code,
      employeeName: row.employee_name,
      employeeId: row.employee_id,
      operatorSector: row.operator_sector,
      shift: row.shift,
      phone: row.phone,
      type: row.type,
      severity: row.severity,
      equipment: row.equipment,
      location: row.location,
      description: row.description,
      status: row.status,
      assignedTo: row.assigned_to,
      resolution: row.resolution,
      resolvedAt: row.resolved_at,
      whatsappSentAt: row.whatsapp_sent_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      dueAt: row.due_at,
      recipients: Array.isArray(row.recipients) ? row.recipients : [],
      photos: phs,
      events: evs
    });
  }

  function sbResolveReportId(code) {
    var rep = getReport(code);
    if (rep && rep._sbId) return Promise.resolve(rep._sbId);
    if (!sb) return Promise.resolve(null);
    return sb.from("reports").select("id").eq("code", code).maybeSingle()
      .then(function (res) {
        var id = res && res.data ? res.data.id : null;
        if (rep && id) rep._sbId = id;
        return id;
      }).catch(function () { return null; });
  }

  function sbSyncNewReport(report, photoEntries, onCreated) {
    if (!sb || !report) {
      if (typeof onCreated === "function") onCreated(false);
      return Promise.resolve(false);
    }
    return sb.rpc("rpc_create_report", {
      p_employee_name: report.employeeName,
      p_employee_id: report.employeeId || "",
      p_operator_sector: report.operatorSector,
      p_shift: report.shift,
      p_phone: report.phone || "",
      p_type: report.type,
      p_severity: report.severity,
      p_equipment: report.equipment,
      p_location: report.location || "",
      p_description: report.description,
      p_recipients: report.recipients || []
    }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        console.warn("[Supabase] rpc_create_report error", res.error || res.data);
        toast((res.data && res.data.error) || "No se pudo guardar el aviso en Supabase.", "error");
        if (typeof onCreated === "function") onCreated(false);
        return false;
      }
      var oldCode = report.code;
      report._sbId = res.data.id;
      report.id = res.data.id;
      if (res.data.created_at) report.createdAt = res.data.created_at;
      if (res.data.due_at) report.dueAt = res.data.due_at;
      if (res.data.code && res.data.code !== oldCode) {
        report.code = res.data.code;
        if ($("#success-code")) $("#success-code").textContent = report.code;
        if ($("#success-tracking")) $("#success-tracking").setAttribute("href", "#/aviso/" + encodeURIComponent(report.code));
      }
      saveState(true);
      report.employeeId = "••••";
      if (typeof onCreated === "function") onCreated(true);
      var phJobs = (photoEntries || []).map(function (pe) {
        return sbUploadPhoto(report._sbId, report.code, pe.id, "reporte", pe.dataUrl);
      });
      return Promise.all(phJobs).then(function () { return true; });
    }).catch(function (err) {
      console.warn("[Supabase] sync new report exception", err);
      if (typeof onCreated === "function") onCreated(false);
      return false;
    });
  }

  function sbFetchSingleReport(code) {
    var cleanCode = String(code || "").trim().toUpperCase();
    if (!sb || !cleanCode) return Promise.resolve(null);
    return sb.from("reports").select("*").eq("code", cleanCode).limit(1).then(function (res) {
      if (res.error || !Array.isArray(res.data) || !res.data.length) return null;
      var row = res.data[0];
      return Promise.all([
        sb.from("report_events").select("*").eq("report_id", row.id).order("created_at", { ascending: true }),
        sb.from("report_photos").select("*").eq("report_id", row.id).order("created_at", { ascending: true })
      ]).then(function (sub) {
        var evMap = {};
        evMap[row.id] = (!sub[0].error && Array.isArray(sub[0].data)) ? sub[0].data : [];
        var phMap = {};
        phMap[row.id] = (!sub[1].error && Array.isArray(sub[1].data)) ? sub[1].data : [];
        var localRep = sbReportRowToLocal(row, evMap, phMap);
        var idx = state.reports.findIndex(function (r) { return String(r.code || "").toUpperCase() === cleanCode; });
        if (idx === -1) state.reports.unshift(localRep);
        else state.reports[idx] = localRep;
        saveState(true);
        return localRep;
      });
    }).catch(function () { return null; });
  }

  function sbMarkWhatsapp(code, recipientName) {
    if (!sb || !code) return Promise.resolve(false);
    return sb.rpc("rpc_mark_whatsapp_sent", {
      p_code: code,
      p_recipient_name: recipientName || ""
    }).then(function (res) {
      return !res.error && !!res.data;
    }).catch(function () { return false; });
  }

  function sbManageReport(code, status, assignedTo, note, author) {
    var s = session();
    if (!sb || !s || !s.token) return Promise.resolve({ ok: false, error: "Sesión requerida." });
    return sb.rpc("rpc_manage_report", {
      p_token: s.token,
      p_code: code,
      p_status: status,
      p_assigned_to: assignedTo || "",
      p_note: note || "",
      p_author: author || ""
    }).then(function (res) {
      if (res.error) return { ok: false, error: res.error.message || "Error de servidor." };
      return res.data || { ok: false, error: "Respuesta inválida." };
    }).catch(function () { return { ok: false, error: "Error de conexión con Supabase." }; });
  }

  var EYE_BTN_SVG = '<svg class="eye-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg><svg class="eye-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3l18 18"/><path d="M10.6 10.6a3 3 0 0 0 4.2 4.2"/><path d="M9.9 5.1A10.7 10.7 0 0 1 12 5c6.2 0 10 7 10 7a17.7 17.7 0 0 1-3.4 4.3"/><path d="M6.6 6.6A17.7 17.7 0 0 0 2 12s3.8 7 10 7a10.4 10.4 0 0 0 4.4-1"/></svg>';

  function pwdToggleBtn(inputId) {
    return '<button class="pwd-toggle" type="button" data-toggle-pwd="' + esc(inputId) + '" aria-label="Mostrar u ocultar">' + EYE_BTN_SVG + "</button>";
  }

  function sbDeleteReport(code) {
    var s = session();
    if (!sb || !s || !s.token) return Promise.resolve({ ok: false, error: "Sesión requerida." });
    return fetch("/api/purge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete-single", token: s.token, code: code })
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).catch(function () {
      return sb.rpc("rpc_delete_report", {
        p_token: s.token,
        p_code: code
      }).then(function (res) {
        if (res.error) return { ok: false, error: res.error.message || "Error de servidor." };
        return res.data || { ok: false, error: "No autorizado." };
      }, function () {
        return { ok: false, error: "Error de conexión con Supabase." };
      });
    });
  }

  var sbSyncing = false;
  var sbSyncedOnce = false;

  function syncFromSupabase() {
    if (!sb) return Promise.resolve(false);
    sbSyncing = true;
    return Promise.all([
      sb.from("reports").select("*").order("created_at", { ascending: false }),
      sb.from("report_events").select("*").order("created_at", { ascending: true }),
      sb.from("report_photos").select("*").order("created_at", { ascending: true }),
      sb.from("supervisors").select("*").order("created_at", { ascending: true }),
      sb.from("custom_areas").select("*").order("created_at", { ascending: true })
    ]).then(function (results) {
      var repRes = results[0], evRes = results[1], phRes = results[2], supRes = results[3], areaRes = results[4];
      if (repRes.error) {
        console.warn("[Supabase] sync error", repRes.error);
        return false;
      }

      var eventsByReport = {};
      if (!evRes.error && Array.isArray(evRes.data)) {
        evRes.data.forEach(function (ev) {
          if (!eventsByReport[ev.report_id]) eventsByReport[ev.report_id] = [];
          eventsByReport[ev.report_id].push(ev);
        });
      }

      var photosByReport = {};
      if (!phRes.error && Array.isArray(phRes.data)) {
        phRes.data.forEach(function (ph) {
          if (!photosByReport[ph.report_id]) photosByReport[ph.report_id] = [];
          photosByReport[ph.report_id].push(ph);
        });
      }

      state.reports = (repRes.data || []).map(function (row) {
        return sbReportRowToLocal(row, eventsByReport, photosByReport);
      });

      var maxId = state.reports.reduce(function (acc, r) { return Math.max(acc, Number(r.id) || 0); }, 0);
      state.meta.nextId = Math.max(Number(state.meta.nextId) || 1, maxId + 1);

      if (!supRes.error && Array.isArray(supRes.data)) {
        state.settings.supervisors = supRes.data.map(function (s) {
          return { id: s.id, name: s.name, area: s.area, shift: s.shift || "Todos los turnos", phone: s.phone || "", email: s.email || "" };
        });
      }
      if (!areaRes.error && Array.isArray(areaRes.data)) {
        state.settings.customAreas = areaRes.data.map(function (a) {
          return { id: a.id, label: a.label };
        });
      }

      sbSyncing = false;
      sbSyncedOnce = true;
      saveState(true);
      route();
      renderSessionBox();
      return true;
    }).catch(function (err) {
      sbSyncing = false;
      sbSyncedOnce = true;
      console.warn("[Supabase] sync exception", err);
      route();
      return false;
    });
  }

  /* ------------------------------------------------------------------ */
  /* 4. DOMINIO: AVISOS                                                  */
  /* ------------------------------------------------------------------ */

  function getReport(code) {
    var clean = String(code || "").trim().toUpperCase();
    return state.reports.filter(function (r) { return r.code === clean; })[0] || null;
  }

  function nextCode() {
    var id = state.meta.nextId++;
    return "PR-" + new Date().getFullYear() + "-" + String(id).padStart(4, "0");
  }

  function createReport(input, photos) {
    var now = new Date();
    var code = nextCode();
    while (getReport(code)) { code = nextCode(); }
    var report = normalizeReport({
      id: state.meta.nextId - 1,
      code: code,
      employeeName: input.employeeName,
      employeeId: input.employeeId,
      operatorSector: input.operatorSector,
      shift: input.shift,
      phone: input.phone || "",
      type: input.type,
      severity: input.severity,
      equipment: input.equipment,
      location: input.location || "",
      description: input.description,
      status: "abierto",
      assignedTo: "",
      resolution: "",
      resolvedAt: null,
      whatsappSentAt: null,
      createdAt: iso(now),
      updatedAt: iso(now),
      dueAt: addHours(now, SEVERITIES[input.severity].sla),
      recipients: Array.isArray(input.recipients) ? input.recipients : [],
      photos: photos || [],
      events: [{
        action: "creado",
        author: input.employeeName,
        note: "Aviso cargado desde el QR del sector · Prioridad " + SEVERITIES[input.severity].label,
        toStatus: "abierto",
        at: iso(now)
      }]
    });
    state.reports.unshift(report);
    saveState();
    return report;
  }

  function addEvent(report, action, author, note, toStatus) {
    report.events.push({ action: action, author: author || "Sistema", note: note || "", toStatus: toStatus || null, at: iso(new Date()) });
    report.updatedAt = iso(new Date());
  }

  function updateReport(code, patch, event) {
    var report = getReport(code);
    if (!report) return null;
    Object.assign(report, patch);
    report.updatedAt = iso(new Date());
    if (event) addEvent(report, event.action, event.author, event.note, event.toStatus);
    saveState();
    return report;
  }

  function dueInfo(report) {
    if (report.status === "resuelto" || report.status === "cerrado") return { text: "Gestionado", tone: "ok" };
    var diff = new Date(report.dueAt).getTime() - Date.now();
    if (diff < 0) {
      var h = Math.round(Math.abs(diff) / 3600000);
      return { text: h >= 24 ? "Vencido " + Math.round(h / 24) + " d" : "Vencido " + h + " h", tone: "late" };
    }
    var hh = Math.round(diff / 3600000);
    return { text: hh >= 24 ? "Vence en " + Math.round(hh / 24) + " d" : "Vence en " + hh + " h", tone: hh <= 8 ? "warn" : "ok" };
  }

  function stats() {
    var byStatus = { abierto: 0, en_proceso: 0, resuelto: 0, cerrado: 0 };
    var byType = { mantenimiento: 0, "5s": 0, seguridad: 0 };
    var bySeverity = { baja: 0, media: 0, alta: 0, critica: 0 };
    var overdue = 0, whatsapp = 0, resolved30 = 0, durations = [], equipmentCount = {}, recurrence = {};
    var since90 = Date.now() - 90 * 24 * 3600 * 1000;
    var since30 = Date.now() - 30 * 24 * 3600 * 1000;

    state.reports.forEach(function (r) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      bySeverity[r.severity] = (bySeverity[r.severity] || 0) + 1;
      var created = new Date(r.createdAt).getTime();
      if (created >= since90) byType[r.type] = (byType[r.type] || 0) + 1;
      if ((r.status === "abierto" || r.status === "en_proceso") && new Date(r.dueAt).getTime() < Date.now()) overdue++;
      if (r.whatsappSentAt) whatsapp++;
      if (r.resolvedAt) {
        durations.push((new Date(r.resolvedAt).getTime() - created) / 3600000);
        if (new Date(r.resolvedAt).getTime() >= since30) resolved30++;
      }
      if (created >= since90) equipmentCount[r.equipment] = (equipmentCount[r.equipment] || 0) + 1;
      if (created >= since30 && (r.status === "abierto" || r.status === "en_proceso")) {
        var key = r.equipment + "||" + r.type;
        recurrence[key] = (recurrence[key] || 0) + 1;
      }
    });

    var avg = durations.length ? Math.round((durations.reduce(function (a, b) { return a + b; }, 0) / durations.length) * 10) / 10 : null;
    var topEquipment = Object.keys(equipmentCount).map(function (k) { return { equipment: k, total: equipmentCount[k] }; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 5);
    var recurring = Object.keys(recurrence).filter(function (k) { return recurrence[k] >= 2; }).map(function (k) {
      var parts = k.split("||");
      return { equipment: parts[0], type: parts[1], total: recurrence[k] };
    }).sort(function (a, b) { return b.total - a.total; }).slice(0, 4);

    return {
      total: state.reports.length,
      byStatus: byStatus, byType: byType, bySeverity: bySeverity,
      active: byStatus.abierto + byStatus.en_proceso,
      overdue: overdue, resolved30: resolved30, avgHours: avg, whatsapp: whatsapp,
      topEquipment: topEquipment, recurring: recurring
    };
  }

  /* ------------------------------------------------------------------ */
  /* 5. SESIÓN / PERMISOS (token opaco validado en servidor)             */
  /* ------------------------------------------------------------------ */

  function session() {
    try {
      var raw = sessionStorage.getItem(SS_SESSION);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.token || !data.user || !ROLES[data.user.role]) return null;
      if (!data.exp || new Date(data.exp).getTime() < Date.now()) { sessionStorage.removeItem(SS_SESSION); return null; }
      return {
        token: data.token,
        role: data.user.role,
        username: data.user.username,
        displayName: data.user.display_name || ROLES[data.user.role].label,
        mustChangePassword: !!data.user.must_change_password,
        user: data.user,
        exp: data.exp
      };
    } catch (err) { return null; }
  }

  function login(token, user, expiresAt) {
    var data = {
      token: token,
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        must_change_password: !!user.must_change_password
      },
      exp: expiresAt || new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString()
    };
    sessionStorage.setItem(SS_SESSION, JSON.stringify(data));
    renderSessionBox();
  }

  function logout(silent) {
    var s = session();
    if (sb && s && s.token) {
      sb.rpc("rpc_logout", { p_token: s.token }).then(function () {}, function () {});
    }
    sessionStorage.removeItem(SS_SESSION);
    renderSessionBox();
    if (!silent) toast("Sesión cerrada.");
    location.hash = "#/";
  }

  function validateSessionOnServer() {
    var s = session();
    if (!s || !sb) return Promise.resolve(false);
    return sb.rpc("rpc_validate_session", { p_token: s.token }).then(function (res) {
      if (res.error || !res.data || !res.data.ok || !res.data.user) {
        sessionStorage.removeItem(SS_SESSION);
        renderSessionBox();
        var h = parseHash();
        if (h.name === "panel" || h.name === "config") {
          toast("Tu sesión expiró o fue revocada. Volvé a iniciar sesión.", "warn");
          location.hash = "#/login";
        }
        return false;
      }
      login(s.token, res.data.user, s.exp);
      return true;
    }).catch(function () { return false; });
  }

  function canManage(type) {
    var s = session();
    if (!s) return false;
    var role = ROLES[s.role];
    if (!role) return false;
    return role.types === "all" || role.types.indexOf(type) !== -1;
  }

  function isAdmin() {
    var s = session();
    return !!s && s.role === "admin";
  }

  function renderSessionBox() {
    var box = $("#session-box");
    if (!box) return;
    var s = session();
    if (!s) {
      box.innerHTML = '<a class="btn btn-ghost btn-sm" href="#/login">Ingresar</a>';
      return;
    }
    box.innerHTML =
      '<span class="session-user"><i></i>' + esc(s.displayName || ROLES[s.role].label) + "</span>" +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="logout">Salir</button>';
  }

  /* ------------------------------------------------------------------ */
  /* 6. WHATSAPP / LINKS                                                 */
  /* ------------------------------------------------------------------ */

  function appBaseUrl() {
    if (location.protocol === "http:" || location.protocol === "https:") {
      var url = new URL(location.href);
      url.hash = "";
      url.search = "";
      return url.href.replace(/index\.html$/i, "");
    }
    return "";
  }

  function trackingUrl(code) {
    var base = appBaseUrl() || location.href.split("#")[0];
    return base + "#/aviso/" + encodeURIComponent(code);
  }

  function importLink(code) {
    var report = getReport(code);
    if (!report) return "";
    var base = appBaseUrl() || location.href.split("#")[0];
    return base + "#/importar/" + encodeShare(report);
  }

  function waPhone(type) {
    var key = TYPES[type] ? TYPES[type].wa : "mantenimiento";
    var sups = (state.settings && state.settings.supervisors) || [];
    var match = sups.filter(function (s) { return s.area === key && s.phone; })[0];
    return match ? match.phone : "";
  }

  function waMessage(report, recipientName) {
    var type = TYPES[report.type];
    var sev = SEVERITIES[report.severity];
    var lines = [
      "*AVISO DE " + type.label.toUpperCase() + " · AVISO EN LÍNEA*",
      "N° " + report.code + (recipientName ? " · Para: " + recipientName : ""),
      "",
      "*Sector del problema:* " + report.equipment + (report.location ? " (" + report.location + ")" : ""),
      "*Prioridad:* " + sev.label,
      "*Reportado por:* " + report.employeeName,
      "*Sector del operario:* " + report.operatorSector + " · " + report.shift,
      "",
      "*Detalle:* " + report.description,
      report.photos && report.photos.length ? "*Evidencia:* " + report.photos.length + " foto(s) registrada(s)" : "",
      "",
      "Plazo de atención: " + fmtDT(report.dueAt),
      "Trazabilidad y fotos: " + trackingUrl(report.code),
      "",
      "_Generado desde AVISO EN LÍNEA · Cerámica San Lorenzo._"
    ].filter(function (l, idx, arr) { return !(l === "" && arr[idx - 1] === ""); });
    return lines.join("\n");
  }

  function openWhatsappToRecipient(report, recId) {
    var rec = null;
    if (recId && Array.isArray(report.recipients)) {
      rec = report.recipients.filter(function (r) { return r.id === recId; })[0] || null;
    }
    var phone = rec ? String(rec.phone || "").replace(/[^\d]/g, "") : waPhone(report.type).replace(/[^\d]/g, "");
    var recName = rec ? rec.name : TYPES[report.type].label;
    var text = encodeURIComponent(waMessage(report, rec ? rec.name : ""));
    if (phone) {
      window.open("https://wa.me/" + phone + "?text=" + text, "_blank", "noopener");
    } else {
      window.open("https://wa.me/?text=" + text, "_blank", "noopener");
    }
    var nowIso = iso(new Date());
    if (rec) rec.sentAt = nowIso;
    report.whatsappSentAt = report.whatsappSentAt || nowIso;
    addEvent(report, "aviso", "Notificación WhatsApp", "Alerta enviada por WhatsApp a " + recName + ".", null);
    saveState();
    sbMarkWhatsapp(report.code, recName);
    if ($("#success") && !$("#success").hidden && $("#success-wa-extra")) {
      var pending = (report.recipients || []).filter(function (r) { return !r.sentAt; });
      if (!pending.length) { $("#success-wa-extra").hidden = true; $("#success-wa-extra").innerHTML = ""; }
      else {
        $("#success-wa-extra").innerHTML = '<div class="wa-queue-list">' + pending.map(function (r) {
          return '<div class="wa-queue-row"><div><strong>' + esc(r.name) + '</strong><small>Pendiente de abrir chat</small></div>' +
            '<button class="btn btn-wa btn-sm" type="button" data-action="wa-rec" data-code="' + esc(report.code) + '" data-rec="' + esc(r.id) + '">Enviar WhatsApp</button></div>';
        }).join("") + "</div>";
      }
    }
    refresh();
  }

  function openWhatsapp(report) {
    openWhatsappToRecipient(report, report.recipients && report.recipients[0] ? report.recipients[0].id : "");
  }

  function dataUrlToFile(dataUrl, filename) {
    try {
      var parts = dataUrl.split(",");
      var mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
      var bin = atob(parts[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new File([arr], filename, { type: mime });
    } catch (err) { return null; }
  }

  function shareReportWithPhotos(report) {
    var jobs = (report.photos || []).map(function (p, idx) {
      if (p.inline) return Promise.resolve(dataUrlToFile(p.inline, report.code + "-foto-" + (idx + 1) + ".jpg"));
      return idbGet(p.id).then(function (src) {
        return src ? dataUrlToFile(src, report.code + "-foto-" + (idx + 1) + ".jpg") : null;
      });
    });
    Promise.all(jobs).then(function (files) {
      var validFiles = files.filter(Boolean);
      var msg = waMessage(report);
      if (validFiles.length && navigator.canShare && navigator.canShare({ files: validFiles })) {
        navigator.share({ title: "Aviso " + report.code, text: msg, files: validFiles }).then(function () {
          report.whatsappSentAt = report.whatsappSentAt || iso(new Date());
          addEvent(report, "aviso", "WhatsApp con foto", "Se compartió el aviso con foto(s) adjunta(s).", null);
          saveState();
          refresh();
        }).catch(function () {});
      } else if (validFiles.length) {
        validFiles.forEach(function (file) {
          var url = URL.createObjectURL(file);
          var a = document.createElement("a");
          a.href = url;
          a.download = file.name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        });
        copyText(msg, "Foto descargada y resumen copiado para adjuntar en WhatsApp.");
      } else {
        copyText(msg, "Resumen copiado para pegar en WhatsApp.");
      }
    });
  }

  /* ------- compartir / importar sin servidor ------- */

  function b64urlEncode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64urlDecode(str) {
    var clean = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
    while (clean.length % 4) clean += "=";
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function encodeShare(report) {
    return b64urlEncode(JSON.stringify({
      c: report.code, t: report.type, s: report.severity, eq: report.equipment,
      lo: report.location, de: report.description, n: report.employeeName, lg: "",
      sec: report.operatorSector, sh: report.shift, ca: report.createdAt, du: report.dueAt, st: report.status
    }));
  }

  var pendingImport = null;

  function decodeShare(payload) {
    try {
      var data = JSON.parse(b64urlDecode(payload));
      if (!data || !data.c || !data.n) return null;
      return {
        code: String(data.c).toUpperCase(),
        type: TYPES[data.t] ? data.t : "mantenimiento",
        severity: SEVERITIES[data.s] ? data.s : "media",
        equipment: String(data.eq || "Prensas - General"),
        location: String(data.lo || ""),
        description: String(data.de || ""),
        employeeName: String(data.n || ""),
        employeeId: String(data.lg || ""),
        operatorSector: String(data.sec || "Prensas"),
        shift: String(data.sh || ""),
        createdAt: data.ca || iso(new Date()),
        dueAt: data.du || addHours(data.ca || new Date(), 48),
        status: STATUSES[data.st] ? data.st : "abierto"
      };
    } catch (err) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 7. UI BASE: toast, modal, copiar, descargar                         */
  /* ------------------------------------------------------------------ */

  function toast(message, tone) {
    var root = $("#toasts");
    if (!root) return;
    var el = document.createElement("div");
    el.className = "toast " + (tone || "");
    el.textContent = message;
    root.appendChild(el);
    setTimeout(function () {
      el.style.transition = "opacity .3s";
      el.style.opacity = "0";
      setTimeout(function () { el.remove(); }, 320);
    }, 3600);
  }

  function openModal(opts) {
    var root = $("#modal-root");
    if (!root) return;
    root.innerHTML =
      '<div class="modal rise" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || "Diálogo") + '">' +
      '<div class="modal-head"><strong>' + esc(opts.title || "") + "</strong>" +
      '<button class="modal-close" type="button" data-modal-close aria-label="Cerrar">×</button></div>' +
      '<div class="modal-body">' + (opts.body || "") + "</div>" +
      '<div class="modal-foot">' +
      '<button class="btn btn-light" type="button" data-modal-close>Cancelar</button>' +
      (opts.confirmText ? '<button class="btn ' + (opts.danger ? "btn-danger" : "btn-primary") + '" type="button" data-modal-confirm>' + esc(opts.confirmText) + "</button>" : "") +
      "</div></div>";
    root.hidden = false;
    var confirm = $("[data-modal-confirm]", root);
    if (confirm) {
      confirm.addEventListener("click", function () {
        var keepOpen = false;
        if (typeof opts.onConfirm === "function") {
          if (opts.onConfirm() === false) keepOpen = true;
        }
        if (!keepOpen) closeModal();
      });
    }
  }

  function closeModal() {
    var root = $("#modal-root");
    if (!root) return;
    root.hidden = true;
    root.innerHTML = "";
  }

  function copyText(text, okMessage) {
    function fallback() {
      try {
        var area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand("copy");
        area.remove();
        if (ok) toast(okMessage || "Copiado.", "ok");
        else toast("No pudimos copiar. Seleccioná el texto manualmente.", "error");
      } catch (err) {
        toast("No pudimos copiar el texto.", "error");
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMessage || "Copiado.", "ok"); }).catch(fallback);
    } else {
      fallback();
    }
  }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf("image/") !== 0) { reject(new Error("El archivo debe ser una imagen.")); return; }
      if (file.size > 14 * 1024 * 1024) { reject(new Error("La foto supera los 14 MB. Sacá una con menor resolución.")); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("No pudimos leer la foto.")); };
      reader.onload = function () {
        var dataUrl = String(reader.result || "");
        var img = new Image();
        img.onerror = function () {
          if (dataUrl.length < 1800000) resolve(dataUrl);
          else reject(new Error("No pudimos procesar la imagen."));
        };
        img.onload = function () {
          try {
            var maxDim = 1000;
            var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            var canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            var ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.62));
          } catch (err) {
            resolve(dataUrl);
          }
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function hydratePhotos(root) {
    var imgs = $$("img[data-photo]", root || document);
    imgs.forEach(function (img) {
      var id = img.getAttribute("data-photo");
      if (!id || img.getAttribute("data-loaded") === "1") return;
      img.setAttribute("data-loaded", "1");
      idbGet(id).then(function (src) {
        if (src) img.src = src;
      });
    });
  }

  function photoHtml(photo, cls) {
    if (!photo) return "";
    var klass = cls ? ' class="' + esc(cls) + '"' : "";
    var alt = esc(photo.caption || "Evidencia del aviso");
    if (photo.inline) return '<img src="' + esc(safeImgSrc(photo.inline)) + '" alt="' + alt + '"' + klass + " />";
    var cached = photoCache[photo.id];
    if (cached) return '<img src="' + esc(safeImgSrc(cached)) + '" alt="' + alt + '"' + klass + " />";
    return '<img data-photo="' + esc(photo.id) + '" src="' + FALLBACK_PHOTO + '" alt="' + alt + '"' + klass + " />";
  }

  function badgeType(type) { var t = TYPES[type]; return '<span class="badge b-' + (type === "5s" ? "5s" : type === "seguridad" ? "seg" : "mant") + '">' + esc(t.short) + "</span>"; }
  function badgeSeverity(sev) { return '<span class="badge b-' + sev + '"><i></i>' + esc(SEVERITIES[sev].label) + "</span>"; }
  function badgeStatus(status, isHistory) {
    var s = STATUSES[status];
    return '<span class="badge ' + s.cls + '"><i></i>' + esc(s.label) + "</span>" +
      (!isHistory && status === "resuelto" ? ' <span class="badge b-wait-close"><i></i>A la espera de cierre</span>' : "");
  }

  function notifyBlock(report) {
    var recs = Array.isArray(report.recipients) && report.recipients.length ? report.recipients : [];
    var waIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.6-4.6a8.4 8.4 0 1 1 15.4-4.3Z"/><path d="M9 8.7c.3-.6.7-.6 1-.6h.5c.2 0 .4 0 .5.4l.7 1.6c.1.2 0 .4-.1.5l-.5.6c-.1.2-.2.3 0 .6.4.7 1 1.3 1.8 1.7.3.1.4 0 .6-.1l.6-.7c.2-.2.3-.2.5-.1l1.6.8c.2.1.3.2.3.4 0 .5-.2 1.3-.8 1.7-.5.4-1.2.6-2 .4-1.1-.2-2.7-1-4-2.4-1.1-1.2-1.7-2.6-1.8-3.4-.1-.6 0-1.1.1-1.4Z"/></svg>';
    if (!recs.length) {
      return '<div class="notify"><div class="notify-actions">' +
        '<button class="btn btn-wa" type="button" data-action="wa" data-code="' + esc(report.code) + '">' + waIcon +
        "Enviar por WhatsApp</button></div></div>";
    }
    return '<div class="notify"><div class="wa-queue-list" style="margin-top:0">' + recs.map(function (r) {
      var areaInfo = getAreaInfo(r.area);
      var sub = areaInfo.label + (r.shift ? " · " + r.shift : "");
      return '<div class="wa-queue-row">' +
        '<div><strong>' + esc(r.name) + (r.sentAt ? ' <span class="badge b-ok">✓ Enviado</span>' : "") + "</strong>" +
        "<small>" + esc(sub) + "</small></div>" +
        '<button class="btn ' + (r.sentAt ? "btn-light" : "btn-wa") + ' btn-sm" type="button" data-action="wa-rec" data-code="' + esc(report.code) + '" data-rec="' + esc(r.id) + '">' +
        waIcon + (r.sentAt ? "Reenviar" : "Enviar WhatsApp") + "</button></div>";
    }).join("") + "</div></div>";
  }

  /* ------------------------------------------------------------------ */
  /* 8. ROUTER                                                           */
  /* ------------------------------------------------------------------ */

  function parseHash() {
    var raw = location.hash.replace(/^#\/?/, "");
    var parts = raw.split("?");
    var segments = parts[0].split("/").filter(Boolean);
    var query = {};
    if (parts[1]) {
      parts[1].split("&").forEach(function (pair) {
        var kv = pair.split("=");
        if (kv[0]) query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
      });
    }
    return { name: segments[0] || "landing", param: segments[1] ? decodeURIComponent(segments[1]) : "", query: query };
  }

  function showView(name) {
    $$(".view").forEach(function (view) { view.hidden = view.getAttribute("data-view") !== name; });
    var navMap = { landing: "#/", reportar: "#/reportar", trazabilidad: "#/trazabilidad", aviso: "#/trazabilidad", panel: "#/panel", gestion: "#/panel", config: "#/panel", qr: "#/qr", ayuda: "#/ayuda" };
    $$("#mainnav a").forEach(function (a) {
      var href = a.getAttribute("href");
      a.classList.toggle("active", href === navMap[name]);
    });
    var nav = $("#mainnav");
    if (nav) nav.classList.remove("open");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function route() {
    var h = parseHash();
    var name = h.name;

    if (name === "landing" || name === "inicio") { showView("landing"); renderLanding(); return; }
    if (name === "reportar") {
      showView("reportar");
      if (h.query.equipo && (ALL_EQUIPMENT.indexOf(h.query.equipo) !== -1 || SECTORS.indexOf(h.query.equipo) !== -1)) {
        applyPresetEquipment(h.query.equipo);
      }
      return;
    }
    if (name === "trazabilidad") { showView("trazabilidad"); renderTrazabilidad(); return; }
    if (name === "aviso") { showView("aviso"); renderTracking(h.param); return; }
    if (name === "login") { showView("login"); renderLogin(); return; }
    if (name === "panel") {
      if (h.param) {
        if (!session()) { location.hash = "#/login"; toast("Ingresá con tu contraseña para gestionar el aviso.", "warn"); return; }
        showView("gestion"); renderGestion(h.param); return;
      }
      if (!session()) { location.hash = "#/login"; toast("Ingresá con tu contraseña para ver el panel.", "warn"); return; }
      showView("panel"); renderPanel(); return;
    }
    if (name === "qr") { showView("qr"); renderQR(); return; }
    if (name === "config") {
      if (!isAdmin()) {
        location.hash = session() ? "#/panel" : "#/login";
        toast("Solo el Administrador puede acceder a Configuración.", "warn");
        return;
      }
      showView("config");
      renderConfig();
      return;
    }
    if (name === "ayuda") { showView("ayuda"); return; }
    if (name === "importar") { showView("importar"); renderImport(h.param); return; }
    showView("landing");
    renderLanding();
  }

  function refresh() {
    var h = parseHash();
    if (h.name === "landing" || h.name === "inicio") renderLanding();
    else if (h.name === "trazabilidad") renderTrazabilidad();
    else if (h.name === "panel" && !h.param) renderPanel();
    else if (h.name === "panel" && h.param) renderGestion(h.param);
    else if (h.name === "aviso") renderTracking(h.param);
    else if (h.name === "config") renderConfig();
    renderSessionBox();
  }

  /* ------------------------------------------------------------------ */
  /* 9. VISTA: LANDING                                                   */
  /* ------------------------------------------------------------------ */

  function renderLanding() {
    var s = stats();
    var kpis = [
      { label: "Avisos registrados", value: s.total, hint: "Historial en este dispositivo", tone: "" },
      { label: "Pendientes de cierre", value: s.active, hint: s.byStatus.abierto + " abiertos · " + s.byStatus.en_proceso + " en proceso", tone: "" },
      { label: "Fuera de plazo", value: s.overdue, hint: "Requieren escalamiento", tone: s.overdue ? "is-danger" : "is-ok" },
      { label: "Cierre promedio", value: s.avgHours === null ? "—" : s.avgHours + " h", hint: s.resolved30 + " resueltos en 30 días", tone: "" }
    ];
    var kpiRoot = $("#landing-kpis");
    if (kpiRoot) {
      kpiRoot.innerHTML = kpis.map(function (k) {
        return '<div class="kpi-cell ' + k.tone + '"><small>' + esc(k.label) + "</small><b>" + esc(k.value) + "</b><span>" + esc(k.hint) + "</span></div>";
      }).join("");
    }

    var recentRoot = $("#landing-recent");
    if (recentRoot) {
      var recent = state.reports.slice(0, 3);
      recentRoot.innerHTML = recent.length ? recent.map(recentCard).join("") : '<div class="empty"><strong>Sin avisos todavía</strong><p>Cargá el primer aviso del sector para verlo acá.</p></div>';
      hydratePhotos(recentRoot);
    }
  }

  function recentCard(r) {
    var img = r.photos.length ? photoHtml(r.photos[0], "report-thumb-img") : "";
    return '<a class="card" href="#/aviso/' + encodeURIComponent(r.code) + '" style="overflow:hidden;display:block">' +
      (img ? '<div style="height:130px;overflow:hidden;border-radius:0">' + img + "</div>" :
        '<div style="height:130px;display:grid;place-items:center;background:var(--concrete-100);color:var(--concrete-400)"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3.5 22 20H2L12 3.5Z"/><path d="M12 9v5M12 17.2h.01"/></svg></div>') +
      '<div style="padding:14px"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
      '<span class="report-code">' + esc(r.code) + "</span>" + badgeType(r.type) + "</div>" +
      '<div class="report-title" style="margin-top:6px">' + esc(r.equipment) + "</div>" +
      '<p class="mini-desc" style="margin-top:4px">' + esc(r.description) + "</p>" +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px">' + badgeStatus(r.status) +
      '<span class="mini-meta">' + esc(rel(r.createdAt)) + "</span></div></div></a>";
  }

  /* ------------------------------------------------------------------ */
  /* 10. VISTA: FORMULARIO DEL OPERARIO                                  */
  /* ------------------------------------------------------------------ */

  var form = {
    employeeName: "", employeeId: "", operatorSector: "Prensas y Secaderos", shift: "",
    phone: "", type: "", severity: "", equipment: "", location: "",
    description: "", photos: [], selectedRecipients: [], recipientsSeedKey: ""
  };
  var wizardStep = 1;

  function initWizard() {
    var sectorSelect = $("#f-sector");
    if (sectorSelect) {
      sectorSelect.innerHTML = SECTORS.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("");
    }
    var equipSelect = $("#f-equipment");
    if (equipSelect) {
      equipSelect.innerHTML = '<option value="" selected>Seleccione el sector del evento</option>' +
        SECTORS.map(function (s) {
          return '<option value="' + esc(s) + '">' + esc(s) + "</option>";
        }).join("");
      equipSelect.value = "";
      equipSelect.selectedIndex = 0;
    }
    var shiftRoot = $("#shift-chips");
    if (shiftRoot) {
      shiftRoot.innerHTML = SHIFTS.map(function (s) {
        return '<button class="chip" type="button" data-shift="' + esc(s) + '" aria-pressed="false">' + esc(s) + "</button>";
      }).join("");
    }
    var typeRoot = $("#type-cards");
    if (typeRoot) {
      typeRoot.innerHTML = Object.keys(TYPES).map(function (key) {
        var t = TYPES[key];
        return '<button class="type-card" type="button" data-type="' + key + '" aria-pressed="false">' +
          '<span class="tc-icon icon-' + t.icon + '">' + typeIconSvg(key) + "</span>" +
          '<span class="tc-text"><strong>' + esc(t.label) + "</strong><small>" + esc(t.desc) + "</small></span>" +
          '<span class="tc-check">✓</span></button>';
      }).join("");
    }
    var sevRoot = $("#severity-chips");
    if (sevRoot) {
      sevRoot.innerHTML = Object.keys(SEVERITIES).map(function (key) {
        var s = SEVERITIES[key];
        return '<button class="sev" type="button" data-severity="' + key + '" aria-pressed="false">' +
          '<b><i style="background:' + s.color + '"></i>' + esc(s.label) + "</b>" +
          "<span>" + esc(s.desc) + "</span></button>";
      }).join("");
    }
    var tagRoot = $("#tag-list");
    if (tagRoot) {
      tagRoot.innerHTML = TAGS.map(function (t) {
        return '<button class="chip chip-tag" type="button" data-tag="' + esc(t) + '">+ ' + esc(t) + "</button>";
      }).join("");
    }
    restoreOperator();
    syncWizard();
    renderPhotos();
  }

  function typeIconSvg(type) {
    if (type === "mantenimiento") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 1 0 5 5L21 10l-7 7-3-3 7-7 1.7-1.7Z"/><path d="m11 13-7 7"/></svg>';
    if (type === "5s") return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6"/><path d="M16.5 6.5 9 14l-4 1 1-4 7.5-7.5"/><path d="m7 13 4 4"/><path d="M4 20c1.5-1 3-1 4.5 0"/></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3Z"/><path d="M12 8v4"/><path d="M12 15.5h.01"/></svg>';
  }

  function restoreOperator() {
    try {
      var raw = localStorage.getItem(LS_OPERATOR);
      if (!raw) return;
      var saved = JSON.parse(raw);
      form.employeeName = saved.employeeName || "";
      form.employeeId = "";
      form.operatorSector = saved.operatorSector || "Prensas";
      form.shift = saved.shift || "";
      form.phone = saved.phone || "";
      if (!form.equipment) form.equipment = saved.equipment || "";
      form.location = saved.location || "";
      if ($("#f-name")) $("#f-name").value = form.employeeName;
      if ($("#f-legajo")) $("#f-legajo").value = "";
      if ($("#f-sector")) $("#f-sector").value = form.operatorSector;
      if ($("#f-phone")) $("#f-phone").value = form.phone;
      if ($("#f-equipment")) {
        $("#f-equipment").value = form.equipment || "";
        if (!form.equipment) $("#f-equipment").selectedIndex = 0;
      }
      if ($("#f-location")) $("#f-location").value = form.location;
    } catch (err) { /* sin datos guardados */ }
  }

  function saveOperator() {
    try {
      localStorage.setItem(LS_OPERATOR, JSON.stringify({
        employeeName: form.employeeName,
        operatorSector: form.operatorSector, shift: form.shift, phone: form.phone,
        equipment: form.equipment, location: form.location
      }));
    } catch (err) { /* sin persistencia */ }
  }

  function applyPresetEquipment(equipment) {
    form.equipment = equipment;
    if ($("#f-equipment")) $("#f-equipment").value = equipment;
    var banner = $("#operator-preset");
    if (banner) {
      banner.hidden = false;
      banner.innerHTML = "Sector preseleccionado desde el QR: <b>" + esc(equipment) + "</b>. Podés cambiarlo si el evento es en otro lado.";
    }
  }

  function syncWizard() {
    $$(".step").forEach(function (step) {
      step.hidden = Number(step.getAttribute("data-step")) !== wizardStep;
    });
    $$(".progress i").forEach(function (bar, index) { bar.classList.toggle("on", index < wizardStep); });
    var labels = ["Quién reporta", "Tipo de aviso", "Evidencia", "Confirmar"];
    if ($("#step-label")) $("#step-label").textContent = "Paso " + wizardStep + " de 4 · " + labels[wizardStep - 1];
    if ($("#step-percent")) $("#step-percent").textContent = Math.round((wizardStep / 4) * 100) + " %";
    if ($("#btn-back")) $("#btn-back").hidden = wizardStep === 1;
    if ($("#btn-next")) $("#btn-next").hidden = wizardStep === 4;
    if ($("#btn-submit")) $("#btn-submit").hidden = wizardStep !== 4;
    if (wizardStep === 2 && !form.equipment) {
      var eqSel = $("#f-equipment");
      if (eqSel) { eqSel.value = ""; eqSel.selectedIndex = 0; }
    }
    if (wizardStep === 4) renderSummary();
    // estados visuales
    $$("#shift-chips .chip").forEach(function (btn) {
      var on = btn.getAttribute("data-shift") === form.shift;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#type-cards .type-card").forEach(function (btn) {
      var on = btn.getAttribute("data-type") === form.type;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#severity-chips .sev").forEach(function (btn) {
      var on = btn.getAttribute("data-severity") === form.severity;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function showErrors(errors) {
    $$(".error[data-error-for]").forEach(function (el) {
      el.textContent = "";
      el.classList.remove("visible");
    });
    $$(".invalid").forEach(function (el) { el.classList.remove("invalid"); });
    var inputMap = { employeeName: "#f-name", employeeId: "#f-legajo", operatorSector: "#f-sector", description: "#f-description", equipment: "#f-equipment" };
    Object.keys(errors).forEach(function (field) {
      var el = $('.error[data-error-for="' + field + '"]');
      if (el) { el.textContent = errors[field]; el.classList.add("visible"); }
      var input = inputMap[field] ? $(inputMap[field]) : null;
      if (input) input.classList.add("invalid");
    });
  }

  function validateStep(step) {
    var errors = {};
    if (step >= 1) {
      if (form.employeeName.trim().length < 3) errors.employeeName = "Escribí tu nombre y apellido.";
      if (!form.employeeId.trim()) errors.employeeId = "Ingresá tu legajo.";
      if (!form.operatorSector) errors.operatorSector = "Elegí tu sector.";
      if (!form.shift) errors.shift = "Elegí tu turno.";
    }
    if (step >= 2) {
      if (!form.type) errors.type = "Elegí el tipo de aviso.";
      if (!form.severity) errors.severity = "Elegí la prioridad.";
      if (!form.equipment) errors.equipment = "Elegí el equipo o sector del evento.";
    }
    if (step >= 3) {
      if (form.description.trim().length < 10) errors.description = "Contanos qué pasó (mínimo 10 caracteres).";
    }
    showErrors(errors);
    return Object.keys(errors).length === 0;
  }

  var openRecipientAreas = {};
  var openRecipientAreasSeed = "";

  function getCandidateRecipients() {
    var primaryArea = form.type === "5s" ? "5s" : form.type === "seguridad" ? "seguridad" : "mantenimiento";
    var sups = (state.settings && Array.isArray(state.settings.supervisors)) ? state.settings.supervisors.slice() : [];
    var sortByShift = function (a, b) {
      var aMatch = (a.shift === form.shift) ? 0 : (a.shift === "Todos los turnos" ? 1 : 2);
      var bMatch = (b.shift === form.shift) ? 0 : (b.shift === "Todos los turnos" ? 1 : 2);
      return aMatch - bMatch;
    };

    var candidates = [];
    var primarySups = sups.filter(function (s) { return s.area === primaryArea; }).sort(sortByShift);
    if (primarySups.length) {
      primarySups.forEach(function (s) { candidates.push(Object.assign({ group: "primary" }, s)); });
    } else {
      candidates.push({
        id: "default-" + primaryArea,
        name: "Supervisor de " + getAreaInfo(primaryArea).label + (form.shift ? " (" + form.shift + ")" : ""),
        area: primaryArea,
        shift: form.shift || "De turno",
        phone: "",
        email: "",
        group: "primary"
      });
    }

    var otherSups = sups.filter(function (s) { return s.area !== primaryArea; }).sort(sortByShift);
    if (otherSups.length) {
      otherSups.forEach(function (s) { candidates.push(Object.assign({ group: "otros" }, s)); });
    } else if (primaryArea !== "5s") {
      candidates.push({
        id: "default-5s",
        name: "Supervisor de Producción (5S)" + (form.shift ? " (" + form.shift + ")" : ""),
        area: "5s",
        shift: form.shift || "De turno",
        phone: "",
        email: "",
        group: "otros"
      });
    }

    return candidates;
  }

  function ensureDefaultRecipients() {
    var supsCount = (state.settings.supervisors || []).length + "|" + ((state.settings.customAreas || []).length);
    var seedKey = (form.type || "") + "|" + (form.shift || "") + "|" + supsCount;
    var candidates = getCandidateRecipients();
    if (form.recipientsSeedKey !== seedKey) {
      form.recipientsSeedKey = seedKey;
      var firstPrimary = candidates.filter(function (c) { return c.group === "primary"; })[0];
      form.selectedRecipients = firstPrimary ? [firstPrimary.id] : [];
    } else {
      var validIds = candidates.map(function (c) { return c.id; });
      form.selectedRecipients = form.selectedRecipients.filter(function (id) { return validIds.indexOf(id) !== -1; });
    }
    return candidates;
  }

  function renderStep4Recipients() {
    var listEl = $("#wa-rec-list");
    if (!listEl) return;
    var candidates = ensureDefaultRecipients();
    var primaryArea = form.type === "5s" ? "5s" : form.type === "seguridad" ? "seguridad" : "mantenimiento";

    if (openRecipientAreasSeed !== primaryArea) {
      openRecipientAreasSeed = primaryArea;
      openRecipientAreas = {};
      openRecipientAreas[primaryArea] = true;
    }

    var byArea = {};
    candidates.forEach(function (c) {
      var aKey = c.area || primaryArea;
      if (!byArea[aKey]) byArea[aKey] = [];
      byArea[aKey].push(c);
    });

    var areaOrder = [primaryArea];
    ["mantenimiento", "5s", "seguridad"].forEach(function (k) {
      if (areaOrder.indexOf(k) === -1) areaOrder.push(k);
    });
    (state.settings.customAreas || []).forEach(function (a) {
      if (areaOrder.indexOf(a.id) === -1) areaOrder.push(a.id);
    });
    Object.keys(byArea).forEach(function (k) {
      if (areaOrder.indexOf(k) === -1) areaOrder.push(k);
    });

    var renderCard = function (c) {
      var on = form.selectedRecipients.indexOf(c.id) !== -1;
      var areaInfo = getAreaInfo(c.area);
      var contactParts = [];
      if (c.phone) contactParts.push("+" + c.phone);
      if (c.email) contactParts.push(c.email);
      var contactNote = contactParts.length ? contactParts.join(" · ") : "Sin contacto cargado";
      var isShiftMatch = c.shift && form.shift && c.shift === form.shift;
      return '<button class="wa-rec-card' + (on ? " on" : "") + '" type="button" data-toggle-recipient="' + esc(c.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        '<span class="wa-rec-check">✓</span>' +
        '<span class="wa-rec-info"><strong>' + esc(c.name) + "</strong>" +
        "<small>" + esc(c.shift || "Todos los turnos") + " · " + esc(contactNote) + "</small></span>" +
        '<span class="wa-rec-badges">' +
        (isShiftMatch ? '<span class="badge b-ok">De turno</span>' : "") +
        '<span class="badge ' + areaInfo.badge + '">' + esc(areaInfo.label) + "</span>" +
        "</span></button>";
    };

    var html = areaOrder.filter(function (areaId) {
      return byArea[areaId] && byArea[areaId].length;
    }).map(function (areaId) {
      var list = byArea[areaId];
      var areaInfo = getAreaInfo(areaId);
      var isOpen = !!openRecipientAreas[areaId];
      var selCount = list.filter(function (c) { return form.selectedRecipients.indexOf(c.id) !== -1; }).length;
      var countText = selCount ? (selCount + " selec. / " + list.length) : (list.length + (list.length === 1 ? " supervisor" : " supervisores"));
      return '<div class="rec-acc' + (isOpen ? " is-open" : "") + '" data-rec-acc="' + esc(areaId) + '">' +
        '<button class="rec-acc-head" type="button" data-toggle-acc="' + esc(areaId) + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
        '<span class="rec-acc-title">' +
        '<span class="badge ' + areaInfo.badge + '">' + esc(areaInfo.label) + "</span>" +
        "<strong>" + (areaId === primaryArea ? "Sector principal del aviso" : "Integrantes de " + esc(areaInfo.label)) + "</strong>" +
        "</span>" +
        '<span class="rec-acc-meta">' +
        '<span class="rec-acc-count' + (selCount ? " has-sel" : "") + '">' + esc(countText) + "</span>" +
        '<span class="rec-acc-arrow" aria-hidden="true">▾</span>' +
        "</span></button>" +
        '<div class="rec-acc-body"' + (isOpen ? "" : " hidden") + ">" +
        list.map(renderCard).join("") +
        "</div></div>";
    }).join("");

    listEl.innerHTML = html;
  }

  function renderSummary() {
    var root = $("#summary");
    if (!root) return;
    var rows = [
      ["Operario", form.employeeName],
      ["Sector / turno", form.operatorSector + " · " + form.shift],
      ["Tipo", form.type ? TYPES[form.type].label : "—"],
      ["Prioridad", form.severity ? SEVERITIES[form.severity].label + " · " + SEVERITIES[form.severity].desc : "—"],
      ["Sector evento", form.equipment + (form.location ? " · " + form.location : "")],
      ["Evidencia", form.photos.length ? form.photos.length + " foto(s) adjunta(s)" : "Sin foto"],
      ["Detalle", form.description || "—"]
    ];
    root.innerHTML = rows.map(function (row) {
      return '<div class="summary-row"><dt>' + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>";
    }).join("") +
      (form.photos.length ? '<div class="summary-photos">' + form.photos.map(function (p) { return '<img src="' + esc(safeImgSrc(p.dataUrl)) + '" alt="Evidencia" />'; }).join("") + "</div>" : "");
    renderStep4Recipients();
  }

  function renderPhotos() {
    var grid = $("#photo-grid");
    if (!grid) return;
    grid.classList.toggle("has-photos", form.photos.length > 0);
    var items = form.photos.map(function (photo, index) {
      return '<div class="photo-item"><img src="' + esc(safeImgSrc(photo.dataUrl)) + '" alt="Evidencia ' + (index + 1) + '" />' +
        '<button class="photo-remove" type="button" data-remove-photo="' + index + '">Quitar</button></div>';
    }).join("");
    var add = form.photos.length < MAX_PHOTOS
      ? '<button class="photo-add" id="photo-add" type="button"><span class="photo-add-icon">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 8h2.5l1.3-2h8.4l1.3 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.4"/></svg>' +
        "</span><strong>" + (form.photos.length ? "Agregar otra foto" : "Sacar foto o elegir imagen") + "</strong>" +
        "<small>Se comprime antes de guardarse</small></button>"
      : "";
    grid.innerHTML = items + add;
  }

  function handlePhotoFiles(files) {
    if (!files || !files.length) return;
    var remaining = MAX_PHOTOS - form.photos.length;
    var list = Array.prototype.slice.call(files).slice(0, Math.max(0, remaining));
    if (!list.length) { toast("Máximo " + MAX_PHOTOS + " fotos por aviso.", "warn"); return; }
    $$(".error[data-error-for='photos']").forEach(function (el) { el.classList.remove("visible"); });
    var buttons = $$(".photo-add");
    buttons.forEach(function (b) { b.disabled = true; });
    Promise.all(list.map(function (file) { return compressImage(file).catch(function (err) { toast(err.message, "error"); return null; }); }))
      .then(function (results) {
        results.filter(Boolean).forEach(function (dataUrl) { form.photos.push({ dataUrl: dataUrl }); });
        form.photos = form.photos.slice(0, MAX_PHOTOS);
        renderPhotos();
        if ($("#photo-input")) $("#photo-input").value = "";
      });
  }

  function nextStep() {
    if (!validateStep(wizardStep)) return;
    wizardStep = Math.min(wizardStep + 1, 4);
    syncWizard();
  }

  function prevStep() {
    wizardStep = Math.max(wizardStep - 1, 1);
    syncWizard();
  }

  function firstInvalidStep() {
    if (form.employeeName.trim().length < 3 || !form.employeeId.trim() || !form.operatorSector || !form.shift) return 1;
    if (!form.type || !form.severity || !form.equipment) return 2;
    return 3;
  }

  function readFormInputs() {
    form.employeeName = ($("#f-name") || {}).value || "";
    form.employeeId = ($("#f-legajo") || {}).value || "";
    form.operatorSector = ($("#f-sector") || {}).value || "Prensas";
    form.phone = ($("#f-phone") || {}).value || "";
    form.equipment = ($("#f-equipment") || {}).value || "";
    form.location = ($("#f-location") || {}).value || "";
    form.description = ($("#f-description") || {}).value || "";
  }

  function submitReport() {
    readFormInputs();
    var badStep = firstInvalidStep();
    if (!validateStep(3)) {
      toast("Revisá los datos: faltan campos obligatorios.", "error");
      wizardStep = badStep;
      syncWizard();
      return;
    }
    var errorBox = $("#form-error");
    if (errorBox) errorBox.hidden = true;

    var photoEntries = form.photos.map(function (photo) {
      return { id: "ph-" + uid(), dataUrl: photo.dataUrl };
    });
    var initialPhotos = photoEntries.map(function (pe) {
      return { id: pe.id, kind: "reporte", caption: "" };
    });

    var candidates = getCandidateRecipients();
    var chosenRecipients = candidates.filter(function (c) {
      return form.selectedRecipients.indexOf(c.id) !== -1;
    }).map(function (c) {
      return { id: c.id, name: c.name, area: c.area, shift: c.shift || "", phone: c.phone || "", email: c.email || "", sentAt: null };
    });

    var report = createReport({
      employeeName: form.employeeName, employeeId: form.employeeId,
      operatorSector: form.operatorSector, shift: form.shift, phone: form.phone,
      type: form.type, severity: form.severity, equipment: form.equipment,
      location: form.location, description: form.description,
      recipients: chosenRecipients
    }, initialPhotos);

    saveOperator();
    if (photoEntries.length) {
      addEvent(report, "evidencia", form.employeeName, photoEntries.length + " foto(s) adjuntada(s) como prueba visual.", null);
    }

    var submitBtn = $("#btn-submit");
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Registrando…"; }

    // Apenas Supabase crea el registro (~200ms) con su código real, abrimos WhatsApp y mostramos éxito
    // sin esperar a que terminen de subirse las fotos ni el correo en segundo plano.
    sbSyncNewReport(report, photoEntries, function (okCreated) {
      if (chosenRecipients.length) {
        chosenRecipients.forEach(function (rec, idx) {
          var phone = String(rec.phone || "").replace(/[^\d]/g, "");
          var text = encodeURIComponent(waMessage(report, rec.name));
          var url = phone ? ("https://wa.me/" + phone + "?text=" + text) : ("https://wa.me/?text=" + text);
          var win = window.open(url, "_blank", "noopener");
          if (win || idx === 0) {
            rec.sentAt = iso(new Date());
            report.whatsappSentAt = report.whatsappSentAt || rec.sentAt;
            addEvent(report, "aviso", "Notificación WhatsApp", "Alerta enviada a " + rec.name + ".", null);
            if (okCreated) sbMarkWhatsapp(report.code, rec.name);
          }
        });
      }
      saveState();
      showSuccess(report);
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Registrar aviso"; }
    }).then(function (okCloud) {
      if (okCloud) {
        fetch("/api/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: report.code, action: "created" })
        }).then(function (r) {
          if (!r.ok) {
            console.warn("[Notify] HTTP", r.status);
            return null;
          }
          return r.json();
        }).then(function (data) {
          if (!data) return;
          if (data.emailSent) {
            toast("Correo enviado a " + data.emailCount + " destinatario(s).", "ok");
          } else if (data.emailError && chosenRecipients.some(function (rec) { return !!rec.email; })) {
            console.warn("[Notify] email no enviado:", data);
            toast("Aviso guardado, pero no se envió el mail: " + data.emailError, "warn");
          }
        }).catch(function () {});
      }

      return Promise.all(photoEntries.map(function (pe, idx) {
        return idbPut(pe.id, pe.dataUrl).then(function (ok) {
          if (!ok && report.photos[idx]) report.photos[idx].inline = pe.dataUrl;
        });
      }));
    }).then(function () {
      saveState();
    });
  }

  function showSuccess(report) {
    var wizard = $("#wizard");
    var success = $("#success");
    if (wizard) wizard.hidden = true;
    if (success) success.hidden = false;
    if ($("#success-code")) $("#success-code").textContent = report.code;
    if ($("#success-badges")) $("#success-badges").innerHTML = badgeType(report.type) + badgeSeverity(report.severity) + badgeStatus(report.status);
    var recNames = (report.recipients || []).map(function (r) { return r.name; });
    if ($("#success-subtitle")) {
      $("#success-subtitle").textContent = recNames.length
        ? "Aviso guardado y derivado por WhatsApp a: " + recNames.join(", ") + "."
        : "Quedó guardado en AVISO EN LÍNEA con su evidencia y trazabilidad.";
    }
    if ($("#success-data")) {
      var rows = [
        ["Sector evento", report.equipment + (report.location ? " · " + report.location : "")],
        ["Prioridad", SEVERITIES[report.severity].label + " · " + SEVERITIES[report.severity].desc],
        ["Operario", report.employeeName],
        ["Sector / turno", report.operatorSector + " · " + report.shift]
      ];
      if (recNames.length) rows.push(["WhatsApp enviado a", recNames.join(", ")]);
      $("#success-data").innerHTML = rows.map(function (row) { return "<div><dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>"; }).join("");
    }
    var pendingRecs = (report.recipients || []).filter(function (r) { return !r.sentAt; });
    var extraBox = $("#success-wa-extra");
    if (extraBox) {
      if (pendingRecs.length) {
        extraBox.hidden = false;
        extraBox.innerHTML = '<div class="wa-queue-list">' + pendingRecs.map(function (r) {
          return '<div class="wa-queue-row"><div><strong>' + esc(r.name) + '</strong><small>Pendiente de abrir chat</small></div>' +
            '<button class="btn btn-wa btn-sm" type="button" data-action="wa-rec" data-code="' + esc(report.code) + '" data-rec="' + esc(r.id) + '">Enviar WhatsApp</button></div>';
        }).join("") + "</div>";
      } else {
        extraBox.hidden = true;
        extraBox.innerHTML = "";
      }
    }
    if ($("#success-tracking")) $("#success-tracking").setAttribute("href", "#/aviso/" + encodeURIComponent(report.code));
    renderPhotos();
    saveState();
    success.scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Aviso " + report.code + " registrado.", "ok");
  }

  function resetWizard() {
    form.description = "";
    form.photos = [];
    form.type = "";
    form.severity = "";
    form.selectedRecipients = [];
    form.recipientsSeedKey = "";
    if ($("#f-description")) $("#f-description").value = "";
    if ($("#char-count")) $("#char-count").textContent = "0/2000";
    wizardStep = 1;
    if ($("#wizard")) $("#wizard").hidden = false;
    if ($("#success")) $("#success").hidden = true;
    renderPhotos();
    syncWizard();
    renderMyReports();
  }

  var trazaFilters = { q: "", status: "", type: "" };

  function initTrazaSelects() {
    var statusSel = $("#traza-filter-status");
    if (statusSel) {
      statusSel.innerHTML = '<option value="">Todos los estados</option>' + STATUS_ORDER.map(function (k) {
        return '<option value="' + k + '">' + esc(STATUSES[k].label) + "</option>";
      }).join("");
    }
    var typeSel = $("#traza-filter-type");
    if (typeSel) {
      typeSel.innerHTML = '<option value="">Todos los tipos</option>' + Object.keys(TYPES).map(function (k) {
        return '<option value="' + k + '">' + esc(TYPES[k].label) + "</option>";
      }).join("");
    }
  }

  function renderTrazabilidad() {
    renderTrazabilidadList();
  }

  function renderTrazabilidadList() {
    var list = state.reports.filter(function (r) {
      if (trazaFilters.status && r.status !== trazaFilters.status) return false;
      if (trazaFilters.type && r.type !== trazaFilters.type) return false;
      if (trazaFilters.q) {
        var q = trazaFilters.q.toLowerCase();
        var hay = [r.code, r.equipment, r.location, r.description, r.employeeName, r.employeeId, r.assignedTo].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });

    var count = $("#traza-count");
    if (count) count.textContent = list.length + (list.length === 1 ? " aviso registrado" : " avisos registrados");

    var quick = $("#traza-quick");
    if (quick) {
      var bySt = stats().byStatus;
      quick.innerHTML = '<button class="badge" type="button" data-action="traza-status" data-status="">Todos ' + state.reports.length + "</button>" +
        STATUS_ORDER.map(function (k) {
          return '<button class="badge" type="button" data-action="traza-status" data-status="' + k + '">' + esc(STATUSES[k].label) + " " + bySt[k] + "</button>";
        }).join("");
    }

    var root = $("#traza-list");
    if (!root) return;
    if (!list.length) {
      root.innerHTML = '<div class="empty"><strong>No encontramos avisos con esos criterios</strong><p>Verificá el número buscado, limpiá los filtros o cargá un nuevo aviso.</p>' +
        '<div class="row-actions mt-3" style="justify-content:center"><button class="btn btn-light" type="button" data-action="clear-traza">Ver todos</button>' +
        '<a class="btn btn-primary" href="#/reportar">Cargar aviso</a></div></div>';
      return;
    }
    root.innerHTML = list.map(trackingRow).join("");
    hydratePhotos(root);
  }

  function trackingRow(r) {
    var due = dueInfo(r);
    var thumb = r.photos.length
      ? '<div class="report-thumb">' + photoHtml(r.photos[0]) + (r.photos.length > 1 ? '<span class="thumb-count">' + r.photos.length + " fotos</span>" : "") + "</div>"
      : '<div class="report-thumb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3.5 22 20H2L12 3.5Z"/><path d="M12 9v5M12 17.2h.01"/></svg></div>';
    return '<a class="report-row" href="#/aviso/' + encodeURIComponent(r.code) + '">' + thumb +
      '<div class="report-main"><div class="report-flags"><span class="report-code">' + esc(r.code) + "</span>" +
      badgeType(r.type) + badgeSeverity(r.severity) + (due.tone === "late" ? '<span class="badge b-late">Vencido</span>' : "") + "</div>" +
      '<div class="report-title">' + esc(r.equipment) + (r.location ? ' <span>· ' + esc(r.location) + "</span>" : "") + "</div>" +
      '<div class="report-desc">' + esc(r.description) + "</div>" +
      '<div class="report-who">' + esc(r.employeeName) + " · " + esc(r.shift) + " · " + esc(rel(r.createdAt)) +
      (r.assignedTo ? " · Resp.: " + esc(r.assignedTo) : "") + "</div></div>" +
      '<div class="report-side">' + badgeStatus(r.status) +
      '<span class="sla ' + (due.tone === "late" ? "late" : due.tone === "warn" ? "warn" : "") + '">' + esc(due.text) + "</span>" +
      '<span class="report-open">Ver trazabilidad →</span></div></a>';
  }

  function renderMyReports() {
    var root = $("#my-reports");
    if (!root) return;
    var mine = state.reports.filter(function (r) { return r.employeeId === form.employeeId && form.employeeId; });
    var list = (mine.length ? mine : state.reports).slice(0, 4);
    if (!list.length) { root.innerHTML = ""; return; }
    root.innerHTML = '<p class="mini-line">' + (mine.length ? "Tus avisos en este dispositivo" : "Últimos avisos de este dispositivo") + "</p>" +
      list.map(function (r) {
        var due = dueInfo(r);
        return '<a class="my-report" href="#/aviso/' + encodeURIComponent(r.code) + '">' +
          '<span><span class="report-code">' + esc(r.code) + "</span> " + badgeType(r.type) + "</span>" +
          '<span class="rec-meta">' + esc(r.equipment) + " · " + esc(due.text) + "</span></a>";
      }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* 11. VISTA: SEGUIMIENTO                                              */
  /* ------------------------------------------------------------------ */

  function reportPhotosBlock(report) {
    if (!report.photos.length) return '<div class="photo-empty">Sin evidencia fotográfica adjunta.</div>';
    return '<div class="photos' + (report.photos.length > 1 ? " two" : "") + '">' +
      report.photos.map(function (photo) {
        return '<a class="photo-link" href="#" data-action="open-photo" data-photo-id="' + esc(photo.id) + '" data-inline="' + (photo.inline ? "1" : "") + '">' +
          photoHtml(photo) + "<span>" + (photo.kind === "cierre" ? "Cierre" : "Reporte") + "</span></a>";
      }).join("") + "</div>";
  }

  function timelineEventTitle(ev) {
    if (ev.action === "rechazo" || (ev.action === "estado" && /^Soluci[oó]n rechazada/i.test(ev.note || ""))) {
      return "Resolución rechazada por el operario";
    }
    if (ev.action === "estado") {
      if (ev.toStatus === "en_proceso") return "Trabajando en el aviso / En ejecución";
      if (ev.toStatus === "resuelto") return "Solución informada por el área (pendiente de cierre)";
      if (ev.toStatus === "cerrado") return "Aviso cerrado (conformidad confirmada)";
      if (ev.toStatus === "abierto") return "Aviso reabierto";
    }
    return ACTION_LABEL[ev.action] || ev.action;
  }

  function timelineBlock(report) {
    if (!report.events.length) return '<p class="muted-sm">Sin movimientos registrados.</p>';
    // Mostrar una trazabilidad limpia: creación, evidencia y gestiones reales del área (sin ruido de WhatsApp/importación)
    var visible = report.events.filter(function (ev) {
      return ev.action !== "aviso" && ev.action !== "importado" && ev.action !== "compartido";
    });
    if (!visible.length) visible = report.events.slice();
    var events = visible.slice().sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
    return '<ol class="timeline">' + events.map(function (ev) {
      var isReject = ev.action === "rechazo" || (ev.action === "estado" && /^Soluci[oó]n rechazada/i.test(ev.note || ""));
      return "<li><div class=\"timeline-head\"><strong>" + esc(timelineEventTitle(ev)) + "</strong>" +
        (isReject ? ' <span class="badge b-critica"><i></i>Rechazado · Devuelto</span>' : "") +
        (ev.toStatus && STATUSES[ev.toStatus] ? badgeStatus(ev.toStatus, true) : "") +
        "<time>" + esc(fmtDT(ev.at)) + "</time></div>" +
        (ev.note ? "<p>" + esc(ev.note) + "</p>" : "") +
        "<small>" + esc(ev.author || "Sistema") + " · " + esc(rel(ev.at)) + "</small></li>";
    }).join("") + "</ol>";
  }

  function progressBlock(report) {
    var index = STATUS_ORDER.indexOf(report.status);
    return '<ol class="progress-track">' + STATUS_ORDER.map(function (status, i) {
      var done = index >= i;
      var current = report.status === status;
      return '<li class="' + (done ? "done " : "") + (current ? "current" : "") + '"><b>' + (done ? "✓" : i + 1) + "</b>" +
        esc(STATUSES[status].label) + (current ? '<span class="badge b-neutral">Actual</span>' : "") + "</li>";
    }).join("") + "</ol>";
  }

  function dataList(report) {
    var rows = [
      ["Tipo", TYPES[report.type].label],
      ["Prioridad", SEVERITIES[report.severity].label + " · " + SEVERITIES[report.severity].desc],
      ["Operario", report.employeeName],
      ["Sector / turno", report.operatorSector + " · " + report.shift],
      ["Registrado", fmtDT(report.createdAt)],
      ["Responsable", report.assignedTo || "Sin asignar"],
      ["Última actualización", fmtDT(report.updatedAt)]
    ];
    if (report.phone) rows.push(["Teléfono", report.phone]);
    return '<dl class="data-list">' + rows.map(function (row) {
      return "<div><dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>";
    }).join("") + "</dl>";
  }

  var trackingRetryCode = "";

  function renderTracking(code) {
    var root = $("#aviso-root");
    if (!root) return;
    var cleanCode = String(code || "").trim().toUpperCase();
    var report = getReport(cleanCode);
    if (!report) {
      if (sb && cleanCode && trackingRetryCode !== cleanCode) {
        trackingRetryCode = cleanCode;
        root.innerHTML = '<div class="card card-pad"><h1 class="h2">Cargando aviso…</h1>' +
          '<p class="muted">Consultando <strong>' + esc(cleanCode) + '</strong>…</p></div>';
        sbFetchSingleReport(cleanCode).then(function (found) {
          if (found) {
            renderTracking(cleanCode);
          } else {
            var r = $("#aviso-root");
            if (r && parseHash().view === "aviso") {
              r.innerHTML = '<div class="card card-pad"><h1 class="h2">No encontramos el aviso</h1>' +
                '<p class="muted">Revisá el número (formato PR-2026-0000). Si lo cargó otro celular, pedile el link de seguimiento.</p>' +
                '<div class="row-actions mt-3"><a class="btn btn-primary" href="#/trazabilidad">Volver a Trazabilidad</a>' +
                '<a class="btn btn-light" href="#/reportar">Cargar un aviso</a></div></div>';
            }
          }
        });
        return;
      }
      root.innerHTML = '<div class="card card-pad"><h1 class="h2">No encontramos el aviso</h1>' +
        '<p class="muted">Revisá el número (formato PR-2026-0000). Si lo cargó otro celular, pedile el link de seguimiento.</p>' +
        '<div class="row-actions mt-3"><a class="btn btn-primary" href="#/trazabilidad">Volver a Trazabilidad</a>' +
        '<a class="btn btn-light" href="#/reportar">Cargar un aviso</a></div></div>';
      return;
    }
    trackingRetryCode = "";
    var due = dueInfo(report);
    var s = session();
    root.innerHTML =
      '<a class="link-arrow" href="#/trazabilidad">← Volver a Trazabilidad</a>' +
      '<div class="detail-head mt-3"><div><div class="detail-flags">' + badgeType(report.type) + badgeSeverity(report.severity) + badgeStatus(report.status) +
      (report.whatsappSentAt ? '<span class="badge b-wa">WhatsApp avisado</span>' : "") + "</div>" +
      '<h1>' + esc(report.code) + "</h1>" +
      '<p class="muted">' + esc(report.equipment) + (report.location ? " · " + esc(report.location) : "") + "</p></div>" +
      '<div class="sla-box ' + due.tone + '">' + esc(due.text) + "<span>Plazo: " + esc(fmtDT(report.dueAt)) + "</span></div></div>" +
      '<div class="detail-grid"><div class="detail-stack">' +
      '<section class="card card-pad"><h2 class="h4">Descripción del evento</h2>' +
      '<div class="event-desc-box">' + esc(report.description) + "</div>" +
      (report.resolution ? '<div class="note note-ok mt-3"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.3 2.5 2.5 4.5-5"/></svg><span><strong>' + (report.status === "resuelto" ? "Solución informada por el área:" : "Resolución / Cierre:") + "</strong> " + esc(report.resolution) + (report.resolvedAt ? "<br />Fecha: " + esc(fmtDT(report.resolvedAt)) : "") + "</span></div>" : "") +
      (report.status === "resuelto"
        ? '<div class="card card-pad mt-3" style="background:var(--concrete-50);border:1.5px solid var(--safety-400)">' +
          '<h3 class="h4">Validación del operario · Cierre definitivo</h3>' +
          '<p class="muted-sm mt-1">El área indicó que el problema fue solucionado. Si sos <strong>' + esc(report.employeeName) + '</strong>, ingresá tu legajo para confirmar el cierre o reabrir el aviso si el problema continúa.</p>' +
          '<div class="field mt-2"><label for="op-close-legajo">Tu número de Legajo <b>*</b></label>' +
          '<div class="pwd-wrap"><input id="op-close-legajo" type="password" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="Ingresá tu legajo para validar" />' + pwdToggleBtn("op-close-legajo") + '</div></div>' +
          '<div class="field mt-2"><label for="op-close-note">Observación <span class="opt">(opcional al confirmar · obligatoria si rechazás)</span></label>' +
          '<textarea id="op-close-note" rows="2" maxlength="1000" placeholder="Ej.: Verificado en línea, quedó funcionando bien / Sigue perdiendo aceite..."></textarea></div>' +
          '<div class="row-actions mt-3">' +
          '<button class="btn btn-primary" type="button" data-action="op-approve-close" data-code="' + esc(report.code) + '">✓ Confirmar solución y Cerrar aviso</button>' +
          '<button class="btn btn-danger" type="button" data-action="op-reject-close" data-code="' + esc(report.code) + '">↩ No está resuelto (Reabrir)</button>' +
          "</div></div>"
        : "") +
      '<p class="label" style="margin-top:14px">Evidencia fotográfica</p>' + reportPhotosBlock(report) + "</section>" +
      '<section class="card card-pad"><h2 class="h4">Trazabilidad del aviso</h2>' +
      '<p class="muted-sm">Seguimiento del aviso desde su carga hasta el cierre por el área responsable.</p>' + timelineBlock(report) + "</section>" +
      "</div><aside class=\"detail-stack\">" +
      '<section class="card card-pad"><h2 class="h4">Estado del circuito</h2>' + progressBlock(report) + "</section>" +
      '<section class="card card-pad"><h2 class="h4">Datos del aviso</h2>' + dataList(report) + "</section>" +
      '<section class="card card-pad"><h2 class="h4">Gestión del área</h2>' +
      (Array.isArray(report.recipients) && report.recipients.length
        ? '<p class="muted-sm mt-2">Enviado a: <strong>' + report.recipients.map(function (r) { return esc(r.name); }).join(", ") + "</strong></p>"
        : '<p class="muted-sm mt-2">Área responsable: <strong>' + esc(TYPES[report.type].label) + "</strong></p>") +
      '<div class="mt-3">' + (s
        ? (canManage(report.type)
          ? '<a class="btn btn-dark btn-block" href="#/panel/' + encodeURIComponent(report.code) + '">Gestionar este aviso</a>'
          : '<div class="locked-note">Tu rol (' + esc(ROLES[s.role].label) + ") no puede gestionar avisos de " + esc(TYPES[report.type].label) + ". Solo el área correspondiente o el Administrador pueden gestionarlo.</div>")
        : '<a class="btn btn-light btn-block" href="#/login">Ingresar al panel de gestión</a>') + "</div></section>" +
      "</aside></div>";
    hydratePhotos(root);
  }

  /* ------------------------------------------------------------------ */
  /* 12. VISTA: LOGIN                                                    */
  /* ------------------------------------------------------------------ */

  var loginRole = "admin";

  function renderLogin() {
    var root = $("#role-cards");
    if (!root) return;
    root.innerHTML = ROLE_ORDER.map(function (key) {
      return '<button class="role-card' + (key === loginRole ? " on" : "") + '" type="button" data-role="' + key + '" aria-pressed="' + (key === loginRole) + '">' +
        "<b>" + esc(ROLES[key].label) + "</b><small>" + esc(ROLES[key].desc) + "</small></button>";
    }).join("");
    if ($("#login-error")) { $("#login-error").textContent = ""; $("#login-error").classList.remove("visible"); }
    if ($("#login-pin")) $("#login-pin").value = "";
  }

  function validateRolePassword(pwd) {
    var clean = String(pwd || "").trim();
    if (clean.length <= 6) {
      return "Debe tener más de 6 caracteres (mínimo 7).";
    }
    if (!/[A-ZÁÉÍÓÚÑ]/.test(clean)) {
      return "Debe incluir al menos una letra mayúscula.";
    }
    if (!/\d/.test(clean)) {
      return "Debe incluir al menos un número.";
    }
    return "";
  }

  function doLogin() {
    var username = (loginRole || "admin").trim().toLowerCase();
    var pin = (($("#login-pin") || {}).value || "").trim();
    var errorEl = $("#login-error");
    var submitBtn = $("#login-form button[type='submit']");

    function showLoginError(msg) {
      if (submitBtn) submitBtn.disabled = false;
      if (errorEl) {
        errorEl.textContent = msg || "Contraseña incorrecta.";
        errorEl.classList.add("visible");
      }
    }

    if (!pin) {
      showLoginError("Ingresá la contraseña del panel.");
      return;
    }
    if (!sb) {
      showLoginError("Sin conexión al servidor de autenticación (Supabase). Verificá tu red.");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    sb.rpc("rpc_login", { p_username: username, p_password: pin }).then(function (res) {
      if (res.error || !res.data || !res.data.ok || !res.data.token || !res.data.user) {
        showLoginError((res.data && res.data.error) || (res.error && res.error.message) || "Contraseña incorrecta.");
        return;
      }
      if (submitBtn) submitBtn.disabled = false;
      if ($("#login-pin")) $("#login-pin").value = "";
      login(res.data.token, res.data.user, res.data.expires_at);
      toast("Bienvenido: " + (res.data.user.display_name || ROLES[res.data.user.role].label), "ok");
      location.hash = "#/panel";
      if (res.data.user.must_change_password) {
        setTimeout(function () { openChangeMyPinModal(true); }, 200);
      }
    }).catch(function () {
      showLoginError("Error de conexión con el servidor. Intentá nuevamente.");
    });
  }

  function openChangeMyPinModal(forced) {
    var s = session();
    if (!s || !s.token) return;
    var roleLabel = s.displayName || ROLES[s.role].label;
    openModal({
      title: (forced ? "Cambio obligatorio de clave · " : "Cambiar contraseña · ") + roleLabel,
      body: '<p>' + (forced ? 'Estás usando una contraseña temporal. Por seguridad, definí tu nueva contraseña personal.' : 'Definí una nueva contraseña para <strong>' + esc(roleLabel) + '</strong>.') + '</p>' +
        '<div class="field mt-3"><label for="modal-curr-pin">Contraseña actual</label>' +
        '<div class="pwd-wrap"><input id="modal-curr-pin" type="password" maxlength="64" autocomplete="current-password" placeholder="Tu contraseña actual" />' + pwdToggleBtn("modal-curr-pin") + '</div></div>' +
        '<div class="field mt-2"><label for="modal-new-pin">Nueva contraseña</label>' +
        '<div class="pwd-wrap"><input id="modal-new-pin" type="password" maxlength="64" autocomplete="new-password" placeholder="Ej.: Planta2026" />' + pwdToggleBtn("modal-new-pin") + '</div>' +
        '<small class="help">Debe tener más de 6 caracteres, al menos 1 mayúscula y 1 número.</small></div>' +
        '<div class="field mt-2"><label for="modal-new-pin-2">Repetir nueva contraseña</label>' +
        '<div class="pwd-wrap"><input id="modal-new-pin-2" type="password" maxlength="64" autocomplete="new-password" placeholder="Repetí la nueva contraseña" />' + pwdToggleBtn("modal-new-pin-2") + '</div>' +
        '<small class="error" id="modal-pin-error"></small></div>',
      confirmText: "Guardar contraseña",
      onConfirm: function () {
        var currInp = $("#modal-curr-pin");
        var newInp = $("#modal-new-pin");
        var repInp = $("#modal-new-pin-2");
        var errEl = $("#modal-pin-error");
        var currVal = ((currInp || {}).value || "").trim();
        var newVal = ((newInp || {}).value || "").trim();
        var repVal = ((repInp || {}).value || "").trim();

        function failModal(msg, targetInp) {
          if (errEl) { errEl.textContent = msg; errEl.classList.add("visible"); }
          if (targetInp) { targetInp.classList.add("invalid"); targetInp.focus(); }
          toast(msg, "error");
        }

        if (!currVal) { failModal("Ingresá tu contraseña actual.", currInp); return false; }
        var msg = validateRolePassword(newVal);
        if (msg) { failModal(msg, newInp); return false; }
        if (newVal !== repVal) { failModal("Las contraseñas nuevas no coinciden.", repInp); return false; }
        if (!sb) { failModal("Sin conexión con Supabase.", newInp); return false; }

        sb.rpc("rpc_change_own_password", {
          p_token: s.token,
          p_current_password: currVal,
          p_new_password: newVal
        }).then(function (res) {
          if (res.error || !res.data || !res.data.ok) {
            toast((res.data && res.data.error) || "No se pudo cambiar la contraseña.", "error");
            return;
          }
          var updatedUser = Object.assign({}, s.user, { must_change_password: false });
          login(s.token, updatedUser, s.exp);
          toast("Contraseña actualizada de forma segura.", "ok");
        });
        return true;
      }
    });
    setTimeout(function () {
      var inp = $("#modal-curr-pin");
      if (inp) inp.focus();
    }, 60);
  }

  /* ------------------------------------------------------------------ */
  /* 13. VISTA: PANEL                                                    */
  /* ------------------------------------------------------------------ */

  var filters = { q: "", type: "", status: "", severity: "", equipment: "", overdue: false };

  function initPanelSelects() {
    var typeSel = $("#f-filter-type");
    if (typeSel) {
      typeSel.innerHTML = '<option value="">Todos los tipos</option>' + Object.keys(TYPES).map(function (k) {
        return '<option value="' + k + '">' + esc(TYPES[k].label) + "</option>";
      }).join("");
    }
    var statusSel = $("#f-filter-status");
    if (statusSel) {
      statusSel.innerHTML = '<option value="">Todos los estados</option>' + STATUS_ORDER.map(function (k) {
        return '<option value="' + k + '">' + esc(STATUSES[k].label) + "</option>";
      }).join("");
    }
    var sevSel = $("#f-filter-severity");
    if (sevSel) {
      sevSel.innerHTML = '<option value="">Toda prioridad</option>' + Object.keys(SEVERITIES).map(function (k) {
        return '<option value="' + k + '">' + esc(SEVERITIES[k].label) + "</option>";
      }).join("");
    }
    var eqSel = $("#f-filter-equipment");
    if (eqSel) {
      eqSel.innerHTML = '<option value="">Todos los equipos</option>' + ALL_EQUIPMENT.map(function (e) {
        return '<option value="' + esc(e) + '">' + esc(e) + "</option>";
      }).join("");
    }
  }

  function filterReports() {
    return state.reports.filter(function (r) {
      if (filters.type && r.type !== filters.type) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.severity && r.severity !== filters.severity) return false;
      if (filters.equipment && r.equipment !== filters.equipment) return false;
      if (filters.overdue) {
        var open = r.status === "abierto" || r.status === "en_proceso";
        if (!open || new Date(r.dueAt).getTime() >= Date.now()) return false;
      }
      if (filters.q) {
        var q = filters.q.toLowerCase();
        var haystack = [r.code, r.equipment, r.location, r.description, r.employeeName, r.employeeId, r.assignedTo].join(" ").toLowerCase();
        if (haystack.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }

  function renderPanel() {
    var s = session();
    var roleNote = $("#panel-role-note");
    if (roleNote && s) {
      var managed = ROLES[s.role].types === "all" ? "todos los tipos de aviso" : ROLES[s.role].types.map(function (t) { return TYPES[t].label; }).join(", ");
      var adminBtn = isAdmin()
        ? '<a class="btn btn-primary btn-sm" href="#/config">⚙ Configuración (Admin)</a>'
        : "";
      var mustChangeBadge = s.mustChangePassword ? ' <span class="badge b-critica">Clave temporal · cambiála</span>' : "";
      roleNote.hidden = false;
      roleNote.innerHTML =
        '<div class="role-bar-text">Sesión: <b>' + esc(s.displayName || ROLES[s.role].label) + "</b> (" + esc(ROLES[s.role].label) + ")" + mustChangeBadge + " · podés gestionar avisos de " + esc(managed) + ".</div>" +
        '<div class="role-bar-actions">' +
        adminBtn +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="change-my-pin">🔑 Mi contraseña</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-action="logout">Cambiar de usuario</button>' +
        "</div>";
    }

    var data = stats();
    var kpis = [
      { label: "Pendientes de cierre", value: data.active, hint: data.byStatus.abierto + " abiertos · " + data.byStatus.en_proceso + " en proceso", tone: "", href: "" },
      { label: "Fuera de plazo", value: data.overdue, hint: "Escalar en la reunión de turno", tone: data.overdue ? "is-danger" : "is-ok", href: "" },
      { label: "Resueltos (30 días)", value: data.resolved30, hint: "Cierre promedio: " + (data.avgHours === null ? "sin datos" : data.avgHours + " h"), tone: "is-ok", href: "" },
      { label: "Derivados por WhatsApp", value: data.whatsapp, hint: data.total + " avisos registrados", tone: "", href: "" }
    ];
    var kpiRoot = $("#panel-kpis");
    if (kpiRoot) {
      kpiRoot.innerHTML = kpis.map(function (k) {
        return '<div class="kpi-card ' + k.tone + '"><small>' + esc(k.label) + "</small><b>" + esc(k.value) + "</b><span>" + esc(k.hint) + "</span></div>";
      }).join("");
    }

    var analysisRoot = $("#panel-analysis");
    if (analysisRoot) {
      var typeColors = { mantenimiento: "#1d4ed8", "5s": "#0f766e", seguridad: "#c2410c" };
      var typeTotal = Object.keys(data.byType).reduce(function (a, k) { return a + data.byType[k]; }, 0) || 1;
      var sevColors = { baja: "#94a3b8", media: "#0ea5e9", alta: "#f59e0b", critica: "#dc2626" };
      var sevTotal = Object.keys(data.bySeverity).reduce(function (a, k) { return a + data.bySeverity[k]; }, 0) || 1;
      var typeBars = Object.keys(data.byType).map(function (k) { return '<span style="width:' + (data.byType[k] / typeTotal) * 100 + "%;background:" + typeColors[k] + '"></span>'; }).join("");
      var sevBars = Object.keys(data.bySeverity).map(function (k) { return '<span style="width:' + (data.bySeverity[k] / sevTotal) * 100 + "%;background:" + sevColors[k] + '"></span>'; }).join("");
      analysisRoot.innerHTML =
        '<div class="analysis-card"><h3>Avisos por tipo (90 días)</h3><div class="bar">' + typeBars + "</div><ul class=\"legend\">" +
        Object.keys(data.byType).map(function (k) {
          return "<li><span><i style=\"background:" + typeColors[k] + '"></i>' + esc(TYPES[k].short) + "</span><b>" + data.byType[k] + "<em>" + Math.round((data.byType[k] / typeTotal) * 100) + "%</em></b></li>";
        }).join("") + "</ul></div>" +
        '<div class="analysis-card"><h3>Prioridad de los avisos</h3><div class="bar">' + sevBars + "</div><ul class=\"legend\">" +
        Object.keys(data.bySeverity).map(function (k) {
          return "<li><span><i style=\"background:" + sevColors[k] + '"></i>' + esc(SEVERITIES[k].label) + "</span><b>" + data.bySeverity[k] + "</b></li>";
        }).join("") + '</ul><p class="mini-line">Crítica vence en 8 h</p></div>' +
        '<div class="analysis-card"><h3>Alertas de recurrencia</h3>' +
        (data.recurring.length
          ? '<ul class="recurrence">' + data.recurring.map(function (r) {
            return '<li><a href="#" data-action="filter-recurrence" data-equipment="' + esc(r.equipment) + '" data-type="' + esc(r.type) + '">' +
              '<div class="rec-eq">' + esc(r.equipment) + '</div><div class="rec-meta">' + r.total + " avisos de " + esc(TYPES[r.type].short) + " abiertos en 30 días</div></a></li>";
          }).join("") + "</ul>"
          : '<p class="muted-sm">Sin equipos con avisos repetidos abiertos en los últimos 30 días.</p>') +
        '<p class="mini-line">Equipos con más avisos</p><ul class="recurrence">' +
        (data.topEquipment.length ? data.topEquipment.map(function (t) {
          return '<li><div style="display:flex;justify-content:space-between;gap:8px"><span class="rec-eq">' + esc(t.equipment) + '</span><b class="rec-meta">' + t.total + "</b></div></li>";
        }).join("") : '<li class="rec-meta">Sin datos todavía.</li>') + "</ul></div>";
    }

    renderPanelList();
  }

  function renderPanelList() {
    var list = filterReports();
    var count = $("#panel-count");
    if (count) count.textContent = list.length + (list.length === 1 ? " aviso" : " avisos") + " con los filtros actuales";

    var quick = $("#panel-quick");
    if (quick) {
      quick.innerHTML = STATUS_ORDER.map(function (k) {
        return '<button class="badge" type="button" data-action="quick-status" data-status="' + k + '">' + esc(STATUSES[k].label) + " " + stats().byStatus[k] + "</button>";
      }).join("");
    }

    var root = $("#panel-list");
    if (!root) return;
    if (!list.length) {
      root.innerHTML = '<div class="empty"><strong>No hay avisos con estos filtros</strong><p>Probá limpiar los filtros o cargar un aviso nuevo.</p>' +
        '<div class="row-actions mt-3" style="justify-content:center"><button class="btn btn-light" type="button" data-action="clear-filters">Ver todos</button>' +
        '<a class="btn btn-primary" href="#/reportar">Cargar aviso</a></div></div>';
      return;
    }
    root.innerHTML = list.map(reportRow).join("");
    hydratePhotos(root);
  }

  function reportRow(r) {
    var due = dueInfo(r);
    var thumb = r.photos.length
      ? '<div class="report-thumb">' + photoHtml(r.photos[0]) + (r.photos.length > 1 ? '<span class="thumb-count">' + r.photos.length + " fotos</span>" : "") + "</div>"
      : '<div class="report-thumb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3.5 22 20H2L12 3.5Z"/><path d="M12 9v5M12 17.2h.01"/></svg></div>';
    return '<a class="report-row" href="#/panel/' + encodeURIComponent(r.code) + '">' + thumb +
      '<div class="report-main"><div class="report-flags"><span class="report-code">' + esc(r.code) + "</span>" +
      badgeType(r.type) + badgeSeverity(r.severity) + (due.tone === "late" ? '<span class="badge b-late">Vencido</span>' : "") + "</div>" +
      '<div class="report-title">' + esc(r.equipment) + (r.location ? ' <span>· ' + esc(r.location) + "</span>" : "") + "</div>" +
      '<div class="report-desc">' + esc(r.description) + "</div>" +
      '<div class="report-who">' + esc(r.employeeName) + " · " + esc(r.shift) + " · " + esc(rel(r.createdAt)) + "</div></div>" +
      '<div class="report-side">' + badgeStatus(r.status) +
      '<span class="sla ' + (due.tone === "late" ? "late" : due.tone === "warn" ? "warn" : "") + '">' + esc(due.text) + "</span>" +
      '<span class="report-open">Gestionar →</span></div></a>';
  }

  /* ------------------------------------------------------------------ */
  /* 14. VISTA: GESTIÓN DEL AVISO                                        */
  /* ------------------------------------------------------------------ */

  var pickedStatus = null;
  var closePhotoData = null;

  function renderGestion(code) {
    var root = $("#gestion-root");
    if (!root) return;
    var report = getReport(code);
    if (!report) {
      root.innerHTML = '<div class="card card-pad"><h1 class="h2">Aviso no encontrado</h1><p class="muted">El aviso ' + esc(code) + " no existe en este dispositivo.</p>" +
        '<a class="btn btn-primary mt-3" href="#/panel">Volver al panel</a></div>';
      return;
    }
    var s = session();
    var allowed = canManage(report.type);
    var due = dueInfo(report);
    var manageStatuses = isAdmin() ? ["abierto", "en_proceso", "resuelto", "cerrado"] : ["abierto", "en_proceso", "resuelto"];
    pickedStatus = (report.status === "cerrado" && !isAdmin()) ? "resuelto" : report.status;
    closePhotoData = null;

    var managePanel = allowed
      ? '<div class="manage-card"><h2>Gestionar aviso</h2><p>' +
        (isAdmin()
          ? "Actualizá el estado, asigná responsable y registrá seguimiento, resolución o cierre."
          : "Actualizá el estado a <strong>En proceso</strong> o <strong>Resuelto</strong>. El cierre definitivo lo confirma el operario con su legajo.") +
        "</p>" +
        '<div class="status-picker" id="status-picker">' + manageStatuses.map(function (k) {
          return '<button type="button" data-action="pick-status" data-status="' + k + '" class="' + (pickedStatus === k ? "on" : "") + '">' + esc(STATUSES[k].label) + "</button>";
        }).join("") + "</div>" +
        '<div class="field mt-2"><label for="g-assignee">Responsable asignado</label>' +
        '<input id="g-assignee" type="text" maxlength="90" placeholder="Ej.: Mantenimiento - José Ríos" value="' + esc(report.assignedTo || "") + '" /></div>' +
        '<div class="field mt-2"><label for="g-note">Comentarios / observaciones <span id="g-note-req" style="color:var(--red-500)" hidden>*</span></label>' +
        '<textarea id="g-note" rows="3" maxlength="2000" placeholder="Ej.: Se revisó el equipo, se pidió repuesto o se completó la reparación..."></textarea></div>' +
        '<div class="field mt-2" id="close-photo-field"><label for="g-photo">Evidencia de cierre / seguimiento (foto)</label>' +
        '<input id="g-photo" type="file" accept="image/*" /></div>' +
        '<div class="field mt-2"><label for="g-author">Tu nombre (firma en bitácora)</label><input id="g-author" type="text" maxlength="90" value="' + esc(ROLES[s.role].label) + '" /></div>' +
        '<button class="btn btn-dark btn-block mt-2" type="button" data-action="save-status" data-code="' + esc(report.code) + '">Guardar gestión</button>' +
        (isAdmin()
          ? '<button class="btn btn-danger btn-block mt-2" type="button" data-action="delete-report" data-code="' + esc(report.code) + '">Eliminar aviso</button>'
          : "") +
        "</div>"
      : '<div class="manage-card"><h2>Solo lectura</h2><div class="locked-note mt-2">Tu rol (' + esc(s ? ROLES[s.role].label : "sin sesión") + ") no puede cerrar avisos de " +
        esc(TYPES[report.type].label) + '. <a href="#" data-action="logout">Cambiar de usuario</a> o pedile al área responsable que lo gestione.</div></div>';

    root.innerHTML =
      '<a class="link-arrow" href="#/panel">← Volver al panel</a>' +
      '<div class="detail-head mt-3"><div><div class="detail-flags">' + badgeType(report.type) + badgeSeverity(report.severity) + badgeStatus(report.status) +
      (report.whatsappSentAt ? '<span class="badge b-wa">WhatsApp avisado</span>' : "") + "</div>" +
      "<h1>" + esc(report.code) + "</h1>" +
      '<p class="muted">' + esc(report.equipment) + (report.location ? " · " + esc(report.location) : "") + " · registrado " + esc(rel(report.createdAt)) + "</p></div>" +
      '<div class="row-actions"><a class="btn btn-light" href="#/aviso/' + encodeURIComponent(report.code) + '">Ver seguimiento</a>' +
      '<div class="sla-box ' + due.tone + '">' + esc(due.text) + "<span>Plazo " + esc(fmtDT(report.dueAt)) + "</span></div></div></div>" +
      '<div class="detail-grid"><div class="detail-stack">' +
      '<section class="card card-pad"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h2 class="h4">Evento reportado</h2>' +
      '<span class="badge b-neutral">Prioridad ' + esc(SEVERITIES[report.severity].label) + " · SLA " + SEVERITIES[report.severity].sla + " h</span></div>" +
      '<div class="event-desc-box">' + esc(report.description) + "</div>" +
      (report.resolution ? '<div class="note note-ok mt-3"><span><strong>Resolución / cierre:</strong> ' + esc(report.resolution) + "</span></div>" : "") +
      '<p class="label" style="margin-top:14px">Evidencia (' + report.photos.length + ")</p>" + reportPhotosBlock(report) + "</section>" +
      '<section class="card card-pad"><h2 class="h4">Bitácora / trazabilidad</h2>' + timelineBlock(report) + "</section>" +
      '<section class="card card-pad"><h2 class="h4">Historial del equipo</h2>' + equipmentHistory(report) + "</section>" +
      "</div><aside class=\"detail-stack\">" +
      managePanel +
      '<section class="card card-pad"><h2 class="h4">Datos del aviso</h2>' + dataList(report) + "</section>" +
      "</aside></div>";

    hydratePhotos(root);
    wireGestion(report);
  }

  function equipmentHistory(report) {
    var others = state.reports.filter(function (r) { return r.equipment === report.equipment && r.code !== report.code; }).slice(0, 5);
    if (!others.length) return '<p class="muted-sm">Es el primer aviso registrado para este equipo.</p>';
    return '<ul class="recurrence">' + others.map(function (r) {
      return '<li><a href="#/panel/' + encodeURIComponent(r.code) + '"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
        '<span><span class="report-code">' + esc(r.code) + "</span> " + badgeType(r.type) + '</span><span class="rec-meta">' + esc(rel(r.createdAt)) + "</span></div>" +
        '<div class="rec-meta" style="margin-top:2px">' + esc(r.description.slice(0, 90)) + "</div></a></li>";
    }).join("") + "</ul>";
  }

  function wireGestion(report) {
    var picker = $("#status-picker");
    if (!picker) return;
    function syncStatusFields() {
      var isClosing = pickedStatus === "cerrado";
      var reqMark = $("#g-note-req");
      if (reqMark) reqMark.hidden = !isClosing;
      $$("#status-picker button").forEach(function (btn) {
        btn.classList.toggle("on", btn.getAttribute("data-status") === pickedStatus);
      });
    }
    picker.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-status]");
      if (!btn) return;
      pickedStatus = btn.getAttribute("data-status");
      syncStatusFields();
    });
    var photoInput = $("#g-photo");
    if (photoInput) {
      photoInput.addEventListener("change", function () {
        var file = photoInput.files && photoInput.files[0];
        if (!file) return;
        compressImage(file).then(function (dataUrl) { closePhotoData = dataUrl; toast("Foto de evidencia lista para guardar.", "ok"); })
          .catch(function (err) { toast(err.message, "error"); });
      });
    }
    syncStatusFields();
  }

  function operatorConfirmClose(code, approve) {
    var report = getReport(code);
    if (!report) return;
    var legajo = (($("#op-close-legajo") || {}).value || "").trim();
    var note = (($("#op-close-note") || {}).value || "").trim();
    if (!legajo) {
      toast("Ingresá tu número de legajo para validar.", "error");
      if ($("#op-close-legajo")) $("#op-close-legajo").focus();
      return;
    }
    if (!approve && note.length < 5) {
      toast("Indicá brevemente por qué no quedó resuelto (mínimo 5 caracteres).", "error");
      if ($("#op-close-note")) $("#op-close-note").focus();
      return;
    }
    if (!sb) { toast("Se requiere conexión con Supabase para validar el cierre.", "error"); return; }

    var btns = $$('[data-action="op-approve-close"], [data-action="op-reject-close"]');
    btns.forEach(function (b) { b.disabled = true; });

    sb.rpc("rpc_operator_confirm_close", {
      p_code: report.code,
      p_employee_id: legajo,
      p_approve: !!approve,
      p_note: note
    }).then(function (res) {
      btns.forEach(function (b) { b.disabled = false; });
      if (res.error || !res.data || !res.data.ok) {
        toast((res.data && res.data.error) || "No se pudo validar el cierre. Revisá tu legajo.", "error");
        return;
      }
      var newStatus = res.data.status || (approve ? "cerrado" : "en_proceso");
      var author = report.employeeName + " (Operario)";
      var evNote = approve
        ? (note ? "Conformidad del operario: " + note : "El operario verificó la solución y confirmó el cierre definitivo.")
        : ("Motivo del rechazo: " + note);
      updateReport(report.code, {
        status: newStatus,
        resolvedAt: approve ? (res.data.resolved_at || report.resolvedAt || iso(new Date())) : null
      }, {
        action: approve ? "estado" : "rechazo",
        author: author,
        toStatus: newStatus,
        note: evNote
      });
      renderTracking(report.code);
      toast(approve ? "Aviso cerrado con tu conformidad." : "Aviso reabierto y devuelto al área.", approve ? "ok" : "warn");
      fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: report.code, action: "updated" })
      }).catch(function () {});
    });
  }

  function saveStatus(code) {
    var report = getReport(code);
    if (!report) return;
    if (!canManage(report.type)) { toast("Tu rol no puede gestionar este tipo de aviso.", "error"); return; }
    var s = session();
    var author = (($("#g-author") || {}).value || (s ? s.displayName : "") || ROLES[s.role].label).trim();
    var assignedTo = (($("#g-assignee") || {}).value || "").trim();
    var note = (($("#g-note") || {}).value || "").trim();
    var isClosing = pickedStatus === "cerrado" || pickedStatus === "resuelto";

    if (isClosing && note.length < 5 && String(report.resolution || "").trim().length < 5) {
      toast("Describí la acción realizada u observación para cerrar el aviso.", "error");
      return;
    }

    var statusChanged = pickedStatus !== report.status;
    var assigneeChanged = assignedTo !== (report.assignedTo || "");
    if (!statusChanged && !assigneeChanged && !note && !closePhotoData) {
      toast("No realizaste ningún cambio para guardar.", "warn");
      return;
    }

    var btn = $('[data-action="save-status"]');
    if (btn) btn.disabled = true;

    sbManageReport(report.code, pickedStatus, assignedTo, note, author).then(function (res) {
      if (btn) btn.disabled = false;
      if (!res || !res.ok) {
        toast((res && res.error) || "No autorizado o sin conexión con el servidor.", "error");
        if (res && /sesi[oó]n|autorizad/i.test(res.error || "")) validateSessionOnServer();
        return;
      }

      var patch = { status: pickedStatus, assignedTo: assignedTo };
      var parts = [];
      if (assigneeChanged) parts.push(assignedTo ? "Responsable: " + assignedTo : "Se quitó el responsable");
      if (isClosing) {
        patch.resolution = note || report.resolution || "";
        patch.resolvedAt = res.resolved_at || report.resolvedAt || iso(new Date());
        if (note) parts.push("Cierre: " + note);
      } else {
        patch.resolvedAt = null;
        if (note) parts.push(note);
      }

      var evAction = statusChanged ? "estado" : (assigneeChanged && !note ? "asignacion" : "comentario");
      var event = {
        action: evAction,
        author: author,
        toStatus: statusChanged ? pickedStatus : null,
        note: parts.join(" · ")
      };

      if (closePhotoData) {
        var photoId = "ph-" + uid();
        var photoDataToUpload = closePhotoData;
        sbResolveReportId(report.code).then(function (rId) {
          return sbUploadPhoto(rId, report.code, photoId, "cierre", photoDataToUpload);
        }).then(function (uploaded) {
          if (uploaded) {
            report.photos.push({ id: photoId, kind: "cierre", caption: "Evidencia de cierre" });
            addEvent(report, "evidencia", author, "Se adjuntó foto de evidencia de cierre.", null);
            idbPut(photoId, photoDataToUpload);
          }
          updateReport(code, patch, event);
          renderGestion(code);
          toast(uploaded ? "Gestión y foto guardadas." : "Gestión guardada (error al subir foto).", uploaded ? "ok" : "warn");
          fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: report.code, action: "updated" })
          }).catch(function () {});
        });
        return;
      }

      updateReport(code, patch, event);
      renderGestion(code);
      toast("Gestión guardada: " + STATUSES[pickedStatus].label, "ok");
      fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: report.code, action: "updated" })
      }).catch(function () {});
    });
  }

  function saveAssign(code) {
    var report = getReport(code);
    if (!report) return;
    if (!canManage(report.type)) { toast("Tu rol no puede gestionar este aviso.", "error"); return; }
    var assignedTo = ($("#g-assignee") || {}).value || "";
    var note = ($("#g-assign-note") || {}).value || "";
    var author = ($("#g-author") || {}).value || ROLES[session().role].label;
    sbManageReport(report.code, report.status, assignedTo, note, author).then(function (res) {
      if (!res || !res.ok) { toast((res && res.error) || "No autorizado.", "error"); return; }
      updateReport(code, { assignedTo: assignedTo }, {
        action: "asignacion",
        author: author,
        note: assignedTo ? "Responsable asignado: " + assignedTo + (note ? " · " + note : "") : "Se quitó el responsable asignado."
      });
      renderGestion(code);
      toast("Responsable actualizado.", "ok");
    });
  }

  function saveComment(code) {
    var report = getReport(code);
    if (!report) return;
    var comment = ($("#g-comment") || {}).value || "";
    if (comment.trim().length < 3) { toast("Escribí el comentario.", "error"); return; }
    var author = ($("#g-author") || {}).value || (session() ? ROLES[session().role].label : "Sector");
    sbManageReport(report.code, report.status, report.assignedTo || "", comment, author).then(function (res) {
      if (!res || !res.ok) { toast((res && res.error) || "No autorizado.", "error"); return; }
      updateReport(code, {}, { action: "comentario", author: author, note: comment });
      renderGestion(code);
      toast("Comentario agregado a la bitácora.", "ok");
    });
  }

  function deleteReport(code) {
    if (!isAdmin()) { toast("Solo el Administrador puede eliminar avisos.", "error"); return; }
    var report = getReport(code);
    if (!report) return;
    openModal({
      title: "Eliminar aviso " + report.code,
      body: "<p>Se va a eliminar <strong>por completo</strong> el aviso <strong>" + esc(report.code) + "</strong> (registro, bitácora y fotos en Supabase Storage). Esta acción no se puede deshacer.</p>",
      confirmText: "Eliminar todo",
      danger: true,
      onConfirm: function () {
        sbDeleteReport(report.code).then(function (res) {
          if (!res || !res.ok) {
            toast((res && res.error) || "No autorizado para eliminar.", "error");
            return;
          }
          report.photos.forEach(function (p) { if (p.id) idbDel(p.id); });
          state.reports = state.reports.filter(function (r) { return r.code !== report.code; });
          saveState();
          toast("Aviso y fotos eliminados por completo.", "ok");
          location.hash = "#/panel";
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 15. VISTA: QR                                                       */
  /* ------------------------------------------------------------------ */

  function qrSrc(url, size) {
    return "https://api.qrserver.com/v1/create-qr-code/?size=" + (size || 320) + "x" + (size || 320) + "&margin=10&data=" + encodeURIComponent(url);
  }

  function renderQR() {
    var base = appBaseUrl();
    var reportUrl = base ? base + "#/reportar" : "";
    if ($("#qr-base-url")) $("#qr-base-url").textContent = reportUrl || "Publicá la app para obtener la URL definitiva";
    if ($("#qr-poster-url")) $("#qr-poster-url").textContent = reportUrl || "—";
    var img = $("#qr-poster-img");
    if (img) {
      if (reportUrl) img.src = qrSrc(reportUrl, 360);
      else img.removeAttribute("src");
    }
    if (!base) toast("Abrí la app desde su URL publicada para que el QR funcione.", "warn");

    var grid = $("#qr-equipment-grid");
    if (grid) {
      grid.innerHTML = QR_EQUIPMENT.map(function (equipment) {
        var url = reportUrl ? reportUrl + "?equipo=" + encodeURIComponent(equipment) : "";
        return '<div class="qr-item">' +
          (url ? '<img loading="lazy" src="' + qrSrc(url, 240) + '" alt="QR para ' + esc(equipment) + '" />' : '<div style="height:110px;display:grid;place-items:center;color:var(--concrete-400);font-size:11px">Sin URL</div>') +
          "<strong>" + esc(equipment) + "</strong>" +
          '<div class="qr-actions">' +
          (url ? '<a class="btn btn-light btn-sm" href="' + qrSrc(url, 520) + '" download="qr-' + esc(equipment.replace(/\s+/g, "-").toLowerCase()) + '.png" target="_blank" rel="noopener">PNG</a>' +
            '<button class="btn btn-light btn-sm" type="button" data-action="copy-url" data-url="' + esc(url) + '">Link</button>' : "") +
          "</div></div>";
      }).join("");
    }

    var tips = $("#qr-tips");
    if (tips) {
      tips.innerHTML = [
        { t: "Laminá el póster", d: "El sector tiene polvo y humedad. Plastificá la hoja antes de pegarla." },
        { t: "Altura de lectura", d: "Pegalo a la altura de los ojos, cerca del tablero del turno." },
        { t: "Probalo en el turno", d: "Escaneá el QR delante del operario y mostrale el flujo una vez." }
      ].map(function (tip) {
        return '<div class="card card-pad"><strong style="font-size:12.5px">' + esc(tip.t) + '</strong><p class="muted-sm">' + esc(tip.d) + "</p></div>";
      }).join("");
    }
  }

  /* ------------------------------------------------------------------ */
  /* 16. VISTA: CONFIGURACIÓN                                            */
  /* ------------------------------------------------------------------ */

  function populateSupAreaSelect() {
    var sel = $("#sup-area");
    if (!sel) return;
    var current = sel.value;
    var opts = getAllAreaOptions();
    sel.innerHTML = opts.map(function (o) {
      return '<option value="' + esc(o.id) + '">' + esc(o.label) + "</option>";
    }).join("");
    if (current && opts.some(function (o) { return o.id === current; })) sel.value = current;
  }

  function renderCustomAreasList() {
    var root = $("#custom-areas-list");
    if (!root) return;
    var customs = state.settings.customAreas || [];
    if (!customs.length) { root.innerHTML = ""; return; }
    root.innerHTML = customs.map(function (c) {
      return '<span class="badge b-neutral" style="padding:4px 9px;gap:6px">' + esc(c.label) +
        ' <button type="button" data-remove-area="' + esc(c.id) + '" style="border:0;background:transparent;cursor:pointer;font-weight:800;color:var(--red-500);padding:0 2px" aria-label="Quitar rol">×</button></span>';
    }).join("");
  }

  var adminUsersCache = [];

  function addCustomArea(event) {
    if (event) event.preventDefault();
    if (!isAdmin()) { toast("Solo el Administrador puede crear categorías.", "error"); return; }
    var s = session();
    var input = $("#custom-area-name");
    var label = ((input || {}).value || "").trim();
    if (label.length < 3) { toast("Escribí el nombre del nuevo rol o categoría.", "error"); return; }
    if (!Array.isArray(state.settings.customAreas)) state.settings.customAreas = [];
    var exists = state.settings.customAreas.some(function (c) { return c.label.toLowerCase() === label.toLowerCase(); });
    if (exists) { toast("Esa categoría ya existe.", "warn"); return; }
    var newId = "cat-" + uid();
    if (!sb || !s || !s.token) { toast("Se requiere sesión activa en Supabase.", "error"); return; }
    sb.rpc("rpc_admin_upsert_custom_area", {
      p_token: s.token,
      p_id: newId,
      p_label: label
    }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        toast((res.data && res.data.error) || "Error al guardar rol en Supabase.", "error");
        return;
      }
      state.settings.customAreas.push({ id: newId, label: label });
      saveState();
      if (input) input.value = "";
      populateSupAreaSelect();
      if ($("#sup-area")) $("#sup-area").value = newId;
      renderCustomAreasList();
      toast("Rol guardado: " + label, "ok");
    });
  }

  function renderSupervisorsList() {
    var root = $("#supervisors-list");
    if (!root) return;
    var sups = state.settings.supervisors || [];
    if (!sups.length) {
      root.innerHTML = '<div class="empty" style="padding:20px"><strong style="font-size:13px">Todavía no hay supervisores cargados</strong><p>Agregá arriba los números o correos de Mantenimiento, Producción (5S), Seguridad e Higiene o los roles personalizados que crees.</p></div>';
      return;
    }

    var byArea = {};
    sups.forEach(function (s) {
      var aKey = s.area || "mantenimiento";
      if (!byArea[aKey]) byArea[aKey] = [];
      byArea[aKey].push(s);
    });

    var order = ["mantenimiento", "5s", "seguridad"];
    (state.settings.customAreas || []).forEach(function (a) {
      if (order.indexOf(a.id) === -1) order.push(a.id);
    });
    Object.keys(byArea).forEach(function (k) {
      if (order.indexOf(k) === -1) order.push(k);
    });

    root.innerHTML = order.filter(function (k) { return byArea[k] && byArea[k].length; }).map(function (areaId) {
      var areaInfo = getAreaInfo(areaId);
      var group = byArea[areaId];
      var itemsHtml = group.map(function (s) {
        var contactParts = [s.shift || "Todos los turnos"];
        if (s.phone) contactParts.push("WhatsApp: +" + s.phone);
        if (s.email) contactParts.push("Email: " + s.email);
        return '<div class="sup-item">' +
          '<div class="sup-item-main"><strong>' + esc(s.name) + '</strong>' +
          "<small>" + esc(contactParts.join(" · ")) + "</small></div>" +
          '<div class="user-item-actions">' +
          '<button class="btn btn-light btn-sm" type="button" data-edit-sup="' + esc(s.id) + '">Editar</button>' +
          '<button class="btn btn-danger btn-sm" type="button" data-remove-sup="' + esc(s.id) + '">Quitar</button>' +
          "</div></div>";
      }).join("");

      return '<details class="sup-group" open>' +
        '<summary><span><span class="badge ' + areaInfo.badge + '">' + esc(areaInfo.label) + '</span> ' +
        group.length + (group.length === 1 ? " supervisor" : " supervisores") + '</span>' +
        '<span class="rec-acc-arrow" aria-hidden="true">▾</span></summary>' +
        '<div class="sup-group-list">' + itemsHtml + '</div></details>';
    }).join("");
  }

  function addSupervisor(event) {
    if (event) event.preventDefault();
    if (!isAdmin()) { toast("Solo el Administrador puede agregar supervisores.", "error"); return; }
    var s = session();
    var name = (($("#sup-name") || {}).value || "").trim();
    var phone = (($("#sup-phone") || {}).value || "").replace(/[^\d]/g, "");
    var email = (($("#sup-email") || {}).value || "").trim().toLowerCase();
    var area = (($("#sup-area") || {}).value || "mantenimiento");
    var shift = (($("#sup-shift") || {}).value || "Todos los turnos");
    if (name.length < 3) { toast("Ingresá el nombre o cargo del supervisor.", "error"); return; }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      toast("Ingresá un correo electrónico válido.", "error");
      return;
    }
    if (phone.length < 8 && !email) {
      toast("Ingresá un número de WhatsApp válido o un correo electrónico.", "error");
      return;
    }
    if (!Array.isArray(state.settings.supervisors)) state.settings.supervisors = [];
    if (!sb || !s || !s.token) { toast("Se requiere sesión activa en Supabase.", "error"); return; }
    var newSup = { id: "sup-" + uid(), name: name, area: area, shift: shift, phone: phone, email: email };
    sb.rpc("rpc_admin_upsert_supervisor", {
      p_token: s.token,
      p_id: newSup.id,
      p_name: newSup.name,
      p_area: newSup.area,
      p_shift: newSup.shift,
      p_phone: newSup.phone,
      p_email: newSup.email
    }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        toast((res.data && res.data.error) || "Error al guardar supervisor en Supabase.", "error");
        return;
      }
      state.settings.supervisors.push(newSup);
      saveState();
      if ($("#sup-name")) $("#sup-name").value = "";
      if ($("#sup-phone")) $("#sup-phone").value = "";
      if ($("#sup-email")) $("#sup-email").value = "";
      renderSupervisorsList();
      renderConfig();
      toast("Supervisor agregado: " + name, "ok");
    });
  }

  function openEditSupervisorModal(supId) {
    if (!isAdmin()) { toast("Solo el Administrador puede editar supervisores.", "error"); return; }
    var sup = (state.settings.supervisors || []).filter(function (s) { return s.id === supId; })[0];
    var s = session();
    if (!sup || !sb || !s || !s.token) return;

    var baseAreas = [
      { id: "mantenimiento", label: "Mantenimiento" },
      { id: "5s", label: "Producción (5S)" },
      { id: "seguridad", label: "Seguridad e Higiene" }
    ];
    var allAreas = baseAreas.concat(state.settings.customAreas || []);
    var areaOptions = allAreas.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (sup.area === a.id ? " selected" : "") + ">" + esc(a.label) + "</option>";
    }).join("");

    var shifts = ["Todos los turnos", "Turno Mañana", "Turno Tarde", "Turno Noche", "Turno Central"];
    var shiftOptions = shifts.map(function (sh) {
      return '<option value="' + esc(sh) + '"' + ((sup.shift || "Todos los turnos") === sh ? " selected" : "") + ">" + esc(sh) + "</option>";
    }).join("");

    openModal({
      title: "Editar receptor · " + sup.name,
      body:
        '<div class="field"><label for="modal-sup-name">Nombre y apellido / Cargo</label>' +
        '<input id="modal-sup-name" type="text" maxlength="70" value="' + esc(sup.name) + '" /></div>' +
        '<div class="field mt-2"><label for="modal-sup-area">Área / Rol</label>' +
        '<select id="modal-sup-area">' + areaOptions + "</select></div>" +
        '<div class="field mt-2"><label for="modal-sup-phone">Número de WhatsApp <span class="opt">(sin + ni espacios)</span></label>' +
        '<input id="modal-sup-phone" type="tel" inputmode="tel" maxlength="24" value="' + esc(sup.phone || "") + '" placeholder="Ej.: 5492645550101" /></div>' +
        '<div class="field mt-2"><label for="modal-sup-email">Correo electrónico <span class="opt">(para aviso vía Resend)</span></label>' +
        '<input id="modal-sup-email" type="email" maxlength="120" value="' + esc(sup.email || "") + '" placeholder="Ej.: jperez@sanlorenzo.com" /></div>' +
        '<div class="field mt-2"><label for="modal-sup-shift">Turno asignado</label>' +
        '<select id="modal-sup-shift">' + shiftOptions + "</select></div>" +
        '<small class="error mt-2" id="modal-sup-err"></small>',
      confirmText: "Guardar cambios",
      onConfirm: function () {
        var name = (($("#modal-sup-name") || {}).value || "").trim();
        var area = ($("#modal-sup-area") || {}).value || "mantenimiento";
        var phone = (($("#modal-sup-phone") || {}).value || "").replace(/[^\d]/g, "");
        var email = (($("#modal-sup-email") || {}).value || "").trim().toLowerCase();
        var shift = ($("#modal-sup-shift") || {}).value || "Todos los turnos";
        var errEl = $("#modal-sup-err");

        var fail = function (msg) {
          if (errEl) { errEl.textContent = msg; errEl.classList.add("visible"); }
          toast(msg, "error");
          return false;
        };

        if (name.length < 3) return fail("Ingresá el nombre o cargo del supervisor.");
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Ingresá un correo electrónico válido.");
        if (phone.length < 8 && !email) return fail("Ingresá un número de WhatsApp válido o un correo electrónico.");

        sb.rpc("rpc_admin_upsert_supervisor", {
          p_token: s.token,
          p_id: sup.id,
          p_name: name,
          p_area: area,
          p_shift: shift,
          p_phone: phone,
          p_email: email
        }).then(function (res) {
          if (res.error || !res.data || !res.data.ok) {
            toast((res.data && res.data.error) || "Error al actualizar supervisor en Supabase.", "error");
            return;
          }
          sup.name = name;
          sup.area = area;
          sup.shift = shift;
          sup.phone = phone;
          sup.email = email;
          saveState();
          renderSupervisorsList();
          renderConfig();
          toast("Receptor actualizado: " + name, "ok");
        });
        return true;
      }
    });
    setTimeout(function () { if ($("#modal-sup-name")) $("#modal-sup-name").focus(); }, 60);
  }

  function renderAdminUsers() {
    var root = $("#users-list");
    if (!root) return;
    if (!adminUsersCache.length) {
      root.innerHTML = '<div class="empty" style="padding:18px"><strong style="font-size:13px">Sin usuarios cargados</strong><p>Verificá tu conexión con Supabase.</p></div>';
      return;
    }
    var cur = session();
    root.innerHTML = adminUsersCache.map(function (u) {
      var isSelf = cur && cur.user && cur.user.id === u.id;
      var roleOpts = ROLE_ORDER.map(function (rk) {
        return '<option value="' + rk + '"' + (u.role === rk ? " selected" : "") + ">" + esc(ROLES[rk].label) + "</option>";
      }).join("");
      return '<div class="sup-item">' +
        '<div class="sup-item-main">' +
        '<strong>' + esc(u.display_name) + ' <span class="badge b-neutral">@' + esc(u.username) + "</span> " +
        (u.active ? '<span class="badge b-ok">Activo</span>' : '<span class="badge b-late">Inactivo</span>') +
        (u.must_change_password ? ' <span class="badge b-alta">Clave temporal</span>' : "") + "</strong>" +
        "<small>Rol actual: " + esc(ROLES[u.role] ? ROLES[u.role].label : u.role) + " · Último cambio: " + esc(fmtDT(u.updated_at)) + "</small>" +
        "</div>" +
        '<div class="user-item-actions">' +
        '<select class="user-role-select" data-user-role="' + esc(u.id) + '" aria-label="Cambiar rol de ' + esc(u.username) + '">' + roleOpts + "</select>" +
        '<button class="btn btn-light btn-sm" type="button" data-action="user-reset-pwd" data-user-id="' + esc(u.id) + '">🔑 Blanquear clave</button>' +
        (!isSelf
          ? '<button class="btn ' + (u.active ? "btn-danger" : "btn-dark") + ' btn-sm" type="button" data-action="user-toggle-active" data-user-id="' + esc(u.id) + '">' + (u.active ? "Desactivar" : "Reactivar") + "</button>"
          : "") +
        "</div></div>";
    }).join("");
  }

  function loadAdminUsers() {
    var s = session();
    var root = $("#users-list");
    if (!sb || !s || !s.token || !isAdmin()) return;
    if (root && !adminUsersCache.length) root.innerHTML = '<p class="muted-sm">Cargando usuarios desde Supabase…</p>';
    sb.rpc("rpc_admin_list_users", { p_token: s.token }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        if (root) root.innerHTML = '<div class="empty" style="padding:18px"><strong>No pudimos cargar los usuarios</strong><p>' + esc((res.data && res.data.error) || "Revisá el SQL en Supabase.") + "</p></div>";
        return;
      }
      adminUsersCache = Array.isArray(res.data.users) ? res.data.users : [];
      renderAdminUsers();
    });
  }

  function createAdminUser(event) {
    if (event) event.preventDefault();
    if (!isAdmin()) { toast("Solo el Administrador puede crear usuarios.", "error"); return; }
    var s = session();
    var username = (($("#usr-username") || {}).value || "").trim().toLowerCase();
    var displayName = (($("#usr-display-name") || {}).value || "").trim();
    var role = (($("#usr-role") || {}).value || "mantenimiento");
    var tempPwd = (($("#usr-password") || {}).value || "").trim();

    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      toast("El usuario debe tener entre 3 y 32 caracteres (minúsculas, números, punto o guion).", "error");
      return;
    }
    if (displayName.length < 2) {
      toast("Ingresá el nombre visible del usuario.", "error");
      return;
    }
    var pwdErr = validateRolePassword(tempPwd);
    if (pwdErr) {
      toast("Clave temporal: " + pwdErr, "error");
      return;
    }
    if (!sb || !s || !s.token) { toast("Se requiere sesión activa en Supabase.", "error"); return; }

    sb.rpc("rpc_admin_create_user", {
      p_token: s.token,
      p_username: username,
      p_display_name: displayName,
      p_role: role,
      p_temp_password: tempPwd
    }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        toast((res.data && res.data.error) || "No se pudo crear el usuario.", "error");
        return;
      }
      if ($("#usr-username")) $("#usr-username").value = "";
      if ($("#usr-display-name")) $("#usr-display-name").value = "";
      if ($("#usr-password")) $("#usr-password").value = "";
      toast("Usuario @" + username + " creado correctamente.", "ok");
      loadAdminUsers();
    });
  }

  function openResetPasswordModal(userId) {
    var user = adminUsersCache.filter(function (u) { return u.id === userId; })[0];
    var s = session();
    if (!user || !s || !s.token || !isAdmin()) return;
    openModal({
      title: "Blanquear contraseña · @" + user.username,
      body: '<p>Asigná una nueva <strong>contraseña temporal</strong> para <strong>' + esc(user.display_name) + '</strong>. Su sesión anterior se cerrará y deberá cambiarla al ingresar.</p>' +
        '<div class="field mt-3"><label for="modal-reset-pwd">Nueva clave temporal</label>' +
        '<input id="modal-reset-pwd" type="text" maxlength="64" autocomplete="off" placeholder="Ej.: Planta2026" />' +
        '<small class="help">Más de 6 caracteres, al menos 1 mayúscula y 1 número. Copiala y entregásela al usuario.</small>' +
        '<small class="error" id="modal-reset-err"></small></div>',
      confirmText: "Blanquear contraseña",
      onConfirm: function () {
        var inp = $("#modal-reset-pwd");
        var errEl = $("#modal-reset-err");
        var val = ((inp || {}).value || "").trim();
        var msg = validateRolePassword(val);
        if (msg) {
          if (errEl) { errEl.textContent = msg; errEl.classList.add("visible"); }
          if (inp) { inp.classList.add("invalid"); inp.focus(); }
          toast(msg, "error");
          return false;
        }
        sb.rpc("rpc_admin_reset_password", {
          p_token: s.token,
          p_user_id: user.id,
          p_temp_password: val
        }).then(function (res) {
          if (res.error || !res.data || !res.data.ok) {
            toast((res.data && res.data.error) || "No se pudo restablecer la contraseña.", "error");
            return;
          }
          toast("Contraseña de @" + user.username + " blanqueada. Entregale la clave temporal.", "ok");
          loadAdminUsers();
        });
        return true;
      }
    });
    setTimeout(function () { if ($("#modal-reset-pwd")) $("#modal-reset-pwd").focus(); }, 60);
  }

  function loadPurgePreview() {
    var box = $("#purge-summary");
    var btn = $("#btn-purge-old");
    var s = session();
    if (!box || !sb || !s || !s.token || !isAdmin()) return;
    box.innerHTML = '<p class="muted-sm">Consultando avisos con más de 365 días en Supabase…</p>';
    sb.rpc("rpc_admin_purge_preview", { p_token: s.token, p_days: 365 }).then(function (res) {
      if (res.error || !res.data || !res.data.ok) {
        box.innerHTML = '<div class="note"><span>Ejecutá el último <code>supabase-setup.sql</code> en Supabase para habilitar el control de limpieza anual.</span></div>';
        if (btn) btn.disabled = true;
        return;
      }
      var d = res.data;
      var closedCount = Number(d.closed_count) || 0;
      var closedPhotos = Number(d.closed_photos_count) || 0;
      var openCount = Number(d.open_count) || 0;
      var openList = Array.isArray(d.open_reports) ? d.open_reports : [];

      var html = '<div class="note ' + (closedCount ? "note-warn" : "note-ok") + '"><span>' +
        "<strong>Listos para borrar (cerrados/resueltos &gt; 365 días):</strong> " + closedCount + " aviso(s)" +
        (closedPhotos ? (" · " + closedPhotos + " foto(s)") : "") + ".</span></div>";

      if (openCount > 0) {
        var links = openList.map(function (r) {
          return '<a class="badge b-alta" style="text-decoration:none" href="#/gestion/' + encodeURIComponent(r.code) + '">' +
            esc(r.code) + " · " + esc(r.equipment) + "</a>";
        }).join(" ");
        html += '<div class="note note-warn mt-2"><span><strong>Atención: hay ' + openCount +
          ' aviso(s) abiertos o en proceso con más de 1 año.</strong> No se borran automáticamente: dales cierre antes de purgar.<div class="chips mt-2">' +
          links + "</div></span></div>";
      }
      box.innerHTML = html;
      if (btn) btn.disabled = closedCount === 0;
    });
  }

  function runAdminPurgeOld() {
    var s = session();
    if (!isAdmin() || !s || !s.token) return;
    openModal({
      title: "Confirmar limpieza anual (> 1 año)",
      body: "<p>Se eliminarán definitivamente de Supabase los avisos <strong>cerrados o resueltos con más de 365 días</strong> y sus fotos asociadas en Storage.</p>" +
        "<p class=\"muted-sm mt-2\">Los avisos abiertos o en proceso NO se borrarán, y tu planilla de Google Sheets conserva el historial.</p>",
      confirmText: "Sí, limpiar cerrados > 1 año",
      danger: true,
      onConfirm: function () {
        var btn = $("#btn-purge-old");
        if (btn) { btn.disabled = true; btn.textContent = "Limpiando…"; }
        fetch("/api/purge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: s.token, days: 365 })
        }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        }).then(function (data) {
          if (!data || !data.ok) throw new Error((data && data.error) || "Error en limpieza.");
          toast("Limpieza completada: " + data.deletedReports + " aviso(s) y " + (data.deletedPhotos || 0) + " foto(s) eliminadas.", "ok");
          if (data.storageSkipped && data.deletedReports > 0) {
            toast("Aviso: configurá SUPABASE_SERVICE_ROLE_KEY en Netlify para borrar también las fotos físicas en Storage.", "warn");
          }
          syncFromSupabase();
          loadPurgePreview();
        }).catch(function () {
          // Fallback directo a RPC si se prueba fuera de Netlify (borra DB, sin Storage API)
          sb.rpc("rpc_admin_purge_old_reports", { p_token: s.token, p_days: 365 }).then(function (res) {
            if (res.error || !res.data || !res.data.ok) {
              toast((res.data && res.data.error) || "No se pudo ejecutar la limpieza anual.", "error");
              return;
            }
            toast("Limpieza en base completada: " + (res.data.deleted_reports || 0) + " aviso(s) eliminados.", "ok");
            syncFromSupabase();
            loadPurgePreview();
          });
        }).then(function () {
          if (btn) { btn.disabled = false; btn.textContent = "Limpiar avisos cerrados (> 1 año)"; }
        });
        return true;
      }
    });
  }

  function renderConfig() {
    if (!isAdmin()) return;
    var set = state.settings;
    populateSupAreaSelect();
    renderCustomAreasList();
    renderSupervisorsList();
    loadAdminUsers();
    loadPurgePreview();
    if ($("#cfg-planta")) $("#cfg-planta").value = set.planta || "";
    var note = $("#config-role-note");
    if (note) {
      note.hidden = false;
      note.innerHTML = "Sesión exclusiva de <b>Administrador</b>: todas las operaciones de usuarios, roles, claves y supervisores se validan en Supabase.";
    }
  }

  function saveConfig(event) {
    if (event) event.preventDefault();
    if (!isAdmin()) { toast("Solo el Administrador puede modificar la configuración.", "error"); return; }
    state.settings.planta = ($("#cfg-planta") || {}).value || "";
    saveState();
    if ($("#config-saved")) {
      $("#config-saved").textContent = "Guardado el " + fmtDT(new Date());
      setTimeout(function () { if ($("#config-saved")) $("#config-saved").textContent = ""; }, 4000);
    }
    toast("Datos de planta guardados.", "ok");
  }

  /* ------------------------------------------------------------------ */
  /* 17. RESPALDOS / CSV                                                 */
  /* ------------------------------------------------------------------ */

  function exportCsv() {
    var header = ["Codigo", "Fecha", "Tipo", "Prioridad", "Estado", "Equipo", "Ubicacion", "Descripcion",
      "Operario", "Sector", "Turno", "Responsable", "Plazo", "Resuelto", "Resolucion", "WhatsApp"];
    var rows = state.reports.slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }).map(function (r) {
      return [r.code, fmtDT(r.createdAt), TYPES[r.type].label, SEVERITIES[r.severity].label, STATUSES[r.status].label,
        r.equipment, r.location, r.description, r.employeeName, r.operatorSector, r.shift,
        r.assignedTo || "", fmtDT(r.dueAt), fmtDT(r.resolvedAt), r.resolution || "", r.whatsappSentAt ? "SI" : "NO"];
    });
    var csv = "\uFEFF" + [header].concat(rows).map(function (row) {
      return row.map(function (cell) { return '"' + String(cell === null || cell === undefined ? "" : cell).replace(/"/g, '""') + '"'; }).join(";");
    }).join("\r\n");
    download("aviso-en-linea-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
    toast("CSV exportado. Se abre en Excel.", "ok");
  }

  function exportJson() {
    var photos = {};
    var pending = [];
    state.reports.forEach(function (r) {
      r.photos.forEach(function (p) {
        if (p.inline) return;
        pending.push(idbGet(p.id).then(function (dataUrl) { if (dataUrl) photos[p.id] = dataUrl; }));
      });
    });
    Promise.all(pending).then(function () {
      var payload = {
        app: "AVISO EN LÍNEA", version: VERSION, exportedAt: iso(new Date()),
        settings: state.settings, reports: state.reports, photos: photos
      };
      download("aviso-en-linea-respaldo-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(payload), "application/json");
      toast("Respaldo descargado (incluye fotos).", "ok");
    });
  }

  function importJsonFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () { toast("No pudimos leer el archivo.", "error"); };
    reader.onload = function () {
      var data;
      try { data = JSON.parse(String(reader.result || "{}")); } catch (err) { toast("El archivo no es un respaldo válido.", "error"); return; }
      var incoming = Array.isArray(data.reports) ? data.reports : (Array.isArray(data) ? data : null);
      if (!incoming) { toast("El archivo no contiene avisos.", "error"); return; }
      openModal({
        title: "Importar respaldo",
        body: "<p>El archivo tiene <strong>" + incoming.length + "</strong> aviso(s). Se van a sumar a los " + state.reports.length +
          " avisos de este dispositivo, sin duplicar los números existentes.</p>",
        confirmText: "Importar",
        onConfirm: function () {
          var photos = data.photos || {};
          var imported = 0;
          var photoJobs = [];
          incoming.forEach(function (raw) {
            var report = normalizeReport(raw);
            if (!report.code || getReport(report.code)) return;
            report.photos = (report.photos || []).map(function (p) {
              if (p.inline || !p.id) return p;
              if (photos[p.id]) { photoJobs.push(idbPut(p.id, photos[p.id])); }
              return p;
            });
            state.reports.push(report);
            imported++;
          });
          state.reports.sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
          var maxId = state.reports.reduce(function (acc, r) { return Math.max(acc, Number(r.id) || 0); }, 0);
          state.meta.nextId = Math.max(state.meta.nextId, maxId + 1);
          saveState();
          Promise.all(photoJobs).then(function () {
            toast("Importados " + imported + " aviso(s).", "ok");
            refresh();
          });
        }
      });
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------ */
  /* 18. VISTA: IMPORTAR LINK                                            */
  /* ------------------------------------------------------------------ */

  function renderImport(payload) {
    var root = $("#import-root");
    if (!root) return;
    var data = decodeShare(payload);
    if (!data) {
      root.innerHTML = '<div class="card card-pad"><h1 class="h2">Link inválido</h1><p class="muted">El link de importación está incompleto o dañado. Pedile al operario que lo copie de nuevo.</p>' +
        '<a class="btn btn-primary mt-3" href="#/panel">Ir al panel</a></div>';
      return;
    }
    var existing = getReport(data.code);
    pendingImport = data;
    root.innerHTML =
      '<p class="eyebrow">Importar aviso</p><h1 class="h2">' + esc(data.code) + "</h1>" +
      '<div class="detail-flags mt-2">' + badgeType(data.type) + badgeSeverity(data.severity) + badgeStatus(data.status) + "</div>" +
      '<div class="card card-pad mt-3"><dl class="data-list">' +
      [["Equipo", data.equipment + (data.location ? " · " + data.location : "")], ["Operario", data.employeeName],
        ["Sector / turno", data.operatorSector + " · " + data.shift], ["Registrado", fmtDT(data.createdAt)], ["Plazo", fmtDT(data.dueAt)],
        ["Detalle", data.description]]
        .map(function (row) { return "<div><dt>" + esc(row[0]) + "</dt><dd>" + esc(row[1]) + "</dd></div>"; }).join("") + "</dl></div>" +
      (existing
        ? '<div class="note note-soft mt-3"><span>Este aviso ya está en este dispositivo. <a href="#/aviso/' + encodeURIComponent(existing.code) + '">Ver seguimiento</a></span></div>'
        : '<div class="row-actions mt-3"><button class="btn btn-primary" type="button" data-action="save-import">Guardar en este dispositivo</button>' +
          '<a class="btn btn-light" href="#/panel">Cancelar</a></div>' +
          '<div class="note note-soft mt-3"><span>Importante: el link no incluye las fotos (por tamaño). Las fotos originales quedan en el celular que registró el aviso y pueden enviarse por WhatsApp.</span></div>');
  }

  function saveImport() {
    if (!pendingImport) return;
    if (getReport(pendingImport.code)) { toast("El aviso ya existe en este dispositivo.", "warn"); return; }
    var now = new Date();
    var report = normalizeReport({
      id: state.meta.nextId++, code: pendingImport.code, employeeName: pendingImport.employeeName,
      employeeId: pendingImport.employeeId, operatorSector: pendingImport.operatorSector, shift: pendingImport.shift,
      phone: "", type: pendingImport.type, severity: pendingImport.severity, equipment: pendingImport.equipment,
      location: pendingImport.location, description: pendingImport.description, status: pendingImport.status,
      assignedTo: "", resolution: "", resolvedAt: null, whatsappSentAt: null,
      createdAt: pendingImport.createdAt, updatedAt: iso(now), dueAt: pendingImport.dueAt, photos: [],
      events: [{ action: "importado", author: "Panel de sector", note: "Aviso importado desde el link compartido por el operario.", toStatus: pendingImport.status, at: iso(now) }]
    });
    state.reports.unshift(report);
    saveState();
    toast("Aviso importado: " + report.code, "ok");
    pendingImport = null;
    location.hash = "#/panel/" + encodeURIComponent(report.code);
  }

  /* ------------------------------------------------------------------ */
  /* 19. ACCIONES DELEGADAS                                              */
  /* ------------------------------------------------------------------ */

  function handleClick(event) {
    var target = event.target;

    var quickType = target.closest("[data-quick-type]");
    if (quickType) {
      form.type = quickType.getAttribute("data-quick-type");
      wizardStep = 1;
      syncWizard();
      location.hash = "#/reportar";
      toast("Tipo seleccionado: " + TYPES[form.type].label + ". Completá tus datos.", "ok");
      return;
    }

    var togglePwd = target.closest("[data-toggle-pwd]");
    if (togglePwd) {
      var targetInp = document.getElementById(togglePwd.getAttribute("data-toggle-pwd") || "");
      if (targetInp) {
        var showing = targetInp.type === "text";
        targetInp.type = showing ? "password" : "text";
        togglePwd.classList.toggle("is-shown", !showing);
        targetInp.focus();
      }
      return;
    }

    var roleBtn = target.closest("[data-role]");
    if (roleBtn) {
      loginRole = roleBtn.getAttribute("data-role");
      renderLogin();
      return;
    }

    var shiftBtn = target.closest("[data-shift]");
    if (shiftBtn) {
      form.shift = shiftBtn.getAttribute("data-shift");
      var shiftErr = $('.error[data-error-for="shift"]');
      if (shiftErr) { shiftErr.textContent = ""; shiftErr.classList.remove("visible"); }
      syncWizard();
      return;
    }

    var typeBtn = target.closest("[data-type]");
    if (typeBtn && typeBtn.classList.contains("type-card")) {
      form.type = typeBtn.getAttribute("data-type");
      var typeErr = $('.error[data-error-for="type"]');
      if (typeErr) { typeErr.textContent = ""; typeErr.classList.remove("visible"); }
      syncWizard();
      return;
    }

    var sevBtn = target.closest("[data-severity]");
    if (sevBtn && sevBtn.classList.contains("sev")) {
      form.severity = sevBtn.getAttribute("data-severity");
      var sevErr = $('.error[data-error-for="severity"]');
      if (sevErr) { sevErr.textContent = ""; sevErr.classList.remove("visible"); }
      syncWizard();
      return;
    }

    var tagBtn = target.closest("[data-tag]");
    if (tagBtn) {
      var tag = tagBtn.getAttribute("data-tag");
      var area = $("#f-description");
      if (area) {
        var value = area.value.trim();
        if (value.toLowerCase().indexOf(tag.toLowerCase()) === -1) {
          area.value = (value ? value.replace(/\.$/, "") + ". " : "") + tag + ".";
          form.description = area.value;
          if ($("#char-count")) $("#char-count").textContent = area.value.length + "/2000";
        }
        area.focus();
      }
      return;
    }

    var toggleAcc = target.closest("[data-toggle-acc]");
    if (toggleAcc) {
      var accArea = toggleAcc.getAttribute("data-toggle-acc");
      openRecipientAreas[accArea] = !openRecipientAreas[accArea];
      renderStep4Recipients();
      return;
    }

    var toggleRec = target.closest("[data-toggle-recipient]");
    if (toggleRec) {
      var recId = toggleRec.getAttribute("data-toggle-recipient");
      var idxRec = form.selectedRecipients.indexOf(recId);
      if (idxRec === -1) form.selectedRecipients.push(recId);
      else form.selectedRecipients.splice(idxRec, 1);
      renderStep4Recipients();
      return;
    }

    var removeArea = target.closest("[data-remove-area]");
    if (removeArea) {
      if (!isAdmin()) { toast("Solo el Administrador puede eliminar categorías.", "error"); return; }
      var sArea = session();
      var areaId = removeArea.getAttribute("data-remove-area");
      var used = (state.settings.supervisors || []).some(function (s) { return s.area === areaId; });
      if (used) { toast("Primero quitá los supervisores asignados a este rol.", "warn"); return; }
      if (!sb || !sArea || !sArea.token) { toast("Se requiere sesión activa en Supabase.", "error"); return; }
      sb.rpc("rpc_admin_delete_custom_area", { p_token: sArea.token, p_id: areaId }).then(function (res) {
        if (res.error || !res.data || !res.data.ok) {
          toast((res.data && res.data.error) || "Error al eliminar rol en Supabase.", "error");
          return;
        }
        state.settings.customAreas = (state.settings.customAreas || []).filter(function (c) { return c.id !== areaId; });
        saveState();
        populateSupAreaSelect();
        renderCustomAreasList();
        toast("Categoría eliminada.", "ok");
      });
      return;
    }

    var editSup = target.closest("[data-edit-sup]");
    if (editSup) {
      openEditSupervisorModal(editSup.getAttribute("data-edit-sup"));
      return;
    }

    var removeSup = target.closest("[data-remove-sup]");
    if (removeSup) {
      if (!isAdmin()) { toast("Solo el Administrador puede eliminar supervisores.", "error"); return; }
      var sSup = session();
      var supId = removeSup.getAttribute("data-remove-sup");
      if (!sb || !sSup || !sSup.token) { toast("Se requiere sesión activa en Supabase.", "error"); return; }
      sb.rpc("rpc_admin_delete_supervisor", { p_token: sSup.token, p_id: supId }).then(function (res) {
        if (res.error || !res.data || !res.data.ok) {
          toast((res.data && res.data.error) || "Error al eliminar supervisor en Supabase.", "error");
          return;
        }
        state.settings.supervisors = (state.settings.supervisors || []).filter(function (s) { return s.id !== supId; });
        saveState();
        renderSupervisorsList();
        renderConfig();
        toast("Supervisor eliminado.", "ok");
      });
      return;
    }

    var removePhoto = target.closest("[data-remove-photo]");
    if (removePhoto) {
      var index = Number(removePhoto.getAttribute("data-remove-photo"));
      form.photos.splice(index, 1);
      renderPhotos();
      return;
    }

    if (target.closest("#photo-add")) {
      var input = $("#photo-input");
      if (input) input.click();
      return;
    }

    if (target.closest("#nav-toggle")) {
      var nav = $("#mainnav");
      if (nav) {
        nav.classList.toggle("open");
        $("#nav-toggle").setAttribute("aria-expanded", nav.classList.contains("open") ? "true" : "false");
      }
      return;
    }

    if (target.closest("[data-modal-close]")) { closeModal(); return; }
    if (target.id === "modal-root") { closeModal(); return; }

    var actionEl = target.closest("[data-action]");
    if (!actionEl) return;
    var action = actionEl.getAttribute("data-action");
    var code = actionEl.getAttribute("data-code") || "";

    if (action === "logout") { event.preventDefault(); logout(); return; }
    if (action === "change-my-pin") { event.preventDefault(); openChangeMyPinModal(false); return; }
    if (action === "purge-old") { runAdminPurgeOld(); return; }
    if (action === "refresh-purge") { loadPurgePreview(); return; }
    if (action === "user-reset-pwd") {
      openResetPasswordModal(actionEl.getAttribute("data-user-id") || "");
      return;
    }
    if (action === "user-toggle-active") {
      if (!isAdmin()) return;
      var sToggle = session();
      var targetId = actionEl.getAttribute("data-user-id") || "";
      var uObj = adminUsersCache.filter(function (u) { return u.id === targetId; })[0];
      if (!uObj || !sb || !sToggle || !sToggle.token) return;
      sb.rpc("rpc_admin_update_user", {
        p_token: sToggle.token,
        p_user_id: uObj.id,
        p_display_name: uObj.display_name,
        p_role: uObj.role,
        p_active: !uObj.active
      }).then(function (res) {
        if (res.error || !res.data || !res.data.ok) {
          toast((res.data && res.data.error) || "No se pudo actualizar el usuario.", "error");
          return;
        }
        toast(uObj.active ? "Usuario desactivado." : "Usuario reactivado.", "ok");
        loadAdminUsers();
      });
      return;
    }
    if (action === "wa") {
      var report = getReport(code);
      if (report) openWhatsapp(report);
      return;
    }
    if (action === "wa-rec") {
      var repRec = getReport(code);
      var recTargetId = actionEl.getAttribute("data-rec") || "";
      if (repRec) openWhatsappToRecipient(repRec, recTargetId);
      return;
    }
    if (action === "share-photos") {
      var repPh = getReport(code);
      if (repPh) shareReportWithPhotos(repPh);
      return;
    }
    if (action === "copy-msg") {
      var r1 = getReport(code);
      if (r1) copyText(waMessage(r1), "Resumen copiado. Pegalo en WhatsApp.");
      return;
    }
    if (action === "copy-import") {
      var r2 = getReport(code);
      if (r2) {
        copyText(importLink(code), "Link de importación copiado. Enviálo al panel del sector.");
        addEvent(r2, "compartido", session() ? ROLES[session().role].label : "Operario", "Se copió el link de importación para centralizar el aviso.", null);
        saveState();
      }
      return;
    }
    if (action === "copy-link") {
      copyText(trackingUrl(code), "Link de seguimiento copiado.");
      return;
    }
    if (action === "copy-url") {
      copyText(actionEl.getAttribute("data-url") || "", "Link copiado.");
      return;
    }
    if (action === "open-photo") {
      event.preventDefault();
      var inline = actionEl.getAttribute("data-inline") === "1";
      var photoId = actionEl.getAttribute("data-photo-id");
      var show = function (src) {
        var safe = safeImgSrc(src);
        openModal({ title: "Evidencia fotográfica", body: safe !== FALLBACK_PHOTO ? '<img src="' + esc(safe) + '" alt="Evidencia" style="width:100%;border-radius:10px" />' : "<p>No pudimos cargar la foto.</p>" });
      };
      if (inline) {
        var img = actionEl.querySelector("img");
        show(img ? img.src : "");
      } else {
        idbGet(photoId).then(show);
      }
      return;
    }
    if (action === "pick-status") {
      var status = actionEl.getAttribute("data-status");
      pickedStatus = status;
      var reqMark = $("#g-note-req");
      if (reqMark) reqMark.hidden = (status !== "cerrado" && status !== "resuelto");
      $$("#status-picker button").forEach(function (btn) { btn.classList.toggle("on", btn.getAttribute("data-status") === status); });
      return;
    }
    if (action === "save-status") { saveStatus(code); return; }
    if (action === "op-approve-close") { operatorConfirmClose(code, true); return; }
    if (action === "op-reject-close") { operatorConfirmClose(code, false); return; }
    if (action === "assign") { saveAssign(code); return; }
    if (action === "comment") { saveComment(code); return; }
    if (action === "delete-report") { deleteReport(code); return; }
    if (action === "save-import") { saveImport(); return; }
    if (action === "traza-status") {
      trazaFilters.status = actionEl.getAttribute("data-status") || "";
      if ($("#traza-filter-status")) $("#traza-filter-status").value = trazaFilters.status;
      renderTrazabilidadList();
      return;
    }
    if (action === "clear-traza") {
      trazaFilters = { q: "", status: "", type: "" };
      if ($("#traza-search")) $("#traza-search").value = "";
      if ($("#traza-filter-status")) $("#traza-filter-status").value = "";
      if ($("#traza-filter-type")) $("#traza-filter-type").value = "";
      renderTrazabilidadList();
      return;
    }
    if (action === "quick-status") {
      filters.status = actionEl.getAttribute("data-status") || "";
      if ($("#f-filter-status")) $("#f-filter-status").value = filters.status;
      renderPanelList();
      return;
    }
    if (action === "clear-filters") {
      filters = { q: "", type: "", status: "", severity: "", equipment: "", overdue: false };
      if ($("#f-search")) $("#f-search").value = "";
      ["#f-filter-type", "#f-filter-status", "#f-filter-severity", "#f-filter-equipment"].forEach(function (sel) { if ($(sel)) $(sel).value = ""; });
      if ($("#f-filter-overdue")) $("#f-filter-overdue").checked = false;
      renderPanelList();
      return;
    }
    if (action === "filter-recurrence") {
      event.preventDefault();
      filters.equipment = actionEl.getAttribute("data-equipment") || "";
      filters.type = actionEl.getAttribute("data-type") || "";
      filters.status = "";
      if ($("#f-filter-equipment")) $("#f-filter-equipment").value = filters.equipment;
      if ($("#f-filter-type")) $("#f-filter-type").value = filters.type;
      if ($("#f-filter-status")) $("#f-filter-status").value = "";
      renderPanelList();
      document.getElementById("panel-list").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 20. INICIALIZACIÓN                                                  */
  /* ------------------------------------------------------------------ */

  function wireStatic() {
    var submitBtn = $("#btn-submit");
    if (submitBtn) submitBtn.addEventListener("click", submitReport);
    if ($("#btn-next")) $("#btn-next").addEventListener("click", function () { readFormInputs(); nextStep(); });
    if ($("#btn-back")) $("#btn-back").addEventListener("click", prevStep);
    if ($("#btn-new-report")) $("#btn-new-report").addEventListener("click", resetWizard);

    var photoInput = $("#photo-input");
    if (photoInput) photoInput.addEventListener("change", function () { handlePhotoFiles(photoInput.files); });

    ["f-name", "f-legajo", "f-sector", "f-phone", "f-equipment", "f-location", "f-description"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", function () {
        el.classList.remove("invalid");
        if (id === "f-description" && $("#char-count")) $("#char-count").textContent = el.value.length + "/2000";
      });
      el.addEventListener("change", function () { if (id === "f-equipment" || id === "f-sector") readFormInputs(); });
    });

    var trazaForm = $("#traza-filters");
    if (trazaForm) {
      var syncTraza = function () {
        trazaFilters.q = (($("#traza-search") || {}).value || "").trim();
        trazaFilters.status = ($("#traza-filter-status") || {}).value || "";
        trazaFilters.type = ($("#traza-filter-type") || {}).value || "";
        if ($("#lookup-error")) $("#lookup-error").classList.remove("visible");
        renderTrazabilidadList();
      };
      trazaForm.addEventListener("input", syncTraza);
      trazaForm.addEventListener("change", syncTraza);
      trazaForm.addEventListener("submit", function (event) {
        event.preventDefault();
        syncTraza();
        var rawCode = (($("#traza-search") || {}).value || "").trim().toUpperCase();
        var exact = rawCode.match(/^PR-\d{4}-\d{1,4}$/);
        if (exact && getReport(exact[0])) {
          location.hash = "#/aviso/" + encodeURIComponent(exact[0]);
        }
      });
    }
    if ($("#btn-traza-clear")) {
      $("#btn-traza-clear").addEventListener("click", function () {
        trazaFilters = { q: "", status: "", type: "" };
        if ($("#traza-search")) $("#traza-search").value = "";
        if ($("#traza-filter-status")) $("#traza-filter-status").value = "";
        if ($("#traza-filter-type")) $("#traza-filter-type").value = "";
        renderTrazabilidadList();
      });
    }

    var loginForm = $("#login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", function (event) { event.preventDefault(); doLogin(); });
    }

    var filtersForm = $("#panel-filters");
    if (filtersForm) {
      var syncFilters = function () {
        filters.q = ($("#f-search") || {}).value || "";
        filters.type = ($("#f-filter-type") || {}).value || "";
        filters.status = ($("#f-filter-status") || {}).value || "";
        filters.severity = ($("#f-filter-severity") || {}).value || "";
        filters.equipment = ($("#f-filter-equipment") || {}).value || "";
        filters.overdue = !!($("#f-filter-overdue") || {}).checked;
        renderPanelList();
      };
      filtersForm.addEventListener("input", syncFilters);
      filtersForm.addEventListener("change", syncFilters);
      filtersForm.addEventListener("submit", function (event) { event.preventDefault(); syncFilters(); });
    }
    if ($("#btn-clear-filters")) {
      $("#btn-clear-filters").addEventListener("click", function () {
        filters = { q: "", type: "", status: "", severity: "", equipment: "", overdue: false };
        if ($("#f-search")) $("#f-search").value = "";
        ["#f-filter-type", "#f-filter-status", "#f-filter-severity", "#f-filter-equipment"].forEach(function (sel) { if ($(sel)) $(sel).value = ""; });
        if ($("#f-filter-overdue")) $("#f-filter-overdue").checked = false;
        renderPanelList();
      });
    }

    var exportHandlers = function (id) { return document.getElementById(id); };
    if (exportHandlers("btn-export-csv")) exportHandlers("btn-export-csv").addEventListener("click", exportCsv);
    if (exportHandlers("btn-export-csv-2")) exportHandlers("btn-export-csv-2").addEventListener("click", exportCsv);
    if (exportHandlers("btn-json-backup")) exportHandlers("btn-json-backup").addEventListener("click", exportJson);
    if (exportHandlers("btn-json-backup-2")) exportHandlers("btn-json-backup-2").addEventListener("click", exportJson);

    [["btn-import-trigger", "import-file"], ["btn-import-trigger-2", "import-file-2"]].forEach(function (pair) {
      var trigger = document.getElementById(pair[0]);
      var inputEl = document.getElementById(pair[1]);
      if (trigger && inputEl) {
        trigger.addEventListener("click", function () { inputEl.click(); });
        inputEl.addEventListener("change", function () {
          if (inputEl.files && inputEl.files[0]) importJsonFile(inputEl.files[0]);
          inputEl.value = "";
        });
      }
    });

    if ($("#btn-paste-link")) {
      $("#btn-paste-link").addEventListener("click", function () {
        var value = window.prompt("Pegá el link de importación o el número de aviso (PR-2026-0001):");
        if (!value) return;
        if (value.indexOf("#/importar/") !== -1) {
          location.hash = "#/importar/" + value.split("#/importar/")[1].split("?")[0];
          return;
        }
        var match = value.toUpperCase().match(/PR-\d{4}-\d{1,4}/);
        if (match) location.hash = "#/panel/" + match[0];
        else toast("No reconocimos el link ni el número de aviso.", "error");
      });
    }

    if ($("#btn-change-my-pin")) {
      $("#btn-change-my-pin").addEventListener("click", function () { openChangeMyPinModal(false); });
    }
    var userCreateForm = $("#user-create-form");
    if (userCreateForm) userCreateForm.addEventListener("submit", createAdminUser);

    var usersListEl = $("#users-list");
    if (usersListEl) {
      usersListEl.addEventListener("change", function (event) {
        var sel = event.target.closest("[data-user-role]");
        if (!sel || !isAdmin()) return;
        var sRole = session();
        var userId = sel.getAttribute("data-user-role");
        var uObj = adminUsersCache.filter(function (u) { return u.id === userId; })[0];
        if (!uObj || !sb || !sRole || !sRole.token) return;
        sb.rpc("rpc_admin_update_user", {
          p_token: sRole.token,
          p_user_id: uObj.id,
          p_display_name: uObj.display_name,
          p_role: sel.value,
          p_active: uObj.active
        }).then(function (res) {
          if (res.error || !res.data || !res.data.ok) {
            toast((res.data && res.data.error) || "No se pudo cambiar el rol.", "error");
            renderAdminUsers();
            return;
          }
          toast("Rol de @" + uObj.username + " actualizado a " + ROLES[sel.value].label + ".", "ok");
          loadAdminUsers();
        });
      });
    }

    var supAddForm = $("#sup-add-form");
    if (supAddForm) supAddForm.addEventListener("submit", addSupervisor);

    var customAreaForm = $("#custom-area-form");
    if (customAreaForm) customAreaForm.addEventListener("submit", addCustomArea);

    var configForm = $("#config-form");
    if (configForm) configForm.addEventListener("submit", saveConfig);

    if ($("#btn-reset")) {
      $("#btn-reset").addEventListener("click", function () {
        if (!isAdmin()) { toast("Ingresá como Administrador para borrar los datos.", "error"); return; }
        openModal({
          title: "Borrar todos los datos",
          body: "<p>Se eliminarán todos los avisos y fotos de este dispositivo. Descargá un respaldo antes de continuar.</p>",
          confirmText: "Borrar todo",
          danger: true,
          onConfirm: function () {
            localStorage.removeItem(LS_KEY);
            localStorage.removeItem(LS_OPERATOR);
            idbClear().then(function () {
              state = emptyState();
              saveState();
              toast("Datos eliminados.", "ok");
              location.hash = "#/";
              route();
            });
          }
        });
      });
    }

    if ($("#qr-print")) $("#qr-print").addEventListener("click", function () { window.print(); });
    if ($("#qr-copy")) {
      $("#qr-copy").addEventListener("click", function () {
        var base = appBaseUrl();
        if (!base) { toast("Abrí la app desde su URL publicada para copiar el link.", "warn"); return; }
        copyText(base + "#/reportar", "Link del formulario copiado.");
      });
    }

    document.addEventListener("input", function (event) {
      if (event.target && event.target.classList) event.target.classList.remove("invalid");
    });
  }

  function init() {
    if (pendingCleanStart) idbClear();
    wireStatic();
    initWizard();
    initTrazaSelects();
    initPanelSelects();
    renderSessionBox();
    if (!location.hash) location.hash = "#/";
    validateSessionOnServer().then(function () {
      route();
    });
    syncFromSupabase();
    window.addEventListener("hashchange", route);
    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeModal();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
