import { toContentfulDocument } from '@contentful/contentful-slatejs-adapter';
import { BLOCKS, Document } from '@contentful/rich-text-types';
import { describe, expect, it } from 'vitest';

import schema from '../../../constants/Schema';
import { toSlateDoc } from '../../../helpers/toSlateDoc';
import { normalize } from '../../../internal';
import { insertText } from '../../../internal/transforms';
import { createTestEditor } from '../../../test-utils';

// Tables with rowspans must survive a load + edit + save round trip unchanged.

type CellType = BLOCKS.TABLE_CELL | BLOCKS.TABLE_HEADER_CELL;

const cell = (
  value: string,
  data: Record<string, number> = {},
  nodeType: CellType = BLOCKS.TABLE_CELL,
) => ({
  nodeType,
  data,
  content: [
    {
      nodeType: BLOCKS.PARAGRAPH,
      data: {},
      content: [{ nodeType: 'text', value, marks: [], data: {} }],
    },
  ],
});
const header = (value: string) => cell(value, {}, BLOCKS.TABLE_HEADER_CELL);
const row = (...cells: ReturnType<typeof cell>[]) => ({
  nodeType: BLOCKS.TABLE_ROW,
  data: {},
  content: cells,
});
const doc = (...rows: ReturnType<typeof row>[]) =>
  ({
    nodeType: BLOCKS.DOCUMENT,
    data: {},
    content: [
      { nodeType: BLOCKS.TABLE, data: {}, content: rows },
      {
        nodeType: BLOCKS.PARAGRAPH,
        data: {},
        content: [{ nodeType: 'text', value: '', marks: [], data: {} }],
      },
    ],
  }) as unknown as Document;

const cellsPerRow = (document: Document) =>
  (document.content[0] as any).content.map((r: any) => r.content.length);

/** Loads the document like the editor does, makes a small text edit, and returns what would be saved */
const loadEditAndSave = (input: Document) => {
  const { editor } = createTestEditor({ input: { children: toSlateDoc(input) } });
  normalize(editor, { force: true });
  // small text edit at the start of the first cell, like the ticket's "any small text edit"
  insertText(editor, 'x', { at: { path: [0, 0, 0, 0, 0], offset: 0 } });
  normalize(editor, { force: true });
  return toContentfulDocument({ document: editor.children as any, schema }) as unknown as Document;
};

describe('rowspan tables round trip', () => {
  it('keeps the shape of a rowspan table written through the API', () => {
    // [cell, cell] [cell(rowspan 3), cell] [cell] [cell]
    const input = doc(
      row(cell('a'), cell('b')),
      row(cell('Apple', { rowspan: 3 }), cell('c')),
      row(cell('d')),
      row(cell('e')),
    );

    const saved = loadEditAndSave(input);

    expect(cellsPerRow(saved)).toEqual([2, 2, 1, 1]);
    expect((saved.content[0] as any).content[1].content[0].data).toEqual({ rowspan: 3 });
  });

  it('keeps the shape of a merge-down table made in the editor', () => {
    // [hdr, hdr] [cell(rowspan 2), cell] [cell]
    const input = doc(
      row(header('h1'), header('h2')),
      row(cell('A', { rowspan: 2 }), cell('c')),
      row(cell('d')),
    );

    const saved = loadEditAndSave(input);

    expect(cellsPerRow(saved)).toEqual([2, 2, 1]);
    expect((saved.content[0] as any).content[1].content[0].data).toEqual({ rowspan: 2 });
  });
});
