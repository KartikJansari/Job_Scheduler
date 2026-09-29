'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Paperclip,
  Clock,
  Calendar,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Quote,
  Undo,
  Redo,
  Upload,
  X,
  Strikethrough,
  Indent,
  Outdent,
  ChevronDown,
} from 'lucide-react';
import { format, addDays, setHours, setMinutes } from 'date-fns';
import { api, Sender } from '@/lib/api';

export default function ComposePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const [selectedSenderId, setSelectedSenderId] = useState('');
  const [toInput, setToInput] = useState('');
  const [recipientList, setRecipientList] = useState<string[]>([]);
  const [subject, setSubject] = useState('');
  const [delayBetweenEmails, setDelayBetweenEmails] = useState('00');
  const [hourlyLimit, setHourlyLimit] = useState('00');
  const [bodyHtml, setBodyHtml] = useState('');

  // Send Later popup state
  const [showSendLaterPopup, setShowSendLaterPopup] = useState(false);
  const [scheduledDateTime, setScheduledDateTime] = useState<Date | null>(null);
  const [customDateTimeInput, setCustomDateTimeInput] = useState('');

  const { data: senders } = useQuery({
    queryKey: ['senders'],
    queryFn: api.senders.getAll,
  });

  useEffect(() => {
    if (senders && senders.length > 0 && !selectedSenderId) {
      setSelectedSenderId(senders[0].id);
    }
  }, [senders, selectedSenderId]);

  const uploadMutation = useMutation({
    mutationFn: (file: File) => api.upload.parseLeads(file),
    onSuccess: (data) => {
      const merged = Array.from(new Set([...recipientList, ...data.emails]));
      setRecipientList(merged);
    },
    onError: (err: any) => {
      alert(err?.response?.data?.error || 'Failed to parse lead file');
    },
  });

  const createCampaignMutation = useMutation({
    mutationFn: api.campaigns.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['emails-scheduled'] });
      queryClient.invalidateQueries({ queryKey: ['email-counts'] });
      router.push('/dashboard/scheduled');
    },
    onError: (err: any) => {
      alert(err?.response?.data?.error || 'Failed to schedule campaign');
    },
  });

  const handleAddManualRecipient = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const trimmed = toInput.trim().toLowerCase();
      if (trimmed && trimmed.includes('@') && !recipientList.includes(trimmed)) {
        setRecipientList([...recipientList, trimmed]);
        setToInput('');
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadMutation.mutate(file);
    }
  };

  const handleFormat = (command: string, value: string | undefined = undefined) => {
    document.execCommand(command, false, value);
    if (editorRef.current) {
      setBodyHtml(editorRef.current.innerHTML);
    }
  };

  const handleSend = () => {
    const allRecipients = [...recipientList];
    const trimmedInput = toInput.trim().toLowerCase();
    if (trimmedInput && trimmedInput.includes('@') && !allRecipients.includes(trimmedInput)) {
      allRecipients.push(trimmedInput);
    }

    if (allRecipients.length === 0) {
      alert('Please add at least one recipient email.');
      return;
    }

    if (!selectedSenderId) {
      alert('Please select a sender.');
      return;
    }

    if (!subject.trim()) {
      alert('Please enter an email subject.');
      return;
    }

    const htmlContent = editorRef.current?.innerHTML || bodyHtml;
    if (!htmlContent.trim()) {
      alert('Please enter email body content.');
      return;
    }

    createCampaignMutation.mutate({
      senderId: selectedSenderId,
      subject,
      body: htmlContent,
      recipients: allRecipients,
      startTime: scheduledDateTime ? scheduledDateTime.toISOString() : null,
      delayBetweenEmails: Number(delayBetweenEmails) || 2,
      hourlyLimit: Number(hourlyLimit) || 200,
    });
  };

  const now = new Date();
  const tomorrow10am = setMinutes(setHours(addDays(now, 1), 10), 0);
  const tomorrow11am = setMinutes(setHours(addDays(now, 1), 11), 0);
  const tomorrow3pm = setMinutes(setHours(addDays(now, 1), 15), 0);

  const selectedSender = senders?.find((s: Sender) => s.id === selectedSenderId);

  return (
    <div className="min-h-screen bg-white flex flex-col select-none relative">
      {/* Top Header matching Screenshot 3 */}
      <header className="flex items-center justify-between px-8 py-4 border-b border-[#F0F2F1]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="text-[#202124] hover:text-[#00A63C] transition-colors p-1"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-semibold text-[#202124]">Compose New Email</h1>
        </div>

        <div className="relative flex items-center gap-3">
          {/* Attachment Icon */}
          <button
            type="button"
            className="text-[#9CA3AF] hover:text-[#202124] transition-colors p-1.5"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          {/* Clock Icon opening Send Later Popup */}
          <button
            type="button"
            onClick={() => setShowSendLaterPopup(!showSendLaterPopup)}
            className={`p-1.5 rounded-full transition-colors ${
              scheduledDateTime
                ? 'text-[#00A63C] bg-[#E5F7ED]'
                : 'text-[#9CA3AF] hover:text-[#202124]'
            }`}
          >
            <Clock className="w-4 h-4" />
          </button>

          {/* Send / Send Later pill button with green border */}
          <button
            type="button"
            onClick={handleSend}
            disabled={createCampaignMutation.isPending}
            className="px-6 py-1.5 border border-[#00A63C] text-[#00A63C] hover:bg-[#E5F7ED] font-medium text-xs rounded-full transition-colors"
          >
            {createCampaignMutation.isPending
              ? 'Scheduling...'
              : scheduledDateTime
              ? 'Send Later'
              : 'Send'}
          </button>

          {/* Floating Send Later Popup matching Screenshot 3 exactly */}
          {showSendLaterPopup && (
            <div className="absolute right-0 top-full mt-3 w-80 bg-white border border-[#E5E7EB] rounded-2xl shadow-xl p-5 z-50">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#F0F2F1]">
                <span className="font-bold text-xs text-[#202124]">Send Later</span>
                <button
                  onClick={() => setShowSendLaterPopup(false)}
                  className="text-[#9CA3AF] hover:text-[#202124]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Pick date & time field with calendar icon */}
              <div className="mb-3">
                <div className="flex items-center justify-between px-3 py-2 bg-[#F5F7F6] rounded-xl text-xs text-[#6B7280]">
                  <input
                    type="datetime-local"
                    value={customDateTimeInput}
                    onChange={(e) => {
                      setCustomDateTimeInput(e.target.value);
                      if (e.target.value) {
                        setScheduledDateTime(new Date(e.target.value));
                      }
                    }}
                    className="w-full bg-transparent text-xs text-[#202124] focus:outline-none"
                  />
                  <Calendar className="w-4 h-4 text-[#9CA3AF] ml-2 shrink-0 pointer-events-none" />
                </div>
              </div>

              {/* Quick Preset Options */}
              <div className="space-y-2 mb-5 text-[#202124] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setScheduledDateTime(tomorrow10am);
                    setCustomDateTimeInput(format(tomorrow10am, "yyyy-MM-dd'T'HH:mm"));
                  }}
                  className="w-full text-left py-1 hover:text-[#00A63C] transition-colors"
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScheduledDateTime(tomorrow10am);
                    setCustomDateTimeInput(format(tomorrow10am, "yyyy-MM-dd'T'HH:mm"));
                  }}
                  className="w-full text-left py-1 hover:text-[#00A63C] transition-colors"
                >
                  Tomorrow, 10:00 AM
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScheduledDateTime(tomorrow11am);
                    setCustomDateTimeInput(format(tomorrow11am, "yyyy-MM-dd'T'HH:mm"));
                  }}
                  className="w-full text-left py-1 hover:text-[#00A63C] transition-colors"
                >
                  Tomorrow, 11:00 AM
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScheduledDateTime(tomorrow3pm);
                    setCustomDateTimeInput(format(tomorrow3pm, "yyyy-MM-dd'T'HH:mm"));
                  }}
                  className="w-full text-left py-1 hover:text-[#00A63C] transition-colors"
                >
                  Tomorrow, 3:00 PM
                </button>
              </div>

              {/* Action Buttons: Cancel and Done (pill button with green border) */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setScheduledDateTime(null);
                    setShowSendLaterPopup(false);
                  }}
                  className="text-xs text-[#202124] font-medium hover:text-[#6B7280] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setShowSendLaterPopup(false)}
                  className="px-5 py-1 border border-[#00A63C] text-[#00A63C] hover:bg-[#E5F7ED] font-medium text-xs rounded-full transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Form Fields */}
      <div className="px-8 py-4 space-y-3.5 max-w-5xl">
        {/* FROM Field */}
        <div className="flex items-center gap-6">
          <span className="w-12 text-xs font-medium text-[#202124]">From</span>
          <div className="relative">
            <select
              value={selectedSenderId}
              onChange={(e) => setSelectedSenderId(e.target.value)}
              className="appearance-none h-8 pl-3 pr-8 bg-[#F4F6F5] rounded-xl text-xs text-[#202124] font-medium focus:outline-none cursor-pointer"
            >
              {senders?.map((sender: Sender) => (
                <option key={sender.id} value={sender.id}>
                  {sender.email || 'oliver.brown@domain.io'}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* TO Field + Recipient Chips + Upload List */}
        <div className="flex items-center gap-6 border-b border-[#F0F2F1] pb-3">
          <span className="w-12 text-xs font-medium text-[#202124]">To</span>
          <div className="flex-1 flex flex-wrap items-center gap-2">
            {recipientList.slice(0, 4).map((email, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#E5F7ED] border border-[#00A63C] text-[#202124] rounded-full text-xs font-medium"
              >
                <span>{email}</span>
                <button
                  type="button"
                  onClick={() => setRecipientList(recipientList.filter((_, i) => i !== idx))}
                  className="text-[#6B7280] hover:text-[#202124]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {recipientList.length > 4 && (
              <span className="inline-flex items-center px-2.5 py-1 bg-[#E5F7ED] border border-[#00A63C] text-[#00A63C] rounded-full text-xs font-semibold">
                +{recipientList.length - 4}
              </span>
            )}

            <input
              type="text"
              placeholder={recipientList.length === 0 ? 'recipient@example.com' : 'Add another...'}
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              onKeyDown={handleAddManualRecipient}
              className="flex-1 min-w-[200px] text-xs text-[#202124] placeholder-[#9CA3AF] focus:outline-none py-1"
            />
          </div>

          {/* Upload List */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadMutation.isPending}
            className="text-xs text-[#00A63C] hover:underline font-medium shrink-0 flex items-center gap-1"
          >
            <Upload className="w-3 h-3" />
            <span>{uploadMutation.isPending ? 'Parsing...' : 'Upload List'}</span>
          </button>
        </div>

        {/* SUBJECT Field */}
        <div className="flex items-center gap-6 border-b border-[#F0F2F1] pb-3">
          <span className="w-12 text-xs font-medium text-[#202124]">Subject</span>
          <input
            type="text"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="flex-1 text-xs text-[#202124] placeholder-[#9CA3AF] focus:outline-none py-1"
          />
        </div>

        {/* Delay between 2 emails & Hourly Limit matching screenshot */}
        <div className="flex items-center gap-8 text-xs py-1">
          <div className="flex items-center gap-3">
            <span className="text-[#202124] font-medium">Delay between 2 emails</span>
            <input
              type="text"
              value={delayBetweenEmails}
              onChange={(e) => setDelayBetweenEmails(e.target.value)}
              className="w-16 h-8 px-2 border border-[#E5E7EB] rounded-xl text-xs text-center font-medium text-[#6B7280] focus:outline-none focus:border-[#00A63C]"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[#202124] font-medium">Hourly Limit</span>
            <input
              type="text"
              value={hourlyLimit}
              onChange={(e) => setHourlyLimit(e.target.value)}
              className="w-16 h-8 px-2 border border-[#E5E7EB] rounded-xl text-xs text-center font-medium text-[#6B7280] focus:outline-none focus:border-[#00A63C]"
            />
          </div>
        </div>

        {/* Large Body Editor matching Screenshot 3 */}
        <div className="mt-4 bg-[#F9FAFB] rounded-2xl p-5 border border-[#F0F2F1] min-h-[320px] flex flex-col justify-between">
          <div
            ref={editorRef}
            contentEditable
            data-placeholder="Type Your Reply..."
            className="editor-content text-xs text-[#202124] focus:outline-none min-h-[220px]"
          />

          {/* Formatting Toolbar matching Screenshot 3 */}
          <div className="flex items-center gap-2 pt-4 border-t border-[#EEF0EF] text-[#6B7280] flex-wrap">
            <button
              type="button"
              onClick={() => handleFormat('undo')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Undo className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('redo')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Redo className="w-3.5 h-3.5" />
            </button>
            <div className="w-[1px] h-3.5 bg-[#E5E7EB] mx-1"></div>
            <button
              type="button"
              onClick={() => handleFormat('fontSize', '4')}
              className="p-1 hover:text-[#202124] rounded transition-colors font-serif font-bold text-xs"
            >
              TT
            </button>
            <button
              type="button"
              onClick={() => handleFormat('bold')}
              className="p-1 hover:text-[#202124] rounded transition-colors font-bold text-xs"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('italic')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('underline')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <div className="w-[1px] h-3.5 bg-[#E5E7EB] mx-1"></div>
            <button
              type="button"
              onClick={() => handleFormat('justifyLeft')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('justifyCenter')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('insertOrderedList')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('insertUnorderedList')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('outdent')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Outdent className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('indent')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Indent className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('formatBlock', 'blockquote')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleFormat('strikeThrough')}
              className="p-1 hover:text-[#202124] rounded transition-colors"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
