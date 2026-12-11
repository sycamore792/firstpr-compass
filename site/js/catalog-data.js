// The curated catalog of open-source AI agent projects, and the site's own facts.
// Both the page and the assistant read this module, so they always agree.
// Each repository was checked to exist and not be archived on 2026-12-11. Languages are
// the main language GitHub reports for the repository.

/**
 * Static data for FirstPR Compass.
 */
export class CatalogData {
  /**
   * Categories, in the order the page shows them.
   */
  static CATEGORIES = [
    { id: "agent-framework", label: "Agent frameworks" },
    { id: "mcp", label: "MCP servers & SDKs" },
    { id: "browser-agent", label: "Browser agents" },
    { id: "coding-agent", label: "Coding agents" },
    { id: "llm-gateway", label: "LLM gateways" },
    { id: "evaluation", label: "Evals & observability" },
    { id: "agentic-web", label: "Open agentic web" },
  ];

  /**
   * The projects. repo is "owner/name" exactly as on GitHub.
   */
  static REPOS = [
    { repo: "langchain-ai/langchain", language: "Python", categories: ["agent-framework"], description: "Building blocks for LLM apps and agents: model wrappers, tools, retrievers and hundreds of integrations." },
    { repo: "langchain-ai/langgraph", language: "Python", categories: ["agent-framework"], description: "A graph-based runtime for long-running, stateful agents with checkpoints and human-in-the-loop steps." },
    { repo: "crewAIInc/crewAI", language: "Python", categories: ["agent-framework"], description: "Teams of role-based agents that split up a job and work through its tasks together." },
    { repo: "run-llama/llama_index", language: "Python", categories: ["agent-framework"], description: "Connects LLMs and agents to your documents: parsing, indexing, retrieval and agent workflows." },
    { repo: "huggingface/smolagents", language: "Python", categories: ["agent-framework"], description: "A deliberately small library for agents that act by writing and running short snippets of code." },
    { repo: "pydantic/pydantic-ai", language: "Python", categories: ["agent-framework"], description: "A type-safe Python agent framework from the Pydantic team, built around validated, structured outputs." },
    { repo: "openai/openai-agents-python", language: "Python", categories: ["agent-framework"], description: "A lightweight SDK for multi-agent workflows with handoffs, guardrails and built-in tracing." },
    { repo: "google/adk-python", language: "Python", categories: ["agent-framework", "evaluation"], description: "Google's code-first Agent Development Kit for building, evaluating and deploying agents." },
    { repo: "mastra-ai/mastra", language: "TypeScript", categories: ["agent-framework"], description: "A TypeScript framework for agents, workflows, memory and evals." },
    { repo: "mozilla-ai/any-agent", language: "Python", categories: ["agent-framework", "evaluation"], description: "One interface to run, trace and evaluate agents built with different frameworks." },
    { repo: "cognizant-ai-lab/neuro-san", language: "Python", categories: ["agent-framework", "agentic-web"], description: "Neuro SAN: describe multi-agent networks declaratively in HOCON and run them as a service." },
    { repo: "cognizant-ai-labs/agentic-web", language: "JavaScript", categories: ["agentic-web"], description: "The open agentic web spec, its browser runtime and the skill that turns websites into agent sites." },
    { repo: "modelcontextprotocol/python-sdk", language: "Python", categories: ["mcp"], description: "The official Python SDK for writing Model Context Protocol servers and clients." },
    { repo: "modelcontextprotocol/typescript-sdk", language: "TypeScript", categories: ["mcp"], description: "The official TypeScript SDK for writing Model Context Protocol servers and clients." },
    { repo: "modelcontextprotocol/servers", language: "TypeScript", categories: ["mcp"], description: "Reference MCP servers that show how to expose files, git, fetch and other tools to models." },
    { repo: "mozilla-ai/mcpd", language: "Go", categories: ["mcp"], description: "Declare the MCP servers a project needs once, then run them the same way on every machine." },
    { repo: "browser-use/browser-use", language: "Python", categories: ["browser-agent"], description: "Lets AI agents drive a real web browser to finish tasks on websites." },
    { repo: "microsoft/playwright-mcp", language: "TypeScript", categories: ["browser-agent", "mcp"], description: "An MCP server that gives models browser control through Playwright's accessibility snapshots." },
    { repo: "OpenHands/OpenHands", language: "TypeScript", categories: ["coding-agent"], description: "An open platform for AI software agents that write code, run commands and browse the web." },
    { repo: "cline/cline", language: "TypeScript", categories: ["coding-agent"], description: "An autonomous coding agent for the editor and terminal that asks before each step." },
    { repo: "aaif-goose/goose", language: "Rust", categories: ["coding-agent"], description: "An extensible on-machine agent that installs, edits, runs and tests code through MCP extensions." },
    { repo: "BerriAI/litellm", language: "Python", categories: ["llm-gateway"], description: "A gateway and SDK that calls over 100 LLM APIs through one OpenAI-style interface." },
    { repo: "mozilla-ai/any-llm", language: "Python", categories: ["llm-gateway"], description: "A single, simple interface for talking to many LLM providers." },
    { repo: "langfuse/langfuse", language: "TypeScript", categories: ["evaluation"], description: "An open-source LLM engineering platform for tracing, evals and prompt management." },
    { repo: "promptfoo/promptfoo", language: "TypeScript", categories: ["evaluation"], description: "Test and red-team prompts, agents and RAG pipelines from the command line or CI." },
  ];

