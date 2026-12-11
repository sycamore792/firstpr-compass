// The site's business logic, with no page: finding issues, reading one issue, and reading
// a project's contributing guide. The page (compass-page.js) and the action bridge for
// other agent sites (bridge/bridge-actions.js) both use it, so they follow one set of rules.
import { CatalogData } from "./catalog-data.js";
import { GitHubClient } from "./github-client.js";

/**
 * Finds newcomer-friendly issues and reads what a first contributor needs to know.
 */
export class CompassService {
  /**
   * Most repo: qualifiers in one search request. GitHub limits query length, so a long
   * list is split into several requests.
   */
  static REPOS_PER_QUERY = 12;

  static SORTS = {
    newest: { sort: "created", order: "desc" },
    "recently-updated": { sort: "updated", order: "desc" },
    "fewest-comments": { sort: "comments", order: "asc" },
    "most-reactions": { sort: "reactions", order: "desc" },
  };

  static DEFAULT_FILTERS = {
    repos: [],
    languages: [],
    categories: [],
    label: "good-first-issue",
    activeWithinDays: null,
    maxComments: null,
    hideLinkedPRs: false,
    sort: "newest",
    limit: 10,
  };

  /**
   * Comments that ask to take an issue, such as "Can I work on this?".
   */
  static CLAIM_PATTERN = /\b(can i (work|take|pick)|could i (work|take|pick)|may i (work|take)|i(?:'|’)?d (like|love) to (work|take|help|contribute|tackle)|i would (like|love) to (work|take|contribute|tackle)|i want to (work|take)|i(?:'|’)?m (working|taking|picking)|i am (working|taking|picking)|i(?:'|’)?ll (work|take|pick)|i will (work|take|pick)|assign (this |it )?(to )?me|please assign|picking this up|working on (this|it)\b|is this (still )?(available|open|free|taken))/i;

  /**
   * Today's date, from the client's clock.
   *
   * :return: {date: "YYYY-MM-DD", label: "Fri, Dec 11, 2026"}.
   */
  static today() {
    const now = new Date(GitHubClient.clock());
    return {
      date: now.toISOString().slice(0, 10),
      label: now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }),
    };
  }

  /**
   * Whole days between an ISO time and now.
   *
   * :param iso: An ISO 8601 time.
   * :return: Days, at least 0, or null.
   */
  static daysAgo(iso) {
    const time = Date.parse(iso);
    if (!Number.isFinite(time)) {
      return null;
    }
    return Math.max(0, Math.floor((GitHubClient.clock() - time) / 86400000));
  }

  /**
   * Say an age in words.
   *
   * :param days: Whole days, or null.
   * :return: "today", "yesterday", "5 days ago", "3 months ago"...
   */
  static ageText(days) {
    if (days === null) {
      return "unknown";
    }
    if (days === 0) {
      return "today";
    }
    if (days === 1) {
      return "yesterday";
    }
    if (days < 45) {
      return `${days} days ago`;
    }
    if (days < 365) {
      return `${Math.round(days / 30)} months ago`;
    }
    const years = Math.round(days / 365);
    return years === 1 ? "about a year ago" : `${years} years ago`;
  }

  /**
   * Describe the catalog, optionally narrowed, with the site's facts and today's date.
   *
   * :param args: {category, language}, both optional.
   * :return: The projects, categories, languages, label sets and site facts.
   */
  static catalog(args = {}) {
    const category = args.category || null;
    const language = args.language || null;
    if (category && !CatalogData.categoryIds().includes(category)) {
      return { ok: false, reason: `Unknown category "${category}".`, field: "category" };
    }
    if (language && !CatalogData.languages().includes(language)) {
      return { ok: false, reason: `No project in the catalog uses ${language} as its main language.`, field: "language" };
    }
    const projects = [];
    for (const entry of CatalogData.REPOS) {
      if ((category && !entry.categories.includes(category)) || (language && entry.language !== language)) {
        continue;
      }
      projects.push({
        repo: entry.repo,
        url: `https://github.com/${entry.repo}`,
        language: entry.language,
        categories: entry.categories.map(CatalogData.categoryLabel),
        description: entry.description,
      });
    }
    return {
      ok: true,
      today: CompassService.today(),
      projectCount: projects.length,
      projects: projects,
      categories: CatalogData.CATEGORIES,
      languages: CatalogData.languages(),
      siteFacts: CatalogData.SITE_FACTS,
    };
  }

