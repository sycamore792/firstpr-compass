// The reads FirstPR Compass shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site's network, the bridge loads it in a hidden frame on this site's origin,
// which has no page. Only the names in the manifest's "actions.agentTools" reach a
// partner's agents.
//
// Each action has the name, description and input of the page's own action
// (action-schemas.js) and runs the same business code (js/compass-service.js) the page
// runs. None of them touches the visitor's shortlist: that stays on this site's page.
import { ActionSchemas } from "../action-schemas.js";
import { CompassService } from "../js/compass-service.js";

/**
 * Shares four public reads with every agent site: the catalog and site facts, the live
 * issue search, one issue's details, and a project's contributing guide.
 *
 * Every one of them returns only public data: this site's own catalog and what GitHub's
 * public API and raw files show anyone. So they are shared with every site ("*").
 */
class BridgeActions {
  /**
   * Every site on the web. These reads return only public facts.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads with the bridge's registry.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.shared(ActionSchemas.catalog(), BridgeActions.catalog));
    actions.register(BridgeActions.shared(ActionSchemas.findIssues(), BridgeActions.findIssues));
    actions.register(BridgeActions.shared(ActionSchemas.issueDetails(), BridgeActions.issueDetails));
    actions.register(BridgeActions.shared(ActionSchemas.guide(), BridgeActions.guide));
  }

  /**
   * Turn a read's schema into a shared bridge action.
   *
   * :param schema: {name, description, inputSchema} from ActionSchemas.
   * :param execute: The function that runs it.
   * :return: The action definition.
   */
  static shared(schema, execute) {
    return {
      ...schema,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      execute: execute,
    };
  }

  /**
   * Read the catalog.
   *
   * :param args: {category, language}.
   * :return: The catalog.
   */
  static catalog(args) {
    return CompassService.catalog(args);
  }

  /**
   * Search for issues.
   *
   * :param args: The filters.
   * :return: A promise of the result.
   */
  static findIssues(args) {
    return CompassService.findIssues(args);
  }

  /**
   * Read one issue.
   *
   * :param args: {repo, number}.
   * :return: A promise of the details.
   */
  static issueDetails(args) {
    return CompassService.issueDetails(args.repo, args.number);
  }

  /**
   * Read a contributing guide.
   *
   * :param args: {repo}.
   * :return: A promise of the guide.
   */
  static guide(args) {
    return CompassService.contributionGuide(args.repo);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
