const util = require("node:util");

/**
 * Splits a combined Set-Cookie header string without breaking comma-containing Expires dates.
 *
 * @param {string} combined
 * @returns {string[]}
 */
const splitSetCookieHeader = (combined) => {
    if (typeof combined !== "string" || combined.trim().length === 0) {
        return [];
    }

    return combined
        .split(/,(?=\s*[!#$%&'*+\-.^_`|~0-9A-Za-z]+=)/)
        .map((entry) => entry.trim())
        .filter(Boolean);
};

/**
 * Parses a single Set-Cookie header line into name, value, and normalized attributes.
 *
 * @param {string} rawHeader
 * @returns {{
 *   name: string,
 *   value: string,
 *   attributes: {
 *     httpOnly: boolean,
 *     secure: boolean,
 *     sameSite: string | null,
 *     domain: string | null,
 *     path: string | null,
 *     maxAge: number | null,
 *     expires: string | null
 *   }
 * } | null}
 */
const parseSetCookieString = (rawHeader) => {
    if (typeof rawHeader !== "string" || rawHeader.trim().length === 0) {
        return null;
    }

    const parts = rawHeader.split(";").map((part) => part.trim());
    const [nameValuePart, ...attributeParts] = parts;

    const eqIndex = nameValuePart.indexOf("=");
    if (eqIndex <= 0) {
        return null;
    }

    const name = nameValuePart.slice(0, eqIndex).trim();
    const value = nameValuePart.slice(eqIndex + 1);

    const attributes = {
        httpOnly: false,
        secure: false,
        sameSite: null,
        domain: null,
        path: null,
        maxAge: null,
        expires: null
    };

    for (const attr of attributeParts) {
        const attrEqIndex = attr.indexOf("=");
        const key = (attrEqIndex === -1 ? attr : attr.slice(0, attrEqIndex)).trim().toLowerCase();
        const val = attrEqIndex === -1 ? "" : attr.slice(attrEqIndex + 1).trim();

        if (key === "httponly") {
            attributes.httpOnly = true;
        } else if (key === "secure") {
            attributes.secure = true;
        } else if (key === "samesite") {
            attributes.sameSite = val.toLowerCase();
        } else if (key === "domain") {
            attributes.domain = val || null;
        } else if (key === "path") {
            attributes.path = val;
        } else if (key === "max-age") {
            const parsedMaxAge = Number(val);
            attributes.maxAge = Number.isFinite(parsedMaxAge) ? parsedMaxAge : null;
        } else if (key === "expires") {
            attributes.expires = val;
        }
    }

    return { name, value, attributes };
};

/**
 * Extracts and parses all Set-Cookie headers from a Fetch Headers object.
 *
 * @param {Headers} headers
 * @returns {Array<ReturnType<typeof parseSetCookieString>>}
 */
const parseSetCookieHeaders = (headers) => {
    if (!headers) {
        return [];
    }

    let rawList = [];
    if (typeof headers.getSetCookie === "function") {
        rawList = headers.getSetCookie();
    } else if (typeof headers.get === "function") {
        const combined = headers.get("set-cookie");
        if (combined) {
            rawList = splitSetCookieHeader(combined);
        }
    }

    return rawList.map(parseSetCookieString).filter(Boolean);
};

/**
 * Determines whether a parsed Set-Cookie directive clears/expires the cookie.
 *
 * @param {NonNullable<ReturnType<typeof parseSetCookieString>>} parsedCookie
 * @returns {boolean}
 */
const isExpiredCookie = (parsedCookie) => {
    if (parsedCookie.value === "") {
        return true;
    }
    if (parsedCookie.attributes.maxAge !== null && parsedCookie.attributes.maxAge <= 0) {
        return true;
    }
    if (parsedCookie.attributes.expires) {
        const expiresAt = Date.parse(parsedCookie.attributes.expires);
        if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
            return true;
        }
    }
    return false;
};

/**
 * Creates an in-memory cookie jar that tracks cookies across HTTP test requests.
 */
const createCookieJar = () => {
    /** @type {Map<string, NonNullable<ReturnType<typeof parseSetCookieString>>>} */
    const store = new Map();

    const updateFromHeaders = (headers) => {
        const parsed = parseSetCookieHeaders(headers);
        for (const cookie of parsed) {
            if (isExpiredCookie(cookie)) {
                store.delete(cookie.name);
            } else {
                store.set(cookie.name, cookie);
            }
        }
        return parsed;
    };

    const getCookieHeader = () => {
        if (store.size === 0) {
            return "";
        }
        return Array.from(store.values())
            .map((cookie) => `${cookie.name}=${cookie.value}`)
            .join("; ");
    };

    const get = (name) => store.get(name) || null;
    const has = (name) => store.has(name);
    const set = (name, value, attributes = {}) => {
        store.set(name, {
            name,
            value: String(value),
            attributes: {
                httpOnly: false,
                secure: false,
                sameSite: null,
                domain: null,
                path: "/",
                maxAge: null,
                expires: null,
                ...attributes
            }
        });
    };
    const remove = (name) => store.delete(name);
    const clear = () => store.clear();
    const names = () => Array.from(store.keys());

    return {
        updateFromHeaders,
        getCookieHeader,
        get,
        has,
        set,
        delete: remove,
        clear,
        names,
        [util.inspect.custom]() {
            return `[CookieJar: ${store.size} cookie(s) (${names().join(", ")})]`;
        },
        toJSON() {
            return { cookieNames: names() };
        }
    };
};

module.exports = {
    splitSetCookieHeader,
    parseSetCookieString,
    parseSetCookieHeaders,
    createCookieJar
};
