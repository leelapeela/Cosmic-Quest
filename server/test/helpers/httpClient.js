const { createCookieJar, parseSetCookieHeaders } = require("./cookies");

const DEFAULT_TIMEOUT_MS = 10000;

/**
 * Normalizes an Origin or URL string to its canonical `scheme://host[:port]` origin.
 *
 * @param {string | undefined | null} rawOrigin
 * @returns {string | null}
 */
const normalizeOrigin = (rawOrigin) => {
    if (rawOrigin === undefined || rawOrigin === null) {
        return null;
    }

    const trimmed = String(rawOrigin).trim();
    if (trimmed.length === 0) {
        return null;
    }

    try {
        return new URL(trimmed).origin;
    } catch {
        throw new Error("Invalid defaultOrigin for createHttpClient. Expected a valid URL.");
    }
};

/**
 * Creates a lightweight Fetch-based HTTP test client with cookie jar and CSRF support.
 *
 * @param {{
 *   baseUrl: string,
 *   defaultOrigin?: string,
 *   cookieJar?: ReturnType<typeof createCookieJar>,
 *   timeoutMs?: number
 * }} config
 */
const createHttpClient = ({
    baseUrl,
    defaultOrigin = process.env.CLIENT_URL,
    cookieJar = createCookieJar(),
    timeoutMs = DEFAULT_TIMEOUT_MS
}) => {
    if (typeof baseUrl !== "string" || baseUrl.trim().length === 0) {
        throw new Error("createHttpClient requires a valid baseUrl.");
    }

    const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
    const normalizedDefaultOrigin = normalizeOrigin(defaultOrigin);

    /**
     * Executes an HTTP request against the test server using built-in fetch.
     *
     * @param {string} path
     * @param {{
     *   method?: string,
     *   body?: unknown,
     *   headers?: Record<string, string>,
     *   includeCookies?: boolean,
     *   includeOrigin?: boolean,
     *   includeCsrf?: boolean
     * }} [options]
     */
    const request = async (path, options = {}) => {
        const method = (options.method || "GET").toUpperCase();
        const includeCookies = options.includeCookies !== false;
        const includeOrigin = options.includeOrigin === true;
        const includeCsrf = options.includeCsrf === true;

        const headers = { ...(options.headers || {}) };

        if (includeOrigin && normalizedDefaultOrigin && !headers.Origin && !headers.origin) {
            headers.Origin = normalizedDefaultOrigin;
        }

        if (includeCookies && !headers.Cookie && !headers.cookie) {
            const cookieHeader = cookieJar.getCookieHeader();
            if (cookieHeader) {
                headers.Cookie = cookieHeader;
            }
        }

        if (includeCsrf && !headers["X-CSRF-Token"] && !headers["x-csrf-token"]) {
            const csrfCookie = cookieJar.get("cq_csrf");
            if (csrfCookie?.value) {
                headers["X-CSRF-Token"] = csrfCookie.value;
            }
        }

        let serializedBody;
        if (options.body !== undefined) {
            if (typeof options.body === "string") {
                serializedBody = options.body;
            } else {
                serializedBody = JSON.stringify(options.body);
            }

            if (!headers["Content-Type"] && !headers["content-type"]) {
                headers["Content-Type"] = "application/json";
            }
        }

        const targetPath = path.startsWith("/") ? path : `/${path}`;
        const signal = options.signal || AbortSignal.timeout(options.timeoutMs || timeoutMs);
        const response = await fetch(`${normalizedBaseUrl}${targetPath}`, {
            method,
            headers,
            body: serializedBody,
            redirect: "manual",
            signal
        });

        const parsedCookies = parseSetCookieHeaders(response.headers);
        if (includeCookies) {
            cookieJar.updateFromHeaders(response.headers);
        }

        const rawText = await response.text();
        const contentType = response.headers.get("content-type") || "";
        let data = null;

        if (rawText && contentType.includes("application/json")) {
            try {
                data = JSON.parse(rawText);
            } catch {
                data = null;
            }
        }

        const cookiesByName = {};
        for (const cookie of parsedCookies) {
            cookiesByName[cookie.name] = cookie;
        }

        return {
            status: response.status,
            ok: response.ok,
            headers: response.headers,
            cookies: parsedCookies,
            cookiesByName,
            data,
            rawText
        };
    };

    return {
        cookieJar,
        request,
        get: (path, options = {}) => request(path, { ...options, method: "GET" }),
        post: (path, body, options = {}) => request(path, { ...options, method: "POST", body }),
        put: (path, body, options = {}) => request(path, { ...options, method: "PUT", body }),
        patch: (path, body, options = {}) => request(path, { ...options, method: "PATCH", body }),
        delete: (path, options = {}) => request(path, { ...options, method: "DELETE" })
    };
};

module.exports = {
    normalizeOrigin,
    createHttpClient
};
