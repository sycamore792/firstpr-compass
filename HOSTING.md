# Hosting FirstPR Compass

The agentified site is the `site/` folder: static files only. Any static host works.
Publish the folder as it is, including `.well-known/`, `bridge/`, `runtime/` and the dot
files. `site/tests/` and `site/firstpr_compass.hocon` are not needed by visitors; leaving
them in is harmless (everything in the network is public anyway).

Use HTTPS. The visitor's key is stored in the browser for the site's origin.

## Headers the site needs

| Path | Header |
| --- | --- |
| `/agent-manifest.json` | `Access-Control-Allow-Origin: *` |
| `/firstpr_compass.network.json` | `Access-Control-Allow-Origin: *` |
| `/links.json` | `Access-Control-Allow-Origin: *` |
| `/agent-mcp.json` | `Access-Control-Allow-Origin: *` |
| `/.well-known/nsdeploy.json` | `Access-Control-Allow-Origin: *` |
| `/.well-known/nsdeploy-agent.json` | `Access-Control-Allow-Origin: *` |
| `/runtime/sandbox-worker.js` | `Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` |

Do not send `X-Frame-Options` or a `frame-ancestors` policy for `bridge/`: other agent
sites load `bridge/action-bridge.html` in a hidden frame. If the site is under a subpath,
prefix every path above with it. If you add a Content-Security-Policy for the page, allow
the LLM router (`https://api.otari.ai`, plus any provider visitors may pick) and
`https://api.github.com` and `https://raw.githubusercontent.com` in `connect-src`.

`site/_headers` already holds these rules for Netlify, Cloudflare Pages and other hosts
that read a `_headers` file.

## GitHub Pages (step by step)

1. Create a new public repository on GitHub, for example `firstpr-compass`.
2. Copy the **contents** of `site/` to the repository root (so `index.html`,
   `agent-manifest.json`, `.nojekyll` and `.well-known/` are at the top). Add the
   top-level `README.md` and `LICENSE` too if you like.
3. Commit and push to `main`.
4. In the repository: **Settings → Pages → Build and deployment → Source: Deploy from a
   branch**, branch `main`, folder `/ (root)`. Save.
5. Wait for the Pages build, then open `https://<user>.github.io/firstpr-compass/`.
6. Check the headers:

   ```shell
   curl -sI https://<user>.github.io/firstpr-compass/agent-manifest.json | grep -i access-control
   curl -sI https://<user>.github.io/firstpr-compass/.well-known/nsdeploy.json
   ```

   GitHub Pages has served `Access-Control-Allow-Origin: *` on its files; confirm it with
   the first command. The `.nojekyll` file makes Pages publish `.well-known/` (Jekyll
   skips dot folders otherwise).
7. Check that other agent sites can call it (from an agentic-web clone):

   ```shell
   node skills/agentify-website/scripts/check_partner.mjs https://<user>.github.io/firstpr-compass/firstpr_compass
   ```

**Limit:** GitHub Pages cannot set custom headers, so it cannot send the
Content-Security-Policy for `runtime/sandbox-worker.js`. The site works without it (this
site ships no coded-tool bundle), but for the full hardening the skill recommends, host on
Netlify or Cloudflare Pages, which read `site/_headers`:

- **Netlify:** drag the `site/` folder onto the Netlify dashboard ("Deploy manually"), or
  connect the repository with publish directory `/` and no build command.
- **Cloudflare Pages:** create a project from the repository, framework preset "None",
  build command empty, output directory `/`.

Also, `.well-known/` files are only found by tools at the domain root. On a project page
(`<user>.github.io/firstpr-compass/`) they are not at the root; the browser runtime does
not need them, and linkers fall back to `agent-manifest.json`. A custom domain or a
`<user>.github.io` user site puts them at the root.

## The network URL

The network address is the folder that holds `agent-manifest.json`, plus the network
name:

```
https://<host>/<path>/firstpr_compass
```

Other agent sites add that URL to a calling agent's tools and the origin to their
`allowed_peers`. They get the four public reads only (catalog, issue search, issue
details, contributing guide); a visitor's plan never leaves this site's page.

## How others find the site

The spec needs no central registry. To be listed (both publish the site, so do this
yourself when you are ready):

- **NANDA Index** (https://nandaindex.org/): register the site and give the network URL
  above.
- **List of agentic websites** in the agentic-web repository
  (`docs/agentic_websites.md`): open a pull request adding a line with the site's name,
  URL, network URL and a one-sentence description.
- Link the live site from the Devpost submission and from the repository's About box.
