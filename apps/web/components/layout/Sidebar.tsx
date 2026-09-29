'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Clock, Send, ChevronDown, LogOut, CheckCircle, ExternalLink } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

interface SidebarProps {
  onOpenCompose?: () => void;
}

export function Sidebar({ onOpenCompose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);

  // Live Counts from Backend
  const { data: counts } = useQuery({
    queryKey: ['email-counts'],
    queryFn: api.emails.getCounts,
    refetchInterval: 3000,
  });

  // Slack Connection Status
  const { data: slackStatus, refetch: refetchSlack } = useQuery({
    queryKey: ['slack-status'],
    queryFn: api.slack.getStatus,
  });

  const handleDisconnectSlack = async () => {
    try {
      await api.slack.disconnect();
      refetchSlack();
    } catch (err) {
      console.error(err);
    }
  };

  const handleComposeClick = () => {
    if (onOpenCompose) {
      onOpenCompose();
    } else {
      router.push('/dashboard/compose');
    }
  };

  const isScheduledActive = pathname === '/dashboard/scheduled' || pathname === '/dashboard';
  const isSentActive = pathname === '/dashboard/sent';

  const scheduledCount = counts?.scheduled ?? 12;
  const sentCount = counts?.sent ?? 785;

  return (
    <aside className="w-[180px] shrink-0 border-r border-[#E5E7EB] bg-white h-screen flex flex-col justify-between py-5 select-none">
      <div>
        {/* Top: Stylized ONB Logo matching reference screenshot */}
        <div className="px-5 mb-5 flex items-center">
          <Link href="/dashboard/scheduled" className="flex items-center gap-1">
            <span className="font-black text-2xl tracking-tighter text-[#111827] select-none font-sans">
              ONB
            </span>
          </Link>
        </div>

        {/* User Profile Card matching screenshot */}
        <div className="relative px-3 mb-5">
          <div
            onClick={() => setProfileOpen(!profileOpen)}
            className="p-1.5 rounded-2xl bg-[#F5F7F6] hover:bg-[#EEF1F0] cursor-pointer transition-colors border border-transparent flex items-center gap-2"
          >
            {user?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#E5F7ED] text-[#00A63C] text-xs font-bold flex items-center justify-center shrink-0">
                {user?.name?.[0]?.toUpperCase() || 'O'}
              </div>
            )}
            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#202124] truncate">
                  {user?.name || 'Oliver Brown'}
                </span>
                <ChevronDown className="w-3 h-3 text-[#9CA3AF] shrink-0 ml-1" />
              </div>
              <p className="text-[9px] text-[#6B7280] truncate leading-tight">
                {user?.email || 'oliver.brown@domain.io'}
              </p>
            </div>
          </div>

          {/* Profile Dropdown Menu */}
          {profileOpen && (
            <div className="absolute left-3 right-3 top-full mt-1.5 bg-white border border-[#E5E7EB] rounded-xl shadow-lg py-1 z-50">
              <a
                href="http://localhost:5000/admin/queues"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 px-3 py-1.5 text-xs text-[#202124] hover:bg-[#F5F7F6]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#6B7280]" />
                <span>Bull Board</span>
              </a>
              <button
                onClick={logout}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>

        {/* Compose Pill Button with green outline */}
        <div className="px-3 mb-6">
          <button
            type="button"
            onClick={handleComposeClick}
            className="w-full h-8 border border-[#00A63C] text-[#00A63C] hover:bg-[#E5F7ED] font-semibold text-xs rounded-full flex items-center justify-center transition-colors duration-150"
          >
            Compose
          </button>
        </div>

        {/* Navigation Core */}
        <div className="px-3">
          <div className="px-2 pb-2 text-[9px] font-bold text-[#9CA3AF] tracking-wider uppercase">
            CORE
          </div>

          <nav className="space-y-1">
            {/* Scheduled */}
            <Link
              href="/dashboard/scheduled"
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isScheduledActive
                  ? 'bg-[#E5F7ED] text-[#00A63C]'
                  : 'text-[#202124] hover:bg-[#F5F7F6]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Clock className={`w-3.5 h-3.5 ${isScheduledActive ? 'text-[#00A63C]' : 'text-[#6B7280]'}`} />
                <span className={isScheduledActive ? 'font-bold' : 'font-medium'}>Scheduled</span>
              </div>
              <span className={`text-[11px] ${isScheduledActive ? 'text-[#00A63C] font-bold' : 'text-[#9CA3AF] font-normal'}`}>
                {scheduledCount}
              </span>
            </Link>

            {/* Sent */}
            <Link
              href="/dashboard/sent"
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isSentActive
                  ? 'bg-[#E5F7ED] text-[#00A63C]'
                  : 'text-[#202124] hover:bg-[#F5F7F6]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Send className={`w-3.5 h-3.5 ${isSentActive ? 'text-[#00A63C]' : 'text-[#6B7280]'}`} />
                <span className={isSentActive ? 'font-bold' : 'font-medium'}>Sent</span>
              </div>
              <span className={`text-[11px] ${isSentActive ? 'text-[#00A63C] font-bold' : 'text-[#9CA3AF] font-normal'}`}>
                {sentCount}
              </span>
            </Link>
          </nav>
        </div>
      </div>

      {/* Bottom: Slack Integration Widget */}
      <div className="px-3 border-t border-[#E5E7EB] pt-3">
        <div className="p-2.5 bg-[#F5F7F6] rounded-xl border border-[#E5E7EB] text-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold text-[#202124]">Slack Alerts</span>
            {slackStatus?.connected ? (
              <span className="flex items-center text-[9px] text-[#00A63C] font-bold gap-1">
                <CheckCircle className="w-2.5 h-2.5" />
                Live
              </span>
            ) : (
              <span className="text-[9px] text-[#9CA3AF]">Off</span>
            )}
          </div>
          {slackStatus?.connected ? (
            <div>
              <p className="text-[9px] text-[#6B7280] truncate mb-1">
                {slackStatus.teamName || 'Workspace'}
              </p>
              <button
                type="button"
                onClick={handleDisconnectSlack}
                className="text-[9px] text-red-500 hover:underline"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <a
              href={api.slack.getConnectUrl()}
              className="inline-block w-full py-1 text-center bg-white border border-[#E5E7EB] hover:border-[#00A63C] text-[10px] font-medium text-[#202124] rounded-lg transition-colors"
            >
              Connect Slack
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}
