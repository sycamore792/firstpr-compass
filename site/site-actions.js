// Registers FirstPR Compass's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method of the running page object (App.page). The rules live in
// js/compass-service.js and js/shortlist-store.js; this file only describes and calls
// them. Operations return {ok: false, reason, field} when they refuse input, before
// changing anything. A throw is reported as "unknown".
// js/app.js is imported by the same URL that index.html uses, so there is one page state.
import { App } from "./js/app.js";
import { CatalogData } from "./js/catalog-data.js";
import { ActionSchemas } from "./action-schemas.js";

/**
 * Describes the site's operations as actions the agents can call. There is no
 * irreversible action: the site only reads public GitHub data and keeps a shortlist in
 * this browser, which the visitor can change back on the page.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.catalogAction());
    actions.register(SiteActions.findIssuesAction());
    actions.register(SiteActions.issueDetailsAction());
    actions.register(SiteActions.guideAction());
    actions.register(SiteActions.getShortlistAction());
    actions.register(SiteActions.addAction());
    actions.register(SiteActions.removeAction());
    actions.register(SiteActions.planStepAction());
  }

  /**
   * Describe the read of the catalog and the site's facts.
   *
   * :return: The action definition.
   */
  static catalogAction() {
    return { ...ActionSchemas.catalog(), effect: "read", execute: SiteActions.catalog };
  }


  /**
   * Read the catalog.
   *
   * :param args: The validated arguments.
   * :return: The catalog.
   */
  static catalog(args) {
    return App.page.getCatalog(args);
  }

  /**
   * Describe the live issue search.
   *
   * :return: The action definition.
   */
  static findIssuesAction() {
    return { ...ActionSchemas.findIssues(), effect: "read", execute: SiteActions.findIssues };
  }


  /**
   * Search for issues.
   *
   * :param args: The validated filters.
   * :return: A promise of the result.
   */
  static findIssues(args) {
    return App.page.findIssues(args);
  }

  /**
   * Describe the read of one issue and whether it looks free.
   *
   * :return: The action definition.
   */
  static issueDetailsAction() {
    return { ...ActionSchemas.issueDetails(), effect: "read", execute: SiteActions.issueDetails };
  }


  /**
   * Read one issue.
   *
   * :param args: The validated arguments.
   * :return: A promise of the details.
   */
  static issueDetails(args) {
    return App.page.getIssueDetails(args.repo, args.number);
  }

  /**
   * Describe the read of a project's contributing guide.
   *
   * :return: The action definition.
   */
  static guideAction() {
    return { ...ActionSchemas.guide(), effect: "read", execute: SiteActions.guide };
  }


  /**
   * Read a guide.
   *
   * :param args: The validated arguments.
   * :return: A promise of the guide.
   */
  static guide(args) {
    return App.page.getContributionGuide(args.repo);
  }

  /**
   * Describe the read of the shortlist.
   *
   * :return: The action definition.
   */
  static getShortlistAction() {
    return {
      name: "get_shortlist",
      description: "Read the visitor's saved issues (\"My plan\") with each plan step's id and whether it is done, and the next step. Call it again in each turn that needs it: the visitor can also change the plan on the page.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      execute: SiteActions.getShortlist,
    };
  }

  /**
   * Read the shortlist.
   *
   * :return: The shortlist.
   */
  static getShortlist() {
    return App.page.getShortlist();
  }

  /**
   * Describe saving an issue to the shortlist.
   *
   * :return: The action definition.
   */
  static addAction() {
    return {
      name: "add_to_shortlist",
      description: "Call it only when the visitor asks to save an issue. Saves it to \"My plan\" in this browser after checking on GitHub that it is an open issue. The visitor can remove it on the page. Does not claim or comment on the issue.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "number"],
        properties: {
          repo: ActionSchemas.repoField("The issue's project."),
          number: ActionSchemas.numberField(),
        },
      },
      execute: SiteActions.add,
    };
  }

  /**
   * Save an issue.
   *
   * :param args: The validated arguments.
   * :return: A promise of the receipt.
   */
  static add(args) {
    return App.page.addToShortlist(args.repo, args.number);
  }

  /**
   * Describe removing an issue from the shortlist.
   *
   * :return: The action definition.
   */
  static removeAction() {
    return {
      name: "remove_from_shortlist",
      description: "Call it only when the visitor asks to remove a saved issue. Removes it and its plan progress from \"My plan\".",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "number"],
        properties: {
          repo: ActionSchemas.repoField("The saved issue's project."),
          number: ActionSchemas.numberField(),
        },
      },
      execute: SiteActions.remove,
    };
  }

  /**
   * Remove an issue.
   *
   * :param args: The validated arguments.
   * :return: The receipt.
   */
  static remove(args) {
    return App.page.removeFromShortlist(args.repo, args.number);
  }

  /**
   * Describe ticking a plan step.
   *
   * :return: The action definition.
   */
  static planStepAction() {
    return {
      name: "set_plan_step",
      description: "Call it only when the visitor asks, or says they finished a step. Ticks or unticks one plan step of a saved issue.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["repo", "number", "step", "done"],
        properties: {
          repo: ActionSchemas.repoField("The saved issue's project."),
          number: ActionSchemas.numberField(),
          step: { type: "string", enum: CatalogData.planStepIds(), description: "Step id from website_get_shortlist." },
          done: { type: "boolean", description: "True when the step is done." },
        },
      },
      execute: SiteActions.planStep,
    };
  }

  /**
   * Tick or untick a step.
   *
   * :param args: The validated arguments.
   * :return: The receipt.
   */
  static planStep(args) {
    return App.page.setPlanStep(args.repo, args.number, args.step, args.done);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
