# CoCreate Fetch

`@cocreate/fetch` provides environment-specific fetching for CoCreate: a programmatic server helper and a declarative browser source handler.

## Server-side fetching

Import the default export in Node.js. It uses native Fetch, applies a 15-second timeout by default, and accepts standard Fetch options including an abort signal.

```js
import fetch from '@cocreate/fetch';

const response = await fetch('https://example.com/data.json');
const data = await response.json();
```

Set `timeout: 0` (or another non-positive value) to disable the timeout. Set `throwHttpErrors: true` to throw a `FetchError` for non-success responses; its `response` property includes status, headers, URL, and decoded response data. Otherwise the native `Response` is returned for callers to handle.

## Declarative client-side fetching

Load CoCreate Client with `@cocreate/fetch` installed. The client observes `src`, `source`, and `stream` attributes on elements and fetches their content when the element is added or an attribute changes. Same-origin content can be rendered into an element; the current session state header is sent only for same-origin requests. Cross-origin responses are not inserted as HTML. Native audio and video elements are excluded from the declarative handler; the browser manages their loading and playback.

```html
<div src="/fragments/welcome.html"></div>
<video src="/media/video.mp4" controls></video>
```

Fetched markup may contain `ObjectId()` placeholders, which are replaced with generated identifiers before rendering. The source handler preserves the existing CoCreate request lifecycle and security checks.

## Development

```sh
npm run build
npm test
```
