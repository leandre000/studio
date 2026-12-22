import { useId, type ReactNode } from 'react';
import { Skeleton } from './placeholder.tsx';

export interface Column<Row> {
  key: string;
  header: string;
  render: (row: Row) => ReactNode;
  width?: string;
  /** `end` lines up numbers. */
  align?: 'start' | 'end';
  /** For a column of buttons. The header is still read out. */
  hideHeader?: boolean;
}

export interface DataTableProps<Row> {
  /** Names the table for screen readers. */
  label: string;
  /** The first column names the row. */
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  loading?: boolean;
  /** Shown instead of the table when there are no rows. */
  empty: ReactNode;
  /** Below this width the table scrolls sideways. */
  minWidth?: number;
}

const LOADING_ROWS = ['a', 'b', 'c', 'd'];

export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  loading = false,
  empty,
  minWidth = 640,
}: DataTableProps<Row>) {
  const captionId = useId();
  if (!loading && rows.length === 0) return empty;

  const row = (key: string, cell: (column: Column<Row>) => ReactNode) => (
    <tr key={key}>
      {columns.map((column, index) => {
        // A row that is still loading has no name yet, so it gets no row header.
        const Cell = index === 0 && !loading ? 'th' : 'td';
        return (
          <Cell
            key={column.key}
            scope={Cell === 'th' ? 'row' : undefined}
            data-align={column.align}
          >
            {cell(column)}
          </Cell>
        );
      })}
    </tr>
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users need focus here to scroll sideways
    <div className="s-table__scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className="s-table" style={{ minWidth }} aria-busy={loading || undefined}>
        <caption id={captionId} className="s-sr-only">
          {loading ? `${label}, loading` : label}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={{ width: column.width }}
                data-align={column.align}
              >
                <span className={column.hideHeader ? 's-sr-only' : undefined}>{column.header}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading
            ? LOADING_ROWS.map((key) => row(key, () => <Skeleton width="70%" />))
            : rows.map((item) => row(rowKey(item), (column) => column.render(item)))}
        </tbody>
      </table>
    </div>
  );
}
