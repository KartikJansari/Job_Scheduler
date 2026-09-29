import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'ReachInbox Email Job Scheduler',
  description: 'Production-grade distributed email scheduler with BullMQ, Redis, Elasticsearch, and Ethereal SMTP',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-white text-[#202124] antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
