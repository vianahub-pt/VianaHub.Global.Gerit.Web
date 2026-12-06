import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../../shared/hub-grid/hub-grid.tsx", import.meta.url), "utf8");

test("HubGrid exposes sort state on the table header and keeps the sort button interactive", () => {
  const headerStart = source.indexOf("<th\n                      key={column.key}");
  assert.notEqual(headerStart, -1, "sortable table header should exist");
  const buttonStart = source.indexOf("<button", headerStart);
  const headerEnd = source.indexOf("</th>", buttonStart);
  assert.ok(buttonStart > headerStart && headerEnd > buttonStart, "sortable header should contain its button");

  const header = source.slice(headerStart, headerEnd);
  const button = source.slice(buttonStart, headerEnd);
  assert.match(header, /aria-sort=\{/);
  assert.match(header, /"ascending"/);
  assert.match(header, /"descending"/);
  assert.match(header, /"none"/);
  assert.doesNotMatch(button, /aria-sort/);
  assert.match(button, /onClick=\{\(\) => sortable && onSort\(column\.key\)\}/);
  assert.match(button, /focus-visible:ring-2 focus-visible:ring-ring/);
});

test("HubGrid sortable and density controls retain readable token contrast in both themes", () => {
  assert.match(source, /sortable\s*\?\s*"hover:text-foreground"/);
  assert.match(source, /isSorted && sortable\s*\? "text-foreground"/);
  assert.match(source, /"h-10 min-w-\[3rem\].*focus-visible:ring-2 focus-visible:ring-ring/s);
  assert.match(source, /"border-ring dark:border-ring bg-muted dark:bg-muted text-foreground hover:bg-background hover:text-foreground"/);
});

test("HubSwitch can add a semantic track border for unchecked matrix controls", () => {
  const switchSource = readFileSync(new URL("../../shared/ui/hub-switch.tsx", import.meta.url), "utf8");
  assert.match(switchSource, /trackClassName\?: string/);
  assert.match(switchSource, /checked \? "dark:bg-primary" : "dark:bg-muted", trackClassName/);
});

test("HubGrid empty-state icon retains at least the semantic non-text contrast token", () => {
  assert.match(source, /<Inbox className="h-8 w-8 text-muted-foreground" aria-hidden="true" \/>/);
  assert.doesNotMatch(source, /<Inbox[^>]*text-muted-foreground\/50/);
});

test("HubGrid keeps default and explicit table widths inside its horizontal scroll region", () => {
  assert.match(source, /tableMinWidth: tableMinWidthOverride/);
  assert.match(source, /tableMinWidthOverride \?\? `\$\{columnCount \* 9\}rem`/);
  assert.match(source, /className="w-full table-fixed border-collapse" style=\{\{ minWidth: tableMinWidth \}\}/);
  assert.match(source, /style=\{column\.width \? \{ width: column\.width \} : undefined\}/);
  assert.match(source, /overflow-x-auto/);
});
