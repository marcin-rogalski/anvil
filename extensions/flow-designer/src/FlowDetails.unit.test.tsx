// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlowListItem } from './canvasLayout';
import { FlowDetails } from './FlowDetails';

const flow: FlowListItem = {
  flowId: 'demo.digest',
  name: 'Morning digest',
  description: 'Fetches the morning reading.',
  status: 'active',
  triggerKind: 'cron',
};

const noop = (): void => {};

describe('FlowDetails layout', () => {
  const markup = renderToStaticMarkup(
    <FlowDetails
      flow={flow}
      triggerText="cron · at 07:00"
      isEditable
      saveError={undefined}
      onEdit={noop}
      onSaveDetails={noop}
    />,
  );
  const head = markup.slice(0, markup.indexOf('dl-flow-details-title'));

  it('heads the details with the status, the trigger and Edit', () => {
    expect(head).toContain('>active<');
    expect(head).toContain('cron · at 07:00');
    expect(head).toContain('>Edit<');
  });

  it('puts the name and the description below the head', () => {
    const body = markup.slice(markup.indexOf('dl-flow-details-title'));
    expect(body).toContain('value="Morning digest"');
    expect(body).toContain('Fetches the morning reading.');
  });

  it('shows the trigger kind until the trigger is read', () => {
    const unread = renderToStaticMarkup(
      <FlowDetails
        flow={flow}
        triggerText={undefined}
        isEditable={false}
        saveError={undefined}
        onEdit={noop}
        onSaveDetails={noop}
      />,
    );
    expect(unread).toContain('>cron<');
  });
});

describe('FlowDetails editing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const renderEditable = (onSaveDetails: (change: unknown) => void) =>
    act(() =>
      root.render(
        <FlowDetails
          flow={flow}
          triggerText={undefined}
          isEditable
          saveError={undefined}
          onEdit={noop}
          onSaveDetails={onSaveDetails}
        />,
      ),
    );

  const typeInto = (field: HTMLInputElement | HTMLTextAreaElement, value: string) =>
    act(() => {
      const prototype = Object.getPrototypeOf(field) as object;
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });

  const blur = (field: HTMLElement) =>
    act(() => {
      field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

  it('saves a changed name and a blanked description when the field is left', () => {
    const onSaveDetails = vi.fn();
    renderEditable(onSaveDetails);
    const name = container.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    const description = container.querySelector('textarea');
    if (name === null || description === null) throw new Error('the fields did not render');
    typeInto(description, '   ');
    typeInto(name, ' Daily digest ');
    blur(name);
    expect(onSaveDetails).toHaveBeenCalledWith({ name: 'Daily digest', description: undefined });
  });

  it('saves nothing when the fields are left unchanged', () => {
    const onSaveDetails = vi.fn();
    renderEditable(onSaveDetails);
    const name = container.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    if (name === null) throw new Error('the name did not render');
    blur(name);
    expect(onSaveDetails).not.toHaveBeenCalled();
  });

  it('puts the name back instead of saving an empty one', () => {
    const onSaveDetails = vi.fn();
    renderEditable(onSaveDetails);
    const name = container.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    if (name === null) throw new Error('the name did not render');
    typeInto(name, '  ');
    blur(name);
    expect(onSaveDetails).not.toHaveBeenCalled();
    expect(name.value).toBe('Morning digest');
  });
});
