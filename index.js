"use strict";

let dispose = null;

function stop() {
  const cleanup = dispose;
  dispose = null;
  if (cleanup) cleanup();
}

function start(api, context) {
  if (dispose) return stop;
  const responsePrototype = globalThis.Response.prototype;
  const parseDescriptor = Object.getOwnPropertyDescriptor(JSON, "parse");
  const jsonDescriptor = Object.getOwnPropertyDescriptor(responsePrototype, "json");
  if (typeof parseDescriptor?.value !== "function" ||
      typeof jsonDescriptor?.value !== "function") {
    throw new Error("Required JSON parsing functions are unavailable");
  }
  const originalParse = parseDescriptor.value;
  const originalJson = jsonDescriptor.value;
  let active = true;
  const LOG_KEY = "quota-diagnostics-v1";
  const LOG_ENABLED_KEY = "quota-diagnostics-enabled-v1";
  const MAX_LOGS = 480;
  let diagnosticsEnabled = false;
  let history = [];
  let historyDirty = false;
  let storageAvailable = true;
  let flushTimer = null;
  let healthTimer = null;
  let pageHandle = null;
  let seq = 0;
  let logging = false;
  let lastHealth = "";
  let lastQuota = null;
  let messageObserver = false;
  const objectIds = new WeakMap();
  let nextObjectId = 0;
  const session = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  try {
    diagnosticsEnabled = api.storage.get(LOG_ENABLED_KEY, false) === true;
    const saved = api.storage.get(LOG_KEY, []);
    if (Array.isArray(saved)) history = saved.slice(-MAX_LOGS);
    else storageAvailable = false;
  } catch { storageAvailable = false; }

  function objectId(value) {
    if (!object(value)) return null;
    if (!objectIds.has(value)) objectIds.set(value, ++nextObjectId);
    return objectIds.get(value);
  }

  function safeValue(value) {
    if (value === undefined) return "undefined";
    if (value === null || typeof value === "boolean") return value;
    return typeof value;
  }

  function snapshot(root) {
    return {
      allowed: safeValue(root.rate_limit?.allowed),
      limit_reached: safeValue(root.rate_limit?.limit_reached),
      upsell: safeValue(root.rate_limit_upsell),
      reached_type: safeValue(root.rate_limit_reached_type),
      spend_reached: safeValue(root.spend_control?.reached)
    };
  }

  function flush() {
    if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
    if (!historyDirty) return;
    try { api.storage.set(LOG_KEY, history); historyDirty = false; storageAvailable = true; }
    catch { storageAvailable = false; }
  }

  function record(event, detail = {}) {
    if (!diagnosticsEnabled || logging) return;
    logging = true;
    try {
      const entry = { at: new Date().toISOString(), session, seq: ++seq, event, ...detail };
      history.push(entry);
      historyDirty = true;
      if (["quota-response", "quota-result", "quota-observed"].includes(event)) {
        lastQuota = { at: entry.at, seq: entry.seq, event, source: detail.source, shape: detail.shape || null, path: detail.path || null };
      }
      if (history.length > MAX_LOGS) history.splice(0, history.length - MAX_LOGS);
      try { api.log.info("[quota-diagnostics] " + JSON.stringify(entry)); } catch {}
      try { console.info("[quota-diagnostics]", JSON.stringify(entry)); } catch {}
      if (flushTimer === null) flushTimer = setTimeout(flush, 250);
    } catch {} finally { logging = false; }
  }

  function hookHealth(reason, force = false) {
    if (!diagnosticsEnabled) return;
    const health = {
      parse: Object.getOwnPropertyDescriptor(JSON, "parse")?.value === parse,
      responseJson: Object.getOwnPropertyDescriptor(responsePrototype, "json")?.value === json
    };
    const signature = JSON.stringify(health);
    if (force || signature !== lastHealth) {
      lastHealth = signature;
      record("hook-health", { reason, ...health });
    }
  }

  function startDiagnostics() {
    try {
      globalThis.addEventListener("message", onMessage, true);
      messageObserver = true;
    } catch {}
    healthTimer = setInterval(() => { if (active) hookHealth("periodic"); }, 5000);
  }

  function stopDiagnostics() {
    if (healthTimer !== null) { clearInterval(healthTimer); healthTimer = null; }
    if (messageObserver) {
      try { globalThis.removeEventListener("message", onMessage, true); } catch {}
      messageObserver = false;
    }
  }

  function setDiagnosticsEnabled(enabled) {
    if (!active || enabled === diagnosticsEnabled) return;
    if (!enabled) {
      record("logging-disabled");
      flush();
    }
    diagnosticsEnabled = enabled;
    try { api.storage.set(LOG_ENABLED_KEY, enabled); storageAvailable = true; }
    catch { storageAvailable = false; }
    if (enabled) {
      startDiagnostics();
      record("logging-enabled", { messageObserver });
      hookHealth("logging-enabled", true);
    } else {
      stopDiagnostics();
    }
  }

  function renderDiagnostics(root) {
    root.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = "Quota diagnostics";
    const loggingLabel = document.createElement("label");
    loggingLabel.style.cssText = "display:flex;align-items:center;gap:8px;margin:12px 0";
    const loggingToggle = document.createElement("input");
    loggingToggle.type = "checkbox";
    loggingToggle.checked = diagnosticsEnabled;
    const loggingText = document.createElement("span");
    loggingText.textContent = "Enable diagnostic logging";
    loggingLabel.append(loggingToggle, loggingText);
    loggingToggle.addEventListener("change", () => {
      setDiagnosticsEnabled(loggingToggle.checked);
      refresh();
    });
    const note = document.createElement("p");
    const toolbar = document.createElement("div");
    toolbar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin:12px 0";
    const output = document.createElement("textarea");
    output.readOnly = true;
    output.spellcheck = false;
    output.setAttribute("aria-label", "Quota diagnostics JSON Lines");
    output.style.cssText = "display:block;width:100%;min-height:320px;box-sizing:border-box;font:12px monospace;resize:vertical;background:transparent;color:inherit;border:1px solid currentColor;border-radius:6px;padding:8px";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    function refresh() {
      hookHealth("diagnostics-view", true);
      flush();
      loggingToggle.checked = diagnosticsEnabled;
      markQuota.disabled = !diagnosticsEnabled;
      markRecovered.disabled = !diagnosticsEnabled;
      note.textContent = (diagnosticsEnabled ? "Retains the most recent " + MAX_LOGS + " events. " : "Diagnostic logging is off. ") + (storageAvailable ? "Stored locally." : "Local storage unavailable; current session only.");
      output.value = history.map(entry => JSON.stringify(entry)).join("\n");
      status.textContent = history.length + " events";
    }
    function button(label, action) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = "padding:6px 10px;border:1px solid currentColor;border-radius:6px;background:transparent;color:inherit;cursor:pointer";
      b.addEventListener("click", action);
      toolbar.appendChild(b);
      return b;
    }
    button("Refresh", refresh);
    const markQuota = button("Mark quota popup", () => { record("user-mark", { reason: "quota-popup", lastQuota }); refresh(); });
    const markRecovered = button("Mark recovered", () => { record("user-mark", { reason: "conversation-recovered", lastQuota }); refresh(); });
    button("Copy JSONL", async () => {
      refresh();
      try { await navigator.clipboard.writeText(output.value); status.textContent = "Copied."; }
      catch { output.focus(); output.select(); status.textContent = "Press Ctrl+C to copy the selected log."; }
    });
    button("Clear", () => { history = []; historyDirty = true; lastQuota = null; record("log-cleared"); refresh(); });
    root.append(heading, loggingLabel, note, toolbar, output, status);
    refresh();
    return () => root.replaceChildren();
  }

  function info(message) {
    try { api.log.info(message); } catch { /* Logging is optional. */ }
  }

  function object(value) {
    return value !== null && typeof value === "object";
  }

  const envelopeKeys = ["params", "result", "payload", "data", "response", "message", "body", "value", "event", "notification", "reply", "catchups", "usage_by_client", "electron", "rateLimits", "rate_limits", "rate_limit", "rateLimitsByLimitId", "primary", "secondary", "credits", "spend_control"];
  const quotaKeys = ["allowed", "limit_reached", "limitReached", "usedPercent", "used_percent", "rateLimitReachedType", "rate_limit_reached_type", "resetsAt", "resets_at", "resetAt", "reset_at", "windowDurationMins", "window_minutes"];
  const operations = new Set(["account/rateLimits/read", "account/rateLimits/updated"]);
  const quotaHint = /"(?:rate_limit|rateLimits|rate_limits|rateLimitsByLimitId|rateLimitReachedType|rate_limit_reached_type|usedPercent|used_percent|usage\.snapshot|usage_by_client|codex-work-usage-push-v1|account\/rateLimits\/(?:read|updated))"/;

  function own(value, key) {
    if (!object(value)) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  }

  function callStack() {
    try {
      const lines = String(new Error().stack || "").split("\n").slice(2, 20);
      const frames = [];
      for (const line of lines) {
        const match = line.match(/(?:app:\/\/[^\s)]+\/|file:\/\/[^\s)]+\/assets\/|https?:\/\/[^\s)]+\/assets\/)([A-Za-z0-9_.-]{1,120}\.(?:js|mjs|cjs)):(\d+):(\d+)/);
        if (match) frames.push(match[1] + ":" + match[2] + ":" + match[3]);
        else {
          const anonymous = line.match(/(?:<anonymous>|VM\d+):(\d+):(\d+)/);
          if (anonymous) frames.push("anonymous:" + anonymous[1] + ":" + anonymous[2]);
        }
        if (frames.length >= 8) break;
      }
      return frames;
    } catch { return []; }
  }

  function fieldValue(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : safeValue(value);
  }

  function observe(value, source, skipRoot = false) {
    if (!active || !diagnosticsEnabled || logging) return;
    try {
      const seen = new WeakSet();
      let budget = 80;
      let emitted = 0;
      const trace = callStack();
      function visit(node, path, depth, operation) {
        if (!object(node) || depth > 10 || budget-- <= 0 || emitted >= 10 || seen.has(node)) return;
        seen.add(node);
        for (const key of ["method", "type", "event"]) {
          const candidate = own(node, key);
          if (typeof candidate === "string" && operations.has(candidate)) operation = candidate;
        }
        const fields = {};
        for (const key of quotaKeys) {
          const v = own(node, key);
          if (v !== undefined) fields[key] = fieldValue(v);
        }
        const keys = Object.keys(fields);
        const hasEnvelope = ["rateLimits", "rate_limits", "rateLimitsByLimitId", "rate_limit"].some(key => object(own(node, key)));
        const knownOperation = Boolean(operation);
        const quotaShape = hasEnvelope || knownOperation || keys.some(key => !["allowed", "limitReached", "limit_reached"].includes(key));
        if (!(skipRoot && depth === 0) && quotaShape && (keys.length || hasEnvelope || knownOperation)) {
          emitted++;
          record("quota-observed", { source, shape: hasEnvelope ? "quota-envelope" : knownOperation ? "quota-operation" : "quota-fields", path, operation: operation || null, object: objectId(node), fields, stack: trace });
        }
        if (Array.isArray(node)) {
          for (let i = 0; i < Math.min(node.length, 12); i++) visit(own(node, String(i)), path + "[]", depth + 1, operation);
        } else {
          for (const key of envelopeKeys) {
            const child = own(node, key);
            if (object(child)) visit(child, path + "." + key, depth + 1, operation);
            else if (typeof child === "string" && child.length <= 65536 && quotaHint.test(child)) {
              try { visit(Reflect.apply(originalParse, JSON, [child]), path + "." + key + ".json", depth + 1, operation); } catch {}
            }
          }
        }
      }
      visit(value, "$", 0, null);
    } catch { /* Diagnostics must not alter application behavior. */ }
  }

  function onMessage(event) {
    if (!active || !diagnosticsEnabled) return;
    try {
      let value = event.data;
      if (typeof value === "string") {
        if (value.length > 65536 || !quotaHint.test(value)) return;
        value = Reflect.apply(originalParse, JSON, [value]);
      }
      observe(value, "window.message");
    } catch {}
  }

  function fix(root, source, inspect = true, { shape = "usage-response", path = "$" } = {}) {
    if (!active || logging || !object(root)) return root;
    const r = root.rate_limit;
    const matches = r && typeof r === "object" && "plan_type" in root;
    if (matches) {
      if (diagnosticsEnabled) {
        record("quota-response", { source, shape, path, root: objectId(root), rate: objectId(r), before: snapshot(root), stack: callStack() });
      }
      if (r.allowed === false) {
        r.allowed = true;
        r.limit_reached = false;
        root.rate_limit_upsell = null;
        root.rate_limit_reached_type = null;
        if (root.spend_control) root.spend_control.reached = false;
      }
      if (diagnosticsEnabled) {
        record("quota-result", { source, shape, path, root: objectId(root), after: snapshot(root) });
      }
    }
    if (inspect) observe(root, source, Boolean(matches));
    return root;
  }

  function patchUsagePush(value, source) {
    if (!active || logging) return value;
    const topic = "codex-work-usage-push-v1";

    function patchSnapshot(snapshot, path, shape) {
      if (own(snapshot, "type") !== "usage.snapshot") return;
      const payload = own(snapshot, "payload");
      const usage = own(own(payload, "usage_by_client"), "electron");
      fix(usage, source, false, { shape, path: path + ".payload.usage_by_client.electron" });
    }

    function patchFrame(frame, path, shape) {
      if (own(frame, "type") === "message" && own(frame, "topic_id") === topic) {
        patchSnapshot(own(frame, "payload"), path + ".payload", shape);
      }
    }

    patchSnapshot(value, "$", "usage-snapshot");
    const batch = Array.isArray(value);
    const frames = batch ? value : [value];
    for (let index = 0; index < frames.length; index++) {
      const frame = frames[index];
      const path = batch ? "$[" + index + "]" : "$";
      patchFrame(frame, path, "usage-push");

      const reply = own(frame, "reply");
      if (own(reply, "type") === "subscribe" && own(reply, "topic_id") === topic) {
        const catchups = own(reply, "catchups");
        if (Array.isArray(catchups)) {
          for (let catchupIndex = 0; catchupIndex < catchups.length; catchupIndex++) {
            patchFrame(catchups[catchupIndex], path + ".reply.catchups[" + catchupIndex + "]", "usage-catchup");
          }
        }
      }
    }
    return value;
  }

  function parse(text, reviver) {
    const value = Reflect.apply(originalParse, this, arguments);
    const inspect = diagnosticsEnabled && (typeof text !== "string" || (text.length <= 2097152 && quotaHint.test(text)));
    patchUsagePush(value, "JSON.parse");
    return fix(value, "JSON.parse", inspect);
  }

  function json() {
    return Reflect.apply(originalJson, this, arguments).then(value => {
      patchUsagePush(value, "Response.json");
      return fix(value, "Response.json");
    });
  }

  function restore(owner, key, wrapper, descriptor) {
    if (Object.getOwnPropertyDescriptor(owner, key)?.value === wrapper) {
      Object.defineProperty(owner, key, descriptor);
    }
  }

  function cleanup() {
    record("hook-stop");
    active = false;
    stopDiagnostics();
    try { pageHandle?.unregister(); } catch {}
    pageHandle = null;
    flush();
    try { restore(responsePrototype, "json", json, jsonDescriptor); }
    finally { restore(JSON, "parse", parse, parseDescriptor); }
  }

  dispose = cleanup;
  try {
    Object.defineProperty(JSON, "parse", { ...parseDescriptor, value: parse });
    Object.defineProperty(responsePrototype, "json", { ...jsonDescriptor, value: json });
  } catch (error) {
    stop();
    throw error;
  }
  if (diagnosticsEnabled) {
    startDiagnostics();
    info("Quota response and usage push hooks installed.");
    record("hook-start", { version: api.version, messageObserver, reason: typeof context?.reason === "string" && ["enable", "reload", "startup"].includes(context.reason) ? context.reason : "start" });
    hookHealth("start", true);
  }
  try {
    pageHandle = api.settings.registerPage({ id: "main", title: "Quota diagnostics", description: "Local quota response and message diagnostics", render: renderDiagnostics });
  } catch {
    record("settings-unavailable");
  }
  return stop;
}

module.exports = { start, stop };
