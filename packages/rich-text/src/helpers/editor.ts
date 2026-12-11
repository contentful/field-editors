import { Link } from '@contentful/field-editor-reference';
import { BLOCKS, INLINES } from '@contentful/rich-text-types';

import { focusEditor } from '../internal/misc';
import {
  getText,
  getNodeEntries,
  getNodeEntry,
  getNodeDescendants,
  isText,
  isRangeCollapsed as isSelectionCollapsed,
  isEditor,
  isElement,
  getPathLevels,
  isCommonPath,
} from '../internal/queries';
import {
  setNodes,
  select,
  insertNodes,
  toggleNodeType,
  moveSelection,
  unwrapNodes,
  insertText,
  wrapNodes,
  collapseSelection,
} from '../internal/transforms';
import { EditorNodesOptions, ToggleNodeTypeOptions, Node, Path } from '../internal/types';
import { Element, PlateEditor } from '../internal/types';
import { getTableGrid } from '../plugins/Table/grid';
import { IS_SAFARI } from './environment';

export const LINK_TYPES: INLINES[] = [
  INLINES.HYPERLINK,
  INLINES.ENTRY_HYPERLINK,
  INLINES.RESOURCE_HYPERLINK,
  INLINES.ASSET_HYPERLINK,
];

const LIST_TYPES: BLOCKS[] = [BLOCKS.OL_LIST, BLOCKS.UL_LIST];

export function isBlockSelected(editor: PlateEditor, type: string): boolean {
  const [match] = Array.from(
    getNodeEntries(editor, {
      match: (node) => isElement(node) && node.type === type,
    }),
  );
  return !!match;
}

export function isRootLevel(path: Path): boolean {
  return path.length === 1;
}

type NodeEntry = [Element, Path];
type NodeType = BLOCKS | INLINES;
export function getNodeEntryFromSelection(
  editor: PlateEditor,
  nodeTypeOrTypes: NodeType | NodeType[],
  path?: Path,
): NodeEntry | [] {
  path = path ?? editor.selection?.focus.path;
  if (!path) return [];
  const nodeTypes = Array.isArray(nodeTypeOrTypes) ? nodeTypeOrTypes : [nodeTypeOrTypes];
  for (let i = 0; i < path.length; i++) {
    const nodeEntry = getNodeEntry(editor, path.slice(0, i + 1)) as NodeEntry;
    if (nodeTypes.includes(nodeEntry[0].type as NodeType)) return nodeEntry;
  }
  return [];
}

export function isNodeTypeSelected(
  editor: PlateEditor | null,
  nodeType: BLOCKS | INLINES,
): boolean {
  if (!editor) return false;
  const [node] = getNodeEntryFromSelection(editor, nodeType);
  return !!node;
}

const TABLE_CELL_TYPES: NodeType[] = [BLOCKS.TABLE_CELL, BLOCKS.TABLE_HEADER_CELL];

/**
 * Returns the table cell (body or header) that contains the given path, if any.
 */
export function getTableCellEntry(editor: PlateEditor, path: Path): NodeEntry | [] {
  return getNodeEntryFromSelection(editor, TABLE_CELL_TYPES, path);
}

/**
 * Whether the whole selection sits inside one single table cell, header or body.
 */
export function isSelectionInSingleTableCell(editor: PlateEditor | null): boolean {
  if (!editor?.selection) return false;

  const { anchor, focus } = editor.selection;
  const [anchorCell, anchorCellPath] = getTableCellEntry(editor, anchor.path);
  const [focusCell, focusCellPath] = getTableCellEntry(editor, focus.path);

  return (
    !!anchorCell &&
    !!focusCell &&
    !!anchorCellPath &&
    !!focusCellPath &&
    isCommonPath(anchorCellPath, focusCellPath) &&
    anchorCellPath.length === focusCellPath.length
  );
}

/**
 * Whether the whole selection sits inside one single table body cell
 * (not a header cell), and not inside a list or a quote nested in it.
 */
export function isSelectionInTableBodyCell(editor: PlateEditor | null): boolean {
  if (!editor?.selection) return false;

  const { anchor, focus } = editor.selection;
  const [anchorCell, anchorCellPath] = getTableCellEntry(editor, anchor.path);
  const [focusCell, focusCellPath] = getTableCellEntry(editor, focus.path);

  if (
    !anchorCell ||
    !focusCell ||
    !anchorCellPath ||
    !focusCellPath ||
    anchorCell.type !== BLOCKS.TABLE_CELL ||
    !isCommonPath(anchorCellPath, focusCellPath) ||
    anchorCellPath.length !== focusCellPath.length
  ) {
    return false;
  }

  const nestedContainers = [BLOCKS.UL_LIST, BLOCKS.OL_LIST, BLOCKS.QUOTE];
  return [anchor.path, focus.path].every(
    (path) => !getNodeEntryFromSelection(editor, nestedContainers, path)[0],
  );
}

/**
 * Lists can be inserted anywhere outside of tables. Inside a table they are
 * only allowed when the whole selection sits in a single body cell; header
 * cells only accept paragraphs.
 */
export function canInsertListAtSelection(editor: PlateEditor | null): boolean {
  if (!editor?.selection || !isNodeTypeSelected(editor, BLOCKS.TABLE)) return true;

  const [anchorCell] = getTableCellEntry(editor, editor.selection.anchor.path);
  const [focusCell] = getTableCellEntry(editor, editor.selection.focus.path);

  return anchorCell?.type === BLOCKS.TABLE_CELL && anchorCell === focusCell;
}

/**
 * Embedded asset blocks can be inserted outside of tables and inside table body cells.
 * Entries and resources can only be inserted outside of tables.
 */
