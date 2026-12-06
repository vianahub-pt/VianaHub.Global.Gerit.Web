"use client";

import clsx from "clsx";
import { ChevronDown, ChevronUp, Inbox, Loader2, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Input } from "@/shared/ui/input";
import { HubSelect } from "@/shared/ui";

export type RowDensity = "compact" | "medium" | "expanded";

export interface HubGridColumn<Item> {
  key: string;
  label: string;
  sortable?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  width?: string;
}

export interface HubGridProps<Item> {
  columns: HubGridColumn<Item>[];
  items: Item[];
  renderRowCells: (item: Item) => ReactNode[];
  renderStatus?: (item: Item) => ReactNode;
  statusColumnLabel?: string;
  renderActions?: (item: Item) => ReactNode;
  actionsColumnLabel?: string;
  rowDensity: RowDensity;
  densityOptions: { key: RowDensity; label: string }[];
  onDensityChange: (value: RowDensity) => void;
  sortBy: string;
  sortDirection: "asc" | "desc";
  onSort: (columnKey: string) => void;
  statusFilter: string;
  statusFilterOptions: { value: string; label: string }[];
  onStatusFilterChange: (value: string) => void;
  statusFilterLabel: string;
  statusFilterDisabled?: boolean;
  statusFilterPlaceholder?: string;
  statusFilterId?: string;
  statusFilterTestId?: string;
  tableMinWidth?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  loading: boolean;
  loadingText: string;
  emptyText: string;
  pageCaption: string;
  page: number;
  totalPages: number;
  pageButtons: number[];
  onPageChange: (value: number) => void;
  pageSize: number;
  pageSizeOptions: number[];
  onPageSizeChange: (value: number) => void;
  paginationPreviousLabel: string;
  paginationNextLabel: string;
  paginationPageLabel: string;
  paginationPerPageLabel: string;
  selectedRowKey?: string | number;
  getRowKey?: (item: Item) => string | number;
  onRowClick?: (item: Item) => void;
}

