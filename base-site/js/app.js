// Starts FirstPR Compass: creates the one page object and connects the page's own forms
// and buttons to it. Other modules import App to reach the same page object.
import { CompassPage } from "./compass-page.js";
import { ShortlistStore } from "./shortlist-store.js";

/**
 * Holds the running page.
 */
export class App {
  /**
   * The one page object.
   */
  static page = new CompassPage(document, new ShortlistStore(ShortlistStore.browserStorage()));

  /**
   * Connect the page's own controls. Handlers move focus and reset forms; the page
   * object's operations never do.
   */
  static connect() {
    const page = App.page;
    page.el["filter-form"].addEventListener("submit", App.onSearch);
    page.el["filter-reset"].addEventListener("click", App.onReset);
    page.el["detail-close"].addEventListener("click", App.onCloseDetail);
    page.el["detail-save"].addEventListener("click", App.onDetailSave);
    page.el["plan-copy"].addEventListener("click", App.onCopyPlan);
  }

  /**
   * Run the form's search.
   *
   * :param event: The submit event.
   */
  static onSearch(event) {
    event.preventDefault();
    void App.page.runSearch();
  }

  /**
   * Put the filters back on their defaults and search again.
   */
  static onReset() {
    App.page.showFilters({});
    void App.page.runSearch();
  }

  /**
   * Close the issue panel and return focus to the results.
   */
  static onCloseDetail() {
    App.page.closeIssue();
    const status = App.page.el["results-status"];
    if (typeof status.scrollIntoView === "function") {
      status.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  /**
   * Save or unsave the issue in the panel.
   */
  static async onDetailSave() {
    const detail = App.page.detail;
    if (!detail) {
      return;
    }
    const result = await App.page.toggleSaved(detail.repo, detail.number);
    if (!result.ok) {
      App.page.el["detail-readiness"].textContent = result.reason;
    }
  }

  /**
   * Copy the plan as Markdown to the clipboard.
   */
  static async onCopyPlan() {
    const button = App.page.el["plan-copy"];
    try {
      await navigator.clipboard.writeText(App.page.planMarkdown());
      button.textContent = "Copied ✓";
    } catch (error) {
      button.textContent = "Copy failed. Your browser blocked the clipboard.";
    }
    setTimeout(() => {
      button.textContent = "Copy my plan as Markdown";
    }, 2500);
  }

  /**
   * Show the newest issues when the page opens in a browser.
   */
  static start() {
    App.connect();
    if (typeof window !== "undefined") {
      void App.page.runSearch();
    }
  }
}

App.start();
