// The visitor's shortlist and plan, kept in this browser's localStorage only.
import { CatalogData } from "./catalog-data.js";

/**
 * Saved issues, each with the visitor's progress through the plan steps.
 */
export class ShortlistStore {
  static KEY = "firstpr-compass:shortlist:v1";
  static MAX_ITEMS = 25;

  /**
   * Create a store over a Storage object, or over memory when there is none.
   *
   * :param storage: localStorage, a stand-in with getItem and setItem, or null.
   */
  constructor(storage) {
    this.storage = storage || null;
    this.items = this.load();
  }

  /**
   * Return localStorage when the browser allows it.
   *
   * :return: localStorage or null.
   */
  static browserStorage() {
    try {
      if (typeof localStorage !== "undefined" && localStorage) {
        return localStorage;
      }
    } catch (error) {
      // Storage can be turned off; the shortlist then lasts until the page closes.
    }
    return null;
  }

  /**
   * Read the saved items, dropping anything malformed.
   *
   * :return: The items.
   */
  load() {
    if (!this.storage) {
      return [];
    }
    let parsed = [];
    try {
      parsed = JSON.parse(this.storage.getItem(ShortlistStore.KEY) || "[]");
    } catch (error) {
      parsed = [];
    }
    const items = [];
    for (const raw of Array.isArray(parsed) ? parsed : []) {
      if (raw && CatalogData.find(raw.repo) && Number.isInteger(raw.number) && typeof raw.title === "string") {
        items.push(ShortlistStore.clean(raw));
      }
    }
    return items.slice(0, ShortlistStore.MAX_ITEMS);
  }

  /**
   * Keep only the fields the store owns.
   *
   * :param raw: An item.
   * :return: A clean copy.
   */
  static clean(raw) {
    const steps = {};
    for (const id of CatalogData.planStepIds()) {
      steps[id] = Boolean(raw.steps && raw.steps[id]);
    }
    return {
      repo: CatalogData.find(raw.repo).repo,
      number: raw.number,
      title: String(raw.title).slice(0, 300),
      url: `https://github.com/${CatalogData.find(raw.repo).repo}/issues/${raw.number}`,
      labels: Array.isArray(raw.labels) ? raw.labels.map(String).slice(0, 8) : [],
      savedOn: typeof raw.savedOn === "string" ? raw.savedOn.slice(0, 10) : "",
      steps: steps,
    };
  }

  /**
   * Write the items back.
   */
  save() {
    if (!this.storage) {
      return;
    }
    try {
      this.storage.setItem(ShortlistStore.KEY, JSON.stringify(this.items));
    } catch (error) {
      // A full store keeps the shortlist in memory for this visit.
    }
  }

  /**
   * List copies of the items, oldest first.
   *
   * :return: The items.
   */
  list() {
    return this.items.map((item) => ShortlistStore.clean(item));
  }

  /**
   * Find an item's position.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: The index, or -1.
   */
  indexOf(repo, number) {
    const entry = CatalogData.find(repo);
    if (!entry) {
      return -1;
    }
    return this.items.findIndex((item) => item.repo === entry.repo && item.number === Number(number));
  }

  /**
   * Add an issue, unless it is already there or the list is full.
   *
   * :param issue: {repo, number, title, labels}.
   * :param today: "YYYY-MM-DD".
   * :return: {ok: true, item, alreadySaved} or {ok: false, reason}.
   */
  add(issue, today) {
    const index = this.indexOf(issue.repo, issue.number);
    if (index >= 0) {
      return { ok: true, alreadySaved: true, item: ShortlistStore.clean(this.items[index]) };
    }
    if (this.items.length >= ShortlistStore.MAX_ITEMS) {
      return { ok: false, reason: `Your shortlist is full (${ShortlistStore.MAX_ITEMS} issues). Remove one first.`, field: "number" };
    }
    const item = ShortlistStore.clean({ ...issue, savedOn: today, steps: {} });
    this.items.push(item);
    this.save();
    return { ok: true, alreadySaved: false, item: ShortlistStore.clean(item) };
  }

  /**
   * Remove an issue.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: {ok: true, removed} or {ok: false, reason}.
   */
  remove(repo, number) {
    const index = this.indexOf(repo, number);
    if (index < 0) {
      return { ok: false, reason: `${repo}#${number} is not on your shortlist.`, field: "number" };
    }
    const [removed] = this.items.splice(index, 1);
    this.save();
    return { ok: true, removed: ShortlistStore.clean(removed) };
  }

  /**
   * Tick or untick one plan step of a saved issue.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :param step: A plan step id.
   * :param done: True to tick it.
   * :return: {ok: true, item} or {ok: false, reason}.
   */
  setStep(repo, number, step, done) {
    if (!CatalogData.planStepIds().includes(step)) {
      return { ok: false, reason: `Unknown plan step "${step}".`, field: "step" };
    }
    const index = this.indexOf(repo, number);
    if (index < 0) {
      return { ok: false, reason: `${repo}#${number} is not on your shortlist. Save it first.`, field: "number" };
    }
    this.items[index].steps[step] = Boolean(done);
    this.save();
    return { ok: true, item: ShortlistStore.clean(this.items[index]) };
  }
}
