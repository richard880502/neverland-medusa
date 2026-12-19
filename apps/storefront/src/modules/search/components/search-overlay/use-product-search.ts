"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { searchProducts } from "@lib/data/search"
import type { SearchResult } from "@lib/data/search"
import { trackSearch } from "@lib/tracking/events"
import {
  normalizeSearchQuery,
  SEARCH_DEBOUNCE_MS,
} from "@lib/util/search"

export type SearchStatus = "idle" | "loading" | "done" | "error"

export function useProductSearch(countryCode: string): {
  query: string
  setQuery: (value: string) => void
  searchNow: () => void
  status: SearchStatus
  result: SearchResult | null
} {
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState<SearchStatus>("idle")
  const [result, setResult] = useState<SearchResult | null>(null)
  const term = normalizeSearchQuery(query)

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestIdRef = useRef(0)
  const resultRef = useRef<SearchResult | null>(null)
  const trackedTermsRef = useRef(new Set<string>())

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const runSearch = useCallback(
    async (searchTerm: string) => {
      clearTimer()
      if (!searchTerm || resultRef.current?.query === searchTerm) return

      const requestId = ++requestIdRef.current
      setStatus("loading")

      try {
        const response = await searchProducts(countryCode, searchTerm)
        if (requestId !== requestIdRef.current) return

        resultRef.current = response
        setResult(response)
        setStatus("done")

        if (
          response.query &&
          !trackedTermsRef.current.has(response.query)
        ) {
          trackedTermsRef.current.add(response.query)
          trackSearch(response.query)
        }
      } catch {
        if (requestId !== requestIdRef.current) return
        setStatus("error")
      }
    },
    [clearTimer, countryCode]
  )

  useEffect(() => {
    clearTimer()
    requestIdRef.current += 1

    if (!term) {
      resultRef.current = null
      setResult(null)
      setStatus("idle")
      return
    }

    if (resultRef.current?.query === term) {
      setStatus("done")
      return
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void runSearch(term)
    }, SEARCH_DEBOUNCE_MS)

    return clearTimer
  }, [clearTimer, runSearch, term])

  useEffect(
    () => () => {
      clearTimer()
      requestIdRef.current += 1
    },
    [clearTimer]
  )

  const searchNow = useCallback(() => {
    const currentTerm = normalizeSearchQuery(query)

    if (!currentTerm) {
      clearTimer()
      requestIdRef.current += 1
      resultRef.current = null
      setResult(null)
      setStatus("idle")
      return
    }

    void runSearch(currentTerm)
  }, [clearTimer, query, runSearch])

  return { query, setQuery, searchNow, status, result }
}
