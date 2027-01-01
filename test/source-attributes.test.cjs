const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createServer } = require("node:http");

const source = fs.readFileSync(require.resolve("../src/client.js"), "utf8")
    .replace(/^import .*;\s*$/gm, "")
    .replace(/^export function /gm, "function ");

class BrowserURL extends URL {
    get origin() {
        if (this.protocol === "chrome-extension:") return `${this.protocol}//${this.host}`;
        return super.origin;
    }
}

class FixtureDOMParser {
    parseFromString(markup) {
        const elements = [];
        const openings = [];
        const openingTag = /<([a-z][a-z\d:-]*)\b([^<>]*?)>/gi;
        for (const match of markup.matchAll(openingTag)) {
            const tagName = match[1];
            const attributes = new Map();
            const attributePattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
            for (const attribute of match[2].matchAll(attributePattern)) {
                attributes.set(attribute[1].toLowerCase(), attribute[2] ?? attribute[3] ?? attribute[4] ?? "");
            }
            const node = {
                localName: tagName.toLowerCase(),
                tagName: tagName.toUpperCase(),
                namespaceURI: /<svg\b/i.test(markup.slice(0, match.index)) ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml",
                hasAttribute: name => attributes.has(name.toLowerCase()),
                getAttribute: name => attributes.get(name.toLowerCase()) ?? null,
                setAttribute: (name, value) => attributes.set(name.toLowerCase(), String(value)),
                serialize() {
                    const serialized = Array.from(attributes, ([name, value]) => {
                        const escaped = value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
                        return ` ${name}="${escaped}"`;
                    }).join("");
                    return `<${tagName}${serialized}${/\/\s*>$/.test(match[0]) ? "/>" : ">"}`;
                }
            };
            elements.push(node);
            openings.push({ start: match.index, end: match.index + match[0].length, node });
        }
        return {
            querySelectorAll: () => elements,
            body: {
                get innerHTML() {
                    let result = markup;
                    for (const opening of openings.slice().reverse()) {
                        result = result.slice(0, opening.start) + opening.node.serialize() + result.slice(opening.end);
                    }
                    return result;
                }
            }
        };
    }
}

function createClient(fetchImpl = async () => ({
    status: 200,
    ok: true,
    text: async () => "fetched"
}), {
    locationUrl = "https://example.test/admin/index.html",
    baseURI = locationUrl,
    urlApi = URL,
    host,
    globalHost,
    state = "session-state",
    storageThrows = false,
    parentOrigin,
    domParser = FixtureDOMParser,
    config: suppliedConfig
} = {}) {
    const registrations = [];
    let cachedHost = host;
    let promptCalls = 0;
    const Config = suppliedConfig || {
        get: key => key === "host" ? cachedHost ?? null : null,
        async prompt(items, env, globalSetting) {
            promptCalls++;
            assert.equal(JSON.stringify(items), '{"host":{}}');
            assert.equal(env, true);
            assert.equal(globalSetting, false);
            if (cachedHost === undefined || cachedHost === null) cachedHost = globalHost ?? null;
        }
    };
    const page = new urlApi(locationUrl);
    const window = {
        location: { origin: page.origin, href: page.href },
        CoCreateConfig: globalHost === undefined ? {} : { host: globalHost }
    };
    window.parent = parentOrigin ? { location: { origin: parentOrigin } } : window;
    const document = {
        baseURI,
        querySelectorAll: () => [],
        createElement: () => {
            let parsed;
            return {
                set innerHTML(markup) { parsed = new domParser().parseFromString(markup, "text/html"); },
                get innerHTML() { return parsed.body.innerHTML; },
                querySelectorAll: selector => parsed.querySelectorAll(selector)
            };
        }
    };
    const client = vm.runInNewContext(`${source}\n({ init, initElements, selector, resolveBackendOrigin, rebaseResourceReferences })`, {
        document,
        observer: { init: registration => registrations.push(registration) },
        URL: urlApi,
        DOMParser: domParser,
        fetch: fetchImpl,
        window,
        Config,
        sessionStorage: {
            getItem() {
                if (storageThrows) throw new Error("sessionStorage unavailable");
                return state;
            }
        },
        ObjectId: () => ({ toString: () => "object-id" }),
        console
    });
    return { ...client, registrations, get promptCalls() { return promptCalls; } };
}

function element(attributes = {}) {
    const values = new Map(Object.entries(attributes));
    const rendered = [];
    return {
        tagName: "DIV",
        rendered,
        getAttribute: name => values.get(name) ?? null,
        hasAttribute: name => values.has(name),
        setAttribute: (name, value) => values.set(name, String(value)),
        removeAttribute: name => values.delete(name),
        async setValue(value) { rendered.push(value); }
    };
}

