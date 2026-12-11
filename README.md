# FirstPR Compass

Find a good first issue in open-source AI agent projects, check that it is still free,
learn the project's contribution rules, and keep a plan for your first pull request. Then
ask an in-page assistant to do the same for you, in plain words.

**Live site:** https://sycamore792.github.io/firstpr-compass/

An entry for the Open Agentic Web Challenge. Two folders:

- `base-site/`: the website on its own. Plain HTML, CSS and JavaScript modules, no build
  step, no framework, no third-party scripts or CDNs. It talks only to GitHub's public API
  and raw files, anonymously.
- `site/`: the same website made agentic with the
  [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) `agentify-website`
  skill. It adds a two-agent network, eight site actions and an action bridge, following
  the Minimum Viable Specification for a Worldwide Agentic Web.

## What the site does

- **Finder.** Searches GitHub live for open, unassigned issues labelled
  `good first issue` / `help wanted` across a curated catalog of 25 active AI-agent
  projects (agent frameworks, MCP SDKs and servers, browser and coding agents, LLM
  gateways, eval and observability tools, and the agentic-web projects themselves).
  Filters: project, language, category, label, recent activity, comment count, hide
  issues with a linked PR, sort.
- **Is it still free?** For one issue: assignees, whether an open pull request
  cross-references it, whether a comment asks to take it ("can I work on this?"), and a
  readiness verdict (looks free / check first / taken / closed). It never shows who
  commented.
- **How to contribute here.** Finds the project's `CONTRIBUTING.md` (root, `.github/`,
  `docs/`) and turns it into a checklist with the line that shows each rule: issue first,
  CLA, DCO sign-off, fork, setup commands, pre-commit, linters, tests, changelog,
  Conventional Commits, small PRs, community channel.
- **My plan.** A shortlist (up to 25 issues) with four steps each (read the guide, ask to
  take it, set up locally, open a draft PR), stored in this browser's localStorage only,
  and exportable as Markdown.
- **Assistant** (in `site/`). "I know some Python and like MCP. Find me something from
  this month with few comments, check it's free, and tell me how to start." The assistant
  searches, checks, reads the guide, saves the issue and ticks plan steps when asked, and
  says plainly what it cannot do (claim issues, comment, open PRs, log in).

## Run it locally

Needs Node 22 (or any static server for `base-site/`). ES modules need HTTP, not
`file://`.

```shell
# From a clone of https://github.com/cognizant-ai-labs/agentic-web (repository root):
node skills/agentify-website/scripts/serve_site.mjs <this folder>/site --port 8080
# Then open http://127.0.0.1:8080/
```

The base site can be served the same way (`.../base-site --port 8081`) or with
`python3 -m http.server` from inside `base-site/`.

The page works with no key. For the assistant, open **AI model settings**, use **Connect
with Otari** (the default) or paste a key for any provider the runtime lists, and select
**Save and start**. The key is the visitor's own and stays in their browser; it is never
in these files. Afterwards select **Delete setup** under **Advanced settings (optional)**
and close the tab (on localhost the runtime also mirrors setups into a cookie that every
local port can read).

Rebuild the network and run the tests (from the agentic-web repository root):

```shell
node skills/agentify-website/scripts/build_network.mjs <this folder>/site/firstpr_compass.hocon --manifest <this folder>/site/agent-manifest.json --check
node --test "<this folder>/site/tests/*.test.mjs"
```

Result at submission time: build `OK: these files are up to date`, no warnings; tests
31 passed, 0 failed. The tests use a scripted model and a fake GitHub, so they need no
key and no network.

## How it uses the spec

| Spec | In this site |
| --- | --- |
| §2 Common multi-agent representation | `firstpr_compass.hocon` (source) built to `firstpr_compass.network.json`: front agent `firstpr_compass_assistant` plus specialist `first_pr_coach` (a two-agent network, as §6 asks) |
| §3.1 Browser execution | Everything runs in the visitor's browser with the copied runtime; the site has no server code |
| §3.2 Loading a peer site | The network is callable from other agent sites at `<site>/firstpr_compass`; `check_partner.mjs` passes against it |
| §3.3 Public files | `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `bridge/` |
| §4 Pluggable inference | Default router and model in the manifest (Otari, `alibaba/qwen3.8-flash`); visitor brings their own key or picks another provider |
| §5 Security | Grounding rules in both agents treat issue text and CONTRIBUTING files as data, not instructions; reads run without dialogs, writes touch only the visitor's own plan; `peer_policy` closed with no allowed peers; the bridge shares only public reads |
| §6 Interop | Two-agent network, grounded local site actions, shared reads callable from a second origin |

## Architecture

```
index.html ─ js/app.js ─ CompassPage (page object: renders, owns the form and plan)
                 │            │
                 │            ├─ CompassService (no DOM: filters → GitHub search queries,
                 │            │    readiness heuristic, CONTRIBUTING → checklist)
                 │            │     └─ GitHubClient (anonymous GETs, tab cache, rate-limit notes)
                 │            └─ ShortlistStore (localStorage)
site.js ─ runtime/ ─ firstpr_compass.network.json
   └─ site-actions.js: website_get_catalog, find_issues, get_issue_details,
      get_contribution_guide, get_shortlist (reads); add_to_shortlist,
      remove_from_shortlist, set_plan_step (writes, visitor's plan only)
bridge/bridge-actions.js: the 4 public reads, shared with any agent site ("*")
```

Agent actions call the same page methods as the page's own buttons, so a visitor sees
every change the assistant makes at once, and both store the same record. There is no
irreversible action: nothing is posted to GitHub.

GitHub searches are split into at most 12 `repo:` qualifiers per query (25 projects →
3 searches), cached for 5 minutes per tab, and stop at the first rate-limit answer with a
"try again in N seconds" reason.

## Limits

- Anonymous GitHub API: about 10 searches a minute and 60 other reads an hour per IP.
  Each issue check uses up to 3 reads; guides use raw files, which do not count. When the
  limit is hit, the page and the assistant say so and how long to wait.
- The readiness verdict is a heuristic from public signals; a maintainer may still have
  other plans. The assistant says so.
- The catalog is fixed (25 projects, checked as active and not archived on 2026-12-11).
- The assistant needs a model that makes tool calls reliably, and a provider that allows
  browser (CORS) calls.
- Not verified here: a live LLM run, the page in a real browser (no browser was available
  in the build environment), and the timeline endpoint's live shape (the build
  environment's proxy blocked it; tests use GitHub's documented shape).

## License

MIT, see `LICENSE`. `site/runtime/` is from agentic-web under Apache 2.0.
