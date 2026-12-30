import "@cocreate/elements";
import observer from "@cocreate/observer";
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
const selector = "[src], [source], [stream]";

const initializing = new WeakMap();

/**
 * Validates whether a given URL string points to the current origin.
 * Relative paths (e.g., "/partial.html") resolve to the same origin.
 * @param {string} urlStr - The URL to validate
 * @returns {boolean} True if safe/same-origin, false otherwise
 */
function isSameOrigin(urlStr) {
    try {
        let origin = window.location.origin;

        // Sandboxed srcdoc/about:blank documents have an opaque URL even when
        // same-origin access was explicitly granted. In that case, parent
        // access succeeds only when the browser considers the frame trusted.
        if (origin === "null" && window.parent !== window) {
            origin = window.parent.location.origin;
        }

        if (!origin || origin === "null") return false;

        const url = new URL(urlStr, origin);
        return url.origin === origin;
    } catch (err) {
        console.error("Invalid URL format:", urlStr, err);
        return false;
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
            element.getAttribute("source") ||
            element.getAttribute("stream");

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
                element.getAttribute("source") ||
                element.getAttribute("stream")) === src;
        try {
            // --- SECURITY FIX: Conditional Sensitive Headers ---
            // Only attach the local state header if fetching from the same origin.
            let headers = {};
            if (isSameOrigin(src)) {
                let state = sessionStorage.getItem("state");
                if (state) {
                    headers["X-State"] = state;
                }
            }

            let response = await fetch(src, { headers });
            if (!isCurrentRequest()) continue;

            if (response.status === 404 || response.status === 403) {
                element.setAttribute("error", response.status);
                continue;
            }

            if (response.ok && ["304", "403", "404"].includes(element.getAttribute("error"))) {
                element.removeAttribute("error");
            }

            // --- SECURITY FIX: Cross-Origin HTML Injection Prevention ---
            // Only allow rendering the fetched response directly into the HTML tree if same-origin.
            if (!isSameOrigin(src)) {
                console.warn(`[CoCreateSrc] Blocked inserting fetched text into HTML from cross-origin: ${src}`);
                element.setAttribute("error", "403-forbidden-cross-origin-html");
                continue;
            }

            let text = await response.text();
            if (!isCurrentRequest()) continue;
            if (text) {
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
    selector: "[src], [source], [stream]",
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
    attributeFilter: ["src"],
    selector: "[src], [source], [stream]",
    callback: function (mutation) {
        init(mutation.target);
    }
});

init();
