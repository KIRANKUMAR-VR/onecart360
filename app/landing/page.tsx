import { permanentRedirect } from 'next/navigation'

// The home page is the landing page; keep old /landing links working without a duplicate page.
export default function Landing() {
  permanentRedirect('/')
}
