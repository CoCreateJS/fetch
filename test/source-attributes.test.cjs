const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../src/client.js"), "utf8")
    .replace(/^import .*;\s*$/gm, "");

function createClient(fetchImpl = async () => ({
    status: 200,
    ok: true,
    text: async () => "fetched"
})) {
    const registrations = [];
    const client = vm.runInNewContext(`${source}\n({ init, initElements, selector })`, {
        document: { querySelectorAll: () => [] },
        observer: { init: registration => registrations.push(registration) },
        URL,
        fetch: fetchImpl,
        window: { location: { origin: "https://example.test" } },
        sessionStorage: { getItem: () => "session-state" },
        ObjectId: () => ({ toString: () => "object-id" }),
        console
    });
    return { ...client, registrations };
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
        return { status: 200, ok: true, text: async () => url };
    });

    const sourceOnly = element({ source: "/source.html" });
    await client.initElements([sourceOnly]);
    const both = element({ src: "/src.html", source: "/source.html" });
    await client.initElements([both]);
    await client.initElements([element({ stream: "/legacy.html" })]);

    assert.deepEqual(urls, ["/source.html", "/src.html"]);
    assert.deepEqual(sourceOnly.rendered, ["/source.html"]);
    assert.deepEqual(both.rendered, ["/src.html"]);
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

    assert.deepEqual(pending.map(item => item.url), ["/first.html", "/second.html"]);
    pending[1].resolve({ status: 200, ok: true, text: async () => "second" });
    await second;
    pending[0].resolve({ status: 200, ok: true, text: async () => "first" });
    await first;

    assert.deepEqual(target.rendered, ["second"]);
});

test("added nodes and changes to either source attribute trigger retrieval", async () => {
    const urls = [];
    const client = createClient(async url => {
        urls.push(url);
        return { status: 200, ok: true, text: async () => url };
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

    assert.deepEqual(urls, ["/inserted.html", "/changed-src.html", "/changed-source.html"]);
});

test("native media and other excluded elements are not fetched", async () => {
    const urls = [];
    const client = createClient(async url => {
        urls.push(url);
        return { status: 200, ok: true, text: async () => "fetched" };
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
        return { status: 200, ok: true, text: async () => "response" };
    });
    const local = element({ src: "/local.html" });
    const external = element({ src: "https://other.example/external.html" });

    await client.initElements([local, external]);

    assert.equal(requests[0].options.headers["X-State"], "session-state");
    assert.equal(requests[1].options.headers["X-State"], undefined);
    assert.deepEqual(local.rendered, ["response"]);
    assert.deepEqual(external.rendered, []);
    assert.equal(external.getAttribute("error"), "403-forbidden-cross-origin-html");
});

test("duplicate initialization shares an in-flight source request", async () => {
    let resolveFetch;
    let requests = 0;
    const client = createClient(() => {
        requests++;
        return new Promise(resolve => { resolveFetch = resolve; });
    });
    const target = element({ src: "/once.html" });
    const first = client.initElements([target]);
    const second = client.initElements([target]);

    assert.equal(requests, 1);
    resolveFetch({ status: 200, ok: true, text: async () => "once" });
    await Promise.all([first, second]);
    assert.deepEqual(target.rendered, ["once"]);
});
