import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Table, type TableColumn } from './Table';

type Fact = { id: string; type: string };

const columns: readonly TableColumn<Fact>[] = [
  { header: 'Type', render: (fact) => fact.type },
  { header: 'Id', render: (fact) => <code>{fact.id}</code> },
];

describe('Table', () => {
  it('renders headers and one row per entry', () => {
    render(
      <Table
        ariaLabel="Facts"
        columns={columns}
        rows={[
          { id: 'a1', type: 'flow.saved' },
          { id: 'b2', type: 'run.started' },
        ]}
        rowKey={(fact) => fact.id}
      />,
    );
    expect(screen.getByRole('table', { name: 'Facts' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('flow.saved')).toBeInTheDocument();
    expect(screen.getByText('b2').closest('code')).not.toBeNull();
  });

  it('renders an empty body without headers', () => {
    render(<Table columns={columns} rows={[]} rowKey={(fact) => fact.id} />);
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.queryAllByRole('row')).toHaveLength(1);
  });

  it('opens a row by click, Enter or Space when interactive', () => {
    const seen: string[] = [];
    render(
      <Table
        columns={columns}
        rows={[{ id: 'a1', type: 'flow.saved' }]}
        rowKey={(fact) => fact.id}
        onRowClick={(fact) => seen.push(fact.id)}
      />,
    );
    const row = screen.getAllByRole('row')[1];
    if (!row) throw new Error('expected a body row');
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(seen).toEqual(['a1', 'a1', 'a1']);
  });

  it('leaves rows inert without a click handler', () => {
    render(
      <Table
        columns={columns}
        rows={[{ id: 'a1', type: 'flow.saved' }]}
        rowKey={(fact) => fact.id}
      />,
    );
    const row = screen.getAllByRole('row')[1];
    if (!row) throw new Error('expected a body row');
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveAttribute('data-interactive');
  });
});
