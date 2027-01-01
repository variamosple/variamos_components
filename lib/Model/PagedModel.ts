/**
 * Legacy pagination filter model kept for 1.x compatibility with
 * `usePaginatedQuery`. Prefer a dedicated data-fetching library such as
 * TanStack Query in new code.
 */
export class PagedModel {
  constructor(
    public pageNumber = 1,
    public pageSize = 20,
  ) {}
}
