'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { Clock, Star } from 'lucide-react';
import { ScheduledEmail } from '@/lib/api';

interface EmailRowProps {
  email: ScheduledEmail;
  type: 'scheduled' | 'sent';
}

export function EmailRow({ email, type }: EmailRowProps) {
  const router = useRouter();
  const [starred, setStarred] = useState(false);

  const formattedTime = email.scheduledAt
    ? format(new Date(email.scheduledAt), 'EEE h:mm:ss a')
    : 'Tue 9:15:12 AM';

  const cleanBodySnippet = email.body
    .replace(/<[^>]*>?/gm, '')
    .trim();

  const recipientDisplay = email.recipient.includes('@')
    ? email.recipient.split('@')[0].replace('.', ' ')
    : email.recipient;

  return (
    <div
      onClick={() => router.push(`/dashboard/email/${email.id}`)}
      className="group flex items-center justify-between px-8 py-3.5 hover:bg-[#F9FAFB] cursor-pointer transition-colors duration-100 border-b border-[#F5F7F6]"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 pr-6">
        {/* Recipient */}
        <span className="text-xs font-bold text-[#1F2937] capitalize shrink-0 min-w-[90px]">
          To: {recipientDisplay}
        </span>

        {/* Status Pill Badge */}
        {type === 'scheduled' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#FFF7ED] text-[#D97706] border border-[#FED7AA] shrink-0">
            <Clock className="w-2.5 h-2.5 text-[#D97706]" />
            <span>{formattedTime}</span>
          </span>
        ) : (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#F0F2F1] text-[#4B5563] shrink-0">
            Sent
          </span>
        )}

        {/* Subject & Body Snippet in a single neat line matching screenshot */}
        <div className="flex items-center text-xs truncate min-w-0 ml-1">
          <span className="font-semibold text-[#1F2937] shrink-0">
            {email.subject}
          </span>
          <span className="text-[#9CA3AF] mx-1.5 shrink-0">-</span>
          <span className="text-[#6B7280] font-normal truncate">
            {cleanBodySnippet || 'No additional content'}
          </span>
        </div>
      </div>

      {/* Far Right: Star icon */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setStarred(!starred);
        }}
        className="shrink-0 text-[#E5E7EB] hover:text-[#F59E0B] transition-colors p-1"
      >
        <Star
          className={`w-3.5 h-3.5 ${
            starred ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#D1D5DB]'
          }`}
        />
      </button>
    </div>
  );
}
