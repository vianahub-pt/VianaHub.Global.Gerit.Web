import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const list = await readFile(new URL("../../domains/operations/actions/actions-page.tsx", import.meta.url), "utf8");
const form = await readFile(new URL("../../domains/operations/actions/action-form-page.tsx", import.meta.url), "utf8");

test("Actions status badges and lifecycle icons use semantic Light/Dark tokens", () => {
  const activeBadge = /action\.isActive \? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground"/;
  const editBadge = /currentAction\.isActive \? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground"/;
  assert.match(list, activeBadge);
  assert.match(form, editBadge);
  assert.match(list, /PowerOff className="h-4 w-4 text-destructive"/);
  assert.match(list, /Power className="h-4 w-4 text-success"/);
  assert.doesNotMatch(list + form, /(?:bg|text)-(?:green|red)-(?:100|200|400|500|800|900)/);
});

test("Actions list icon actions use shared Button without changing routes, handlers, or 32px targets", () => {
  assert.match(list, /import \{ Button \} from "@\/shared\/ui\/button"/);
  assert.equal((list.match(/<Button type="button" variant="ghost" size="icon"/g) ?? []).length, 3);
  assert.match(list, /router\.push\(`\/actions\/\$\{action\.id\}\/`\)/);
  assert.match(list, /void toggleStatus\(action\)/);
  assert.match(list, /requestDelete\(action\)/);
  assert.match(list, /className="h-8 w-8 rounded-sm/);
  assert.match(list, /<Button type="button" onClick=\{\(\) => router\.push\("\/actions\/new\/"\)\} className="h-10 gap-2 rounded-sm px-4 font-semibold"/);
});

test("Actions CSV upload remains keyboard reachable with a visible focus indicator", () => {
  assert.match(list, /focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background/);
  assert.match(list, /<input type="file" accept="\.csv" className="sr-only" disabled=\{bulkUploading\}/);
  assert.match(list, /void bulkUpload\(event\.currentTarget\.files\?\.\[0\] \?\? null\); event\.currentTarget\.value = ""/);
});

test("Actions form preserves left-aligned action order and state while using shared Button variants", () => {
  assert.match(form, /<div className="flex flex-wrap justify-start gap-3">[\s\S]*?<Button type="button" variant="outline"[\s\S]*?router\.push\("\/actions\/"\)[\s\S]*?actions\.back[\s\S]*?\{editing && currentAction && canDelete \? <Button type="button" variant="outline"[\s\S]*?setDeleteConfirmOpen\(true\)[\s\S]*?actions\.delete[\s\S]*?<Button type="submit" disabled=\{submitting \|\| deleteSubmitting \|\| !canSave/);
  assert.match(form, /submitting \? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" \/> : <Save className="h-4 w-4" aria-hidden="true" \/>/);
  assert.match(form, /canDelete \? <Button/);
  assert.equal((form.match(/className="h-10 gap-2 rounded-sm[^\"]*font-semibold/g) ?? []).length, 3);
  assert.match(form, /HubSwitch label=\{t\("actions\.table\.status"\)\} checked=\{formIsActive\} onCheckedChange=\{setFormIsActive\}/);
  assert.match(form, /<Input id="action-name" data-testid="action-name-value" maxLength=\{50\} value=\{currentAction\.name\} readOnly/);
});
