// The page object: one instance runs the whole page. Its buttons and forms call the same
// methods the assistant's actions call, so both follow one set of rules
// (compass-service.js and shortlist-store.js). Methods that only read change nothing on
// the page; methods that change the shortlist re-render it but never move focus.
import { CatalogData } from "./catalog-data.js";
import { CompassService } from "./compass-service.js";
import { GitHubClient } from "./github-client.js";
import { ShortlistStore } from "./shortlist-store.js";

/**
 * Renders and runs FirstPR Compass.
 */
export class CompassPage {
  /**
   * Find the page's elements, fill the parts that come from the catalog, and show the
   * saved plan.
   *
   * :param doc: The document.
   * :param store: The ShortlistStore.
   */
  constructor(doc, store) {
    this.doc = doc;
    this.store = store;
    this.lastSearch = null;
    this.detail = null;
    this.resultButtons = [];
    this.searchSerial = 0;
    this.detailSerial = 0;
    this.el = {};
    for (const id of [
      "filter-form", "filter-repo", "filter-languages", "filter-categories", "filter-label",
      "filter-active", "filter-comments", "filter-sort", "filter-hide-linked", "filter-error",
      "filter-reset", "results-status", "rate-limit-note", "results-list",
      "issue-detail", "detail-repo", "detail-link", "detail-meta", "detail-close", "detail-readiness",
      "detail-signals", "detail-excerpt", "detail-guide-status", "detail-guide-list",
      "detail-guide-sections", "detail-guide-link", "detail-save", "detail-open",
      "category-chips", "project-grid", "plan-count", "plan-empty", "plan-summary", "plan-list",
      "plan-copy", "facts-does", "facts-doesnt", "facts-rate", "facts-links",
      "stat-projects", "stat-categories",
    ]) {
      this.el[id] = doc.getElementById(id);
    }
    this.languageBoxes = [];
    this.categoryBoxes = [];
    this.buildFilters();
    this.renderProjects(null);
    this.renderFacts();
    this.renderPlan();
  }

  // ---------------------------------------------------------------- small helpers

