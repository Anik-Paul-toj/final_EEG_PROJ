import './globals.css';
import { Agentation } from 'agentation';
import type { ReactNode } from 'react';

export const metadata = { title: 'EEG Screening Dashboard' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body suppressHydrationWarning>
    {children}
    {process.env.NODE_ENV === 'development' && <Agentation />}
  </body></html>;
}
