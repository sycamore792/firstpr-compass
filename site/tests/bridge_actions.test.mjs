// Tests for bridge/bridge-actions.js, the reads this site shares with other agent sites.
// The bridge runs in a hidden frame with no page, so the module is loaded before any
// document exists. Its results must equal the page's own actions for the same input.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

assert.equal(typeof globalThis.document, "undefined");
globalThis.fetch = () => Promise.reject(new Error("No network before the fake is installed."));
const bridgeModule = await import("../bridge/bridge-actions.js");
const shared = [];
await bridgeModule.registerActions({ register: shared.push.bind(shared) });
const loadedWithoutPage = typeof globalThis.document === "undefined";

// Now build the page, with the fake GitHub, to compare the two.
const { SiteHarness, TabCache, github } = await import("./site_harness.mjs");

const byName = new Map(shared.map((definition) => [definition.name, definition]));

test("the bridge module loads and registers without a page", () => {
  assert.ok(loadedWithoutPage);
  assert.deepEqual([...byName.keys()].sort(), ["find_issues", "get_catalog", "get_contribution_guide", "get_issue_details"]);
});

test("every shared action is a public read for every site, listed in agentTools", async () => {
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  for (const definition of shared) {
    assert.equal(definition.effect, "read");
    assert.equal(definition.availability, "bridge");
    assert.deepEqual(definition.callerOrigins, ["*"]);
    assert.ok(manifest.actions.agentTools.includes(definition.name));
  }
  // The shortlist never leaves the page.
  for (const name of ["get_shortlist", "add_to_shortlist", "remove_from_shortlist", "set_plan_step"]) {
    assert.equal(byName.has(name), false, `The bridge shares ${name}.`);
  }
});

test("each shared action takes the same input and gives the same result as the page's", async () => {
  const registry = await SiteHarness.registry();
  const page = new Map(registry.catalog(SiteHarness.scope()).map((entry) => [entry.name, entry]));
  const cases = [
    ["get_catalog", { language: "Go" }],
    ["find_issues", { label: "either", limit: 5 }],
    ["get_issue_details", { repo: "crewAIInc/crewAI", number: 202 }],
    ["get_contribution_guide", { repo: "run-llama/llama_index" }],
    ["get_issue_details", { repo: "someone/elsewhere", number: 1 }],
  ];
  for (const [name, args] of cases) {
    assert.deepEqual(byName.get(name).inputSchema, page.get(name).inputSchema, `${name} takes other input on the bridge.`);
    assert.equal(byName.get(name).description, page.get(name).description);
    TabCache.clear();
    const fromBridge = await byName.get(name).execute(args);
    TabCache.clear();
    const fromPage = (await SiteHarness.run(registry, name, args)).result;
    // The bridge's own result goes through the same JSON copy the runtime makes.
    assert.deepEqual(JSON.parse(JSON.stringify(fromBridge)), fromPage, `${name} gives another result on the bridge.`);
  }
  assert.ok(github.requests.every((request) => request.method === "GET" && request.credentials === "omit"));
});