  /**
   * Make an element with optional class and text.
   *
   * :param tag: The tag name.
   * :param className: The class, or "".
   * :param text: The text, or "".
   * :return: The element.
   */
  make(tag, className = "", text = "") {
    const element = this.doc.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text) {
      element.textContent = text;
    }
    return element;
  }

  /**
   * Make a link that opens on GitHub in a new tab.
   *
   * :param href: The address.
   * :param text: The link text.
   * :param className: The class, or "".
   * :return: The link.
   */
  link(href, text, className = "") {
    const anchor = this.make("a", className, text);
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    return anchor;
  }

  /**
   * Make a button.
   *
   * :param text: Its label.
   * :param className: The class.
   * :param onClick: The click handler.
   * :return: The button.
   */
  button(text, className, onClick) {
    const button = this.make("button", className, text);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }

  // ---------------------------------------------------------------- filters

  /**
   * Fill the project list and the language and category checkboxes from the catalog.
   */
  buildFilters() {
    for (const entry of CatalogData.REPOS) {
      const option = this.make("option", "", entry.repo);
      option.value = entry.repo;
      this.el["filter-repo"].append(option);
    }
    for (const language of CatalogData.languages()) {
      this.languageBoxes.push(this.chipCheck(this.el["filter-languages"], "lang", language, language));
    }
    for (const category of CatalogData.CATEGORIES) {
      this.categoryBoxes.push(this.chipCheck(this.el["filter-categories"], "cat", category.id, category.label));
    }
    this.el["stat-projects"].textContent = String(CatalogData.REPOS.length);
    this.el["stat-categories"].textContent = String(CatalogData.CATEGORIES.length);
  }

  /**
   * Add one checkbox styled as a chip.
   *
   * :param parent: The container.
   * :param prefix: An id prefix.
   * :param value: The checkbox value.
   * :param text: Its label.
   * :return: The checkbox.
   */
  chipCheck(parent, prefix, value, text) {
    const label = this.make("label", "chip-check");
    const box = this.make("input");
    box.type = "checkbox";
    box.value = value;
    box.id = `${prefix}-${value.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    label.htmlFor = box.id;
    label.append(box, this.make("span", "", text));
    parent.append(label);
    return box;
  }

  /**
   * Read the filters the form shows. Changes nothing.
   *
   * :return: Filters for CompassService.findIssues.
   */
  readFilters() {
    const ticked = (boxes) => boxes.filter((box) => box.checked).map((box) => box.value);
    const number = (value) => (value === "" || value === undefined || value === null ? null : Number(value));
    return {
      repos: this.el["filter-repo"].value ? [this.el["filter-repo"].value] : [],
      languages: ticked(this.languageBoxes),
      categories: ticked(this.categoryBoxes),
      label: this.el["filter-label"].value || "good-first-issue",
      activeWithinDays: number(this.el["filter-active"].value),
      maxComments: number(this.el["filter-comments"].value),
      hideLinkedPRs: Boolean(this.el["filter-hide-linked"].checked),
      sort: this.el["filter-sort"].value || "newest",
      limit: 30,
    };
  }

  /**
   * Put filters into the form, such as the defaults or one project.
   *
   * :param filters: Filters; missing keys take the defaults.
   */
  showFilters(filters) {
    const merged = { ...CompassService.DEFAULT_FILTERS, ...filters };
    this.el["filter-repo"].value = merged.repos.length ? merged.repos[0] : "";
    for (const box of this.languageBoxes) {
      box.checked = merged.languages.includes(box.value);
    }
    for (const box of this.categoryBoxes) {
      box.checked = merged.categories.includes(box.value);
    }
    this.el["filter-label"].value = merged.label;
    this.el["filter-active"].value = merged.activeWithinDays === null ? "" : String(merged.activeWithinDays);
    this.el["filter-comments"].value = merged.maxComments === null ? "" : String(merged.maxComments);
    this.el["filter-sort"].value = merged.sort;
    this.el["filter-hide-linked"].checked = Boolean(merged.hideLinkedPRs);
  }

  // ---------------------------------------------------------------- reads (no page change)

  /**
   * Describe the catalog and the site's facts. Changes nothing.
   *
   * :param args: {category, language}, both optional.
   * :return: The catalog.
   */
  getCatalog(args = {}) {
    return CompassService.catalog(args);
  }

  /**
   * Search for issues without changing the page.
   *
   * :param filters: The filters.
   * :return: A promise of the search result.
   */
  findIssues(filters = {}) {
    return CompassService.findIssues(filters);
  }

  /**
   * Read one issue and whether it looks free, without changing the page.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: A promise of the details.
   */
  getIssueDetails(repo, number) {
    return CompassService.issueDetails(repo, number);
  }

  /**
   * Read a project's contributing guide as a checklist, without changing the page.
   *
   * :param repo: "owner/name".
   * :return: A promise of the guide.
   */
  getContributionGuide(repo) {
    return CompassService.contributionGuide(repo);
  }

  /**
   * Describe the shortlist and plan progress. Changes nothing.
   *
   * :return: The saved issues with their steps.
   */
  getShortlist() {
    const items = [];
    for (const item of this.store.list()) {
      const done = CatalogData.planStepIds().filter((id) => item.steps[id]).length;
      items.push({ ...item, stepsDone: done, nextStep: CompassPage.nextStep(item) });
    }
    return {
      ok: true,
      count: items.length,
      max: ShortlistStore.MAX_ITEMS,
      planSteps: CatalogData.PLAN_STEPS,
      items: items,
      storedIn: "this browser's localStorage only",
    };
  }

  /**
   * Name the first plan step not done yet.
   *
   * :param item: A saved issue.
   * :return: The step's label, or null when all are done.
   */
  static nextStep(item) {
    const step = CatalogData.PLAN_STEPS.find((candidate) => !item.steps[candidate.id]);
    return step ? step.label : null;
  }

  /**
   * Describe the whole page state, for tests and debugging. Changes nothing.
   *
   * :return: Plain JSON.
   */
  getState() {
    return {
      filters: this.readFilters(),
      lastSearch: this.lastSearch ? { ok: this.lastSearch.ok, shown: this.lastSearch.shown || 0, keys: (this.lastSearch.issues || []).map(CompassPage.key) } : null,
      detail: this.detail ? CompassPage.key(this.detail) : null,
      shortlist: this.getShortlist(),
    };
  }

  /**
   * Name an issue as "owner/name#123".
   *
   * :param issue: Anything with repo and number.
   * :return: The key.
   */
  static key(issue) {
    return `${issue.repo}#${issue.number}`;
  }

  // ---------------------------------------------------------------- writes (shortlist)

  /**
   * Save an issue to the shortlist after checking on GitHub that it is an open issue.
   * Re-renders the plan and the save buttons. Moves no focus.
   *
   * :param repo: "owner/name" from the catalog.
   * :param number: The issue number.
   * :return: A promise of {ok, alreadySaved, item, count} or {ok: false, reason}.
   */
  async addToShortlist(repo, number) {
    const ref = CompassService.checkIssueRef(repo, number);
    if (!ref.ok) {
      return ref;
    }
    if (this.store.indexOf(ref.repo, ref.number) >= 0) {
      return { ok: true, alreadySaved: true, item: this.store.list()[this.store.indexOf(ref.repo, ref.number)], count: this.store.list().length };
    }
    const basics = await CompassService.issueBasics(ref.repo, ref.number);
    if (!basics.ok) {
      return basics;
    }
    const result = this.store.add(basics, CompassService.today().date);
    if (result.ok) {
      this.renderPlan();
    }
    return { ...result, count: this.store.list().length };
  }

  /**
   * Remove an issue from the shortlist. Re-renders the plan. Moves no focus.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: {ok, removed, count} or {ok: false, reason}.
   */
  removeFromShortlist(repo, number) {
    const ref = CompassService.checkIssueRef(repo, number);
    if (!ref.ok) {
      return ref;
    }
    const result = this.store.remove(ref.repo, ref.number);
    if (result.ok) {
      this.renderPlan();
    }
    return { ...result, count: this.store.list().length };
  }

  /**
   * Tick or untick a plan step for a saved issue. Re-renders the plan. Moves no focus.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :param step: A plan step id.
   * :param done: True when done.
   * :return: {ok, item} or {ok: false, reason}.
   */
  setPlanStep(repo, number, step, done) {
    const ref = CompassService.checkIssueRef(repo, number);
    if (!ref.ok) {
      return ref;
    }
    const result = this.store.setStep(ref.repo, ref.number, step, done);
    if (result.ok) {
      this.renderPlan();
      result.item.nextStep = CompassPage.nextStep(result.item);
    }
    return result;
  }

  // ---------------------------------------------------------------- the page's own search panel

  /**
   * Run the form's search and show the results (the page's own Search button).
   *
   * :return: A promise of the search result.
   */
  async runSearch() {
    const serial = ++this.searchSerial;
    this.el["filter-error"].hidden = true;
    this.el["filter-error"].textContent = "";
    this.el["results-status"].textContent = "Searching GitHub…";
    this.el["results-list"].setAttribute("aria-busy", "true");
    const result = await CompassService.findIssues(this.readFilters());
    if (serial !== this.searchSerial) {
      return result;
    }
    this.el["results-list"].removeAttribute("aria-busy");
    this.lastSearch = result;
    this.renderResults(result);
    return result;
  }

  /**
   * Show a search result in the results list.
   *
   * :param result: From CompassService.findIssues.
   */
  renderResults(result) {
    const list = this.el["results-list"];
    this.resultButtons = [];
    if (!result.ok) {
      list.replaceChildren();
      this.el["results-status"].textContent = result.reason;
      if (result.field && !result.rateLimited) {
        this.el["filter-error"].textContent = result.reason;
        this.el["filter-error"].hidden = false;
      }
      this.renderRateNote();
      return;
    }
    const cards = result.issues.map((issue) => this.issueCard(issue));
    list.replaceChildren(...cards);
    const across = result.searchedProjects.length === 1 ? result.searchedProjects[0] : `${result.searchedProjects.length} projects`;
    let status = result.shown
      ? `Showing ${result.shown} of ${result.totalMatches} open, unassigned issues in ${across}.`
      : `No open, unassigned issues match these filters in ${across}. Try another label, or fewer filters.`;
    if (result.fromCache) {
      status += " (From this tab's cache.)";
    }
    if (result.partial) {
      status += ` ${result.note}`;
    }
    this.el["results-status"].textContent = status;
    this.renderRateNote();
  }

  /**
   * Show how many searches GitHub still allows.
   */
  renderRateNote() {
    const search = GitHubClient.rateLimits.search;
    this.el["rate-limit-note"].textContent = search && Number.isFinite(search.remaining)
      ? `GitHub searches left this minute: ${search.remaining} of ${search.limit}.`
      : "";
  }

  /**
   * Build one result card.
   *
   * :param issue: An issue summary.
   * :return: The list item.
   */
  issueCard(issue) {
    const item = this.make("li", "issue-card");
    const top = this.make("p", "issue-repo");
    top.append(this.make("span", "repo-name", issue.repo), this.make("span", "issue-number", `#${issue.number}`));
    if (issue.language) {
      top.append(this.make("span", `lang-dot lang-${issue.language.toLowerCase()}`, issue.language));
    }
    const title = this.make("h3", "issue-title");
    title.append(this.link(issue.url, issue.title));
    const labels = this.make("ul", "label-list");
    labels.setAttribute("aria-label", "Labels");
    for (const name of issue.labels) {
      labels.append(this.make("li", /first|beginner|help/i.test(name) ? "label good" : "label", name));
    }
    const meta = this.make("p", "issue-meta", `Opened ${issue.opened} · active ${issue.lastActivity} · ${issue.comments} ${issue.comments === 1 ? "comment" : "comments"}${issue.thumbsUp ? ` · ${issue.thumbsUp} 👍` : ""}`);
    const actions = this.make("div", "issue-actions");
    const start = this.button("How to start", "button small primary", () => this.openIssue(issue.repo, issue.number));
    start.setAttribute("aria-label", `How to start on ${issue.repo} issue ${issue.number}`);
    const save = this.button("", "button small ghost", () => this.toggleSaved(issue.repo, issue.number));
    save.dataset.key = CompassPage.key(issue);
    this.resultButtons.push(save);
    this.paintSaveButton(save);
    actions.append(start, save);
    item.append(top, title, labels, meta, actions);
    return item;
  }

  /**
   * Show whether a save button's issue is saved.
   *
   * :param button: A save button with dataset.key.
   */
  paintSaveButton(button) {
    const [repo, number] = button.dataset.key.split("#");
    const saved = this.store.indexOf(repo, Number(number)) >= 0;
    button.textContent = saved ? "Saved ✓" : "Save to my plan";
    button.setAttribute("aria-pressed", saved ? "true" : "false");
    button.setAttribute("aria-label", `${saved ? "Remove" : "Save"} ${repo} issue ${number} ${saved ? "from" : "to"} my plan`);
  }

  /**
   * Save or unsave an issue from a page button.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: A promise of the add or remove result.
   */
  async toggleSaved(repo, number) {
    const result = this.store.indexOf(repo, number) >= 0
      ? this.removeFromShortlist(repo, number)
      : await this.addToShortlist(repo, number);
    if (!result.ok) {
      this.el["results-status"].textContent = result.reason;
    }
    return result;
  }

  // ---------------------------------------------------------------- the issue panel

  /**
   * Open the issue panel for one issue and fill it (the page's "How to start" button).
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: A promise of {details, guide}.
   */
  async openIssue(repo, number) {
    const serial = ++this.detailSerial;
    const panel = this.el["issue-detail"];
    panel.hidden = false;
    this.el["detail-repo"].textContent = repo;
    this.el["detail-link"].textContent = `Loading issue #${number}…`;
    this.el["detail-link"].href = `https://github.com/${repo}/issues/${number}`;
    this.el["detail-meta"].textContent = "";
    this.el["detail-readiness"].textContent = "Checking the issue, its comments and linked pull requests…";
    this.el["detail-readiness"].className = "readiness";
    this.el["detail-signals"].replaceChildren();
    this.el["detail-excerpt"].textContent = "";
    this.el["detail-guide-status"].textContent = "Looking for the contributing guide…";
    this.el["detail-guide-list"].replaceChildren();
    this.el["detail-guide-sections"].textContent = "";
    this.el["detail-guide-link"].hidden = true;
    this.detail = { repo: repo, number: Number(number) };
    this.paintDetailSave();
    if (typeof panel.scrollIntoView === "function") {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (typeof panel.focus === "function") {
      panel.focus({ preventScroll: true });
    }
    const [details, guide] = await Promise.all([CompassService.issueDetails(repo, number), CompassService.contributionGuide(repo)]);
    if (serial !== this.detailSerial) {
      return { details, guide };
    }
    this.renderDetails(details);
    this.renderGuide(guide);
    return { details, guide };
  }

  /**
   * Fill the issue half of the panel.
   *
   * :param details: From CompassService.issueDetails.
   */
  renderDetails(details) {
    if (!details.ok) {
      this.el["detail-link"].textContent = `Issue #${this.detail.number}`;
      this.el["detail-readiness"].textContent = details.reason;
      this.el["detail-readiness"].className = "readiness level-check";
      return;
    }
    this.el["detail-link"].textContent = details.title;
    this.el["detail-link"].href = details.url;
    this.el["detail-open"].href = details.url;
    this.el["detail-meta"].textContent = `#${details.number} · opened ${details.opened} · active ${details.lastActivity} · ${details.comments} comments · ${details.labels.join(", ")}`;
    this.el["detail-readiness"].textContent = details.readiness.summary;
    this.el["detail-readiness"].className = `readiness level-${details.readiness.level}`;
    const signals = [
      [details.state === "open", details.state === "open" ? "Open" : "Closed"],
      [!details.assigned, details.assigned ? "Someone is assigned" : "Nobody is assigned"],
    ];
    const linked = details.linkedPullRequests;
    if (linked.checked) {
      signals.push([linked.openCount === 0, linked.openCount === 0 ? "No open pull request mentions it" : `${linked.openCount} open pull request${linked.openCount === 1 ? " mentions" : "s mention"} it`]);
    } else {
      signals.push([null, "Linked pull requests not checked (GitHub limit)"]);
    }
    const claims = details.claimCheck;
    if (claims.checked) {
      signals.push([claims.claimComments === 0, claims.claimComments === 0
        ? `No comment asks to take it (${claims.commentsRead} read)`
        : `${claims.claimComments} comment${claims.claimComments === 1 ? " asks" : "s ask"} to take it, latest ${claims.latestClaim}`]);
    } else {
      signals.push([null, "Comments not checked (GitHub limit)"]);
    }
    const items = [];
    for (const [good, text] of signals) {
      items.push(this.make("li", good === null ? "signal unknown" : good ? "signal good" : "signal warn", text));
    }
    if (linked.checked && linked.urls.length) {
      const li = this.make("li", "signal warn");
      li.append(this.link(linked.urls[0], "See the pull request ↗"));
      items.push(li);
    }
    this.el["detail-signals"].replaceChildren(...items);
    this.el["detail-excerpt"].textContent = details.excerpt || "The issue has no description.";
  }

  /**
   * Fill the guide half of the panel.
   *
   * :param guide: From CompassService.contributionGuide.
   */
  renderGuide(guide) {
    const items = [];
    if (!guide.ok) {
      this.el["detail-guide-status"].textContent = guide.reason;
    } else if (guide.found) {
      this.el["detail-guide-status"].textContent = guide.checklist.length
        ? `From ${guide.path}, the rules a first contributor needs:`
        : `${guide.path} names no specific rules this page recognises. Read it before you start.`;
      for (const rule of guide.checklist) {
        const li = this.make("li", "guide-item");
        li.append(this.make("span", "guide-text", rule.text), this.make("q", "guide-evidence", rule.evidence));
        items.push(li);
      }
      this.el["detail-guide-sections"].textContent = guide.sections.length ? `Sections in the guide: ${guide.sections.join(" · ")}` : "";
      this.el["detail-guide-link"].href = guide.url;
      this.el["detail-guide-link"].hidden = false;
    } else {
      this.el["detail-guide-status"].textContent = guide.note;
      this.el["detail-guide-link"].href = guide.contributeUrl;
      this.el["detail-guide-link"].textContent = "See the project's contribute page on GitHub ↗";
      this.el["detail-guide-link"].hidden = false;
    }
    this.el["detail-guide-list"].replaceChildren(...items);
  }

  /**
   * Show whether the open issue is saved.
   */
  paintDetailSave() {
    if (!this.detail) {
      return;
    }
    const saved = this.store.indexOf(this.detail.repo, this.detail.number) >= 0;
    this.el["detail-save"].textContent = saved ? "Saved to my plan ✓" : "Save to my plan";
    this.el["detail-save"].setAttribute("aria-pressed", saved ? "true" : "false");
  }

  /**
   * Hide the issue panel.
   */
  closeIssue() {
    this.detailSerial += 1;
    this.detail = null;
    this.el["issue-detail"].hidden = true;
  }

  // ---------------------------------------------------------------- projects and facts

  /**
   * Show the project cards, optionally for one category.
   *
   * :param category: A category id, or null for all.
   */
  renderProjects(category) {
    const chips = [];
    for (const option of [{ id: null, label: "All" }, ...CatalogData.CATEGORIES]) {
      const chip = this.button(option.label, "chip", () => this.renderProjects(option.id));
      chip.setAttribute("aria-pressed", option.id === category ? "true" : "false");
      chips.push(chip);
    }
    this.el["category-chips"].replaceChildren(...chips);
    const cards = [];
    for (const entry of CatalogData.REPOS) {
      if (category && !entry.categories.includes(category)) {
        continue;
      }
      const card = this.make("li", "project-card");
      const head = this.make("h3", "project-name");
      const [owner, name] = entry.repo.split("/");
      head.append(this.make("span", "owner", `${owner}/`), this.make("span", "", name));
      const tags = this.make("p", "project-tags");
      tags.append(this.make("span", `lang-dot lang-${entry.language.toLowerCase()}`, entry.language));
      for (const id of entry.categories) {
        tags.append(this.make("span", "tag", CatalogData.categoryLabel(id)));
      }
      const actions = this.make("div", "project-actions");
      const find = this.button("Find issues here", "button small primary", () => this.searchProject(entry.repo));
      find.setAttribute("aria-label", `Find issues in ${entry.repo}`);
      actions.append(find, this.link(`https://github.com/${entry.repo}`, "GitHub ↗", "button small ghost"));
      card.append(head, this.make("p", "project-desc", entry.description), tags, actions);
      cards.push(card);
    }
    this.el["project-grid"].replaceChildren(...cards);
  }

  /**
   * Search one project from its card.
   *
   * :param repo: "owner/name".
   * :return: A promise of the search result.
   */
  searchProject(repo) {
    this.showFilters({ ...this.readFilters(), repos: [repo], languages: [], categories: [] });
    const finder = this.el["results-status"];
    if (typeof finder.scrollIntoView === "function") {
      finder.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return this.runSearch();
  }

  /**
   * Fill the "How it works" section from the site's facts.
   */
  renderFacts() {
    const facts = CatalogData.SITE_FACTS;
    this.el["facts-does"].replaceChildren(...facts.whatItDoes.map((text) => this.make("li", "", text)));
    this.el["facts-doesnt"].replaceChildren(...facts.whatItDoesNot.map((text) => this.make("li", "", text)));
    this.el["facts-rate"].textContent = facts.rateLimits;
    const links = [];
    for (const [text, href] of Object.entries(facts.githubLinks)) {
      const li = this.make("li");
      li.append(this.link(href, `${text} ↗`));
      links.push(li);
    }
    this.el["facts-links"].replaceChildren(...links);
  }

  // ---------------------------------------------------------------- the plan

  /**
   * Show the shortlist with its plan steps, the count in the header, and the save buttons.
   */
  renderPlan() {
    const plan = this.getShortlist();
    this.el["plan-count"].textContent = String(plan.count);
    this.el["plan-count"].setAttribute("aria-label", `${plan.count} saved ${plan.count === 1 ? "issue" : "issues"}`);
    this.el["plan-empty"].hidden = plan.count > 0;
    this.el["plan-copy"].hidden = plan.count === 0;
    const done = plan.items.filter((item) => item.stepsDone === CatalogData.PLAN_STEPS.length).length;
    this.el["plan-summary"].textContent = plan.count
      ? `${plan.count} saved ${plan.count === 1 ? "issue" : "issues"} · ${done} with every step done.`
      : "";
    const cards = plan.items.map((item) => this.planCard(item));
    this.el["plan-list"].replaceChildren(...cards);
    for (const button of this.resultButtons) {
      this.paintSaveButton(button);
    }
    this.paintDetailSave();
  }

  /**
   * Build one plan card.
   *
   * :param item: A saved issue from getShortlist().
   * :return: The list item.
   */
  planCard(item) {
    const card = this.make("li", "plan-card");
    const head = this.make("div", "plan-head");
    const title = this.make("h3", "plan-title");
    title.append(this.link(item.url, item.title));
    head.append(this.make("p", "issue-repo", `${item.repo} #${item.number}`), title);
    const progress = this.make("p", "plan-progress", `${item.stepsDone} of ${CatalogData.PLAN_STEPS.length} steps done${item.nextStep ? ` · next: ${item.nextStep.toLowerCase()}` : " · ready for review!"}`);
    const steps = this.make("ul", "step-list");
    steps.setAttribute("aria-label", `Plan steps for ${item.repo} issue ${item.number}`);
    for (const step of CatalogData.PLAN_STEPS) {
      const li = this.make("li", "step");
      const label = this.make("label", "step-label");
      const box = this.make("input");
      box.type = "checkbox";
      box.checked = item.steps[step.id];
      box.addEventListener("change", () => this.setPlanStep(item.repo, item.number, step.id, box.checked));
      label.append(box, this.make("span", "", step.label));
      li.append(label);
      steps.append(li);
    }
    const actions = this.make("div", "plan-actions-row");
    const how = this.button("How to start", "button small ghost", () => this.openIssue(item.repo, item.number));
    const remove = this.button("Remove", "button small danger", () => this.removeFromShortlist(item.repo, item.number));
    remove.setAttribute("aria-label", `Remove ${item.repo} issue ${item.number} from my plan`);
    actions.append(how, remove);
    card.append(head, progress, steps, actions);
    return card;
  }

  /**
   * Write the plan as Markdown, for the visitor to paste anywhere.
   *
   * :return: The Markdown text.
   */
  planMarkdown() {
    const lines = ["# My first-PR plan", ""];
    for (const item of this.getShortlist().items) {
      lines.push(`## [${item.title}](${item.url})`, `${item.repo} #${item.number}`, "");
      for (const step of CatalogData.PLAN_STEPS) {
        lines.push(`- [${item.steps[step.id] ? "x" : " "}] ${step.label}`);
      }
      lines.push("");
    }
    return lines.join("\n");
  }
}