  /**
   * Label sets the finder can search for. GitHub matches label names without case, and a
   * comma list means "any of these".
   */
  static LABEL_SETS = {
    "good-first-issue": ["good first issue", "good-first-issue"],
    "help-wanted": ["help wanted", "help-wanted"],
    either: ["good first issue", "good-first-issue", "help wanted", "help-wanted"],
  };

  /**
   * The steps of a personal plan for one issue, in order.
   */
  static PLAN_STEPS = [
    { id: "read-guide", label: "Read the contributing guide" },
    { id: "ask", label: "Comment on the issue to ask whether it is free" },
    { id: "setup", label: "Set up the project and run its tests" },
    { id: "draft-pr", label: "Open a draft pull request that links the issue" },
  ];

  /**
   * What the site does and does not do. The page's "How it works" section renders these,
   * and the assistant reads them through its catalog action.
   */
  static SITE_FACTS = {
    whatItDoes: [
      "Searches GitHub live for open, unassigned issues labelled for newcomers in the projects listed here.",
      "Shows each issue's age, labels, comment count and signs that someone already asked to take it.",
      "Reads each project's CONTRIBUTING guide and turns it into a short checklist.",
      "Keeps your shortlist and plan in this browser only (localStorage).",
      "Offers an assistant that runs in your browser with your own AI key. If you use it, your messages and the GitHub data it reads go to the AI provider you choose.",
    ],
    whatItDoesNot: [
      "It does not claim, assign, comment on, or open issues or pull requests for you.",
      "It does not log in to GitHub and needs no account or token.",
      "It never sends anything to GitHub except read requests for public data.",
      "It only searches the projects in this catalog, not all of GitHub.",
      "It cannot tell whether a maintainer would accept your change. Ask on the issue first.",
    ],
    rateLimits: "Without login, GitHub allows about 10 searches a minute and 60 other reads an hour from your network. Results are cached in this tab for 5 minutes.",
    githubLinks: {
      "GitHub's guide to your first contribution": "https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-a-project",
      "Forking a repository": "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo",
      "Creating a pull request from a fork": "https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork",
    },
  };

  /**
   * List the repository names.
   *
   * :return: Every "owner/name" in the catalog.
   */
  static repoNames() {
    return CatalogData.REPOS.map(CatalogData.nameOf);
  }

  /**
   * Return a catalog entry's repository name.
   *
   * :param entry: A catalog entry.
   * :return: Its "owner/name".
   */
  static nameOf(entry) {
    return entry.repo;
  }

  /**
   * List the languages in the catalog, sorted.
   *
   * :return: The language names.
   */
  static languages() {
    return [...new Set(CatalogData.REPOS.map((entry) => entry.language))].sort();
  }

  /**
   * List the category ids.
   *
   * :return: The ids, in page order.
   */
  static categoryIds() {
    return CatalogData.CATEGORIES.map((category) => category.id);
  }

  /**
   * List the plan step ids.
   *
   * :return: The ids, in order.
   */
  static planStepIds() {
    return CatalogData.PLAN_STEPS.map((step) => step.id);
  }

  /**
   * Find a catalog entry, ignoring case, as GitHub does.
   *
   * :param repo: "owner/name".
   * :return: The entry, or null.
   */
  static find(repo) {
    const wanted = String(repo || "").trim().toLowerCase();
    return CatalogData.REPOS.find((entry) => entry.repo.toLowerCase() === wanted) || null;
  }

  /**
   * Return a category's label.
   *
   * :param id: The category id.
   * :return: The label, or the id when unknown.
   */
  static categoryLabel(id) {
    const found = CatalogData.CATEGORIES.find((category) => category.id === id);
    return found ? found.label : id;
  }
}