test("src and source resolve in precedence order; stream alone is ignored", async () => {
    const urls = [];
    const client = createClient(async url => {
        urls.push(url);
        return { status: 200, ok: true, url, text: async () => url };
    });

    const sourceOnly = element({ source: "/source.html" });
    await client.initElements([sourceOnly]);
    const both = element({ src: "/src.html", source: "/source.html" });
    await client.initElements([both]);
    await client.initElements([element({ stream: "/legacy.html" })]);

    assert.deepEqual(urls, ["https://example.test/source.html", "https://example.test/src.html"]);
    assert.deepEqual(sourceOnly.rendered, ["https://example.test/source.html"]);
    assert.deepEqual(both.rendered, ["https://example.test/src.html"]);
});

test("source observers share the selector and watch both supported attributes", () => {
    const client = createClient();
    const added = client.registrations.find(item => item.name === "CoCreateSrc");
    const attributes = client.registrations.find(item => item.name === "CoCreateSrcAttributes");

    assert.equal(client.selector, "[src], [source]");
    assert.equal(added.selector, client.selector);
    assert.equal(attributes.selector, client.selector);
    assert.deepEqual(Array.from(attributes.attributeFilter), ["src", "source"]);
});

test("a stale source response is discarded after the source attribute changes", async () => {
    const pending = [];
    const client = createClient(url => new Promise(resolve => pending.push({ url, resolve })));
    const target = element({ source: "/first.html" });
    const first = client.initElements([target]);
    target.setAttribute("source", "/second.html");
    const second = client.initElements([target]);

    while (pending.length < 2) await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(pending.map(item => item.url), ["https://example.test/first.html", "https://example.test/second.html"]);
    pending[1].resolve({ status: 200, ok: true, url: pending[1].url, text: async () => "second" });
    await second;
    pending[0].resolve({ status: 200, ok: true, url: pending[0].url, text: async () => "first" });
    await first;

    assert.deepEqual(target.rendered, ["second"]);
});

test("added nodes and changes to either source attribute trigger retrieval", async () => {
    const urls = [];
    const client = createClient(async url => {
        urls.push(url);
        return { status: 200, ok: true, url, text: async () => url };
    });
    const added = client.registrations.find(item => item.name === "CoCreateSrc");
    const changed = client.registrations.find(item => item.name === "CoCreateSrcAttributes");
    const first = element({ src: "/inserted.html" });
    const second = element({ src: "/before.html" });

    added.callback({ target: first });
    while (first.rendered.length === 0) await new Promise(resolve => setImmediate(resolve));
    second.setAttribute("src", "/changed-src.html");
    changed.callback({ target: second });
    while (second.rendered.length === 0) await new Promise(resolve => setImmediate(resolve));
    second.removeAttribute("src");
    second.setAttribute("source", "/changed-source.html");
    changed.callback({ target: second });
    while (second.rendered.length < 2) await new Promise(resolve => setImmediate(resolve));

    assert.deepEqual(urls, [
        "https://example.test/inserted.html",
        "https://example.test/changed-src.html",
        "https://example.test/changed-source.html"
    ]);
});

test("native media and other excluded elements are not fetched", async () => {
    const urls = [];
    const client = createClient(async url => {
        urls.push(url);
        return { status: 200, ok: true, url, text: async () => "fetched" };
    });

    for (const tagName of ["IMG", "VIDEO", "AUDIO", "SCRIPT", "INPUT", "IFRAME", "FRAME", "LINK", "SOURCE"]) {
        await client.initElements([{ tagName, getAttribute: () => "/resource" }]);
    }

    assert.deepEqual(urls, []);
});

test("same-origin state headers and cross-origin HTML protection remain intact", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "response" };
    });
    const local = element({ src: "/local.html" });
    const external = element({ src: "https://other.example/external.html" });

    await client.initElements([local, external]);

    assert.equal(requests[0].options.headers["X-State"], "session-state");
    assert.equal(requests[0].options.redirect, "error");
    assert.equal(requests[1].options.headers["X-State"], undefined);
    assert.deepEqual(local.rendered, ["response"]);
    assert.deepEqual(external.rendered, []);
    assert.equal(external.getAttribute("error"), "403-forbidden-cross-origin-html");
});

