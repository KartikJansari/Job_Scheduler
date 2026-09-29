'use client';

import React, { useState, useRef, useEffect } from 'react';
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

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ComposeModal({ isOpen, onClose }: ComposeModalProps) {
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

  const [showSendLaterPopup, setShowSendLaterPopup] = useState(false);
  const [scheduledDateTime, setScheduledDateTime] = useState<Date | null>(null);
  const [customDateTimeInput, setCustomDateTimeInput] = useState('');

  // Add Sender state
  const [showAddSenderModal, setShowAddSenderModal] = useState(false);
  const [newSenderEmail, setNewSenderEmail] = useState('');
  const [newSenderName, setNewSenderName] = useState('');
  const [addSenderLoading, setAddSenderLoading] = useState(false);
  const [addSenderError, setAddSenderError] = useState<string | null>(null);

  const { data: senders } = useQuery({
    queryKey: ['senders'],
    queryFn: api.senders.getAll,
  });

  const handleAddNewSender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSenderEmail) return;
    setAddSenderLoading(true);
    setAddSenderError(null);
    try {
      const created = await api.senders.create({
        email: newSenderEmail.trim(),
        displayName: newSenderName.trim() || newSenderEmail.split('@')[0],
      });
      await queryClient.invalidateQueries({ queryKey: ['senders'] });
      setSelectedSenderId(created.id);
      setShowAddSenderModal(false);
      setNewSenderEmail('');
      setNewSenderName('');
    } catch (err: any) {
      setAddSenderError(err?.response?.data?.error || 'Failed to add sender');
    } finally {
      setAddSenderLoading(false);
    }
  };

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
      onClose();
      setRecipientList([]);
      setToInput('');
      setSubject('');
      setBodyHtml('');
      setScheduledDateTime(null);
    },
    onError: (err: any) => {
      const details = err?.response?.data?.details
        ?.map((d: any) => `${d.path ? d.path + ': ' : ''}${d.message}`)
        .join('\n');
      alert(details || err?.response?.data?.error || 'Failed to schedule campaign');
    },
  });

  if (!isOpen) return null;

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

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className="w-full max-w-4xl bg-white rounded-3xl border border-[#E5E7EB] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-4 border-b border-[#F0F2F1]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="text-[#202124] hover:text-[#00A63C] transition-colors p-1"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-base font-semibold text-[#202124]">Compose New Email</h2>
          </div>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              className="text-[#9CA3AF] hover:text-[#202124] transition-colors p-1.5"
            >
              <Paperclip className="w-4 h-4" />
            </button>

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

            {/* Send Later Popup */}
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
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-8 py-5 space-y-3.5">
          {/* FROM */}
          <div className="flex items-center gap-6">
            <span className="w-12 text-xs font-medium text-[#202124]">From</span>
            <div className="relative">
              <select
                value={selectedSenderId}
                onChange={(e) => {
                  if (e.target.value === '__add_sender__') {
                    setShowAddSenderModal(true);
                  } else {
                    setSelectedSenderId(e.target.value);
                  }
                }}
                className="appearance-none h-8 pl-3 pr-8 bg-[#F4F6F5] rounded-xl text-xs text-[#202124] font-medium focus:outline-none cursor-pointer"
              >
                {senders?.map((sender: Sender) => (
                  <option key={sender.id} value={sender.id}>
                    {sender.email}
                  </option>
                ))}
                <option value="__add_sender__">+ Add new sender...</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => setShowAddSenderModal(true)}
              className="text-[11px] text-[#00A63C] hover:underline font-medium"
            >
              + Add personal email
            </button>
          </div>

          {/* TO */}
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

          {/* SUBJECT */}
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

          {/* DELAY & HOURLY LIMIT */}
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

          {/* Large Body Editor */}
          <div className="mt-4 bg-[#F9FAFB] rounded-2xl p-5 border border-[#F0F2F1] min-h-[280px] flex flex-col justify-between">
            <div
              ref={editorRef}
              contentEditable
              data-placeholder="Type Your Reply..."
              className="editor-content text-xs text-[#202124] focus:outline-none min-h-[190px]"
            />

            {/* Toolbar */}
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

        {/* Add Sender Dialog */}
        {showAddSenderModal && (
          <div className="fixed inset-0 z-60 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-5 border border-[#E5E7EB] shadow-xl relative">
              <button
                type="button"
                onClick={() => setShowAddSenderModal(false)}
                className="absolute top-4 right-4 text-[#9CA3AF] hover:text-[#202124]"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-sm font-semibold text-[#202124] mb-1">
                Add Sender Account
              </h3>
              <p className="text-xs text-[#6B7280] mb-3">
                Add your personal email to send and schedule emails from.
              </p>

              {addSenderError && (
                <div className="mb-3 p-2 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg">
                  {addSenderError}
                </div>
              )}

              <form onSubmit={handleAddNewSender} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="e.g. harsh@gmail.com"
                    value={newSenderEmail}
                    onChange={(e) => setNewSenderEmail(e.target.value)}
                    required
                    className="w-full h-9 px-3 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-xs text-[#202124] focus:outline-none focus:border-[#00A63C] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#374151] mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Harsh"
                    value={newSenderName}
                    onChange={(e) => setNewSenderName(e.target.value)}
                    className="w-full h-9 px-3 bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg text-xs text-[#202124] focus:outline-none focus:border-[#00A63C] focus:bg-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddSenderModal(false)}
                    className="px-3 py-1.5 text-xs text-[#6B7280] hover:text-[#202124]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addSenderLoading}
                    className="px-4 py-1.5 bg-[#00A63C] hover:bg-[#008f33] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                  >
                    {addSenderLoading ? 'Adding...' : 'Add Sender'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
