// Tests for every action in site-actions.js, per references/site_actions.md:
// reads change nothing (page, page state, storage, focus); writes change the state and
// the visible page at once and move no focus; every input the schema and the operation
// refuse leaves everything as it was; each filter and limit is applied; the page's own
// controls and the agent's actions store the same records. GitHub is the fake in
// fake_github.mjs: no test reaches the network.
import assert from "node:assert/strict";
import test from "node:test";
import { App, CompassService, GitHubClient, SiteHarness, ShortlistStore, TabCache, github, storage } from "./site_harness.mjs";
import { ISSUES } from "./fake_github.mjs";
import { CatalogData } from "../js/catalog-data.js";

/**
 * Walk a stub element tree.
 *
 * :param element: The root.
 * :return: Every element below it, depth first.
 */
function descendants(element) {
  const found = [];
  for (const child of element.children || []) {
    found.push(child, ...descendants(child));
  }
  return found;
}

/**
 * Start each test from the same place: fresh cache, GitHub answering, no rate-limit note.
 */
function fresh() {
  TabCache.clear();
  GitHubClient.rateLimits = {};
  github.mode = "ok";
  github.requests = [];
}

const READS = [
  ["get_catalog", {}],
  ["get_catalog", { category: "mcp", language: "Python" }],
  ["find_issues", {}],
  ["find_issues", { label: "either", sort: "fewest-comments", limit: 3 }],
  ["get_issue_details", { repo: "crewAIInc/crewAI", number: 202 }],
  ["get_issue_details", { repo: "modelcontextprotocol/typescript-sdk", number: 303 }],
  ["get_contribution_guide", { repo: "run-llama/llama_index" }],
  ["get_contribution_guide", { repo: "cline/cline" }],
  ["get_shortlist", {}],
];

test("every read leaves the page, its state, storage and focus as they were", async () => {
  fresh();
  await SiteHarness.arrangeBusyPage();
  const registry = await SiteHarness.registry();
  const before = SiteHarness.pageAndStore();
  for (const [name, args] of READS) {
    SiteHarness.clearFocus();
    const receipt = await SiteHarness.run(registry, name, args);
    assert.equal(receipt.status, "succeeded", `${name} did not succeed`);
    assert.equal(receipt.result.ok, true, `${name}: ${receipt.result.reason}`);
    assert.deepEqual(SiteHarness.focusedIds(), [], `${name} moved focus.`);
    assert.deepEqual(SiteHarness.pageAndStore(), before, `${name} changed the page or the storage.`);
  }
});

test("reads refuse bad input with a reason and change nothing", async () => {
  fresh();
  await SiteHarness.arrangeBusyPage();
  const registry = await SiteHarness.registry();
  const before = SiteHarness.pageAndStore();
  const refusals = [
    ["find_issues", { languages: ["Rust"], categories: ["mcp"] }, null],
    ["get_issue_details", { repo: "someone/elsewhere", number: 1 }, "repo"],
    ["get_contribution_guide", { repo: "someone/elsewhere" }, "repo"],
  ];
  for (const [name, args, field] of refusals) {
    const receipt = await SiteHarness.run(registry, name, args);
    assert.equal(receipt.result.ok, false, `${name} accepted ${JSON.stringify(args)}`);
    assert.ok(receipt.result.reason.length > 10);
    if (field) {
      assert.equal(receipt.result.field, field);
    }
  }
  const schemaRefusals = [
    ["find_issues", { repos: ["someone/elsewhere"] }],
    ["find_issues", { limit: 31 }],
    ["find_issues", { limit: 0 }],
    ["find_issues", { sort: "random" }],
    ["find_issues", { label: "bug" }],
    ["find_issues", { maxComments: -1 }],
    ["find_issues", { owner: "me" }],
    ["get_catalog", { category: "games" }],
    ["get_issue_details", { repo: "run-llama/llama_index" }],
    ["get_issue_details", { repo: "run-llama/llama_index", number: 0 }],
  ];
  for (const [name, args] of schemaRefusals) {
    await assert.rejects(SiteHarness.run(registry, name, args), /Invalid|Missing|Unexpected/, `${name} accepted ${JSON.stringify(args)}`);
  }
  assert.deepEqual(SiteHarness.pageAndStore(), before);
});

