'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ScheduledEmail } from '@/lib/api';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopSearch } from '@/components/layout/TopSearch';
import { EmailRow } from '@/components/email/EmailRow';
import { ComposeModal } from '@/components/compose/ComposeModal';

export default function ScheduledPage() {
  const [isComposeOpen, setIsComposeOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['emails-scheduled'],
    queryFn: () => api.emails.getScheduled(),
    refetchInterval: 5000,
  });

  const emails = data?.data || [];

  return (
    <div className="flex h-screen bg-white">
      {/* 180px Sidebar */}
      <Sidebar onOpenCompose={() => setIsComposeOpen(true)} />

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopSearch />

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="animate-pulse flex items-center justify-between py-3 border-b border-[#E5E7EB]">
                  <div className="space-y-2 flex-1">
                    <div className="h-3 bg-gray-200 rounded w-1/4"></div>
                    <div className="h-3 bg-gray-100 rounded w-1/2"></div>
                  </div>
                  <div className="w-4 h-4 bg-gray-200 rounded-full"></div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-8 text-center text-xs text-red-500">
              Failed to load scheduled emails.
            </div>
          ) : emails.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-8">
              <p className="text-xs text-[#6B7280] font-medium mb-3">
                No scheduled emails yet
              </p>
              <button
                type="button"
                onClick={() => setIsComposeOpen(true)}
                className="px-4 py-1.5 border border-[#00A63C] text-[#00A63C] hover:bg-[#E5F7ED] font-medium text-xs rounded-lg transition-colors"
              >
                Schedule an email
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {emails.map((email: ScheduledEmail) => (
                <EmailRow key={email.id} email={email} type="scheduled" />
              ))}
            </div>
          )}
        </div>
      </div>

      <ComposeModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
      />
    </div>
  );
}
