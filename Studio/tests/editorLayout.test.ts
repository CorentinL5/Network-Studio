import { test } from "node:test";
import assert from "node:assert/strict";
import { activateEditor, createEditorLayout, mergeEditors, moveEditor, removeEditor } from "../src/components/editorLayout.ts";

test("reorder views, divide the editor, and retain independent selections", () => {
  let layout = createEditorLayout("physical");
  layout = moveEditor(layout,"sites","primary","logical");
  assert.deepEqual(layout.groups.primary,["physical","sites","logical"]);
  layout = activateEditor(layout,"physical");
  layout = moveEditor(layout,"logical","secondary",undefined,"columns");
  assert.deepEqual(layout.selected,{primary:"physical",secondary:"logical"});
  layout = activateEditor(layout,"tool:ipam");
  assert.deepEqual(layout.groups.secondary,["logical","tool:ipam"]);
  layout = moveEditor(layout,"tool:ipam","primary","physical","rows");
  assert.equal(layout.direction,"rows");
  assert.deepEqual(layout.selected,{primary:"tool:ipam",secondary:"logical"});
  layout = removeEditor(layout,"tool:ipam");
  assert.equal(layout.selected.primary,"physical");
  assert.equal(layout.selected.secondary,"logical");
});

test("moving or closing the last tab collapses empty groups without duplicating tabs", () => {
  let layout = createEditorLayout("physical");
  layout = activateEditor(layout,"tool:guide");
  layout = moveEditor(layout,"tool:guide","secondary",undefined,"rows");
  layout = removeEditor(layout,"tool:guide");
  assert.deepEqual(layout.groups.secondary,[]);
  assert.equal(layout.focused,"primary");
  layout = moveEditor(layout,"physical","secondary");
  layout = moveEditor(layout,"physical","primary","sites");
  assert.equal(layout.groups.secondary.length,0);
  assert.equal(new Set(layout.groups.primary).size,3);
  assert.equal(layout.selected.primary,"physical");
});

test("merging groups retains tabs and active selection while protecting permanent canvas tabs", () => {
  let layout = createEditorLayout("sites");
  layout = moveEditor(layout,"sites","secondary");
  layout = activateEditor(layout,"device:r1");
  layout = mergeEditors(layout);
  assert.deepEqual(layout.groups.primary,["physical","logical","sites","device:r1"]);
  assert.equal(layout.selected.primary,"device:r1");
  assert.deepEqual(removeEditor(layout,"sites"),layout);
});
test("splitting a tool restores the last canvas view when it is the only type of tab remaining", () => {
  let layout = createEditorLayout("physical");
  layout = activateEditor(layout,"properties");
  layout = moveEditor(layout,"properties","secondary",undefined,"columns");
  assert.deepEqual(layout.selected,{primary:"physical",secondary:"properties"});
});