test("get_catalog filters by category and language and gives the site's facts", async () => {
  const registry = await SiteHarness.registry();
  const all = (await SiteHarness.run(registry, "get_catalog")).result;
  assert.equal(all.projectCount, 25);
  assert.ok(all.siteFacts.whatItDoesNot.length > 0);
  assert.ok(Object.values(all.siteFacts.githubLinks).every((url) => url.startsWith("https://docs.github.com/")));
  const mcpPython = (await SiteHarness.run(registry, "get_catalog", { category: "mcp", language: "Python" })).result;
  assert.ok(mcpPython.projects.length > 0);
  assert.ok(mcpPython.projects.every((project) => project.language === "Python" && project.categories.includes(CatalogData.categoryLabel("mcp"))));
});

test("find_issues finds open, unassigned newcomer issues and applies every filter", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  const run = async (args) => (await SiteHarness.run(registry, "find_issues", args)).result;
  const keys = (result) => result.issues.map((issue) => `${issue.repo}#${issue.number}`);

  const plain = await run({});
  assert.equal(plain.ok, true);
  // Closed, pull requests and assigned issues are never listed; help-wanted is not the default.
  assert.deepEqual(keys(plain).sort(), ["crewAIInc/crewAI#202", "modelcontextprotocol/typescript-sdk#303", "run-llama/llama_index#101", "aaif-goose/goose#505"].sort());
  // Newest first.
  assert.equal(keys(plain)[0], "run-llama/llama_index#101");

  assert.deepEqual(keys(await run({ label: "help-wanted" })), ["cline/cline#404"]);
  assert.equal((await run({ label: "either" })).issues.length, 5);
  assert.deepEqual(keys(await run({ maxComments: 0 })).sort(), ["aaif-goose/goose#505", "run-llama/llama_index#101"]);
  assert.ok(keys(await run({ maxComments: 2 })).includes("crewAIInc/crewAI#202"));
  assert.ok(!keys(await run({ activeWithinDays: 30 })).includes("aaif-goose/goose#505"));
  assert.ok(!keys(await run({ hideLinkedPRs: true })).includes("modelcontextprotocol/typescript-sdk#303"));
  assert.deepEqual(keys(await run({ languages: ["TypeScript"] })), ["modelcontextprotocol/typescript-sdk#303"]);
  assert.deepEqual(keys(await run({ languages: ["Rust"] })), ["aaif-goose/goose#505"]);
  assert.deepEqual(keys(await run({ categories: ["mcp"] })), ["modelcontextprotocol/typescript-sdk#303"]);
  assert.deepEqual(keys(await run({ repos: ["crewAIInc/crewAI"] })), ["crewAIInc/crewAI#202"]);
  assert.equal(keys(await run({ sort: "fewest-comments" }))[2], "crewAIInc/crewAI#202");
  assert.equal(keys(await run({ sort: "most-reactions" }))[0], "modelcontextprotocol/typescript-sdk#303");
  assert.equal(keys(await run({ sort: "recently-updated" }))[0], "run-llama/llama_index#101");
  assert.equal((await run({ limit: 1 })).issues.length, 1);
  assert.equal((await run({ limit: 1 })).totalMatches >= 4, true);
  assert.equal((await run({ limit: 30 })).issues.length, 4);
});

test("find_issues splits 25 projects into GitHub-sized queries and sends only anonymous GETs", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  await SiteHarness.run(registry, "find_issues", { label: "either", activeWithinDays: 30, maxComments: 3, hideLinkedPRs: true });
  const queries = github.searches();
  assert.equal(queries.length, 3);
  let repos = 0;
  for (const query of queries) {
    const count = (query.match(/repo:/g) || []).length;
    assert.ok(count <= CompassService.REPOS_PER_QUERY);
    repos += count;
    assert.match(query, /is:issue is:open no:assignee archived:false/);
    assert.match(query, /label:"good first issue","good-first-issue","help wanted","help-wanted"/);
    assert.match(query, /-linked:pr/);
    assert.match(query, /comments:<=3/);
    assert.match(query, /updated:>=2026-11-11/);
  }
  assert.equal(repos, 25);
  for (const request of github.requests) {
    assert.equal(request.method, "GET");
    assert.equal(request.credentials, "omit");
    assert.equal(Object.keys(request.headers).some((name) => /authorization|cookie/i.test(name)), false);
  }
});

