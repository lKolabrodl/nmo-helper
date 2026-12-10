"use strict";
(() => {
  // src/utils/constants.ts
  var NMO_API_HOST = "nmo-helper.ru";
  var NMO_API_BASE_URL = `https://${NMO_API_HOST}/api/nmo`;
  var NMO_API_TOPIC_ENDPOINT = `${NMO_API_BASE_URL}/topic`;

  // src/api/fetch/fetch.ts
  var PROTECTED_NMO_API_PATHS = /* @__PURE__ */ new Set(["/api/nmo/topics", "/api/nmo/topic"]);
  function isProtectedNmoApiRequest(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === NMO_API_HOST && url.port === "" && PROTECTED_NMO_API_PATHS.has(url.pathname);
    } catch {
      return false;
    }
  }

  // src/api/crypto/nmo-crypto.ts
  var SIGNATURE_PROTOCOL = "NMO-REQUEST-V1";
  var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  var PUBLIC_KEY_PATTERN = /^[A-Za-z0-9_-]{87}$/;
  var AUTH_HEADER_NAMES = [
    "X-NMO-Installation",
    "X-NMO-Timestamp",
    "X-NMO-Nonce",
    "X-NMO-Signature"
  ];
  async function createInstallationIdentity() {
    const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    const publicKey = await crypto.subtle.exportKey("raw", keyPair.publicKey);
    return {
      privateKey: keyPair.privateKey,
      publicKey: toBase64Url(new Uint8Array(publicKey))
    };
  }
  function isValidIdentity(value) {
    if (!value || typeof value !== "object") return false;
    const candidate = value;
    const algorithm = candidate.privateKey?.algorithm;
    if (typeof candidate.publicKey !== "string" || !PUBLIC_KEY_PATTERN.test(candidate.publicKey) || !candidate.privateKey || candidate.privateKey.type !== "private" || candidate.privateKey.extractable || algorithm?.name !== "ECDSA" || algorithm.namedCurve !== "P-256" || !candidate.privateKey.usages.includes("sign")) return false;
    return candidate.installationId === void 0 || isValidInstallationId(candidate.installationId);
  }
  function isValidInstallationId(value) {
    return typeof value === "string" && UUID_PATTERN.test(value);
  }
  async function buildCanonicalNmoRequest(installationId, timestamp, nonce, method, target, topicTicket, body) {
    const bodyHash = await crypto.subtle.digest("SHA-256", body);
    const fields = [
      SIGNATURE_PROTOCOL,
      installationId,
      timestamp,
      nonce,
      method.toUpperCase(),
      target,
      topicTicket,
      toHex(new Uint8Array(bodyHash))
    ];
    return new TextEncoder().encode(fields.join("\n"));
  }
  async function createSignatureHeaders(privateKey, installationId, method, target, topicTicket, body) {
    const timestamp = Math.floor(Date.now() / 1e3).toString();
    const nonceBytes = crypto.getRandomValues(new Uint8Array(16));
    const nonce = toBase64Url(nonceBytes);
    const canonical = await buildCanonicalNmoRequest(
      installationId,
      timestamp,
      nonce,
      method,
      target,
      topicTicket,
      body
    );
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, canonical);
    const headers = {
      "X-NMO-Timestamp": timestamp,
      "X-NMO-Nonce": nonce,
      "X-NMO-Signature": toBase64Url(new Uint8Array(signature))
    };
    if (installationId) headers["X-NMO-Installation"] = installationId;
    return headers;
  }
  function bodyBytes(body) {
    if (body === void 0 || body === null) return new Uint8Array();
    if (typeof body === "string") return new TextEncoder().encode(body);
    if (body instanceof ArrayBuffer) return new Uint8Array(body);
    if (ArrayBuffer.isView(body)) {
      return new Uint8Array(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
    }
    throw new Error("Unsupported signed request body.");
  }
  function toBase64Url(value) {
    let binary = "";
    value.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function toHex(value) {
    return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  // src/api/nmo-auth.ts
  var INSTALLATION_ENDPOINT = `${NMO_API_BASE_URL}/installations`;
  var DATABASE_NAME = "nmo-helper-auth";
  var DATABASE_VERSION = 1;
  var IDENTITY_STORE = "identity";
  var IDENTITY_KEY = "current";
  var identityPromise = null;
  var registrationPromise = null;
  async function fetchSignedNmoRequest(url, init = {}) {
    let identity = await ensureRegistered(await getIdentity());
    let response = await signedFetch(url, init, identity);
    if (response.status === 401) {
      identity = await ensureRegistered(await forgetRegistration(identity));
      response = await signedFetch(url, init, identity);
    }
    return response;
  }
  async function signedFetch(value, init, identity) {
    const url = new URL(value);
    const method = (init.method || "GET").toUpperCase();
    const body = bodyBytes(init.body);
    const requestHeaders = new Headers(init.headers);
    const headers = await createSignatureHeaders(
      identity.privateKey,
      identity.installationId || "",
      method,
      url.pathname + url.search,
      requestHeaders.get("X-NMO-Ticket") || "",
      body
    );
    AUTH_HEADER_NAMES.forEach((name) => requestHeaders.delete(name));
    Object.entries(headers).forEach(([name, headerValue]) => requestHeaders.set(name, headerValue));
    return fetch(url.toString(), { ...init, method, headers: requestHeaders });
  }
  async function ensureRegistered(identity) {
    if (identity.installationId) return identity;
    if (registrationPromise) return registrationPromise;
    registrationPromise = registerIdentity(identity);
    try {
      return await registrationPromise;
    } finally {
      registrationPromise = null;
    }
  }
  async function registerIdentity(identity) {
    const bodyText = JSON.stringify({ public_key: identity.publicKey });
    const body = new TextEncoder().encode(bodyText);
    const headers = await createSignatureHeaders(
      identity.privateKey,
      "",
      "POST",
      "/api/nmo/installations",
      "",
      body
    );
    const response = await fetch(INSTALLATION_ENDPOINT, {
      method: "POST",
      headers: {
        ...headers,
        "Accept": "application/json",
        "Content-Type": "application/json"
      },
      body: bodyText,
      credentials: "omit"
    });
    if (response.status !== 201) {
      throw new Error(`NMO installation registration failed: ${response.status}`);
    }
    const payload = await response.json();
    const installationId = typeof payload.installation_id === "string" ? payload.installation_id : "";
    if (!isValidInstallationId(installationId)) {
      throw new Error("NMO installation registration returned an invalid id.");
    }
    const registered = { ...identity, installationId };
    await writeIdentity(registered);
    identityPromise = Promise.resolve(registered);
    return registered;
  }
  async function getIdentity() {
    if (!identityPromise) identityPromise = loadOrCreateIdentity();
    try {
      return await identityPromise;
    } catch (error) {
      identityPromise = null;
      throw error;
    }
  }
  async function loadOrCreateIdentity() {
    const stored = await readIdentity();
    if (isValidIdentity(stored)) return stored;
    const identity = await createInstallationIdentity();
    await writeIdentity(identity);
    return identity;
  }
  async function forgetRegistration(identity) {
    const unregistered = {
      privateKey: identity.privateKey,
      publicKey: identity.publicKey
    };
    await writeIdentity(unregistered);
    identityPromise = Promise.resolve(unregistered);
    return unregistered;
  }
  function readIdentity() {
    return withDatabase((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction(IDENTITY_STORE, "readonly");
      const request = transaction.objectStore(IDENTITY_STORE).get(IDENTITY_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not read NMO identity."));
    }));
  }
  function writeIdentity(identity) {
    return withDatabase((database) => new Promise((resolve, reject) => {
      const transaction = database.transaction(IDENTITY_STORE, "readwrite");
      transaction.objectStore(IDENTITY_STORE).put(identity, IDENTITY_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("Could not save NMO identity."));
      transaction.onabort = () => reject(transaction.error || new Error("Could not save NMO identity."));
    }));
  }
  function withDatabase(operation) {
    return openDatabase().then(async (database) => {
      try {
        return await operation(database);
      } finally {
        database.close();
      }
    });
  }
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(IDENTITY_STORE)) {
          request.result.createObjectStore(IDENTITY_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open NMO identity storage."));
      request.onblocked = () => reject(new Error("NMO identity storage is blocked."));
    });
  }

  // src/api/host-permissions.ts
  function getHostPermissionPattern(value) {
    let url;
    try {
      if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) throw new Error();
      url = new URL(value.trim());
    } catch {
      throw new Error("укажите полный URL endpoint: https://… или http://…");
    }
    if (url.username || url.password || url.hostname.includes("*")) {
      throw new Error("укажите адрес конкретного сервера без логина и пароля в URL");
    }
    return `${url.protocol}//${url.hostname}/*`;
  }

  // src/background.ts
  var MAX_REQUEST_TIMEOUT_MS = 5 * 60 * 1e3;
  var pendingRequests = /* @__PURE__ */ new Map();
  function requestKey(sender, requestId) {
    if (requestId) return JSON.stringify([sender.tab?.id, sender.frameId, requestId]);
  }
  function normalizeRequestTimeout(timeoutMs) {
    if (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return null;
    return Math.min(Math.round(timeoutMs), MAX_REQUEST_TIMEOUT_MS);
  }
  chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {
      if (message?.action === "requestHostPermission") {
        try {
          const origin = getHostPermissionPattern(message.url);
          chrome.permissions.request({ origins: [origin] }, (granted) => {
            const message2 = chrome.runtime.lastError?.message;
            sendResponse({ granted: !message2 && granted, message: message2 });
          });
        } catch (error) {
          sendResponse({ granted: false, message: error.message });
        }
        return true;
      }
      if (message?.action === "cancelFetch") {
        const key2 = requestKey(sender, message.requestId);
        if (key2) pendingRequests.get(key2)?.abort();
        sendResponse(null);
        return false;
      }
      if (message?.action !== "fetch") return false;
      const timeoutMs = normalizeRequestTimeout(message.timeoutMs);
      const key = requestKey(sender, message.requestId);
      const abortController = timeoutMs || key ? new AbortController() : null;
      if (key && abortController) pendingRequests.set(key, abortController);
      let timedOut = false;
      const timeoutId = timeoutMs ? setTimeout(() => {
        timedOut = true;
        abortController?.abort();
      }, timeoutMs) : null;
      const requestInit = {
        method: message.method || "GET",
        headers: message.headers || void 0,
        body: message.body || void 0,
        credentials: message.credentials || void 0,
        signal: abortController?.signal
      };
      const request = (async () => {
        if (true) {
          const origin = getHostPermissionPattern(message.url);
          if (!await chrome.permissions.contains({ origins: [origin] })) {
            throw new Error("нет разрешения на доступ к серверу; разрешите доступ и запустите AI снова");
          }
        }
        return isProtectedNmoApiRequest(message.url) ? fetchSignedNmoRequest(message.url, requestInit) : fetch(message.url, requestInit);
      })();
      request.then(async (res) => {
        const text = await res.text();
        sendResponse({ error: false, status: res.status, text });
      }).catch((err) => {
        const message2 = timedOut && timeoutMs ? `таймаут ${Math.ceil(timeoutMs / 1e3)} с` : err.message;
        sendResponse({ error: true, status: 0, text: "", message: message2 });
      }).finally(() => {
        if (key) pendingRequests.delete(key);
        if (timeoutId) clearTimeout(timeoutId);
      });
      return true;
    }
  );
})();
