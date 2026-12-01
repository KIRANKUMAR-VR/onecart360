import { redirect } from 'next/navigation'
import { HomeAssistant } from '@/components/home-assistant'
import { createClient } from '@/lib/supabase/server'

export default async function AssistantPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  return <HomeAssistant />
}