test("duplicate initialization shares an in-flight source request", async () => {
    let resolveFetch;
    let requests = 0;
    const client = createClient((url) => {
        requests++;
        return new Promise(resolve => { resolveFetch = response => resolve({ ...response, url }); });
    });
    const target = element({ src: "/once.html" });
    const first = client.initElements([target]);
    const second = client.initElements([target]);

    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests, 1);
    resolveFetch({ status: 200, ok: true, text: async () => "once" });
    await Promise.all([first, second]);
    assert.deepEqual(target.rendered, ["once"]);
});

test("backend origin normalization follows HTTP, HTTPS, WS, and WSS host rules", () => {
    const client = createClient();
    assert.equal(client.resolveBackendOrigin("backend.example"), "https://backend.example");
    assert.equal(client.resolveBackendOrigin("https://backend.example:8443"), "https://backend.example:8443");
    assert.equal(client.resolveBackendOrigin("http://backend.example:8080"), "http://backend.example:8080");
    assert.equal(client.resolveBackendOrigin("wss://backend.example:9443"), "https://backend.example:9443");
    assert.equal(client.resolveBackendOrigin("ws://backend.example:8080"), "http://backend.example:8080");
    assert.equal(client.resolveBackendOrigin("localhost:3000"), "http://localhost:3000");
    assert.equal(client.resolveBackendOrigin("127.0.0.1:8081"), "http://127.0.0.1:8081");
    assert.equal(client.resolveBackendOrigin("[::1]:9000"), "http://[::1]:9000");
    assert.equal(client.resolveBackendOrigin(undefined), undefined);
    assert.equal(client.resolveBackendOrigin(null), undefined);
    assert.equal(client.resolveBackendOrigin(""), undefined);
});

test("malformed and ambiguous configured backend hosts are rejected", () => {
    const client = createClient();
    for (const host of [
        "   ",
        "ftp://backend.example",
        "https://user:secret@backend.example",
        "https://backend.example/path",
        "https://backend.example?query=1",
        "https://backend.example#fragment",
        "backend.example,other.example",
        "https://"
    ]) {
        assert.throws(() => client.resolveBackendOrigin(host), /Configured host/);
    }
});

test("relative requests use document.baseURI while root-relative and absolute URLs are preserved", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "response" };
    }, {
        locationUrl: "https://example.test/admin/index.html",
        baseURI: "https://example.test/admin/nested/"
    });
    await client.initElements([
        element({ src: "fragment.html?view=small#panel" }),
        element({ src: "/root.html?mode=wide#main" }),
        element({ src: "https://other.example/external.html?x=1#y" })
    ]);

    assert.deepEqual(requests.map(request => request.url), [
        "https://example.test/admin/nested/fragment.html?view=small#panel",
        "https://example.test/root.html?mode=wide#main",
        "https://other.example/external.html?x=1#y"
    ]);
    assert.equal(requests[0].options.headers["X-State"], "session-state");
    assert.equal(requests[2].options.headers["X-State"], undefined);
});

test("opaque about documents retain the explicitly accessible parent-origin fallback", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "parent response" };
    }, {
        locationUrl: "about:blank",
        baseURI: "https://example.test/frame/",
        parentOrigin: "https://example.test"
    });
    const target = element({ src: "fragment.html" });

    await client.initElements([target]);

    assert.equal(requests[0].url, "https://example.test/frame/fragment.html");
    assert.equal(requests[0].options.headers["X-State"], "session-state");
    assert.deepEqual(target.rendered, ["parent response"]);
});

test("configured backend HTML is inserted and X-State is sent only to that exact origin", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "backend html" };
    }, {
        locationUrl: "chrome-extension://extension-id/admin/index.html",
        host: "wss://backend.example:8443"
    });
    const backend = element({ src: "https://backend.example:8443/fragments/panel.html" });
    const lookalike = element({ src: "https://backend.example.evil.test/fragments/panel.html" });
    const otherPort = element({ src: "https://backend.example:8444/fragments/panel.html" });

    await client.initElements([backend, lookalike, otherPort]);

    assert.equal(requests[0].options.headers["X-State"], "session-state");
    assert.equal(requests[0].url, "https://backend.example:8443/fragments/panel.html");
    assert.deepEqual(backend.rendered, ["backend html"]);
    for (const [index, target] of [[1, lookalike], [2, otherPort]]) {
        assert.equal(requests[index].options.headers["X-State"], undefined);
        assert.deepEqual(target.rendered, []);
        assert.equal(target.getAttribute("error"), "403-forbidden-cross-origin-html");
    }
});

