import "@cocreate/elements";
import observer from "@cocreate/observer";
import Config from "@cocreate/config";
import { ObjectId } from "@cocreate/utils";

const sourceTagNames = new Set([
    "IMG",
    "VIDEO",
    "AUDIO",
    "SCRIPT",
    "INPUT",
    "IFRAME",
    "FRAME",
    "LINK",
    "SOURCE"
]);
const selector = "[src], [source]";

const initializing = new WeakMap();
let hostInitialization;

export function resolveBackendOrigin(host) {
	if (host === undefined || host === null || host === "") return undefined;
	if (typeof host !== "string" || !host.trim()) {
		throw new Error("Configured host must be a nonempty hostname or HTTP, HTTPS, WS, or WSS URL.");
	}

	const value = host.trim();
	if (value.includes(",")) throw new Error("Configured host must resolve to one hostname.");

	let url;
	try {
		if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
			url = new URL(value);
			if (url.protocol === "ws:") url.protocol = "http:";
			else if (url.protocol === "wss:") url.protocol = "https:";
		} else {
			const closingBracket = value.indexOf("]");
			const authorityHost = value.startsWith("[") && closingBracket !== -1
				? value.slice(1, closingBracket)
				: value.split(":", 1)[0];
			const localHost = authorityHost === "localhost" || authorityHost.endsWith(".localhost") ||
				authorityHost === "::1" || authorityHost === "0.0.0.0" || /^127\./.test(authorityHost);
			url = new URL(`${localHost ? "http" : "https"}://${value}`);
		}
	} catch {
		throw new Error("Configured host must be a valid hostname or HTTP, HTTPS, WS, or WSS URL.");
	}

	if (!["http:", "https:"].includes(url.protocol)) {
		throw new Error("Configured host URL must use HTTP, HTTPS, WS, or WSS.");
	}
	if (url.username || url.password || !url.hostname || url.pathname !== "/" || url.search || url.hash) {
		throw new Error("Configured host must contain only a hostname and optional port, without credentials, path, query, or fragment.");
	}

	return url.origin;
}

async function getConfiguredBackendOrigin() {
	let host = Config.get("host");
	if (host === null || host === undefined) {
		// The Client integration initializes Config before modules load. A direct
		// browser import can use the same Config API to load the existing global.
		hostInitialization ??= Config.prompt({ host: {} }, true, false);
		await hostInitialization;
		host = Config.get("host");
	}
	return resolveBackendOrigin(host);
}

function responseOrigin(response, requestUrl) {
	try {
		return new URL(response.url || requestUrl.href).origin;
	} catch {
		return undefined;
	}
}

function isDynamicResourceReference(value) {
	return value.includes("{{") || value.includes("}}") || value.startsWith("$") || value.includes("${");
}

function isResourceAttribute(element, name) {
	const tagName = element.localName?.toLowerCase() || element.tagName?.toLowerCase();
	if (name === "src" || name === "source") return true;
	if (name === "poster") return tagName === "video";
	if (name === "data") return tagName === "object";
	if (name === "href") {
		return tagName === "link" ||
			(element.namespaceURI === "http://www.w3.org/2000/svg" &&
				["image", "use", "feimage"].includes(tagName));
	}
	return false;
}

function rebaseResourceReferences(markup, baseUrl) {
	const parsed = document.createElement("div");
	parsed.innerHTML = String(markup);
	for (const element of parsed.querySelectorAll("[src], [source], [poster], [data], [href]")) {
		for (const name of ["src", "source", "poster", "data", "href"]) {
			if (!element.hasAttribute(name) || !isResourceAttribute(element, name)) continue;
			const reference = element.getAttribute(name);
			const value = reference?.trim();
			if (!value || value.startsWith("#") || value.startsWith("//") || isDynamicResourceReference(value)) continue;
			if (/^[a-z][a-z\d+.-]*:/i.test(value)) continue;
			try {
				element.setAttribute(name, new URL(value, baseUrl).href);
			} catch {
				// Preserve malformed references for the existing element handling path.
			}
		}
	}
	return parsed.innerHTML;
}