  /**
   * Check the finder's filters and fill in defaults. Changes nothing.
   *
   * :param input: Filters from the page's form or an agent.
   * :return: {ok: true, filters, repos} or {ok: false, reason, field}.
   */
  static normalizeFilters(input = {}) {
    const filters = { ...CompassService.DEFAULT_FILTERS };
    for (const key of Object.keys(CompassService.DEFAULT_FILTERS)) {
      if (input[key] !== undefined && input[key] !== null && input[key] !== "") {
        filters[key] = input[key];
      }
    }
    for (const key of ["repos", "languages", "categories"]) {
      if (!Array.isArray(filters[key])) {
        return { ok: false, reason: `${key} must be a list.`, field: key };
      }
    }
    const repos = [];
    for (const repo of filters.repos) {
      const entry = CatalogData.find(repo);
      if (!entry) {
        return { ok: false, reason: `${repo} is not in this site's catalog. Read the catalog for the projects it covers.`, field: "repos" };
      }
      repos.push(entry.repo);
    }
    for (const language of filters.languages) {
      if (!CatalogData.languages().includes(language)) {
        return { ok: false, reason: `No catalog project uses ${language} as its main language.`, field: "languages" };
      }
    }
    for (const category of filters.categories) {
      if (!CatalogData.categoryIds().includes(category)) {
        return { ok: false, reason: `Unknown category "${category}".`, field: "categories" };
      }
    }
    if (!Object.hasOwn(CatalogData.LABEL_SETS, filters.label)) {
      return { ok: false, reason: `Unknown label choice "${filters.label}".`, field: "label" };
    }
    if (!Object.hasOwn(CompassService.SORTS, filters.sort)) {
      return { ok: false, reason: `Unknown sort "${filters.sort}".`, field: "sort" };
    }
    for (const [key, low, high] of [["activeWithinDays", 1, 3650], ["maxComments", 0, 1000], ["limit", 1, 30]]) {
      const value = filters[key];
      if (value !== null && (!Number.isInteger(Number(value)) || Number(value) < low || Number(value) > high)) {
        return { ok: false, reason: `${key} must be a whole number from ${low} to ${high}.`, field: key };
      }
      filters[key] = value === null ? null : Number(value);
    }
    filters.hideLinkedPRs = filters.hideLinkedPRs === true || filters.hideLinkedPRs === "true";
    filters.repos = repos;
    // The projects to search: the named ones, or every project that fits the language
    // and category filters.
    const picked = [];
    for (const entry of CatalogData.REPOS) {
      if (repos.length && !repos.includes(entry.repo)) {
        continue;
      }
      if (filters.languages.length && !filters.languages.includes(entry.language)) {
        continue;
      }
      if (filters.categories.length && !entry.categories.some((id) => filters.categories.includes(id))) {
        continue;
      }
      picked.push(entry.repo);
    }
    if (!picked.length) {
      return { ok: false, reason: "No project in the catalog matches those filters together. Try fewer filters.", field: "repos" };
    }
    return { ok: true, filters: filters, repos: picked };
  }

  /**
   * Build the GitHub search queries for checked filters. Changes nothing.
   *
   * :param filters: Filters from normalizeFilters().
   * :param repos: The projects to search.
   * :return: The query strings, one per group of projects.
   */
  static buildQueries(filters, repos) {
    const labels = CatalogData.LABEL_SETS[filters.label].map((label) => `"${label}"`).join(",");
    const parts = ["is:issue", "is:open", "no:assignee", "archived:false", `label:${labels}`];
    if (filters.hideLinkedPRs) {
      parts.push("-linked:pr");
    }
    if (filters.maxComments !== null) {
      parts.push(`comments:<=${filters.maxComments}`);
    }
    if (filters.activeWithinDays !== null) {
      const since = new Date(GitHubClient.clock() - filters.activeWithinDays * 86400000);
      parts.push(`updated:>=${since.toISOString().slice(0, 10)}`);
    }
    const groups = Math.ceil(repos.length / CompassService.REPOS_PER_QUERY);
    const size = Math.ceil(repos.length / groups);
    const queries = [];
    for (let start = 0; start < repos.length; start += size) {
      const group = repos.slice(start, start + size).map((repo) => `repo:${repo}`);
      queries.push([...parts, ...group].join(" "));
    }
    return queries;
  }