test("a repeated read is answered from the tab's cache", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  const first = (await SiteHarness.run(registry, "find_issues", { languages: ["Rust"] })).result;
  const sent = github.requests.length;
  const second = (await SiteHarness.run(registry, "find_issues", { languages: ["Rust"] })).result;
  assert.equal(github.requests.length, sent);
  assert.equal(first.fromCache, false);
  assert.equal(second.fromCache, true);
  assert.deepEqual(second.issues, first.issues);
});

test("GitHub's rate limit and an outage come back as a reason, and change nothing", async () => {
  fresh();
  await SiteHarness.arrangeBusyPage();
  TabCache.clear();
  github.requests = [];
  const registry = await SiteHarness.registry();
  const before = SiteHarness.pageAndStore();
  github.mode = "rate-limited";
  const limited = (await SiteHarness.run(registry, "find_issues", {})).result;
  assert.equal(limited.ok, false);
  assert.equal(limited.rateLimited, true);
  assert.equal(limited.retryAfterSeconds, 42);
  assert.match(limited.reason, /10 searches a minute/);
  // It stops at the first limited query rather than spending more.
  assert.equal(github.searches().length, 1);
  github.mode = "core-limited";
  const details = (await SiteHarness.run(registry, "get_issue_details", { repo: "cline/cline", number: 404 })).result;
  assert.equal(details.ok, false);
  assert.match(details.reason, /60 reads an hour/);
  const add = (await SiteHarness.run(registry, "add_to_shortlist", { repo: "cline/cline", number: 404 })).result;
  assert.equal(add.ok, false);
  github.mode = "offline";
  const offline = (await SiteHarness.run(registry, "get_issue_details", { repo: "aaif-goose/goose", number: 505 })).result;
  assert.equal(offline.ok, false);
  assert.match(offline.reason, /Could not reach GitHub/);
  assert.deepEqual(SiteHarness.pageAndStore(), before);
  fresh();
});

test("get_issue_details gives a readiness verdict from the issue, its comments and linked PRs", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  const run = async (repo, number) => (await SiteHarness.run(registry, "get_issue_details", { repo, number })).result;
  const free = await run("run-llama/llama_index", 101);
  assert.equal(free.readiness.level, "looks-free");
  // The excerpt is plain text: no HTML comment, no Markdown markup.
  assert.ok(!free.excerpt.includes("<!--"));
  assert.ok(!free.excerpt.includes("**"));
  const claimed = await run("crewAIInc/crewAI", 202);
  assert.equal(claimed.readiness.level, "check");
  assert.ok(claimed.claimCheck.claimComments >= 1);
  const taken = await run("modelcontextprotocol/typescript-sdk", 303);
  assert.equal(taken.readiness.level, "taken");
  assert.deepEqual(taken.linkedPullRequests.urls, ["https://github.com/modelcontextprotocol/typescript-sdk/pull/999"]);
  const assigned = await run("promptfoo/promptfoo", 808);
  assert.equal(assigned.readiness.level, "taken");
  const closed = await run("huggingface/smolagents", 606);
  assert.equal(closed.readiness.level, "closed");
  const pr = await run("langchain-ai/langgraph", 707);
  assert.equal(pr.ok, false);
  const missing = await run("cline/cline", 99999);
  assert.equal(missing.ok, false);
});