export function HubGrid<Item>({
  columns,
  items,
  renderRowCells,
  renderStatus,
  statusColumnLabel,
  renderActions,
  actionsColumnLabel,
  rowDensity,
  densityOptions,
  onDensityChange,
  sortBy,
  sortDirection,
  onSort,
  statusFilter,
  statusFilterOptions,
  onStatusFilterChange,
  statusFilterLabel,
  statusFilterDisabled = false,
  statusFilterPlaceholder,
  statusFilterId,
  statusFilterTestId,
  tableMinWidth: tableMinWidthOverride,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  loading,
  loadingText,
  emptyText,
  pageCaption,
  page,
  totalPages,
  pageButtons,
  onPageChange,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
  paginationPreviousLabel,
  paginationNextLabel,
  paginationPageLabel,
  paginationPerPageLabel,
  selectedRowKey,
  getRowKey,
  onRowClick,
}: HubGridProps<Item>) {
  const rowDensityCellPadding =
    rowDensity === "compact"
      ? "py-0"
      : rowDensity === "medium"
        ? "py-1"
        : "py-2";

  const columnCount =
    columns.length + (renderStatus ? 1 : 0) + (renderActions ? 1 : 0);
  const tableMinWidth = tableMinWidthOverride ?? `${columnCount * 9}rem`;

  const handlePreviousPage = () => {
    if (page > 1 && !loading) {
      onPageChange(page - 1);
    }
  };

  const handleNextPage = () => {
    if (page < totalPages && !loading) {
      onPageChange(page + 1);
    }
  };

  return (
    <section className="overflow-hidden rounded-sm border border-border/80 bg-background shadow-none dark:border-border dark:bg-background dark:shadow-none">
      <div className="border-b border-border/80 bg-muted px-6 pt-3 pb-2 dark:border-border dark:bg-muted">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-1 flex-wrap items-center gap-3 min-w-[20rem]">
            <HubSelect
              ariaLabel={statusFilterLabel}
              id={statusFilterId}
              testId={statusFilterTestId}
              placeholder={statusFilterPlaceholder}
              value={statusFilter}
              onValueChange={onStatusFilterChange}
              options={statusFilterOptions}
              preserveOptionOrder
              disabled={statusFilterDisabled}
              triggerClassName="max-w-[12rem] flex-1"
            />
            <label className="relative flex-1 min-w-[12rem] max-w-[24rem]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchValue}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="pl-10"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {densityOptions.map((option) => {
              const isActive = rowDensity === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => onDensityChange(option.key)}
                  title={option.label}
                  aria-pressed={isActive}
                  className={clsx(
                    "h-10 min-w-[3rem] rounded-sm border px-3 text-gerit-grid-control font-semibold uppercase tracking-gerit-grid-control transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-foreground dark:bg-brand text-background dark:text-brand-foreground hover:border-ring hover:text-brand-foreground"
                      : "border-ring dark:border-ring bg-muted dark:bg-muted text-foreground hover:bg-background hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        {loading && items.length > 0 ? (
          <p role="status" aria-live="polite" className="sr-only">{loadingText}</p>
        ) : null}
      </div>

      <div className="px-6 py-4">
        <div className="overflow-x-auto rounded-sm border border-border/70 bg-background dark:border-border dark:bg-card">
          <table className="w-full table-fixed border-collapse" style={{ minWidth: tableMinWidth }} aria-busy={loading}>
            <thead>
              <tr className="bg-muted text-center text-xs uppercase tracking-gerit-grid-label text-muted-foreground border-b border-border/70 dark:bg-muted dark:text-muted-foreground dark:border-border">
                {columns.map((column, columnIndex) => {
                  const isSorted = sortBy === column.key;
                  const sortable = column.sortable ?? true;
                  const icon =
                    isSorted && sortDirection === "asc" ? (
                      <ChevronUp
                        className="h-3.5 w-3.5 text-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className={clsx(
                          "h-3.5 w-3.5 transition-colors",
                            isSorted && sortable
                            ? "text-foreground"
                            : "text-transparent",
                        )}
                        aria-hidden="true"
                      />
                    );

                  const hasLeftBorder = columnIndex > 0;
                  return (
                    <th
                      key={column.key}
                      aria-sort={
                        sortable
                          ? isSorted
                            ? sortDirection === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                          : undefined
                      }
                      style={column.width ? { width: column.width } : undefined}
                      className={clsx(
                        "px-4 font-medium text-center",
                        rowDensityCellPadding,
                        column.headerClassName,
                        hasLeftBorder &&
                          "border-l border-border/60 dark:border-border",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => sortable && onSort(column.key)}
                        disabled={!sortable}
                        className={clsx(
                          "flex w-full items-center justify-center gap-2 text-gerit-grid-control font-semibold uppercase tracking-gerit-grid-label text-muted-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                          sortable
                            ? "hover:text-foreground"
                            : "cursor-default opacity-70",
                        )}
                      >
                        <span className="min-w-0 break-words text-sm font-semibold uppercase tracking-gerit-control-label [overflow-wrap:anywhere]">
                          {column.label}
                        </span>
                        <span className="ml-auto flex items-center">
                          {icon}
                        </span>
                      </button>
                    </th>
                  );
                })}
                {renderStatus ? (
                  <th
                    className={clsx(
                      "w-[7rem] px-4 font-medium text-center",
                      rowDensityCellPadding,
                      "border-l border-border/80 dark:border-border",
                    )}
                  >
                    {statusColumnLabel}
                  </th>
                ) : null}
                {renderActions ? (
                  <th
                    className={clsx(
                      "w-[9rem] px-4 font-medium text-center",
                      rowDensityCellPadding,
                      "border-l border-border/80 dark:border-border",
                    )}
                  >
                    {actionsColumnLabel}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody
              inert={loading && items.length > 0}
              className={loading && items.length > 0 ? "opacity-60" : undefined}
            >
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="px-4 py-12">
                    <div className="flex items-center justify-center gap-2 text-muted-foreground dark:text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {loadingText}
                    </div>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td
                    colSpan={columnCount}
                    className="px-4 py-12 text-center text-sm text-muted-foreground dark:text-muted-foreground"
                  >
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                      <span>{emptyText}</span>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((item, index) => {
                  const rowKeyValue = getRowKey?.(item) ?? index;
                  const rowKey =
                    typeof rowKeyValue === "string" ||
                    typeof rowKeyValue === "number"
                      ? rowKeyValue
                      : index;
                  const cells = renderRowCells(item);
                  const isSelected =
                    selectedRowKey !== undefined && selectedRowKey === rowKey;

                  return (
                    <tr
                      key={rowKey}
                      onClick={
                        onRowClick
                          ? () => {
                              onRowClick(item);
                            }
                          : undefined
                      }
                      onKeyDown={
                        onRowClick
                          ? (event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                onRowClick(item);
                              }
                            }
                          : undefined
                      }
                      tabIndex={onRowClick ? 0 : undefined}
                      className={clsx(
                        "border-b border-border/70 bg-background text-foreground transition-colors hover:bg-muted dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted",
                        isSelected && "border-l-4 border-primary",
                        onRowClick ? "cursor-pointer" : undefined,
                      )}
                    >
                      {columns.map((column, columnIndex) => (
                        <td
                          key={`${column.key}-${rowKey}-${columnIndex}`}
                          style={column.width ? { width: column.width } : undefined}
                          className={clsx(
                            "px-4 text-sm",
                            rowDensityCellPadding,
                            column.cellClassName,
                            columnIndex > 0 &&
                              "border-l border-border/60 dark:border-border",
                            "border-b border-border/70 dark:border-border",
                          )}
                        >
                          {cells[columnIndex]}
                        </td>
                      ))}
                      {renderStatus ? (
                        <td
                          className={clsx(
                            "w-[7rem] px-4 text-center text-sm",
                            rowDensityCellPadding,
                            "border-l border-border/80 dark:border-border",
                          )}
                        >
                          <div className="flex items-center justify-center gap-1">
                            {renderStatus(item)}
                          </div>
                        </td>
                      ) : null}
                      {renderActions ? (
                        <td
                          className={clsx(
                            "w-[9rem] px-4 text-center",
                            rowDensityCellPadding,
                            "border-l border-border/80 dark:border-border",
                          )}
                        >
                          <div className="flex justify-center gap-1">
                            {renderActions(item)}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <footer className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border/70 bg-muted px-6 py-4 text-sm text-muted-foreground dark:border-border dark:bg-muted dark:text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={handlePreviousPage}
            className="flex h-9 items-center justify-center rounded-sm border border-border bg-foreground dark:bg-brand px-4 text-sm font-semibold text-background dark:text-brand-foreground disabled:cursor-not-allowed disabled:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {paginationPreviousLabel}
          </button>
          {pageButtons.map((pageNumber) => (
            <button
              key={pageNumber}
              type="button"
              onClick={() => onPageChange(pageNumber)}
              className={clsx(
                "flex h-9 min-w-[2.75rem] items-center justify-center rounded-sm px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                pageNumber === page
                  ? "bg-brand text-brand-foreground"
                  : "border border-ring dark:border-ring bg-muted dark:bg-muted text-foreground dark:text-foreground",
              )}
            >
              {pageNumber}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={handleNextPage}
            className="flex h-9 items-center justify-center rounded-sm border border-border bg-foreground dark:bg-brand px-4 text-sm font-semibold text-background dark:text-brand-foreground disabled:cursor-not-allowed disabled:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {paginationNextLabel}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm text-foreground dark:text-foreground">
            {paginationPageLabel} {page} / {totalPages}
          </span>
          <div className="flex items-center gap-2 text-sm text-foreground dark:text-foreground">
            <span>{paginationPerPageLabel}</span>
            <HubSelect
              ariaLabel={paginationPerPageLabel}
              value={String(pageSize)}
              onValueChange={(value) => onPageSizeChange(Number(value))}
              options={pageSizeOptions.map((option) => ({ value: String(option), label: option }))}
              preserveOptionOrder
              testId="hub-grid-page-size"
              triggerClassName="w-auto min-w-[4rem]"
            />
          </div>
          <span className="text-sm text-foreground dark:text-foreground">{pageCaption}</span>
        </div>
      </footer>
    </section>
  );
}
