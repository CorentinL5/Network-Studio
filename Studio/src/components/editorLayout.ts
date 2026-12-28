export type EditorGroup = "primary" | "secondary";
export type SplitDirection = "columns" | "rows";
export const canvasTabs = ["physical", "logical", "sites"] as const;
export type CanvasTab = typeof canvasTabs[number];
export const isCanvasTab = (id: string): id is CanvasTab => canvasTabs.includes(id as CanvasTab);
export type EditorLayout = {
  groups: Record<EditorGroup, string[]>;
  selected: Record<EditorGroup, string | null>;
  focused: EditorGroup;
  direction: SplitDirection;
  lastCanvas: CanvasTab;
};
export function createEditorLayout(initial: CanvasTab): EditorLayout {
  return { groups: { primary: [...canvasTabs], secondary: [] }, selected: { primary: initial, secondary: null }, focused: "primary", direction: "columns", lastCanvas: initial };
}
export function groupOf(layout: EditorLayout, id: string): EditorGroup | undefined {
  return layout.groups.primary.includes(id) ? "primary" : layout.groups.secondary.includes(id) ? "secondary" : undefined;
}
export function activateEditor(layout: EditorLayout, id: string): EditorLayout {
  const group = groupOf(layout, id) ?? layout.focused;
  if (layout.focused===group && layout.selected[group]===id) return layout;
  const previous = layout.groups[group];
  return { ...layout, groups: { ...layout.groups, [group]: previous.includes(id) ? previous : [...previous, id] },
    selected: { ...layout.selected, [group]: id }, focused: group, lastCanvas: isCanvasTab(id) ? id : layout.lastCanvas };
}
function normalize(layout: EditorLayout): EditorLayout {
  if (!layout.groups.primary.length && layout.groups.secondary.length) {
    return { ...layout, groups: {primary: layout.groups.secondary, secondary: []}, selected: {primary:layout.selected.secondary, secondary:null}, focused:"primary" };
  }
  if (!layout.groups.secondary.length) return { ...layout, focused: "primary", selected:{...layout.selected,secondary:null} };
  return layout;
}
function fallbackTab(layout:EditorLayout, remaining:string[], index:number):string|null {
  if (remaining.every(isCanvasTab) && remaining.includes(layout.lastCanvas)) return layout.lastCanvas;
  return remaining[Math.max(0,index-1)]??null;
}
export function removeEditor(layout: EditorLayout, id: string): EditorLayout {
  const group = groupOf(layout, id);
  if (!group || isCanvasTab(id)) return layout;
  const list = layout.groups[group], remaining = list.filter(tab=>tab!==id);
  return normalize({ ...layout, groups: { ...layout.groups, [group]: remaining },
    selected: { ...layout.selected, [group]: layout.selected[group]===id ? fallbackTab(layout,remaining,list.indexOf(id)) : layout.selected[group] } });
}
export function moveEditor(layout: EditorLayout, id: string, group: EditorGroup, before?: string, direction?: SplitDirection): EditorLayout {
  const from = groupOf(layout,id);
  if (!from || id===before) return layout;
  const source = layout.groups[from];
  const groups = { primary: layout.groups.primary.filter(tab=>tab!==id), secondary:layout.groups.secondary.filter(tab=>tab!==id) };
  const insertion = before ? groups[group].indexOf(before) : -1;
  groups[group].splice(insertion < 0 ? groups[group].length : insertion, 0, id);
  const selected = {...layout.selected};
  if (from!==group && selected[from]===id) selected[from]=fallbackTab(layout,groups[from],source.indexOf(id));
  selected[group]=id;
  return normalize({...layout,groups,selected,focused:group,direction:direction??layout.direction,lastCanvas:isCanvasTab(id)?id:layout.lastCanvas});
}
export function mergeEditors(layout: EditorLayout): EditorLayout {
  return { ...layout, groups: {primary:[...layout.groups.primary,...layout.groups.secondary],secondary:[]}, selected:{primary:layout.selected[layout.focused]??layout.selected.primary,secondary:null},focused:"primary" };
}
