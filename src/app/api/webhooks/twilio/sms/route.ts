import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import {
  applySmsOptOut, isStopKeyword, twilioSignatureValid, twilioWebhookUrl,
} from '@/lib/sms-optout'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>'

function twiml(status = 200) {
  return new NextResponse(EMPTY_TWIML, {
    status,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
  })
}

/** Incoming Twilio SMS: STOP sets guests.marketing_optout. Never throws a 5xx at Twilio for a bad body. */
export async function POST(req: Request) {
  const token = process.env.TWILIO_AUTH_TOKEN
  const form = await req.formData().catch(() => null)
  if (!form) return new NextResponse(null, { status: 400 })
  const params: Record<string, string> = {}
  form.forEach((v, k) => { if (typeof v === 'string') params[k] = v })

  const url = twilioWebhookUrl(req.url)
  const signature = req.headers.get('x-twilio-signature')
  if (!twilioSignatureValid({ url, params, signature, authToken: token })) {
    return new NextResponse(null, { status: 403 })
  }

  if (!isStopKeyword(params.Body)) return twiml()

  try {
    const svc = createServiceClient()
    const result = await applySmsOptOut(svc, params.From)
    if (!result.ok) console.error('[twilio-sms] opt-out failed', result.error)
    else console.info('[twilio-sms] opt-out', { updated: result.updated })
  } catch (err) {
    console.error('[twilio-sms] opt-out threw', err)
  }
  return twiml()
}
