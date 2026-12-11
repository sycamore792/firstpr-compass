// Shared setup for the agentified site's tests: a stand-in page, a fixed clock, a fake
// GitHub and a stand-in localStorage, then the real page code and runtime. Each test file
// imports this once; node --test runs each file in its own process, with its own page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { FakeGitHub, MemoryStorage, NOW } from "./fake_github.mjs";
import { StubDocument } from "./stub_document.mjs";
import { StubOption } from "./stub_option.mjs";

export const NETWORK_NAME = "firstpr_compass";
// The page's address in these tests. The DOM stand-in uses it too: site.js gives its own
// dialog only to actions from the page's origin.
export const BASE = "http://localhost:8080";
// Most characters one model call may send: the system prompt and every tool definition.
export const CALL_BUDGET = 16000;

// The site reads today's date from GitHubClient.clock, so pin it before anything runs.
const { GitHubClient, TabCache } = await import("../js/github-client.js");
GitHubClient.clock = () => NOW;

// The page script touches the DOM when it loads, so give it a stand-in first. It knows
// the ids in index.html, so a mistyped id fails instead of passing silently.
export const PAGE_HTML = await readFile(new URL("../index.html", import.meta.url), "utf8");
globalThis.document = StubDocument.fromHtml(PAGE_HTML, `${BASE}/`);
globalThis.Option = StubOption;
// Node 22 has no localStorage; the shortlist uses this stand-in, so tests can read it.
export const storage = new MemoryStorage();
globalThis.localStorage = storage;
// Every GitHub request goes to the fake.
export const github = new FakeGitHub().install();

const { registerActions } = await import("../site-actions.js");
const { AssistantMount } = await import("../site.js");
const { App } = await import("../js/app.js");
const { ShortlistStore } = await import("../js/shortlist-store.js");
const { CompassService } = await import("../js/compass-service.js");

export { App, AssistantMount, CompassService, GitHubClient, ShortlistStore, TabCache, registerActions };

/**
 * Helpers that build the runtime objects the browser would build.
 */
export class SiteHarness {
  /**
   * Read the published network and manifest.
   *
   * :return: An object with config, manifest and network.
   */
  static async load() {
    const config = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));
    const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
    return { config: config, manifest: manifest, network: new AgentNetwork(config, NETWORK_NAME) };
  }

  /**
   * Return the scope the site's actions are registered under.
   *
   * :return: The base and network name.
   */
  static scope() {
    return { base: BASE, network: NETWORK_NAME };
  }

  /**
   * Create a registry with the site's actions registered.
   *
   * :return: The action registry.
   */
  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({ register: registry.register.bind(registry, SiteHarness.scope()) });
    return registry;
  }

  /**
   * Build the runner context the engine would pass to runAgent.
   *
   * :param loaded: The result of load().
   * :param registry: The action registry.
   * :param model: The scripted model.
   * :param confirm: The confirmation callback, or undefined.
   * :return: The runner context.
   */
  static context(loaded, registry, model, confirm) {
    return {
      network: loaded.network,
      manifest: loaded.manifest,
      actions: registry,
      baseOrigin: BASE,
      displayOrigin: new URL(BASE).host,
      trace: new TraceBus(),
      isTop: true,
      frontMan: loaded.network.findFrontMan(),
      history: [],
      llm: model,
      confirmWebsiteActions: confirm,
    };
  }

  /**
   * Find an agent's tool for a website action.
   *
   * :param loaded: The result of load().
   * :param ctx: The runner context.
   * :param name: The action name, without "website_".
   * :param agent: The agent's name, or undefined for the front agent.
   * :return: The tool entry, or undefined.
   */
  static async tool(loaded, ctx, name, agent) {
    const spec = loaded.network.getAgentSpec(agent || loaded.network.findFrontMan());
    const table = await buildToolTable(ctx, spec, [], null);
    return table.toolByName.get(`website_${name}`);
  }

  /**
   * Run an action straight through the registry, approving it.
   *
   * :param registry: The action registry.
   * :param name: The action name.
   * :param args: Its arguments.
   * :return: A promise of the receipt.
   */
  static async run(registry, name, args = {}) {
    const plan = registry.prepare({ kind: "action", action: SiteHarness.ref(registry, name), arguments: args });
    const receipts = await registry.execute(plan, SiteHarness.approve, `test-${name}`);
    return receipts[0];
  }

  /**
   * Find an action's reference by name.
   *
   * :param registry: The action registry.
   * :param name: The action name.
   * :return: The reference.
   */
  static ref(registry, name) {
    for (const entry of registry.catalog(SiteHarness.scope())) {
      if (entry.name === name) {
        return entry.ref;
      }
    }
    throw new Error(`Action ${name} is not registered.`);
  }

  /**
   * Approve every confirmation.
   *
   * :return: True.
   */
  static async approve() {
    return true;
  }

  /**
   * Decline every confirmation.
   *
   * :return: False.
   */
  static async decline() {
    return false;
  }

  /**
   * The whole visible page and the stored shortlist, for before/after comparisons.
   *
   * :return: Plain data.
   */
  static pageAndStore() {
    return {
      page: document.snapshot(),
      state: App.page.getState(),
      stored: storage.getItem(ShortlistStore.KEY),
    };
  }

  /**
   * Forget which page elements were focused.
   */
  static clearFocus() {
    for (const element of document.elements.values()) {
      element.focused = false;
    }
  }

  /**
   * List the page elements focused since clearFocus().
   *
   * :return: Their ids.
   */
  static focusedIds() {
    const ids = [];
    for (const [id, element] of document.elements) {
      if (element.focused) {
        ids.push(id);
      }
    }
    return ids;
  }

  /**
   * Empty the shortlist through the page's own operation, so tests start alike.
   */
  static clearShortlist() {
    for (const item of App.page.getShortlist().items) {
      App.page.removeFromShortlist(item.repo, item.number);
    }
    assert.equal(App.page.getShortlist().count, 0);
  }

  /**
   * Put the page in a busy state that a call must not change: search results shown,
   * the issue panel open and one saved issue.
   *
   * :return: A promise that resolves when the page shows all three.
   */
  static async arrangeBusyPage() {
    SiteHarness.clearShortlist();
    await App.page.runSearch();
    await App.page.openIssue("crewAIInc/crewAI", 202);
    const saved = await App.page.addToShortlist("run-llama/llama_index", 101);
    assert.equal(saved.ok, true, saved.reason);
  }

  /**
   * Collect every string in a value, deeply.
   *
   * :param value: Any JSON value.
   * :return: The strings.
   */
  static strings(value) {
    if (typeof value === "string") {
      return [value];
    }
    if (Array.isArray(value)) {
      return value.flatMap(SiteHarness.strings);
    }
    if (value && typeof value === "object") {
      return Object.values(value).flatMap(SiteHarness.strings);
    }
    return [];
  }
}