  /**
   * Turn one search item into the issue summary the page and agents use.
   *
   * :param item: An item from GitHub's search API.
   * :return: The summary.
   */
  static summarize(item) {
    const repo = String(item.repository_url || "").split("/").slice(-2).join("/");
    const entry = CatalogData.find(repo);
    const opened = CompassService.daysAgo(item.created_at);
    const updated = CompassService.daysAgo(item.updated_at);
    return {
      repo: entry ? entry.repo : repo,
      number: item.number,
      title: String(item.title || "").slice(0, 300),
      url: item.html_url,
      labels: (item.labels || []).map((label) => (typeof label === "string" ? label : label.name)).slice(0, 8),
      comments: item.comments || 0,
      thumbsUp: item.reactions ? item.reactions["+1"] || 0 : 0,
      openedOn: String(item.created_at || "").slice(0, 10),
      opened: CompassService.ageText(opened),
      lastActivity: CompassService.ageText(updated),
      language: entry ? entry.language : null,
    };
  }

  /**
   * Sort issue summaries the same way GitHub sorted each group.
   *
   * :param issues: Summaries with their raw times attached as _created and _updated.
   * :param sort: A key of SORTS.
   */
  static sortIssues(issues, sort) {
    const compare = {
      newest: (a, b) => b._created.localeCompare(a._created),
      "recently-updated": (a, b) => b._updated.localeCompare(a._updated),
      "fewest-comments": (a, b) => a.comments - b.comments || b._created.localeCompare(a._created),
      "most-reactions": (a, b) => b.thumbsUp - a.thumbsUp || b._created.localeCompare(a._created),
    }[sort];
    issues.sort(compare);
  }

  /**
   * Search GitHub for open, unassigned newcomer issues in the catalog's projects.
   * Changes nothing on the page.
   *
   * :param input: The filters.
   * :return: A promise of {ok: true, issues, totalMatches, ...} or {ok: false, reason}.
   */
  static async findIssues(input = {}) {
    const checked = CompassService.normalizeFilters(input);
    if (!checked.ok) {
      return checked;
    }
    const filters = checked.filters;
    const order = CompassService.SORTS[filters.sort];
    const queries = CompassService.buildQueries(filters, checked.repos);
    const issues = [];
    const seen = new Set();
    let total = 0;
    let failures = [];
    let allCached = true;
    for (const query of queries) {
      const params = new URLSearchParams({ q: query, sort: order.sort, order: order.order, per_page: String(filters.limit) });
      const answer = await GitHubClient.getJson(`/search/issues?${params}`, GitHubClient.SEARCH_TTL_MS, "search");
      if (!answer.ok) {
        failures.push(answer);
        // A rate limit hits the next request too, so stop asking.
        if (answer.rateLimited) {
          break;
        }
        continue;
      }
      allCached = allCached && answer.fromCache;
      total += answer.data.total_count || 0;
      for (const item of answer.data.items || []) {
        if (item.pull_request || seen.has(item.html_url)) {
          continue;
        }
        seen.add(item.html_url);
        const summary = CompassService.summarize(item);
        Object.defineProperty(summary, "_created", { value: String(item.created_at || ""), enumerable: false });
        Object.defineProperty(summary, "_updated", { value: String(item.updated_at || ""), enumerable: false });
        issues.push(summary);
      }
    }
    if (failures.length === queries.length || (failures.length && !issues.length)) {
      return { ok: false, reason: failures[0].reason, rateLimited: Boolean(failures[0].rateLimited), retryAfterSeconds: failures[0].retryAfterSeconds || null };
    }
    CompassService.sortIssues(issues, filters.sort);
    const shown = issues.slice(0, filters.limit).map((issue) => ({ ...issue }));
    const result = {
      ok: true,
      today: CompassService.today().date,
      searchedProjects: checked.repos,
      filters: filters,
      totalMatches: total,
      shown: shown.length,
      issues: shown,
      fromCache: allCached,
    };
    if (failures.length) {
      result.partial = true;
      result.note = `Some projects could not be searched: ${failures[0].reason}`;
    }
    return result;
  }

  /**
   * Check a repository and issue number. Changes nothing.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: {ok: true, repo, number} with the catalog's spelling, or {ok: false, reason}.
   */
  static checkIssueRef(repo, number) {
    const entry = CatalogData.find(repo);
    if (!entry) {
      return { ok: false, reason: `${repo} is not in this site's catalog.`, field: "repo" };
    }
    const value = Number(number);
    if (!Number.isInteger(value) || value < 1 || value > 100000000) {
      return { ok: false, reason: "The issue number must be a whole number above 0.", field: "number" };
    }
    return { ok: true, repo: entry.repo, number: value };
  }

