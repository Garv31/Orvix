'use client';

import * as React from 'react';

export type SortState = {
  column: string;
  direction: 'asc' | 'desc';
};

export type PaginationState = {
  page: number;
  pageSize: number;
};

export type FilterState = Record<string, string>;

export function useDataTable<T>(options: {
  fetchFn: (params: {
    page: number;
    pageSize: number;
    search: string;
    sort: SortState | null;
    filters: FilterState;
  }) => Promise<{ data: T[]; total: number }>;
  pageSize?: number;
  searchDebounce?: number;
}) {
  const [data, setData] = React.useState<T[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(options.pageSize || 10);
  const [search, setSearch] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [sort, setSort] = React.useState<SortState | null>(null);
  const [filters, setFilters] = React.useState<FilterState>({});

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), options.searchDebounce || 300);
    return () => clearTimeout(timer);
  }, [search, options.searchDebounce]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const result = await options.fetchFn({
        page,
        pageSize,
        search: debouncedSearch,
        sort,
        filters,
      });
      setData(result.data);
      setTotal(result.total);
    } catch (e) {
      setData([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    options.fetchFn,
    page,
    pageSize,
    debouncedSearch,
    sort,
    filters,
  ]);

  React.useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const toggleSort = (column: string) => {
    setSort((prev) => {
      if (!prev || prev.column !== column) return { column, direction: 'asc' };
      if (prev.direction === 'asc') return { column, direction: 'desc' };
      return null;
    });
    setPage(1);
  };

  const setFilter = (key: string, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
    setPage(1);
  };

  return {
    data,
    total,
    loading,
    page,
    pageSize,
    totalPages,
    search,
    sort,
    filters,
    setSearch,
    setPage,
    setPageSize,
    toggleSort,
    setFilter,
    reload: load,
  };
}