test("get_contribution_guide turns a CONTRIBUTING file into a checklist with evidence", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  const llama = (await SiteHarness.run(registry, "get_contribution_guide", { repo: "run-llama/llama_index" })).result;
  assert.equal(llama.found, true);
  assert.equal(llama.path, "CONTRIBUTING.md");
  assert.ok(llama.url.startsWith("https://github.com/run-llama/llama_index/blob/HEAD/"));
  const ids = llama.checklist.map((rule) => rule.id);
  for (const id of ["fork", "setup", "pre-commit", "lint", "tests", "add-tests", "dco", "community"]) {
    assert.ok(ids.includes(id), `The llama_index checklist has no ${id} rule.`);
  }
  assert.ok(llama.checklist.every((rule) => rule.evidence.length <= 160));
  const crew = (await SiteHarness.run(registry, "get_contribution_guide", { repo: "crewAIInc/crewAI" })).result;
  assert.equal(crew.path, ".github/CONTRIBUTING.md");
  for (const id of ["issue-first", "cla", "conventional"]) {
    assert.ok(crew.checklist.map((rule) => rule.id).includes(id), `The crewAI checklist has no ${id} rule.`);
  }
  const none = (await SiteHarness.run(registry, "get_contribution_guide", { repo: "cline/cline" })).result;
  assert.equal(none.found, false);
  assert.ok(none.contributeUrl.startsWith("https://github.com/cline/cline/"));
});

test("no result carries a GitHub login of the made-up people in the fixtures", async () => {
  fresh();
  const registry = await SiteHarness.registry();
  const results = [];
  results.push((await SiteHarness.run(registry, "find_issues", { label: "either", limit: 30 })).result);
  for (const issue of ISSUES) {
    results.push((await SiteHarness.run(registry, "get_issue_details", { repo: issue.repo, number: issue.number })).result);
  }
  const text = SiteHarness.strings(results).join("\n");
  assert.ok(!/fake-[a-z]+-login/.test(text), "A result names a GitHub user.");
});

test("add_to_shortlist saves an open issue, shows it at once, and refuses closed issues, PRs and a full list", async () => {
  fresh();
  SiteHarness.clearShortlist();
  const registry = await SiteHarness.registry();
  SiteHarness.clearFocus();
  const added = (await SiteHarness.run(registry, "add_to_shortlist", { repo: "run-llama/llama_index", number: 101 })).result;
  assert.equal(added.ok, true);
  assert.equal(added.count, 1);
  assert.equal(added.item.title, "Add docstring examples to SimpleDirectoryReader");
  assert.equal(document.getElementById("plan-count").textContent, "1");
  assert.equal(document.getElementById("plan-empty").hidden, true);
  assert.equal(document.getElementById("plan-list").children.length, 1);
  assert.deepEqual(SiteHarness.focusedIds(), []);
  const again = (await SiteHarness.run(registry, "add_to_shortlist", { repo: "run-llama/llama_index", number: 101 })).result;
  assert.equal(again.alreadySaved, true);
  assert.equal(App.page.getShortlist().count, 1);

  const before = SiteHarness.pageAndStore();
  for (const [repo, number] of [["huggingface/smolagents", 606], ["langchain-ai/langgraph", 707], ["cline/cline", 99999], ["someone/elsewhere", 1]]) {
    const refused = (await SiteHarness.run(registry, "add_to_shortlist", { repo, number })).result;
    assert.equal(refused.ok, false, `${repo}#${number} was saved`);
    assert.ok(refused.reason);
  }
  assert.deepEqual(SiteHarness.pageAndStore(), before);

  // A full list refuses a 26th issue.
  const store = App.page.store;
  for (let number = 1; store.list().length < ShortlistStore.MAX_ITEMS; number += 1) {
    store.add({ repo: "cline/cline", number: 10000 + number, title: `Filler ${number}`, labels: [] }, "2026-12-11");
  }
  App.page.renderPlan();
  const full = SiteHarness.pageAndStore();
  const refused = (await SiteHarness.run(registry, "add_to_shortlist", { repo: "crewAIInc/crewAI", number: 202 })).result;
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /full/);
  assert.deepEqual(SiteHarness.pageAndStore(), full);
  SiteHarness.clearShortlist();
});