test("standalone browser initialization resolves host through the Config API", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "resolved" };
    }, {
        locationUrl: "chrome-extension://extension-id/index.html",
        globalHost: "backend.example"
    });
    const first = element({ src: "https://backend.example/first.html" });
    const second = element({ src: "https://backend.example/second.html" });

    await client.initElements([first, second]);

    assert.equal(client.promptCalls, 1);
    assert.equal(requests.length, 2);
    assert.ok(requests.every(request => request.options.headers["X-State"] === "session-state"));
    assert.deepEqual(first.rendered, ["resolved"]);
    assert.deepEqual(second.rendered, ["resolved"]);
});

test("final response origin is checked even when fetch follows an unauthorized redirect", async () => {
    const client = createClient(async requestUrl => ({
        status: 200,
        ok: true,
        url: "https://backend.example.evil.test/redirected.html",
        text: async () => "must not insert"
    }), { host: "https://backend.example" });
    const target = element({ src: "https://backend.example/redirect.html" });

    await client.initElements([target]);

    assert.deepEqual(target.rendered, []);
    assert.equal(target.getAttribute("error"), "403-forbidden-cross-origin-html");
});

test("X-State requests reject redirects before an unauthorized target receives the header", async () => {
    let targetRequests = 0;
    let sourceState;
    const targetServer = createServer((request, response) => {
        targetRequests++;
        response.end("redirect target");
    });
    const sourceServer = createServer((request, response) => {
        sourceState = request.headers["x-state"];
        response.writeHead(302, { location: `http://127.0.0.1:${targetServer.address().port}/collect` });
        response.end();
    });
    const listen = server => new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const close = server => new Promise(resolve => server.close(resolve));

    await listen(targetServer);
    await listen(sourceServer);
    try {
        const sourceOrigin = `http://127.0.0.1:${sourceServer.address().port}`;
        const client = createClient(globalThis.fetch, {
            locationUrl: "chrome-extension://extension-id/index.html",
            host: sourceOrigin
        });
        const target = element({ src: `${sourceOrigin}/redirect` });
        await client.initElements([target]);

        assert.equal(sourceState, "session-state");
        assert.equal(targetRequests, 0);
        assert.deepEqual(target.rendered, []);
    } finally {
        await Promise.all([close(sourceServer), close(targetServer)]);
    }
});

test("Chrome, Android and Windows origins preserve local requests and permit the exact backend", async () => {
    for (const locationUrl of [
        "chrome-extension://extension-id/admin/index.html",
        "https://appassets.androidplatform.net/admin/index.html",
        "https://appassets.cocreate.local/admin/index.html"
    ]) {
        const requests = [];
        const client = createClient(async (url, options) => {
            requests.push({ url, options });
            return { status: 200, ok: true, url, text: async () => "fragment" };
        }, { locationUrl, host: "wss://backend.example:9443", urlApi: BrowserURL });
        const local = element({ src: "/components/local.html" });
        const remote = element({ src: "https://backend.example:9443/components/remote.html" });

        await client.initElements([local, remote]);

        assert.equal(requests[0].url, new BrowserURL("/components/local.html", locationUrl).href);
        assert.equal(requests[0].options.headers["X-State"], "session-state");
        assert.equal(requests[1].url, "https://backend.example:9443/components/remote.html");
        assert.equal(requests[1].options.headers["X-State"], "session-state");
        assert.deepEqual(local.rendered, ["fragment"]);
        assert.deepEqual(remote.rendered, ["fragment"]);
    }
});

test("file origins cannot authorize local HTML, but can request the configured backend without session state", async () => {
    const requests = [];
    const client = createClient(async (url, options) => {
        requests.push({ url, options });
        return { status: 200, ok: true, url, text: async () => "file response" };
    }, {
        locationUrl: "file:///Applications/CoCreate/admin/index.html",
        baseURI: "file:///Applications/CoCreate/admin/index.html",
        host: "https://backend.example",
        storageThrows: true
    });
    const local = element({ src: "./local.html" });
    const backend = element({ src: "https://backend.example/fragments/remote.html" });

    await client.initElements([local, backend]);

    assert.equal(requests[0].url, "file:///Applications/CoCreate/admin/local.html");
    assert.equal(requests[0].options.headers["X-State"], undefined);
    assert.deepEqual(local.rendered, []);
    assert.equal(local.getAttribute("error"), "403-forbidden-cross-origin-html");
    assert.equal(requests[1].options.headers["X-State"], undefined);
    assert.deepEqual(backend.rendered, ["file response"]);
});

