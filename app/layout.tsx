import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { ItemsProvider } from '@/contexts/items-context'
import { HomeProvider } from '@/contexts/home-context'
import { OfflineBanner } from '@/components/offline-banner'
import { ServiceWorker } from '@/components/service-worker'
import { InstallPrompt } from '@/components/install-prompt'
import { UpdatePrompt } from '@/components/update-prompt'
import Script from 'next/script'
import './globals.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: 'OneCart360 - Shared list of everything at home for your family',
  description: 'Track groceries, household items, gadgets and anything at home together with your family. See what is running low and never run out of essentials again.',
  icons: {
    icon: [
      { url: '/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'OneCart360',
    statusBarStyle: 'default',
  },
}

export const viewport: Viewport = {
  themeColor: '#16a34a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className="font-sans antialiased">
        {/* Chrome offers one-tap install very early; keep the offer for the install banner. */}
        <Script id="oc-install-capture" strategy="beforeInteractive">
          {`window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__ocInstall=e;window.dispatchEvent(new Event('oc-install-ready'))});`}
        </Script>
        <HomeProvider>
          <ItemsProvider>
            <UpdatePrompt />
            <OfflineBanner />
            {children}
          </ItemsProvider>
          <ServiceWorker />
          <InstallPrompt />
        </HomeProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
        <SpeedInsights />
      </body>
    </html>
  )
}
