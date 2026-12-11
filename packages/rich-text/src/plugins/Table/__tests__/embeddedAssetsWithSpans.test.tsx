/** @jsx jsx */
import { BLOCKS } from '@contentful/rich-text-types';
import { describe, expect, it } from 'vitest';

import { Element } from '../../../internal/types';
import { createTestEditor, jsx } from '../../../test-utils';
import { mergeCellRight, setHeader, splitCell } from '../actions';
import { isTableHeaderBlockedByAssets, isTableHeaderEnabled } from '../helpers';

describe('embedded assets with table lists and spans', () => {
  it.each([BLOCKS.UL_LIST, BLOCKS.OL_LIST])(
    'keeps an asset beside a %s in a merged body cell during normalization',
    (listType) => {
      const input = (
        <editor>
          <htable>
            <htr>
              <htd data={{ colspan: 2 }}>
                <hembed type="Asset" id="asset-1" />
                {listType === BLOCKS.UL_LIST ? (
                  <hul>
                    <hli>
                      <hp>item</hp>
                    </hli>
                  </hul>
                ) : (
                  <hol>
                    <hli>
                      <hp>item</hp>
                    </hli>
                  </hol>
                )}
              </htd>
            </htr>
            <htr>
              <htd>
                <hp>left</hp>
              </htd>
              <htd>
                <hp>right</hp>
              </htd>
            </htr>
          </htable>
          <hp />
        </editor>
      );
      const { editor, normalize } = createTestEditor({ input });
      const originalTable = structuredClone(editor.children[0]);

      normalize();

      expect(editor.children[0]).toEqual(originalTable);
    },
  );

  it('preserves assets and lists through merge and split, and refuses header conversion', () => {
    const { editor, normalize } = createTestEditor({
      input: (
        <editor>
          <htable>
            <htr>
              <htd>
                <hul>
                  <hli>
                    <hp>
                      item
                      <cursor />
                    </hp>
                  </hli>
                </hul>
              </htd>
              <htd>
                <hembed type="Asset" id="asset-1" />
              </htd>
            </htr>
          </htable>
          <hp />
        </editor>
      ),
    });
    normalize();

    mergeCellRight(editor);

    const mergedRow = (editor.children[0] as Element).children[0] as Element;
    expect(mergedRow.children).toHaveLength(1);
    const mergedCell = mergedRow.children[0] as Element;
    expect(mergedCell.data).toEqual({ colspan: 2 });
    expect(mergedCell.children.map((node) => node.type)).toEqual([
      BLOCKS.UL_LIST,
      BLOCKS.EMBEDDED_ASSET,
    ]);
    expect(isTableHeaderBlockedByAssets(editor)).toBe(true);
    const mergedDocument = structuredClone(editor.children);

    setHeader(editor, true);

    expect(isTableHeaderEnabled(editor)).toBe(false);
    expect(editor.children).toEqual(mergedDocument);

    splitCell(editor);

    const splitRow = (editor.children[0] as Element).children[0] as Element;
    expect(splitRow.children).toHaveLength(2);
    const splitCellWithContent = splitRow.children[0] as Element;
    expect(splitCellWithContent.data).toEqual({});
    expect(splitCellWithContent.children).toEqual(mergedCell.children);
    expect((splitRow.children[1] as Element).children).toMatchObject([
      { type: BLOCKS.PARAGRAPH, children: [{ text: '' }] },
    ]);
  });
});
