import { render, screen } from '@testing-library/react';
import { Button, Chip, Field, Input, Switch, buttonClass } from './index.js';

describe('ui', () => {
  it('builds button classes from variant and size', () => {
    expect(buttonClass()).toBe('oc-btn oc-btn-secondary');
    expect(buttonClass({ variant: 'primary', size: 'lg' })).toBe(
      'oc-btn oc-btn-primary oc-btn-lg',
    );
    expect(buttonClass({ variant: 'link', size: 'sm', danger: true })).toBe(
      'oc-btn-link text-sm oc-btn-danger',
    );
  });

  it('renders accessible controls', () => {
    render(
      <>
        <Button variant="primary">Save</Button>
        <Chip selected count={3}>
          Dinner
        </Chip>
        <Field label="Title" id="t" error="Give it a name.">
          <Input id="t" />
        </Field>
        <Switch>Keep screen on</Switch>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty(
      'type',
      'button',
    );
    expect(
      screen
        .getByRole('button', { name: /Dinner/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByLabelText('Title')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Give it a name.');
    expect(screen.getByRole('switch', { name: /Keep screen on/ })).toBeTruthy();
  });
});
