// The descriptions and input schemas of the reads that both this page (site-actions.js)
// and the action bridge for other agent sites (bridge/bridge-actions.js) register, so the
// two always take the same input. This module touches no page.
import { CatalogData } from "./js/catalog-data.js";

/**
 * Shared parts of the read actions.
 */
export class ActionSchemas {
  /**
   * Describe a catalog repository argument.
   *
   * :param description: What the repository is.
   * :return: The schema.
   */
  static repoField(description) {
    return {
      type: "string",
      minLength: 3,
      maxLength: 100,
      description: `${description} owner/name, as website_get_catalog lists it.`,
    };
  }

  /**
   * Describe an issue number argument.
   *
   * :return: The schema.
   */
  static numberField() {
    return {
      type: "integer",
      minimum: 1,
      maximum: 100000000,
      description: "Issue number from a website_find_issues or website_get_shortlist result.",
    };
  }

  /**
   * The catalog read.
   *
   * :return: {name, description, inputSchema}.
   */
  static catalog() {
    return {
      name: "get_catalog",
      description: "Read the projects this site covers (repo, language, categories, description), today's date, and the site's facts: what it does, what it never does, GitHub's rate limits and GitHub's own guides with links. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { type: "string", enum: CatalogData.categoryIds(), description: "Only projects in this category." },
          language: { type: "string", enum: CatalogData.languages(), description: "Only projects with this main language." },
        },
      },
    };
  }

  /**
   * The live issue search.
   *
   * :return: {name, description, inputSchema}.
   */
  static findIssues() {
    return {
      name: "find_issues",
      description: "Search GitHub live for open, unassigned issues labelled for newcomers in the catalog's projects. Returns each issue's repo, number, title, link, labels, comments, age and last activity, plus the total. Changes nothing on the page. Leave out filters the visitor did not ask for. Returns ok false with GitHub's reason, such as a rate limit.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          repos: { type: "array", maxItems: 25, items: { type: "string", enum: CatalogData.repoNames() }, description: "Only these projects." },
          languages: { type: "array", maxItems: 5, items: { type: "string", enum: CatalogData.languages() }, description: "Only projects with these main languages." },
          categories: { type: "array", maxItems: 7, items: { type: "string", enum: CatalogData.categoryIds() }, description: "Only projects in these categories." },
          label: { type: "string", enum: ["good-first-issue", "help-wanted", "either"], description: "Which label to look for. Default good-first-issue." },
          activeWithinDays: { type: "integer", minimum: 1, maximum: 3650, description: "Only issues updated in the last N days." },
          maxComments: { type: "integer", minimum: 0, maximum: 1000, description: "Only issues with at most N comments." },
          hideLinkedPRs: { type: "boolean", description: "True to leave out issues a pull request is linked to." },
          sort: { type: "string", enum: ["newest", "recently-updated", "fewest-comments", "most-reactions"], description: "Default newest." },
          limit: { type: "integer", minimum: 1, maximum: 30, description: "Most issues to return. Default 10." },
        },
      },
    };
  }

  /**
   * The read of one issue.
   *
   * :return: {name, description, inputSchema}.
   */
  static issueDetails() {
    return {
      name: "get_issue_details",
      description: "Read one issue: title, state, labels, a plain-text excerpt, whether anyone is assigned, whether an open pull request mentions it, whether a comment asks to take it, and a readiness verdict. The verdict is a heuristic from those signs. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "number"],
        properties: {
          repo: ActionSchemas.repoField("The issue's project."),
          number: ActionSchemas.numberField(),
        },
      },
    };
  }

  /**
   * The read of a contributing guide.
   *
   * :return: {name, description, inputSchema}.
   */
  static guide() {
    return {
      name: "get_contribution_guide",
      description: "Find and read a project's CONTRIBUTING guide. Returns its link, its section names, and a checklist of rules found in it (such as CLA, DCO sign-off, tests or linters to run), each with the line that shows it. If there is no guide, says so and gives the project's contribute page. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo"],
        properties: {
          repo: ActionSchemas.repoField("The project."),
        },
      },
    };
  }
}
