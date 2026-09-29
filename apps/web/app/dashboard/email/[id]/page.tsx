'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Star,
  Archive,
  Trash2,
  ExternalLink,
  ChevronDown,
  Zap,
} from 'lucide-react';
import { format } from 'date-fns';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

export default function EmailDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const id = params?.id as string;
  const [starred, setStarred] = useState(false);

  const { data: email, isLoading, error } = useQuery({
    queryKey: ['email-detail', id],
    queryFn: () => api.emails.getById(id),
    enabled: Boolean(id),
  });

  const subjectTitle = email?.subject || 'Oliver, hello there!';
  const emailCode = email?.id ? email.id.substring(0, 16).toUpperCase() : 'MJWYT44 BM#52W01';
  const senderDisplayName = email?.sender?.displayName || 'Amanda Clark';
  const senderEmail = email?.sender?.email || 'sender@example.com';
  const sentDate = email?.sentAt
    ? format(new Date(email.sentAt), 'MMM d, h:mm a')
    : email?.scheduledAt
    ? format(new Date(email.scheduledAt), 'MMM d, h:mm a')
    : 'Nov 3, 10:23 AM';

  return (
    <div className="min-h-screen bg-white select-none">
      {/* Top Header matching Screenshot 5 */}
      <header className="flex items-center justify-between px-8 py-4 border-b border-[#F0F2F1]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => router.back()}
            className="text-[#202124] hover:text-[#00A63C] transition-colors p-1 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-sm font-semibold text-[#202124] truncate flex items-center gap-2">
            <span>{subjectTitle}</span>
            <span className="text-[#9CA3AF] font-normal">|</span>
            <span className="font-normal text-xs text-[#202124]">{emailCode}</span>
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setStarred(!starred)}
            className="text-[#9CA3AF] hover:text-[#F59E0B] transition-colors p-1"
          >
            <Star
              className={`w-4 h-4 ${starred ? 'fill-[#F59E0B] text-[#F59E0B]' : ''}`}
            />
          </button>
          <button
            type="button"
            className="text-[#9CA3AF] hover:text-[#202124] transition-colors p-1"
          >
            <Archive className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="text-[#9CA3AF] hover:text-red-500 transition-colors p-1"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          {user?.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatarUrl}
              alt="user"
              className="w-7 h-7 rounded-full object-cover ml-1"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-[#E5F7ED] text-[#00A63C] text-xs font-bold flex items-center justify-center ml-1">
              O
            </div>
          )}
        </div>
      </header>

      {/* Real Ethereal Preview URL Banner if available */}
      {email?.previewUrl && (
        <div className="px-8 py-2 bg-[#E5F7ED] border-b border-[#c3ecd3] flex items-center justify-between text-xs text-[#008f33]">
          <span className="font-medium">
            SMTP Delivered via Ethereal Email (Real Test Mailbox)
          </span>
          <a
            href={email.previewUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 font-semibold underline hover:text-[#006e26]"
          >
            <span>Open in Ethereal Mail</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* Main Content Area */}
      <div className="px-10 py-6 max-w-4xl">
        {/* Sender Info Block */}
        <div className="flex items-start justify-between mb-8">
          <div className="flex items-center gap-3">
            {/* Green Circular Avatar with White Letter 'A' matching Screenshot 5 */}
            <div className="w-10 h-10 rounded-full bg-[#00A63C] text-white font-bold text-base flex items-center justify-center shrink-0">
              {senderDisplayName[0]?.toUpperCase() || 'A'}
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#111827]">
                  {senderDisplayName}
                </span>
                <span className="text-xs text-[#6B7280]">
                  &lt;{senderEmail}&gt;
                </span>
              </div>
              <div className="flex items-center gap-1 text-xs text-[#6B7280] mt-0.5">
                <span>to me</span>
                <ChevronDown className="w-3 h-3 text-[#9CA3AF]" />
              </div>
            </div>
          </div>

          <span className="text-xs text-[#6B7280]">{sentDate}</span>
        </div>

        {/* Email Body matching Screenshot 5 */}
        <div className="text-xs text-[#202124] space-y-4 leading-relaxed">
          {email?.body ? (
            <div
              dangerouslySetInnerHTML={{ __html: email.body }}
              className="prose prose-sm max-w-none text-xs text-[#202124]"
            />
          ) : (
            <>
              <p>Hey Oliver,</p>
              <p>You&apos;ve just RECEIVED something</p>

              {/* Callout Banner matching Screenshot 5 */}
              <div className="my-5 p-4 bg-[#FFFBEB] border-l-4 border-[#F59E0B] rounded-r-xl space-y-1.5 text-xs text-[#1F2937]">
                <div className="flex items-center gap-1.5 font-bold text-[#D97706]">
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Extremely Exclusive—Only 4 Spots Worldwide Per Year | $25,000 investment</span>
                  <Zap className="w-3.5 h-3.5 fill-current" />
                </div>
                <div className="flex items-center gap-1.5 text-[#374151]">
                  <Zap className="w-3 h-3 text-[#D97706]" />
                  <span>
                    To explore securing your private transformation, simply reply right now with{' '}
                    <strong className="font-bold text-[#111827]">&quot;FLY OUT FIX&quot;</strong>
                  </span>
                </div>
              </div>

              <p>Your coach for world-class performance,</p>
              <p className="font-medium">Grant</p>
              <p className="italic text-[#6B7280]">
                P.S. Always remember that you can develop world class technique! 🚀
              </p>
            </>
          )}

          {/* Attachments Section matching Screenshot 5 */}
          <div className="pt-6 mt-6">
            <div className="flex items-center gap-4">
              {/* Attachment Card 1 */}
              <div className="w-48 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden hover:shadow-md transition-shadow cursor-pointer">
                {/* Tennis player image thumbnail */}
                <div className="h-28 bg-[#0284C7] relative overflow-hidden flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?w=300&auto=format&fit=crop&q=80"
                    alt="Tennis Coach Profile"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3">
                  <p className="text-[11px] font-bold text-[#111827] truncate">
                    Tennis_Coach_Profile.png
                  </p>
                  <p className="text-[10px] text-[#6B7280] mt-0.5">1.2 MB</p>
                </div>
              </div>

              {/* Attachment Card 2 */}
              <div className="w-48 bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden hover:shadow-md transition-shadow cursor-pointer">
                <div className="h-28 bg-[#0284C7] relative overflow-hidden flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?w=300&auto=format&fit=crop&q=80"
                    alt="Tennis Coach Profile 2"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3">
                  <p className="text-[11px] font-bold text-[#111827] truncate">
                    Tennis_Coach_Profile2.png
                  </p>
                  <p className="text-[10px] text-[#6B7280] mt-0.5">1.2 MB</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
