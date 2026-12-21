/* eslint-disable jsx-a11y/no-static-element-interactions */
import * as React from 'react';
import { useMemo } from 'react';

import { FieldAPI, FieldAppSDK } from '@contentful/app-sdk';
import { Button, IconButton, Paragraph } from '@contentful/f36-components';
import { CopySimpleIcon } from '@contentful/f36-icons';
import tokens from '@contentful/f36-tokens';
import {
  ActionsPlayground,
  createFakeFieldAPI,
  createFakeLocalesAPI,
  createFakeNavigatorAPI,
  createFakeSpaceAPI,
} from '@contentful/field-editor-test-utils';
import { ValidationErrors } from '@contentful/field-editor-validation-errors';
import { documentToReactComponents } from '@contentful/rich-text-react-renderer';
import { BLOCKS, MARKS, validateRichTextDocument } from '@contentful/rich-text-types';
import { css } from '@emotion/css';
import { t } from '@lingui/core/macro';
import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { assets, contentTypes, entries, locales, spaces } from '../src/__fixtures__/fixtures';
import { block, document, text } from '../src/helpers/nodeFactory';
import RichTextEditor from '../src/RichTextEditor';
import { RichTextPreview } from './RichTextPreview';

const meta: Meta<typeof RichTextEditor> = {
  title: 'editors/Rich Text Editor',
  component: RichTextEditor,
};

export default meta;

type Story = StoryObj<typeof RichTextEditor>;

declare global {
  interface Window {
    actions: any[];
    richTextField: FieldAPI;
  }
}

const layoutStyle = css({
  display: 'grid',
  gridTemplateColumns: '70% 1fr',
  gap: '10px',
});

const structurePreviewContainerStyle = css({
  position: 'relative',
  height: 'calc(100vh - 35px)',
  maxHeight: 700,
  overflowY: 'scroll',
});

const structurePreviewCopyButton = css({
  position: 'absolute',
  right: 0,
  top: 8,
});

