// Example IR documents — complex information architectures that demonstrate
// the system's capabilities. These are NOT basic landing pages. They're
// dense, professional, information-rich layouts that compete with v0 output.
//
// Each example is a complete IRDocument that the SDF renderer draws at 60fps.

import type { IRDocument, IRNode } from "@valoric/core";

export interface ExampleDoc {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly doc: IRDocument;
}

// ── Shared helpers ──────────────────────────────────────────────────────────

function kpiCard(id: string, label: string, value: string, change: string): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "column",
    padding: 16,
    gap: 8,
    style: { bg: "surface", radius: "lg", border: "border" },
    children: [
      { kind: "text", id: `${id}-label`, content: label, role: "caption" },
      { kind: "text", id: `${id}-value`, content: value, role: "heading", weight: "bold" },
      { kind: "text", id: `${id}-change`, content: change, role: "label", weight: "medium" },
    ],
  };
}

function tableRow(id: string, cells: string[], header = false): IRNode {
  return {
    kind: "grid",
    id,
    columns: 4,
    gap: 12,
    padding: 8,
    children: cells.map((c, i) => ({
      kind: "text" as const,
      id: `${id}-c${i}`,
      content: c,
      role: header ? "label" as const : "body" as const,
      weight: header ? "semibold" as const : "regular" as const,
    })),
  };
}

function storyItem(id: string, label: string): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "column",
    align: "center",
    padding: 8,
    gap: 4,
    children: [
      { kind: "icon", id: `${id}-avatar`, name: "user" },
      { kind: "text", id: `${id}-label`, content: label, role: "caption" },
    ],
  };
}

function trendingItem(id: string, tag: string, count: string): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "column",
    padding: 8,
    gap: 2,
    children: [
      { kind: "text", id: `${id}-tag`, content: tag, role: "label", weight: "semibold" },
      { kind: "text", id: `${id}-count`, content: count, role: "caption" },
    ],
  };
}

function suggestionItem(id: string, name: string, handle: string): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "row",
    align: "center",
    padding: 8,
    gap: 8,
    children: [
      { kind: "icon", id: `${id}-avatar`, name: "user" },
      {
        kind: "frame",
        id: `${id}-info`,
        layout: "stack",
        direction: "column",
        padding: 0,
        gap: 2,
        children: [
          { kind: "text", id: `${id}-name`, content: name, role: "label", weight: "semibold" },
          { kind: "text", id: `${id}-handle`, content: handle, role: "caption" },
        ],
      },
      { kind: "spacer", id: `${id}-spacer` },
      { kind: "button", id: `${id}-follow`, label: "Follow", variant: "secondary", size: "sm" },
    ],
  };
}

function kanbanColumn(id: string, title: string, cards: IRNode[]): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "column",
    padding: 12,
    gap: 12,
    style: { bg: "surface", radius: "lg", width: 280 },
    children: [
      {
        kind: "frame",
        id: `${id}-header`,
        layout: "stack",
        direction: "row",
        align: "center",
        padding: 0,
        gap: 8,
        children: [
          { kind: "text", id: `${id}-title`, content: title, role: "label", weight: "semibold" },
          { kind: "spacer", id: `${id}-spacer` },
          { kind: "text", id: `${id}-count`, content: `${cards.length}`, role: "caption" },
        ],
      },
      ...cards,
    ],
  };
}

function kanbanCard(id: string, title: string, label: string, priority: string, due: string): IRNode {
  return {
    kind: "frame",
    id,
    layout: "stack",
    direction: "column",
    padding: 12,
    gap: 8,
    style: { bg: "surface2", radius: "md", border: "border" },
    children: [
      {
        kind: "frame",
        id: `${id}-tags`,
        layout: "stack",
        direction: "row",
        padding: 0,
        gap: 6,
        children: [
          { kind: "text", id: `${id}-label`, content: label, role: "caption", weight: "medium" },
          { kind: "text", id: `${id}-priority`, content: priority, role: "caption" },
        ],
      },
      { kind: "text", id: `${id}-title`, content: title, role: "body", weight: "medium" },
      {
        kind: "frame",
        id: `${id}-footer`,
        layout: "stack",
        direction: "row",
        align: "center",
        padding: 0,
        gap: 8,
        children: [
          { kind: "text", id: `${id}-due`, content: `📅 ${due}`, role: "caption" },
          { kind: "spacer", id: `${id}-spacer` },
          { kind: "icon", id: `${id}-assignee`, name: "user" },
        ],
      },
    ],
  };
}

// ── 1. Analytics Dashboard ──────────────────────────────────────────────────

