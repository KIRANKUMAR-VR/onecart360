import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { ItemsProvider } from '@/contexts/items-context'
import { BrandsProvider } from '@/contexts/brands-context'
import { SuggestPrompt } from '@/components/suggest-prompt'
import { VisitPing } from "@/components/visit-ping"
import { HomeProvider } from '@/contexts/home-context'
import { OfflineBanner } from '@/components/offline-banner'
import { ServiceWorker } from '@/components/service-worker'
import { InstallPrompt } from '@/components/install-prompt'
import { UpdatePrompt } from '@/components/update-prompt'
import Script from 'next/script'
import './globals.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

const siteTitle = 'OneCart360 – Shared grocery & home stock list for Indian families'
const siteDescription = 'One list for everything at home, shared with your family. Tap Have, Low or Over, the cart fills itself, scan bills and order from kirana stores near you.'

export const metadata: Metadata = {
  // Absolute URLs for link previews (the share image) resolve against this.
  metadataBase: new URL('https://www.onecart360.com'),
  title: siteTitle,
  description: siteDescription,
  applicationName: 'OneCart360',
  keywords: ['grocery list app', 'shared shopping list', 'home inventory', 'pantry tracker', 'kirana store', 'family grocery list India', 'household stock list'],
  // Link previews on WhatsApp, Instagram, LinkedIn, Facebook and X.
  // The image comes from app/opengraph-image.tsx.
  openGraph: {
    type: 'website',
    siteName: 'OneCart360',
    title: siteTitle,
    description: siteDescription,
    url: '/',
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
  },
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
            <BrandsProvider>
              <UpdatePrompt />
              <OfflineBanner />
              <SuggestPrompt />
              <VisitPing />
              {children}
            </BrandsProvider>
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
