import { BLOCKS } from '@contentful/rich-text-types';

import { block, document as doc } from '../../../packages/rich-text/src/helpers/nodeFactory';
import { createRichTextFakeSdk } from '../../fixtures';
import {
  cellWithText,
  emptyParagraph,
  headerWithText,
  paragraphWithText,
  row,
  table,
} from './helpers';
import { RichTextPage } from './RichTextPage';
import { mountRichTextEditor } from './utils';

const spanCell = (data: Record<string, number>, text: string) =>
  block(BLOCKS.TABLE_CELL, data, paragraphWithText(text));

type TableCase = {
  name: string;
  // Builds the saved document. The edited cell text is a parameter so the same
  // table can describe both the document before and after the edit.
  createDocument: (editedText: string) => ReturnType<typeof doc>;
  editedText: string;
  cellsPerRow: number[];
};

const tables: TableCase[] = [
  {
    name: 'a table merged down in the editor',
    createDocument: (edited) =>
      doc(
        table(
          row(headerWithText('Header A'), headerWithText('Header B')),
          row(spanCell({ rowspan: 2 }, 'Apple'), cellWithText(edited)),
          row(cellWithText('Date')),
        ),
        emptyParagraph(),
      ),
    editedText: 'Cherry',
    cellsPerRow: [2, 2, 1],
  },
  {
    name: 'a table written through the API with rowspan and colspan',
    createDocument: (edited) =>
      doc(
        table(
          row(cellWithText('One'), cellWithText('Two')),
          row(spanCell({ rowspan: 3 }, 'Apple'), cellWithText(edited)),
          row(cellWithText('Date')),
          row(cellWithText('Elderberry')),
          row(spanCell({ colspan: 2 }, 'Banana')),
        ),
        emptyParagraph(),
      ),
    editedText: 'Cherry',
    cellsPerRow: [2, 2, 1, 1, 1],
  },
  {
    name: 'a table with a colspan',
    createDocument: (edited) =>
      doc(
        table(
          row(spanCell({ colspan: 2 }, 'Banana')),
          row(cellWithText('Left'), cellWithText(edited)),
        ),
        emptyParagraph(),
      ),
    editedText: 'Right',
    cellsPerRow: [1, 2],
  },
];

describe('Rich Text Editor: tables with merged cells', { viewportHeight: 2000 }, () => {
  // eslint-disable-next-line mocha/no-setup-in-describe
  tables.forEach(({ name, createDocument, editedText, cellsPerRow }) => {
    describe(name, () => {
      let richText: RichTextPage;

      beforeEach(() => {
        const sdk = createRichTextFakeSdk({ initialValue: createDocument(editedText) });
        mountRichTextEditor({ sdk });
        richText = new RichTextPage();
      });

      it('renders only the cells that were saved, without a phantom column', () => {
        richText.editor.find('table tr').should('have.length', cellsPerRow.length);
        richText.editor.find('table tr').each(($row, index) => {
          expect($row.children(), `cells in row ${index + 1}`).to.have.length(cellsPerRow[index]);
        });
      });

      it('saves the table unchanged apart from the edit', () => {
        richText.editor.findByText(editedText).click();
        richText.editor.type('{end}!');

        richText.expectValue(createDocument(`${editedText}!`));
      });
    });
  });
});