  /**
   * Read the basics of one issue that the shortlist stores, and refuse a pull request or
   * a closed issue. Changes nothing.
   *
   * :param repo: "owner/name" from the catalog.
   * :param number: The issue number.
   * :return: A promise of {ok: true, repo, number, title, labels} or {ok: false, reason}.
   */
  static async issueBasics(repo, number) {
    const ref = CompassService.checkIssueRef(repo, number);
    if (!ref.ok) {
      return ref;
    }
    const answer = await GitHubClient.getJson(`/repos/${ref.repo}/issues/${ref.number}`, GitHubClient.ISSUE_TTL_MS, "read");
    if (!answer.ok) {
      return { ok: false, reason: answer.reason };
    }
    if (answer.data.pull_request) {
      return { ok: false, reason: `${ref.repo}#${ref.number} is a pull request, not an issue.`, field: "number" };
    }
    if (answer.data.state !== "open") {
      return { ok: false, reason: `${ref.repo}#${ref.number} is closed, so it was not saved.`, field: "number" };
    }
    return {
      ok: true,
      repo: ref.repo,
      number: ref.number,
      title: String(answer.data.title || ""),
      labels: (answer.data.labels || []).map((label) => (typeof label === "string" ? label : label.name)),
    };
  }

  /**
   * Turn Markdown into short plain text for an excerpt.
   *
   * :param markdown: The text.
   * :param max: Most characters to keep.
   * :return: The plain text.
   */
  static plainText(markdown, max) {
    const text = String(markdown || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/```[\s\S]*?```/g, " [code] ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/^#+\s*/gm, "")
      .replace(/[*_`>]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }

  /**
   * Read one issue and the signs of whether it is still free to take. Changes nothing.
   *
   * :param repo: "owner/name" from the catalog.
   * :param number: The issue number.
   * :return: A promise of the details, or {ok: false, reason}.
   */
  static async issueDetails(repo, number) {
    const ref = CompassService.checkIssueRef(repo, number);
    if (!ref.ok) {
      return ref;
    }
    const answer = await GitHubClient.getJson(`/repos/${ref.repo}/issues/${ref.number}`, GitHubClient.ISSUE_TTL_MS, "read");
    if (!answer.ok) {
      return { ok: false, reason: answer.reason, rateLimited: Boolean(answer.rateLimited) };
    }
    const issue = answer.data;
    if (issue.pull_request) {
      return { ok: false, reason: `${ref.repo}#${ref.number} is a pull request, not an issue.`, field: "number" };
    }
    const claims = await CompassService.claimSignals(ref.repo, ref.number, issue.comments || 0);
    const linked = await CompassService.linkedPullRequests(ref.repo, ref.number);
    const assignees = (issue.assignees || []).length || (issue.assignee ? 1 : 0);
    const summary = CompassService.summarize({ ...issue, repository_url: `${GitHubClient.API}/repos/${ref.repo}` });
    const readiness = CompassService.readiness(issue.state, assignees, claims, linked);
    return {
      ok: true,
      ...summary,
      state: issue.state,
      assigned: assignees > 0,
      lockedConversation: Boolean(issue.locked),
      excerpt: CompassService.plainText(issue.body, 700),
      claimCheck: claims,
      linkedPullRequests: linked,
      readiness: readiness,
      guideHint: "Call the contribution guide read for this project's setup and rules.",
    };
  }

  /**
   * Look through the newest comments for someone asking to take the issue.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :param count: How many comments the issue has.
   * :return: A promise of {checked, commentsRead, claimComments, latestClaimDaysAgo, note}.
   */
  static async claimSignals(repo, number, count) {
    if (!count) {
      return { checked: true, commentsRead: 0, claimComments: 0, latestClaim: null };
    }
    const page = Math.max(1, Math.ceil(count / 30));
    const answer = await GitHubClient.getJson(`/repos/${repo}/issues/${number}/comments?per_page=30&page=${page}`, GitHubClient.ISSUE_TTL_MS, "read");
    if (!answer.ok) {
      return { checked: false, note: `Comments were not checked: ${answer.reason}` };
    }
    let claims = 0;
    let latest = null;
    for (const comment of answer.data || []) {
      if (CompassService.CLAIM_PATTERN.test(String(comment.body || ""))) {
        claims += 1;
        const days = CompassService.daysAgo(comment.created_at);
        latest = latest === null ? days : Math.min(latest, days);
      }
    }
    return {
      checked: true,
      commentsRead: (answer.data || []).length,
      claimComments: claims,
      latestClaim: latest === null ? null : CompassService.ageText(latest),
      latestClaimDaysAgo: latest,
    };
  }

  /**
   * Look through the issue's timeline for open pull requests that mention it.
   *
   * :param repo: "owner/name".
   * :param number: The issue number.
   * :return: A promise of {checked, openCount, urls, note}.
   */
  static async linkedPullRequests(repo, number) {
    const answer = await GitHubClient.getJson(`/repos/${repo}/issues/${number}/timeline?per_page=100`, GitHubClient.ISSUE_TTL_MS, "read");
    if (!answer.ok) {
      return { checked: false, note: `Linked pull requests were not checked: ${answer.reason}` };
    }
    const urls = [];
    for (const event of Array.isArray(answer.data) ? answer.data : []) {
      const source = event && event.event === "cross-referenced" && event.source ? event.source.issue : null;
      if (source && source.pull_request && source.state === "open" && source.html_url && !urls.includes(source.html_url)) {
        urls.push(source.html_url);
      }
    }
    return { checked: true, openCount: urls.length, urls: urls.slice(0, 5) };
  }

  /**
   * Judge whether the issue looks free, from what GitHub shows. This is a heuristic.
   *
   * :param state: "open" or "closed".
   * :param assignees: How many people are assigned.
   * :param claims: The result of claimSignals().
   * :param linked: The result of linkedPullRequests().
   * :return: {level, summary}. level is "closed", "taken", "check" or "looks-free".
   */
  static readiness(state, assignees, claims, linked = { checked: true, openCount: 0 }) {
    if (state !== "open") {
      return { level: "closed", summary: "This issue is closed. Pick another one." };
    }
    if (assignees > 0) {
      return { level: "taken", summary: "Someone is assigned. Pick another issue unless a maintainer invites you." };
    }
    if (linked.openCount > 0) {
      return { level: "taken", summary: `${linked.openCount === 1 ? "An open pull request mentions" : `${linked.openCount} open pull requests mention`} this issue, so someone may already be fixing it. Read the pull request before you start.` };
    }
    if (claims.claimComments > 0 && claims.latestClaimDaysAgo !== null && claims.latestClaimDaysAgo <= 30) {
      return { level: "check", summary: `Someone asked to work on it ${claims.latestClaim}. Read the thread and ask before you start.` };
    }
    if (claims.claimComments > 0) {
      return { level: "check", summary: `Someone asked to work on it ${claims.latestClaim}, with no assignment since. Ask politely whether it is still taken.` };
    }
    if (!claims.checked || !linked.checked) {
      return { level: "check", summary: "Open and unassigned, but not every sign could be checked. Read the thread before you start." };
    }
    return { level: "looks-free", summary: "Open, unassigned, no open pull request mentions it, and no comment asks to take it. Still say hello on the issue before you start." };
  }

  /**
   * Where projects keep their contributing guide, in the order to try.
   */
  static GUIDE_PATHS = ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/CONTRIBUTING.md", "CONTRIBUTING.rst", "docs/contributing.md", "contributing.md"];

  /**
   * Rules a guide may state, each with the words that show it and the checklist line.
   */
  static GUIDE_RULES = [
    { id: "issue-first", pattern: /(open|create|file|start with|raise) an? (issue|discussion)[^.]{0,40}\b(first|before)|before (you )?(start|begin|open|submit)[^.]{0,60}(issue|discuss)|get (it )?assigned|discuss[^.]{0,40}before/i, text: "Discuss the change on the issue (or get it assigned) before you start coding." },
    { id: "cla", pattern: /\bCLA\b|contributor license agreement/i, text: "Sign the Contributor License Agreement (CLA); the bot on your pull request links to it." },
    { id: "dco", pattern: /\bDCO\b|signed-off-by|developer certificate of origin|git commit -s\b/i, text: "Sign off every commit (git commit -s) for the Developer Certificate of Origin." },
    { id: "fork", pattern: /\bfork\b/i, text: "Fork the repository and work on a new branch, not on main." },
    { id: "setup", pattern: /\b(uv sync|uv pip install|poetry install|pip install -e|pdm install|npm (install|ci)|pnpm install|yarn install|bun install|make (install|setup|dev)|just (install|setup|sync|dev)|cargo build|go build)\b/i, text: "Set up the development environment the way the guide shows" },
    { id: "pre-commit", pattern: /pre-commit/i, text: "Install the pre-commit hooks so formatting runs before each commit." },
    { id: "lint", pattern: /\b(ruff|black|eslint|prettier|flake8|mypy|pyright|biome|clippy|cargo fmt|gofmt|golangci-lint|make (lint|format|fmt))\b/i, text: "Run the linters and formatters the guide names" },
    { id: "tests", pattern: /\b(pytest|npm (run )?test|pnpm (run )?test|yarn test|make test|cargo test|go test|tox|nox|vitest|jest)\b/i, text: "Run the test suite before you push" },
    { id: "add-tests", pattern: /(add|include|write|update)[^.]{0,20}\btests?\b|tests? (are|is) required/i, text: "Add or update tests that cover your change." },
    { id: "changelog", pattern: /changelog|changeset/i, text: "Add a changelog entry or changeset if the guide asks for one." },
    { id: "conventional", pattern: /conventional commits?|semantic (commit|pr) title/i, text: "Write commit messages or PR titles in the Conventional Commits style." },
    { id: "small-prs", pattern: /(small|focused|one change per)[^.]{0,30}(pull request|PR)s?/i, text: "Keep the pull request small and focused on this one issue." },
    { id: "community", pattern: /\b(discord|slack|discussions|forum|community call)\b/i, text: "Use the project's community channel for questions (the guide names it)." },
  ];

  /**
   * Pull a newcomer checklist and an outline out of a contributing guide. Changes nothing.
   *
   * :param text: The guide's Markdown or reStructuredText.
   * :return: {checklist, sections}.
   */
  static extractGuide(text) {
    const lines = String(text || "").split(/\r?\n/);
    const checklist = [];
    for (const rule of CompassService.GUIDE_RULES) {
      const line = lines.find((candidate) => rule.pattern.test(candidate));
      if (!line) {
        continue;
      }
      const match = line.match(rule.pattern);
      let item = rule.text;
      if (["setup", "lint", "tests"].includes(rule.id)) {
        item = `${rule.text}: ${match[0].trim()}.`;
      }
      checklist.push({ id: rule.id, text: item, evidence: CompassService.plainText(line, 160) });
    }
    const sections = [];
    for (let index = 0; index < lines.length && sections.length < 12; index += 1) {
      const heading = /^#{1,3}\s+(.+?)\s*#*\s*$/.exec(lines[index]);
      const underline = index + 1 < lines.length && /^(=+|-+)\s*$/.test(lines[index + 1]) && lines[index].trim() && !/^[-=\s]+$/.test(lines[index]);
      if (heading) {
        sections.push(CompassService.plainText(heading[1], 80));
      } else if (underline) {
        sections.push(CompassService.plainText(lines[index], 80));
      }
    }
    return { checklist: checklist, sections: sections };
  }

  /**
   * Find and read a project's contributing guide. Changes nothing.
   *
   * :param repo: "owner/name" from the catalog.
   * :return: A promise of the guide's checklist, outline and links, or {ok: false, reason}.
   */
  static async contributionGuide(repo) {
    const entry = CatalogData.find(repo);
    if (!entry) {
      return { ok: false, reason: `${repo} is not in this site's catalog.`, field: "repo" };
    }
    const errors = [];
    for (const path of CompassService.GUIDE_PATHS) {
      const answer = await GitHubClient.getRaw(entry.repo, path);
      if (answer.ok) {
        const extracted = CompassService.extractGuide(answer.text);
        return {
          ok: true,
          found: true,
          repo: entry.repo,
          path: path,
          url: `https://github.com/${entry.repo}/blob/HEAD/${path}`,
          checklist: extracted.checklist,
          sections: extracted.sections,
          firstSteps: CatalogData.PLAN_STEPS.map((step) => step.label),
          note: "The checklist lists rules found in the guide's text, with the line that shows each. Read the whole guide: it is the source of truth.",
        };
      }
      if (!answer.missing) {
        errors.push(answer.reason);
      }
    }
    if (errors.length === CompassService.GUIDE_PATHS.length) {
      return { ok: false, reason: errors[0] };
    }
    return {
      ok: true,
      found: false,
      repo: entry.repo,
      checklist: [],
      sections: [],
      contributeUrl: `https://github.com/${entry.repo}/contribute`,
      readmeUrl: `https://github.com/${entry.repo}#readme`,
      firstSteps: CatalogData.PLAN_STEPS.map((step) => step.label),
      note: "No CONTRIBUTING file was found in the usual places. Read the README and ask on the issue how the maintainers want contributions.",
    };
  }
}
