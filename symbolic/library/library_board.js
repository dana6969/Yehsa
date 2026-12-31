// What the Library screen shows: filters, sort, and which books are on screen.
// Pure. The phone screen and the tests both use this, so a filter's effect is the list itself.

export const LIBRARY_VIEW_KEY = "yehsa.library.view.v1";
export const GROUP_ORDER = ["Books in the app", "Army manuals", "Books you imported", "Downloaded documents"];
export const GROUP_FILTER = {
  builtin: "Books in the app",
  manuals: "Army manuals",
  downloads: "Downloaded documents",
  imports: "Books you imported"
};
export const SHOW_CHOICES = [
  { id: "all", label: "All" },
  { id: "builtin", label: "Built-in" },
  { id: "manuals", label: "Manuals" },
  { id: "downloads", label: "Downloads" },
  { id: "imports", label: "Imports" }
];
export const SORT_CHOICES = [
  { id: "recent", label: "Recent" },
  { id: "title", label: "Title" },
  { id: "size", label: "Size" }
];

export function emptyLibraryView() {
  return { show: "all", sortBy: "recent", folded: {} };
}

export function readLibraryView(raw) {
  const base = emptyLibraryView();
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!data || typeof data !== "object") return base;
    const show = SHOW_CHOICES.some((item) => item.id === data.show) ? data.show : base.show;
    const sortBy = SORT_CHOICES.some((item) => item.id === data.sortBy) ? data.sortBy : base.sortBy;
    const folded = {};
    for (const [key, value] of Object.entries(data.folded || {})) {
      if (GROUP_ORDER.includes(key) && value === true) folded[key] = true;
    }
    return { show, sortBy, folded };
  } catch {
    return base;
  }
}

export function librarySections(entries, view, { words = "", places = {}, sizes = {} } = {}) {
  const show = view?.show || "all";
  const sortBy = view?.sortBy || "recent";
  const folded = view?.folded || {};
  const needle = String(words || "").trim().toLowerCase();
  const list = (entries || []).filter((entry) => !needle || `${entry.title} ${entry.author || ""} ${(entry.aliases || []).join(" ")}`.toLowerCase().includes(needle));
  const recentOf = (entry) => Math.max(places[entry.id]?.at || 0, sizes[entry.id]?.recent || 0);
  const sizeOf = (entry) => sizes[entry.id]?.bytes || entry.bytes || entry.chars || (entry.pageCount || 0) * 2000;
  const order = {
    recent: (a, b) => recentOf(b) - recentOf(a) || a.title.localeCompare(b.title),
    title: (a, b) => a.title.localeCompare(b.title),
    size: (a, b) => sizeOf(b) - sizeOf(a) || a.title.localeCompare(b.title)
  }[sortBy] || ((a, b) => a.title.localeCompare(b.title));
  return GROUP_ORDER.map((name) => ({ name, items: list.filter((entry) => entry.group === name) }))
    .filter((group) => show === "all" || GROUP_FILTER[show] === group.name)
    .filter((group) => group.items.length || !needle)
    .map((group) => ({
      key: group.name,
      title: group.name,
      count: group.items.length,
      data: folded[group.name] ? [] : [...group.items].sort(order)
    }));
}

function node(type, props, children) {
  return { type, props: props || {}, children: (children || []).filter((item) => item != null) };
}

/** The Library as a plain element tree: filters, sections, and a Read control for each visible book. */
export function libraryBoard({ entries, view, query = "", places = {} }) {
  const sections = librarySections(entries, view, { words: query, places });
  return node("library", { label: "Library" }, [
    node("title", {}, [node("text", {}, ["Library"])]),
    ...SHOW_CHOICES.map((choice) => node("toggle", { id: `show:${choice.id}`, label: choice.label, pressed: view.show === choice.id, group: "show" })),
    ...SORT_CHOICES.map((choice) => node("toggle", { id: `sort:${choice.id}`, label: choice.label, pressed: view.sortBy === choice.id, group: "sort" })),
    node("action", { id: "find", label: "Find inside books", enabled: String(query || "").trim().length >= 2 }),
    ...sections.map((section) => node("section", { id: section.key, label: section.title, count: section.count, folded: !section.data.length && view.folded?.[section.key] === true }, [
      node("toggle", { id: `fold:${section.key}`, label: `${section.title} (${section.count})`, pressed: view.folded?.[section.key] === true, group: "fold" }),
      ...section.data.map((entry) => node("book", { id: entry.id, label: entry.title, page: places[entry.id]?.page || null }, [
        node("action", { id: `open:${entry.id}`, label: places[entry.id] ? "Continue" : "Read", bookId: entry.id })
      ]))
    ]))
  ]);
}

export function boardText(tree) {
  if (tree == null) return "";
  if (typeof tree === "string") return tree;
  const own = tree.props?.label || "";
  const nested = (tree.children || []).map(boardText).filter(Boolean).join("\n");
  return [own, nested].filter(Boolean).join("\n");
}

export function findNodes(tree, type) {
  const out = [];
  const walk = (item) => {
    if (!item || typeof item === "string") return;
    if (item.type === type) out.push(item);
    for (const child of item.children || []) walk(child);
  };
  walk(tree);
  return out;
}
