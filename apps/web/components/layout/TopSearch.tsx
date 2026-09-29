'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Search, SlidersHorizontal, RefreshCw, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function TopSearch() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Debounced Elasticsearch query
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const hits = await api.emails.search(query);
        setResults(hits);
        setShowDropdown(true);
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['emails-scheduled'] }),
      queryClient.invalidateQueries({ queryKey: ['emails-sent'] }),
      queryClient.invalidateQueries({ queryKey: ['email-counts'] }),
    ]);
    setTimeout(() => setIsRefreshing(false), 500);
  };

  return (
    <div
      ref={searchContainerRef}
      className="relative flex items-center justify-between px-8 py-3.5 border-b border-[#F0F2F1] bg-white"
    >
      {/* Search Input Bar - Pill shaped matching reference screenshots */}
      <div className="relative flex-1 max-w-xl">
        <div className="flex items-center bg-[#F4F6F5] rounded-full px-4 py-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-[#00A63C] transition-all">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] mr-2 shrink-0" />
          <input
            type="text"
            placeholder="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-xs text-[#202124] placeholder-[#9CA3AF] focus:outline-none"
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                setResults([]);
                setShowDropdown(false);
              }}
              className="text-[#9CA3AF] hover:text-[#202124]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Elasticsearch Live Results Dropdown */}
        {showDropdown && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-[#E5E7EB] rounded-2xl shadow-xl max-h-80 overflow-y-auto z-50 py-2 divide-y divide-[#F3F4F6]">
            {isSearching ? (
              <div className="px-4 py-3 text-xs text-[#6B7280] text-center">
                Searching Elasticsearch...
              </div>
            ) : results.length === 0 ? (
              <div className="px-4 py-3 text-xs text-[#9CA3AF] text-center">
                No matching emails found
              </div>
            ) : (
              results.map((hit) => (
                <div
                  key={hit.id}
                  onClick={() => {
                    setShowDropdown(false);
                    router.push(`/dashboard/email/${hit.id}`);
                  }}
                  className="px-4 py-2.5 hover:bg-[#F5F7F6] cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#202124] truncate">
                      {hit.recipient}
                    </span>
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-medium ${
                        hit.status === 'SENT'
                          ? 'bg-[#F3F4F6] text-[#4B5563]'
                          : 'bg-[#FFEDD5] text-[#C2410C]'
                      }`}
                    >
                      {hit.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#202124] font-medium truncate mt-0.5">
                    {hit.subject}
                  </p>
                  <p className="text-[11px] text-[#6B7280] truncate mt-0.5">
                    {hit.body}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right Icons: Filter & Refresh matching screenshot */}
      <div className="flex items-center gap-3 ml-4">
        <button
          type="button"
          title="Filter"
          className="text-[#9CA3AF] hover:text-[#202124] transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleRefresh}
          title="Refresh"
          className="text-[#9CA3AF] hover:text-[#202124] transition-colors"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#00A63C]' : ''}`}
          />
        </button>
      </div>
    </div>
  );
}