test("server-side Fetch remains a native URL-preserving wrapper", async () => {
    const { default: Fetch } = await import("../src/server.js");
    const nativeFetch = globalThis.fetch;
    let received;
    const response = { ok: true, status: 200 };
    globalThis.fetch = async (input, options) => {
        received = { input, options };
        return response;
    };
    try {
        const result = await Fetch("https://server.example/resource?one=1#part", {
            timeout: 0,
            headers: { "X-Test": "preserved" }
        });
        assert.equal(result, response);
        assert.equal(received.input, "https://server.example/resource?one=1#part");
        assert.equal(received.options.headers["X-Test"], "preserved");
        assert.equal(received.options.signal, undefined);
    } finally {
        globalThis.fetch = nativeFetch;
    }
});

test("fetched HTML resource references rebase against its final response URL", () => {
    const client = createClient();
    const markup = [
        '<img src="/images/icon.png?size=2#preview">',
        '<div source="../components/panel.html?mode=small#body"></div>',
        '<video poster="./media/poster.jpg"></video>',
        '<object data="../media/document.svg"></object>',
        '<link rel="stylesheet" href="../styles/app.css">',
        '<script src="./scripts/remote.js"></script>',
        '<a href="../navigation/next.html">Navigate</a>',
        '<img src="https://cdn.example/image.png">',
        '<img src="data:image/png;base64,AAAA">',
        '<img src="blob:https://example.test/1234">',
        '<img src="#local-fragment">',
        '<div source="{{component.path}}"></div>',
        '<img src="$profile.avatar">'
    ].join("");
    const result = client.rebaseResourceReferences(markup, "https://backend.example/views/v2/page.html");

    assert.match(result, /src="https:\/\/backend\.example\/images\/icon\.png\?size=2#preview"/);
    assert.match(result, /source="https:\/\/backend\.example\/views\/components\/panel\.html\?mode=small#body"/);
    assert.match(result, /poster="https:\/\/backend\.example\/views\/v2\/media\/poster\.jpg"/);
    assert.match(result, /data="https:\/\/backend\.example\/views\/media\/document\.svg"/);
    assert.match(result, /href="https:\/\/backend\.example\/views\/styles\/app\.css"/);
    assert.match(result, /src="https:\/\/backend\.example\/views\/v2\/scripts\/remote\.js"/);
    assert.match(result, /<a href="\.\.\/navigation\/next\.html">/);
    assert.match(result, /src="https:\/\/cdn\.example\/image\.png"/);
    assert.match(result, /src="data:image\/png;base64,AAAA"/);
    assert.match(result, /src="blob:https:\/\/example\.test\/1234"/);
    assert.match(result, /src="#local-fragment"/);
    assert.match(result, /source="\{\{component\.path\}\}"/);
    assert.match(result, /src="\$profile\.avatar"/);
});

test("nested fetched fragments each use their own authorized final response URL", async () => {
    const requests = [];
    const client = createClient(async url => {
        requests.push(url);
        if (url.endsWith("/fragments/page.html")) return {
            status: 200, ok: true, url: "https://backend.example/views/v1/page.html",
            text: async () => '<div source="../nested/child.html"></div><img src="./assets/page.png">'
        };
        return {
            status: 200, ok: true, url: "https://backend.example/views/nested/child.html",
            text: async () => '<img src="../images/child.png">'
        };
    }, { host: "backend.example" });
    const page = element({ src: "https://backend.example/fragments/page.html" });

    await client.initElements([page]);
    assert.match(page.rendered[0], /source="https:\/\/backend\.example\/views\/nested\/child\.html"/);
    assert.match(page.rendered[0], /src="https:\/\/backend\.example\/views\/v1\/assets\/page\.png"/);
    const child = element({ source: "https://backend.example/views/nested/child.html" });
    await client.initElements([child]);

    assert.deepEqual(requests, [
        "https://backend.example/fragments/page.html",
        "https://backend.example/views/nested/child.html"
    ]);
    assert.match(child.rendered[0], /src="https:\/\/backend\.example\/views\/images\/child\.png"/);
});

test("unauthorized final responses are rejected before HTML parsing or insertion", async () => {
    let parses = 0;
    class TrackingParser extends FixtureDOMParser {
        parseFromString(...args) {
            parses++;
            return super.parseFromString(...args);
        }
    }
    const client = createClient(async url => ({
        status: 200, ok: true, url: "https://backend.example.attacker.test/final.html",
        text: async () => '<img src="/secret.png">'
    }), { host: "backend.example", domParser: TrackingParser });
    const target = element({ src: "https://backend.example/page.html" });

    await client.initElements([target]);

    assert.equal(parses, 0);
    assert.deepEqual(target.rendered, []);
    assert.equal(target.getAttribute("error"), "403-forbidden-cross-origin-html");
});
