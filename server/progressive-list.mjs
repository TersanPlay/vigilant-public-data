const isBudgetLimit = (error) => /SAPL request budget exceeded|Too many subrequests/i.test(String(error?.message ?? error))
export const isTransientSourceFailure = (error) => {
  const message = String(error?.message ?? error)
  return /(?:status\s+(?:408|425|429|5\d\d))|timed?\s*out|timeout|fetch failed|network|ECONNRESET|ECONNREFUSED|socket hang up/i.test(message)
    || ['AbortError', 'TimeoutError', 'NetworkError'].includes(String(error?.name ?? ''))
}

export async function advanceProgressiveList(checkpoint, fetchPage, { maxPages = 7, maxRetries = 2, retryDelayMs = 180 } = {}) {
  const state = checkpoint && Array.isArray(checkpoint.rows)
    ? { ...checkpoint, rows: [...checkpoint.rows] }
    : { rows: [], nextPage: 1, totalPages: null, complete: false }
  let fetchedPages = 0
  let budgetLimited = false

  while (!state.complete && fetchedPages < maxPages) {
    const pageNumber = Math.max(1, Number(state.nextPage) || 1)
    let page
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        page = await fetchPage(pageNumber)
        break
      } catch (error) {
        if (isBudgetLimit(error)) {
          budgetLimited = true
          break
        }
        if (!isTransientSourceFailure(error) || attempt >= maxRetries) {
          const failure = error instanceof Error ? error : new Error(String(error))
          failure.progressiveCheckpoint = { ...state, rows: [...state.rows] }
          throw failure
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (2 ** attempt)))
      }
    }
    if (budgetLimited) break
    try {
      if (pageNumber === 1) {
        state.totalPages = Math.max(1, Number(page?.pagination?.total_pages) || 1)
      }
      state.rows.push(...(Array.isArray(page?.results) ? page.results : []))
      state.nextPage = pageNumber + 1
      state.complete = state.nextPage > (Number(state.totalPages) || 1)
      fetchedPages += 1
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      failure.progressiveCheckpoint = { ...state, rows: [...state.rows] }
      throw failure
    }
  }

  return { checkpoint: state, complete: state.complete, budgetLimited, fetchedPages }
}