export function canInsertEmbeddedAssetBlock(editor: PlateEditor | null): boolean {
  return !isNodeTypeSelected(editor, BLOCKS.TABLE) || isSelectionInTableBodyCell(editor);
}

export function moveToTheNextLine(editor: PlateEditor) {
  moveSelection(editor, { distance: 1, unit: 'line' });
}

export function moveToTheNextChar(editor: PlateEditor) {
  moveSelection(editor, { distance: 1, unit: 'offset' });
}

export function insertEmptyParagraph(editor: PlateEditor, options?) {
  const emptyParagraph: Element = {
    type: BLOCKS.PARAGRAPH,
    children: [{ text: '' }],
    data: {},
    isVoid: false,
  };
  insertNodes(editor, emptyParagraph, options);
}

export function getElementFromCurrentSelection(editor: PlateEditor) {
  if (!editor.selection) return [];

  return Array.from(
    getNodeEntries(editor, {
      /**
       * editor.select is a Range, which includes anchor and focus, the beginning and the end of a selection
       * when using only editor.selection.focus, we might get only the end of the selection, or where the text cursor is
       * and in some cases getting the next element instead of the one we want
       **/
      at: editor.selection,
      match: (node) => isElement(node),
    }),
  ).flat() as (Path | Node)[];
}

export function isList(editor?: PlateEditor) {
  if (!editor) {
    return false;
  }

  const element = getElementFromCurrentSelection(editor);

  return element.some(
    (element) => isElement(element) && LIST_TYPES.includes(element.type as BLOCKS),
  );
}

export function getTableSize(table: Element): Record<'numRows' | 'numColumns', number> | null {
  const numRows = table.children.length;
  if (!numRows) return null;
  return { numRows, numColumns: getTableGrid(table).width };
}

interface InsertLinkOptions {
  text: string;
  type:
    | INLINES.HYPERLINK
    | INLINES.ENTRY_HYPERLINK
    | INLINES.RESOURCE_HYPERLINK
    | INLINES.ASSET_HYPERLINK;
  url?: string;
  target?: Link;
  path?: Path;
}

// TODO: move to hyperlink plugin
export function insertLink(editor, options: InsertLinkOptions) {
  if (editor.selection) {
    wrapLink(editor, options);
  }
}

// TODO: move to hyperlink plugin
export function isLinkActive(editor?: PlateEditor | null) {
  if (!editor) {
    return false;
  }

  const [link] = Array.from(
    getNodeEntries(editor, {
      match: (node) =>
        !isEditor(node) && isElement(node) && LINK_TYPES.includes(node.type as INLINES),
    }),
  );
  return !!link;
}

// TODO: move to hyperlink plugin
export function unwrapLink(editor) {
  unwrapNodes(editor, {
    match: (node) =>
      !isEditor(node) && isElement(node) && LINK_TYPES.includes(node.type as INLINES),
  });
}

// TODO: move to hyperlink plugin
export function wrapLink(editor, { text, url, target, type, path }: InsertLinkOptions) {
  if (isLinkActive(editor) && !path) {
    unwrapLink(editor);
  }

  const { selection } = editor;
  const isCollapsed = selection && isSelectionCollapsed(selection);
  const link = {
    type,
    data: {},
    children: isCollapsed ? [{ text }] : [],
  };

  if (url) {
    link.data = { uri: url };
  }

  if (target) {
    link.data = { target };
  }

  // TODO: always set the selection to the end of the inserted link
  if (path) {
    setNodes(editor, link, { at: path });
    insertText(editor, text, { at: path });
    select(editor, path);
  } else if (isCollapsed) {
    insertNodes(editor, link);
  } else {
    wrapNodes(editor, link, { split: true });
    // Replace the selected range inside the link. Deleting first can move the caret
    // outside it, so the replacement becomes plain text and the empty link is removed.
    insertText(editor, text, { at: editor.selection ?? undefined });
    collapseSelection(editor, { edge: 'end' });
  }
}

export function getAncestorPathFromSelection(editor: PlateEditor) {
  if (!editor.selection) return undefined;

  return getPathLevels(editor.selection.focus.path).find((level) => level.length === 1);
}

export const isAtEndOfTextSelection = (editor: PlateEditor) =>
  editor.selection?.focus.offset === getText(editor, editor.selection?.focus.path).length;

/**
 * This traversal strategy is unfortunately necessary because Slate doesn't
 * expose something like Node.next(editor).
 */
export function getNextNode(editor: PlateEditor): Element | null {
  if (!editor.selection) {
    return null;
  }
  const descendants = getNodeDescendants(editor, { from: editor.selection.focus.path });

  while (true) {
    const { done, value } = descendants.next();
    if (done) {
      return null;
    }
    const [node, path] = value as NodeEntry;
    if (isCommonPath(path, editor.selection.focus.path)) {
      continue;
    }
    return node as Element;
  }
}

export const INLINE_TYPES = Object.values(INLINES) as string[];

export const isInlineOrText = (node: Node) => {
  // either text or inline elements
  return isText(node) || (isElement(node) && INLINE_TYPES.includes(node.type));
};

export const focus = (editor: PlateEditor) => {
  const x = window.scrollX;
  const y = window.scrollY;

  focusEditor(editor);

  // Safari has issues with `editor.focus({ preventScroll: true })`, it ignores the option `preventScroll`
  if (IS_SAFARI) {
    setTimeout(function () {
      window.scrollTo(x, y); // restore position
    }, 0);
  }
};

export function toggleElement(
  editor: PlateEditor,
  options: ToggleNodeTypeOptions,
  editorOptions?: EditorNodesOptions,
) {
  toggleNodeType(editor, options, editorOptions);

  // We must reset `data` from one element to another
  setNodes(editor, { data: {} });
}
