import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'

// The picture shown when onecart360.com is shared on WhatsApp, Instagram,
// LinkedIn, Facebook or X. Built once at deploy time.
export const alt = 'OneCart360 - Never run out of home essentials again'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'public', 'icon-512.png'))
  const logoSrc = `data:image/png;base64,${logo.toString('base64')}`

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          padding: '0 80px',
          // Plain white so the logo (white background) blends in; green band at the bottom.
          background: '#ffffff',
          borderBottom: '18px solid #16a34a',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingRight: 40 }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, color: '#173c2b' }}>
            OneCart<span style={{ color: '#16a34a' }}>360</span>
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: 28,
              fontSize: 68,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              color: '#111827',
            }}
          >
            <span>Never run out of</span>
            <span style={{ color: '#16a34a' }}>home essentials</span>
            <span>again.</span>
          </div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: 30, lineHeight: 1.35, color: '#4b5563' }}>
            A shared list of everything at home for your whole family.
          </div>
          <div
            style={{
              display: 'flex',
              alignSelf: 'flex-start',
              marginTop: 40,
              padding: '14px 28px',
              borderRadius: 14,
              background: '#16a34a',
              color: '#ffffff',
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            onecart360.com
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoSrc} width={380} height={380} alt="" />
      </div>
    ),
    size,
  )
}
