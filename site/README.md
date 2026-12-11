# FirstPR Compass (agentified site)

This folder is the whole website: static files, no build step. It is the base site
(`../base-site/`) plus an in-page assistant built with the agentic-web runtime.

## Run it

From the agentic-web repository root (the commands assume this folder is at
`<output>/site`; change the path to where you put it):

```shell
node skills/agentify-website/scripts/serve_site.mjs <output>/site --port 8080
```

Open http://127.0.0.1:8080/. The page itself (search, issue check, contributing
checklist, plan) works with no key. For the assistant, expand **AI model settings**, paste
a key for the default provider (Otari) or pick another provider, and select **Save and
start**. When you are done trying it, select **Delete setup** under **Advanced settings
(optional)**, then close the tab: on `localhost` and `127.0.0.1` the runtime also keeps
saved setups, key included, in a cookie that every local port can read.

## What the assistant sends where

The assistant runs in the visitor's browser. It sends the visitor's messages, and the
GitHub data it reads for them, to the LLM provider the visitor picks, with the visitor's
own key. The page itself calls only GitHub's public API and raw files, without login.
The shortlist stays in this browser's localStorage.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `favicon.svg` | The page, with the `#assistant` section added |
| `js/` | The page's code: catalog, GitHub client with tab cache, search/readiness/guide logic, shortlist store, page object |
| `site.js` | Mounts the assistant in `#agent-app` (from the skill's template) |
| `site-actions.js` | The 8 site actions the agents can call (`website_<name>`) |
| `action-schemas.js` | Names, descriptions and inputs shared by the page and the bridge |
| `firstpr_compass.hocon` | The two-agent network (source) |
| `firstpr_compass.network.json` | The network, built from the `.hocon` (do not edit) |
| `agent-manifest.json`, `links.json` | The manifest and (empty) link file |
| `agent-mcp.json`, `.well-known/` | Discovery files written by the build (do not edit) |
| `bridge/` | `action-bridge.html` and `agent-manifest.json` (built), and `bridge-actions.js`, the 4 public reads shared with other agent sites |
| `runtime/` | The agentic-web runtime, copied unchanged (Apache-2.0, see `runtime/LICENSE.txt`) |
| `tests/` | Node tests with a scripted model and a fake GitHub |
| `_headers`, `.nojekyll` | Response headers for Netlify-style hosts; keeps `.well-known/` on GitHub Pages |

Rebuild and test (from the agentic-web repository root):

```shell
node skills/agentify-website/scripts/build_network.mjs <output>/site/firstpr_compass.hocon --manifest <output>/site/agent-manifest.json --check
node --test "<output>/site/tests/*.test.mjs"
```

## Network URL

Once hosted at `https://<host>/<path>/`, the network is
`https://<host>/<path>/firstpr_compass`. Other agent sites that call it run it in their
own visitor's browser and get only the four public reads in `bridge/bridge-actions.js`
(catalog, issue search, issue details, contributing guide). They never see a visitor's
shortlist; for the plan, their assistant points to this site's page.