function getDocumentOrigin() {
	const origin = window.location.origin;
	if (origin !== "null" || !window.parent || window.parent === window) return origin;
	try {
		return window.parent.location.origin;
	} catch {
		return origin;
	}
}

function init(elements) {
    if (elements?.tagName && sourceTagNames.has(elements.tagName)) return;

    if (elements && !Array.isArray(elements)) elements = [elements];

    if (!elements) elements = document.querySelectorAll(selector);

    initElements(elements);
}

async function initElements(elements) {
    for (let element of elements) {
        if (sourceTagNames.has(element.tagName)) continue;

        let src =
            element.getAttribute("src") ||
            element.getAttribute("source");

        if (!src || /{{\s*([\w\W]+)\s*}}/g.test(src)) continue;

        let initialize = initializing.get(element);

        if (element.hasAttribute("rendered")) {
            element.removeAttribute("rendered");
            initializing.set(element, { src });
            continue
        }
        if (initialize && initialize.src === src) continue;


        const request = { src };
        initializing.set(element, request);
        const isCurrentRequest = () =>
            initializing.get(element) === request &&
            (element.getAttribute("src") ||
                element.getAttribute("source")) === src;
        try {
			const baseUrl = document.baseURI || window.location.href;
			const requestUrl = new URL(src, baseUrl);
			const documentOrigin = getDocumentOrigin();
			let backendOrigin;
			try {
				backendOrigin = await getConfiguredBackendOrigin();
			} catch (error) {
				console.error("Invalid configured application host:", error);
			}
			const permittedOrigins = new Set();
			if (documentOrigin && documentOrigin !== "null") permittedOrigins.add(documentOrigin);
			if (backendOrigin) permittedOrigins.add(backendOrigin);
			const permittedRequest = permittedOrigins.has(requestUrl.origin);

			// The session state is sensitive. Only send it to the executing
			// application's origin or the exact configured backend origin.
            let headers = {};
			if (permittedRequest) {
				let state;
				try { state = sessionStorage.getItem("state"); }
				catch { /* Opaque and restricted origins may not expose sessionStorage. */ }
                if (state) {
                    headers["X-State"] = state;
                }
            }

			const options = { headers };
			// Fetch follows redirects by default. A request carrying X-State must
			// not forward it to a redirect target before that target can be checked.
			if (headers["X-State"]) options.redirect = "error";

			let response = await fetch(requestUrl.href, options);
            if (!isCurrentRequest()) continue;

            if (response.status === 404 || response.status === 403) {
                element.setAttribute("error", response.status);
                continue;
            }

            if (response.ok && ["304", "403", "404"].includes(element.getAttribute("error"))) {
                element.removeAttribute("error");
            }

			const finalOrigin = responseOrigin(response, requestUrl);
			if (!permittedRequest || !permittedOrigins.has(finalOrigin)) {
                console.warn(`[CoCreateSrc] Blocked inserting fetched text into HTML from cross-origin: ${src}`);
                element.setAttribute("error", "403-forbidden-cross-origin-html");
                continue;
            }

            let text = await response.text();
            if (!isCurrentRequest()) continue;
            if (text) {
                text = rebaseResourceReferences(text, response.url || requestUrl.href);
                // Replace ObjectId() with a new ObjectId
                text = text.replaceAll("ObjectId()", () => {
                    return ObjectId().toString();
                });
                await element.setValue(text);
            }
        } catch (err) {
            console.log("FetchSrc error:" + err);
        }
    }
}

observer.init({
    name: "CoCreateSrc",
    types: ["addedNodes"],
    selector,
    callback: function (mutation) {
        if (mutation.move) return;
        init(mutation.target);
    }
});

observer.init({
    name: "CoCreateSrcOperator",
    types: ["addedNodes"],
    selector: "img",
    callback: function (mutation) {
        let src = mutation.target.getAttribute("src");
        if (src) {
            mutation.target.setAttribute("src", src);
        }
    }
});

observer.init({
    name: "CoCreateSrcAttributes",
    types: ["attributes"],
    attributeFilter: ["src", "source"],
    selector,
    callback: function (mutation) {
        init(mutation.target);
    }
});

init();
