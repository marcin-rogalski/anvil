import type { ReactNode } from 'react';

export type TableColumn<T> = {
  header: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right' | undefined;
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  ariaLabel,
  onRowClick,
}: {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  ariaLabel?: string | undefined;
  onRowClick?: ((row: T) => void) | undefined;
}) {
  return (
    <table className="anvil-table" aria-label={ariaLabel}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.header} scope="col" data-align={column.align}>
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={rowKey(row)}
            data-interactive={onRowClick === undefined ? undefined : true}
            tabIndex={onRowClick === undefined ? undefined : 0}
            onClick={onRowClick === undefined ? undefined : () => onRowClick(row)}
            onKeyDown={
              onRowClick === undefined
                ? undefined
                : (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onRowClick(row);
                  }
            }
          >
            {columns.map((column) => (
              <td key={column.header} data-align={column.align}>
                {column.render(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