export const dashboardExample: ExampleDoc = {
  id: "analytics-dashboard",
  title: "Analytics Dashboard",
  description: "KPI cards, time-series chart, live data table, command bar",
  doc: {
    id: "analytics-dashboard",
    title: "Analytics Dashboard",
    description: "A dense analytics dashboard with KPIs, charts, and data tables",
    root: {
      kind: "frame",
      id: "root",
      layout: "stack",
      direction: "column",
      padding: 0,
      children: [
        {
          kind: "frame",
          id: "topbar",
          layout: "stack",
          direction: "row",
          align: "center",
          padding: 12,
          gap: 16,
          style: { bg: "surface", border: "border", width: "full", height: 56 },
          children: [
            { kind: "text", id: "logo", content: "◆ Valoric", role: "label", weight: "bold" },
            { kind: "text", id: "search-label", content: "Search…", role: "caption" },
            { kind: "spacer", id: "spacer1" },
            { kind: "text", id: "team-label", content: "Acme Corp", role: "label" },
            { kind: "icon", id: "bell", name: "bell" },
            { kind: "icon", id: "avatar", name: "user" },
          ],
        },
        {
          kind: "frame",
          id: "body",
          layout: "stack",
          direction: "row",
          padding: 0,
          style: { width: "full" },
          children: [
            {
              kind: "frame",
              id: "sidebar",
              layout: "stack",
              direction: "column",
              padding: 12,
              gap: 4,
              style: { bg: "surface", width: 200, height: "full" },
              children: [
                { kind: "text", id: "nav-overview", content: "Overview", role: "label", weight: "semibold" },
                { kind: "text", id: "nav-analytics", content: "Analytics", role: "label", weight: "medium" },
                { kind: "text", id: "nav-reports", content: "Reports", role: "label" },
                { kind: "text", id: "nav-settings", content: "Settings", role: "label" },
                { kind: "spacer", id: "spacer2" },
                { kind: "text", id: "nav-help", content: "Help & Support", role: "caption" },
              ],
            },
            {
              kind: "frame",
              id: "main",
              layout: "stack",
              direction: "column",
              padding: 24,
              gap: 20,
              style: { bg: "bg" },
              children: [
                {
                  kind: "grid",
                  id: "kpi-row",
                  columns: 4,
                  gap: 16,
                  padding: 0,
                  children: [
                    kpiCard("kpi-revenue", "Revenue", "$124,500", "+12.5%"),
                    kpiCard("kpi-users", "Active Users", "8,420", "+3.2%"),
                    kpiCard("kpi-churn", "Churn Rate", "2.4%", "-0.8%"),
                    kpiCard("kpi-nps", "NPS Score", "72", "+5"),
                  ],
                },
                {
                  kind: "frame",
                  id: "chart-card",
                  layout: "stack",
                  direction: "column",
                  padding: 20,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    { kind: "text", id: "chart-title", content: "Revenue Over Time", role: "heading", weight: "semibold" },
                    { kind: "text", id: "chart-subtitle", content: "Last 30 days • Updated 2 min ago", role: "caption" },
                    {
                      kind: "frame",
                      id: "chart-area",
                      layout: "stack",
                      direction: "column",
                      padding: 0,
                      style: { bg: "surface2", radius: "md", height: 200 },
                      children: [
                        { kind: "text", id: "chart-placeholder", content: "📈 Interactive Chart Area", role: "label", align: "center" },
                      ],
                    },
                  ],
                },
                {
                  kind: "frame",
                  id: "table-card",
                  layout: "stack",
                  direction: "column",
                  padding: 20,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    { kind: "text", id: "table-title", content: "Recent Transactions", role: "heading", weight: "semibold" },
                    tableRow("table-h", ["Date", "Customer", "Amount", "Status"], true),
                    tableRow("table-1", ["2026-08-15", "Acme Corp", "$1,250", "Paid"]),
                    tableRow("table-2", ["2026-08-14", "Globex Inc", "$890", "Pending"]),
                    tableRow("table-3", ["2026-08-14", "Initech", "$2,100", "Paid"]),
                    tableRow("table-4", ["2026-08-13", "Umbrella Co", "$450", "Failed"]),
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
};

// ── 2. Social Feed ──────────────────────────────────────────────────────────

export const socialFeedExample: ExampleDoc = {
  id: "social-feed",
  title: "Social Feed",
  description: "Stories, posts with engagement, comments, trending sidebar",
  doc: {
    id: "social-feed",
    title: "Social Feed",
    description: "A dense social media feed with stories, posts, and engagement",
    root: {
      kind: "frame",
      id: "root",
      layout: "stack",
      direction: "column",
      padding: 0,
      children: [
        {
          kind: "frame",
          id: "topbar",
          layout: "stack",
          direction: "row",
          align: "center",
          padding: 12,
          gap: 16,
          style: { bg: "surface", border: "border", width: "full", height: 56 },
          children: [
            { kind: "text", id: "logo", content: "◆ Social", role: "label", weight: "bold" },
            { kind: "spacer", id: "spacer1" },
            { kind: "icon", id: "search", name: "search" },
            { kind: "icon", id: "notif", name: "bell" },
            { kind: "icon", id: "msg", name: "message" },
          ],
        },
        {
          kind: "frame",
          id: "body",
          layout: "stack",
          direction: "row",
          padding: 24,
          gap: 24,
          style: { bg: "bg" },
          children: [
            {
              kind: "frame",
              id: "left-rail",
              layout: "stack",
              direction: "column",
              padding: 0,
              gap: 16,
              style: { width: 220 },
              children: [
                { kind: "text", id: "profile-name", content: "Sarah Chen", role: "heading", weight: "semibold" },
                { kind: "text", id: "profile-handle", content: "@sarahchen", role: "caption" },
                { kind: "text", id: "profile-bio", content: "Design engineer. Building tools for humans.", role: "body" },
                { kind: "spacer", id: "spacer2" },
                { kind: "text", id: "nav-feed", content: "Feed", role: "label", weight: "semibold" },
                { kind: "text", id: "nav-explore", content: "Explore", role: "label" },
                { kind: "text", id: "nav-bookmarks", content: "Bookmarks", role: "label" },
                { kind: "text", id: "nav-lists", content: "Lists", role: "label" },
              ],
            },
            {
              kind: "frame",
              id: "feed-main",
              layout: "stack",
              direction: "column",
              padding: 0,
              gap: 20,
              children: [
                {
                  kind: "frame",
                  id: "stories-row",
                  layout: "stack",
                  direction: "row",
                  padding: 0,
                  gap: 12,
                  children: [
                    storyItem("story-1", "Your story"),
                    storyItem("story-2", "alex_dev"),
                    storyItem("story-3", "maya_ui"),
                    storyItem("story-4", "ken_dsgn"),
                    storyItem("story-5", "lina_pm"),
                  ],
                },
                {
                  kind: "frame",
                  id: "post-1",
                  layout: "stack",
                  direction: "column",
                  padding: 20,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    {
                      kind: "frame",
                      id: "post-1-header",
                      layout: "stack",
                      direction: "row",
                      align: "center",
                      padding: 0,
                      gap: 12,
                      children: [
                        { kind: "icon", id: "avatar-1", name: "user" },
                        { kind: "text", id: "author-1", content: "Alex Rivera", role: "label", weight: "semibold" },
                        { kind: "text", id: "handle-1", content: "@alexrivera", role: "caption" },
                        { kind: "spacer", id: "spacer3" },
                        { kind: "text", id: "time-1", content: "2h", role: "caption" },
                      ],
                    },
                    { kind: "text", id: "post-1-content", content: "Just shipped a new feature that reduces bundle size by 40%. The key insight was tree-shaking the design system tokens. Thread 🧵", role: "body" },
                    {
                      kind: "frame",
                      id: "post-1-actions",
                      layout: "stack",
                      direction: "row",
                      padding: 0,
                      gap: 24,
                      children: [
                        { kind: "text", id: "likes-1", content: "❤️ 245", role: "caption" },
                        { kind: "text", id: "replies-1", content: "💬 32", role: "caption" },
                        { kind: "text", id: "reposts-1", content: "🔄 18", role: "caption" },
                        { kind: "text", id: "views-1", content: "👁 1.2k", role: "caption" },
                      ],
                    },
                  ],
                },
                {
                  kind: "frame",
                  id: "post-2",
                  layout: "stack",
                  direction: "column",
                  padding: 20,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    {
                      kind: "frame",
                      id: "post-2-header",
                      layout: "stack",
                      direction: "row",
                      align: "center",
                      padding: 0,
                      gap: 12,
                      children: [
                        { kind: "icon", id: "avatar-2", name: "user" },
                        { kind: "text", id: "author-2", content: "Maya Johnson", role: "label", weight: "semibold" },
                        { kind: "text", id: "handle-2", content: "@maya_ui", role: "caption" },
                        { kind: "spacer", id: "spacer4" },
                        { kind: "text", id: "time-2", content: "4h", role: "caption" },
                      ],
                    },
                    { kind: "text", id: "post-2-content", content: "Hot take: The best design systems are the ones developers actually use. Consistency > perfection.", role: "body" },
                    {
                      kind: "frame",
                      id: "post-2-actions",
                      layout: "stack",
                      direction: "row",
                      padding: 0,
                      gap: 24,
                      children: [
                        { kind: "text", id: "likes-2", content: "❤️ 1.8k", role: "caption" },
                        { kind: "text", id: "replies-2", content: "💬 156", role: "caption" },
                        { kind: "text", id: "reposts-2", content: "🔄 89", role: "caption" },
                        { kind: "text", id: "views-2", content: "👁 5.4k", role: "caption" },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              kind: "frame",
              id: "right-rail",
              layout: "stack",
              direction: "column",
              padding: 0,
              gap: 16,
              style: { width: 280 },
              children: [
                {
                  kind: "frame",
                  id: "trending-card",
                  layout: "stack",
                  direction: "column",
                  padding: 16,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    { kind: "text", id: "trending-title", content: "Trending", role: "heading", weight: "semibold" },
                    trendingItem("trend-1", "#WebPerf", "2.4k posts"),
                    trendingItem("trend-2", "#DesignSystems", "1.8k posts"),
                    trendingItem("trend-3", "#TypeScript", "3.1k posts"),
                  ],
                },
                {
                  kind: "frame",
                  id: "suggestions-card",
                  layout: "stack",
                  direction: "column",
                  padding: 16,
                  gap: 12,
                  style: { bg: "surface", radius: "lg", border: "border" },
                  children: [
                    { kind: "text", id: "suggestions-title", content: "Who to follow", role: "heading", weight: "semibold" },
                    suggestionItem("sug-1", "Chris Lee", "@clee_dev"),
                    suggestionItem("sug-2", "Priya Patel", "@priya_pm"),
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
};

// ── 3. Kanban Board ─────────────────────────────────────────────────────────

export const kanbanExample: ExampleDoc = {
  id: "kanban-board",
  title: "Kanban Board",
  description: "Project board with columns, cards, labels, assignees, due dates",
  doc: {
    id: "kanban-board",
    title: "Kanban Board",
    description: "A project management kanban board with cards and metadata",
    root: {
      kind: "frame",
      id: "root",
      layout: "stack",
      direction: "column",
      padding: 0,
      children: [
        {
          kind: "frame",
          id: "topbar",
          layout: "stack",
          direction: "row",
          align: "center",
          padding: 12,
          gap: 16,
          style: { bg: "surface", border: "border", width: "full", height: 56 },
          children: [
            { kind: "text", id: "logo", content: "◆ Tasks", role: "label", weight: "bold" },
            { kind: "text", id: "board-name", content: "Q3 Product Roadmap", role: "label", weight: "semibold" },
            { kind: "spacer", id: "spacer1" },
            { kind: "icon", id: "filter", name: "filter" },
            { kind: "icon", id: "search", name: "search" },
            { kind: "icon", id: "avatar", name: "user" },
          ],
        },
        {
          kind: "frame",
          id: "board",
          layout: "stack",
          direction: "row",
          padding: 24,
          gap: 20,
          style: { bg: "bg" },
          children: [
            kanbanColumn("col-backlog", "Backlog", [
              kanbanCard("card-1", "Research competitor features", "Design", "Medium", "Aug 20"),
              kanbanCard("card-2", "Update documentation", "Docs", "Low", "Aug 25"),
              kanbanCard("card-3", "Fix login page bug", "Bug", "High", "Aug 18"),
            ]),
            kanbanColumn("col-progress", "In Progress", [
              kanbanCard("card-4", "Implement dark mode", "Feature", "High", "Aug 16"),
              kanbanCard("card-5", "Optimize bundle size", "Perf", "Medium", "Aug 19"),
            ]),
            kanbanColumn("col-review", "In Review", [
              kanbanCard("card-6", "Add export to CSV", "Feature", "Medium", "Aug 15"),
            ]),
            kanbanColumn("col-done", "Done", [
              kanbanCard("card-7", "Setup CI/CD pipeline", "Infra", "High", "Aug 10"),
              kanbanCard("card-8", "Design system tokens", "Design", "Medium", "Aug 12"),
            ]),
          ],
        },
      ],
    },
  },
};

// ── All examples ────────────────────────────────────────────────────────────

export const examples: readonly ExampleDoc[] = [
  dashboardExample,
  socialFeedExample,
  kanbanExample,
];