const DemoRichTextEditor = () => {
  window.actions = [];

  const rtPreviewStyle = css({
    backgroundColor: 'whitesmoke',
    padding: '0 0.5em',
    minHeight: '20px',
  });

  const newEntitySelectorDummyDialog = (fnName: string, type: any) => async () => {
    // Not showing the confirm dialog when running Cypress tests
    //@ts-expect-error
    if (window.parent.Cypress) {
      return window.localStorage.getItem('shouldConfirm') === 'true'
        ? fnName === 'selectSingleResourceEntity'
          ? {
              sys: {
                type: 'ResourceLink',
                linkType: 'Contentful:Entry',
                urn: 'crn:contentful:::content:spaces/space-id/entries/example-entity-urn',
              },
            }
          : {
              sys: {
                id: 'example-entity-id',
                urn: 'crn:contentful:::content:spaces/space-id/entries/example-entity-urn',
                type,
              },
            }
        : null;
    }

    return confirm(`sdk.dialogs.${fnName}()\nSimulate selecting a random entity or cancel?`)
      ? fnName === 'selectSingleResourceEntity'
        ? {
            sys: {
              type: 'ResourceLink',
              linkType: 'Contentful:Entry',
              urn: 'crn:contentful:::content:spaces/space-id/entries/example-entity-urn',
            },
          }
        : {
            sys: {
              id: 'example-entity-id',
              urn: 'crn:contentful:::content:spaces/space-id/entries/example-entity-urn',
              type,
            },
          }
      : null; // Simulate cancellation.
  };

  const initialValue = JSON.parse(window.localStorage.getItem('initialValue') as any) || undefined;
  const [currentValue, setCurrentValue] = React.useState({});
  const fieldValidations =
    JSON.parse(window.localStorage.getItem('fieldValidations') as any) || undefined;
  const [field, mitt] = useMemo(
    () =>
      createFakeFieldAPI((mock: any) => {
        // Overriding mark validation here to show all marks if no fieldValidations set
        mock.validations = fieldValidations
          ? fieldValidations
          : [
              {
                enabledMarks: Object.values(MARKS),
              },
            ];
        return mock;
      }, initialValue),
    [fieldValidations, initialValue],
  );

  const isDisabled = window.localStorage.getItem('initialDisabled') || false;

  const space = useMemo(() => createFakeSpaceAPI(), []);
  const navigator = useMemo(() => createFakeNavigatorAPI(), []);
  const onAction = (...args: any[]) => window.actions.push(args);

  const sdk = {
    ids: {
      space: 'space-id',
      environment: 'environment-id',
    },
    cma: {
      contentType: {
        get: () => Promise.resolve(contentTypes.published),
      },
      entry: {
        get: () => Promise.resolve(entries.published),
      },
      asset: {
        get: () => Promise.resolve(assets.published),
        // used by the "Embed Asset" command of the command palette
        getMany: () => Promise.resolve({ items: [assets.published] }),
      },
      locale: {
        getMany: () => Promise.resolve({ items: [locales.englishDefault] }),
      },
      space: {
        get: () => Promise.resolve(spaces.indifferent),
      },
    },
    space: {
      ...space,
      getEntityScheduledActions: () => {
        return Promise.resolve([]);
      },
      getAssets: () => {
        return Promise.resolve({ items: [assets.published] });
      },
    },
    entry: {
      ...entries.published,
      getSys: () => entries.published.sys,
    },
    field,
    locales: createFakeLocalesAPI(),
    navigator: {
      ...navigator,
      onSlideInNavigation: () => {
        return () => {};
      },
    },
    dialogs: {
      selectSingleAsset: newEntitySelectorDummyDialog('selectSingleAsset', 'Asset'),
      selectSingleEntry: newEntitySelectorDummyDialog('selectSingleEntry', 'Entry'),
      selectSingleResourceEntity: newEntitySelectorDummyDialog(
        'selectSingleResourceEntity',
        'Contentful:Entry',
      ),
    },
    access: {
      can: (access: any, entityType: any) => {
        if (entityType === 'Asset') {
          if (access === 'create') {
            return Promise.resolve(false);
          }
          if (access === 'read') {
            return Promise.resolve(true);
          }
        }
        return Promise.resolve(false);
      },
    },
    parameters: {
      instance: {
        getEntryUrl: () => '#',
      },
    },
    events: [],
  };

  // Validate on change
  React.useEffect(() => {
    field.onValueChanged((value: any) => {
      // Don't run the previewer in cypress tests as it causes re rendering of the RichTextEditor and some brittle tests
      if (!window.location.search.includes('cypress')) {
        setCurrentValue(value);
      }

      if (!value) {
        return mitt.emit('onSchemaErrorsChanged', []);
      }

      mitt.emit('onSchemaErrorsChanged', validateRichTextDocument(value));
    });
  }, [field, mitt]);

  const renderRT = (value: any, type: any) => {
    const logValue = () => {
      console.log(type, value);
    };

    const valueString = JSON.stringify(value, null, 2);

    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- .
      <div className={rtPreviewStyle} title={valueString} onClick={logValue}>
        {type === 'onSchemaErrorsChanged' ? valueString : documentToReactComponents(value)}
      </div>
    );
  };

  window.richTextField = field;

  return (
    <div className={layoutStyle}>
      <div data-test-id="rich-text-editor-integration-test">
        <RichTextEditor
          sdk={sdk as unknown as FieldAppSDK}
          onAction={onAction}
          isInitiallyDisabled={isDisabled as boolean}
          restrictedMarks={JSON.parse(window.localStorage.getItem('restrictedMarks') as any) || []}
        />

        <ValidationErrors field={field} locales={[] as any} />
        <ActionsPlayground mitt={mitt} renderValue={renderRT} />
      </div>
      <div data-test-id="rich-text-structure-preview" className={structurePreviewContainerStyle}>
        <IconButton
          variant="transparent"
          aria-label="Copy"
          icon={<CopySimpleIcon size="tiny" color={tokens.colorPositive} />}
          className={structurePreviewCopyButton}
          onClick={async () => {
            // https://stackoverflow.com/a/65996386
            async function copyToClipboard(textToCopy: string | null = '') {
              // Navigator clipboard api needs a secure context (https)
              if ((navigator as any).clipboard && window.isSecureContext) {
                await (navigator as any).clipboard.writeText(textToCopy);
              } else {
                // Use the 'out of viewport hidden text area' trick
                const textArea = document.createElement('textarea');
                textArea.value = textToCopy ?? '';

                // Move textarea out of the viewport so it's not visible
                textArea.style.position = 'absolute';
                textArea.style.left = '-999999px';

                document.body.prepend(textArea);
                textArea.select();

                try {
                  document.execCommand('copy');
                } catch (error) {
                  console.error(error);
                } finally {
                  textArea.remove();
                }
              }
              alert('Copied');
            }

            await copyToClipboard(JSON.stringify(currentValue, null, 2));
          }}
        />
        <RichTextPreview value={JSON.stringify(currentValue, null, 2)} />
      </div>
    </div>
  );
};

export const Default: Story = {
  parameters: {
    controls: { hideNoControlsWarning: true },
  },
  render: () => {
    return <DemoRichTextEditor />;
  },
};

export const RepeatedExternalValue: Story = {
  render: () => (
    <>
      <Paragraph>
        {t({
          id: 'FieldEditors.RichText.RepeatedExternalValue.Instructions',
          message:
            'Apply the translation, select and delete its text in the editor, then wait for removeValue in the action log. Apply the translation again: it should reappear without reloading.',
        })}
      </Paragraph>
      <Button
        onClick={() =>
          window.richTextField.setValue(
            document(block(BLOCKS.PARAGRAPH, {}, text('Dies ist die Übersetzung.'))),
          )
        }>
        {t({
          id: 'FieldEditors.RichText.RepeatedExternalValue.Apply',
          message: 'Apply external translation',
        })}
      </Button>
      <DemoRichTextEditor />
    </>
  ),
};
