import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { twMerge } from "tailwind-merge";

const read = (path) => readFileSync(path, "utf8");
const input = read("shared/ui/input.tsx");
const roles = read("domains/operations/roles/role-form-page.tsx");
const actions = read("domains/operations/actions/action-form-page.tsx");
const resources = read("domains/operations/resources/resource-form-page.tsx");
const readOnlyClassValue = input.match(/export const readOnlyInputClasses = "([^"]+)"/)?.[1];

test("readOnly Input styling overrides only read-only colors and preserves editable geometry", () => {
  assert.equal(readOnlyClassValue, "read-only:bg-muted read-only:text-foreground read-only:border-border read-only:hover:border-border");
  const merged = twMerge(
    "w-full h-12 rounded-[12px] border border-input bg-card px-4 text-sm text-foreground read-only:bg-muted read-only:text-muted-foreground disabled:opacity-50",
    readOnlyClassValue,
  );
  for (const token of ["h-12", "rounded-[12px]", "border-input", "bg-card", "px-4", "text-sm", "text-foreground", "read-only:bg-muted", "read-only:text-foreground", "read-only:border-border", "read-only:hover:border-border"]) {
    assert.ok(merged.includes(token), `Expected resolved Input class ${token}`);
  }
  assert.doesNotMatch(readOnlyClassValue, /disabled|opacity/);
  assert.match(input, /export const controlClasses = cn\("flex h-12 py-2", fieldControlClasses\)/);
});

test("Roles Name is readOnly only with Update access and remains disabled during unavailable states", () => {
  assert.match(roles, /readOnly=\{editing && access\.update && !submitting && !deleteSubmitting\}/);
  assert.match(roles, /disabled=\{submitting \|\| deleteSubmitting \|\| \(editing \? !access\.update : !access\.create\)\}/);
  assert.match(roles, /className=\{editing && access\.update \? readOnlyInputClasses : undefined\}/);
  assert.match(roles, /aria-describedby=\{editing \? "role-name-read-only" : undefined\}/);
  assert.match(roles, /value=\{name\} onChange=\{\(event\) => setName\(event\.target\.value\)\}/);
});

test("Actions and Resources use associated readOnly Inputs in edit mode and keep creation editable", () => {
  const actionEdit = actions.match(/\{editing && currentAction \? \([\s\S]*?\) : \(/)?.[0] ?? "";
  const resourceEdit = resources.match(/\{editing && currentResource \? \([\s\S]*?\) : \(/)?.[0] ?? "";
  assert.match(actionEdit, /<label data-testid="action-name-field"[\s\S]*?<span[^>]*>\{t\("actions\.form\.name"\)\}<\/span>[\s\S]*?<Input id="action-name" data-testid="action-name-value" maxLength=\{50\} value=\{currentAction\.name\} readOnly className=\{readOnlyInputClasses\} \/>[\s\S]*?<\/label>/);
  assert.match(resourceEdit, /<label data-testid="resource-name-field"[\s\S]*?<span[^>]*>\{t\("resources\.form\.name"\)\}<\/span>[\s\S]*?<Input id="resource-name" data-testid="resource-name-value" maxLength=\{100\} value=\{currentResource\.name\} readOnly className=\{readOnlyInputClasses\} \/>[\s\S]*?<\/label>/);
  assert.doesNotMatch(actionEdit, /disabled=/);
  assert.doesNotMatch(resourceEdit, /disabled=/);
  assert.match(actions, /<Input required maxLength=\{50\} value=\{createFormState\.name\} onChange=/);
  assert.match(resources, /<Input required maxLength=\{100\} value=\{createFormState\.name\} onChange=/);
});