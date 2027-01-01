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

Load CoCreate Client with `@cocreate/fetch` installed. The client observes `src` and `source` attributes on elements and fetches their content when the element is added or an attribute changes. Requests resolve against the document base URL. Content from the document origin or the exact configured application host can be rendered into an element; the current session state header is sent only to those origins. A request carrying that header rejects redirects so it cannot be forwarded to an unauthorized destination. Responses whose final URL is outside those origins, and responses from other third-party origins, are not inserted as HTML. In authorized HTML, relative declarative `src` and `source`, native resource `src`, `link[href]`, `video[poster]`, and `object[data]` references resolve against that response's final URL. Navigation links and dynamic CoCreate expressions are preserved. CSS-relative URLs and `srcset` candidates are not rewritten. Configured-host access does not grant browser network permission or replace server CORS policy. Opaque file origins cannot provide session state. Native audio and video elements are excluded from the declarative handler; the browser manages their loading and playback.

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
