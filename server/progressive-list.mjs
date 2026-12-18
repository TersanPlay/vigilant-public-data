const isBudgetLimit = (error) => /SAPL request budget exceeded|Too many subrequests/i.test(String(error?.message ?? error))

export async function advanceProgressiveList(checkpoint, fetchPage, { maxPages = 7 } = {}) {
  const state = checkpoint && Array.isArray(checkpoint.rows)
    ? { ...checkpoint, rows: [...checkpoint.rows] }
    : { rows: [], nextPage: 1, totalPages: null, complete: false }
  let fetchedPages = 0
  let budgetLimited = false

  while (!state.complete && fetchedPages < maxPages) {
    const pageNumber = Math.max(1, Number(state.nextPage) || 1)
    try {
      const page = await fetchPage(pageNumber)
      if (pageNumber === 1) {
        state.totalPages = Math.max(1, Number(page?.pagination?.total_pages) || 1)
      }
      state.rows.push(...(Array.isArray(page?.results) ? page.results : []))
      state.nextPage = pageNumber + 1
      state.complete = state.nextPage > (Number(state.totalPages) || 1)
      fetchedPages += 1
    } catch (error) {
      if (!isBudgetLimit(error)) throw error
      budgetLimited = true
      break
    }
  }

  return { checkpoint: state, complete: state.complete, budgetLimited, fetchedPages }
}