test("set_plan_step and remove_from_shortlist change the plan at once and refuse unsaved issues", async () => {
  fresh();
  SiteHarness.clearShortlist();
  const registry = await SiteHarness.registry();
  await SiteHarness.run(registry, "add_to_shortlist", { repo: "crewAIInc/crewAI", number: 202 });
  SiteHarness.clearFocus();
  const ticked = (await SiteHarness.run(registry, "set_plan_step", { repo: "crewAIInc/crewAI", number: 202, step: "read-guide", done: true })).result;
  assert.equal(ticked.ok, true);
  assert.equal(ticked.item.steps["read-guide"], true);
  assert.equal(App.page.getShortlist().items[0].stepsDone, 1);
  assert.ok(descendants(document.getElementById("plan-list")).some((element) => /1 of 4 steps done/.test(element.textContent)));
  assert.equal(JSON.parse(storage.getItem(ShortlistStore.KEY))[0].steps["read-guide"], true);
  assert.deepEqual(SiteHarness.focusedIds(), []);

  const before = SiteHarness.pageAndStore();
  assert.equal((await SiteHarness.run(registry, "set_plan_step", { repo: "cline/cline", number: 404, step: "ask", done: true })).result.ok, false);
  assert.equal((await SiteHarness.run(registry, "remove_from_shortlist", { repo: "cline/cline", number: 404 })).result.ok, false);
  await assert.rejects(SiteHarness.run(registry, "set_plan_step", { repo: "crewAIInc/crewAI", number: 202, step: "merge", done: true }), /Invalid/);
  assert.deepEqual(SiteHarness.pageAndStore(), before);

  const removed = (await SiteHarness.run(registry, "remove_from_shortlist", { repo: "crewAIInc/crewAI", number: 202 })).result;
  assert.equal(removed.ok, true);
  assert.equal(removed.count, 0);
  assert.equal(document.getElementById("plan-count").textContent, "0");
  assert.equal(document.getElementById("plan-empty").hidden, false);
  assert.equal(document.getElementById("plan-list").children.length, 0);
  assert.equal(storage.getItem(ShortlistStore.KEY), "[]");
  assert.deepEqual(SiteHarness.focusedIds(), []);
});

test("the page's own buttons and the agent's actions store the same record", async () => {
  fresh();
  SiteHarness.clearShortlist();
  const registry = await SiteHarness.registry();
  await SiteHarness.run(registry, "add_to_shortlist", { repo: "run-llama/llama_index", number: 101 });
  const byAgent = App.page.store.list();
  SiteHarness.clearShortlist();
  await App.page.runSearch();
  await App.page.toggleSaved("run-llama/llama_index", 101);
  assert.deepEqual(App.page.store.list(), byAgent);

  // The plan card's checkbox and Remove button run the same operations.
  const boxes = descendants(document.getElementById("plan-list")).filter((element) => element.tagName === "INPUT" || element.type === "checkbox");
  assert.equal(boxes.length, 4);
  boxes[0].checked = true;
  boxes[0].dispatch("change");
  assert.equal(App.page.store.list()[0].steps["read-guide"], true);
  const remove = descendants(document.getElementById("plan-list")).find((element) => element.textContent === "Remove");
  remove.dispatch("click");
  assert.equal(App.page.getShortlist().count, 0);
});

test("the page's form shows a refusal next to the filters and no stale results", async () => {
  fresh();
  await App.page.runSearch();
  assert.ok(document.getElementById("results-list").children.length > 0);
  App.page.showFilters({ languages: ["Rust"], categories: ["mcp"] });
  const answer = await App.page.runSearch();
  assert.equal(answer.ok, false);
  assert.equal(document.getElementById("filter-error").hidden, false);
  assert.match(document.getElementById("filter-error").textContent, /No project in the catalog/);
  assert.match(document.getElementById("results-status").textContent, /No project in the catalog/);
  assert.equal(document.getElementById("results-list").children.length, 0);
  App.page.showFilters(CompassService.DEFAULT_FILTERS);
  const again = await App.page.runSearch();
  assert.equal(again.ok, true);
  assert.equal(document.getElementById("filter-error").hidden, true);
});
