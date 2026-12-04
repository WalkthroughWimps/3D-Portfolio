# TOP FRUIT on Labs (view-only)

`labs.matthallportfolio.com/top-fruit` shows a view-only copy of the TOP FRUIT site, with the client's agreement.
No password. Because this repository is public and the site contains the client's product photography, the
site itself is **not** stored here.

## How it works

1. `_worker.js` (this folder) is inlined into the Labs Worker by `labs/build-labs-root.js`, which runs it **only**
   for `/top-fruit` and `/top-fruit/*`. All other Labs pages are served as before.
2. It forwards page views (GET and HEAD) to a separate **private** Cloudflare Pages project, `top-fruit-private`,
   adding a secret key. That project answers only requests that carry the key.
3. The Labs copy is kept apart from the real site's tools. `/top-fruit/admin/`, `/top-fruit/staff/` and
   `/top-fruit/api/` are never forwarded (404), and nothing but GET and HEAD gets through. The inquiry form in the
   Labs build is a demo that sends nothing: it leads to a mock team inbox and inquiry log inside the browser.

Nothing secret is in this repository. Without the key, the page shows a 503 message.

## Settings (Cloudflare > Workers & Pages > labs-root > Settings > Variables and Secrets)

| Name | Kind | What it is |
| --- | --- | --- |
| `TOP_FRUIT_UPSTREAM_KEY` | secret | must equal the `LABS_KEY` secret on `top-fruit-private` |
| `TOP_FRUIT_UPSTREAM` | optional | the private project's address; defaults to `https://top-fruit-private.pages.dev` |

`TOP_FRUIT_PASSWORD` is no longer used and can be deleted.

## Updating the Labs copy

It is built and deployed from the TOP FRUIT workspace (not from this repository). Use the demo build, so the
form sends nothing:

```
npm run deploy:labs
```

## Removing the page

Delete the lines in `labs/build-labs-root.js` that inline `_worker.js`. `/top-fruit/` then serves the older static
placeholder from `labs/top-fruit-source/`, which holds no client photos.
