import QRCode from 'qrcode'
import { shareLink } from '@/lib/concierge/venues'
import { CARD_FINE_PRINT, CARD_VENUE_LINES } from '@/lib/concierge/copy'
import { PrintButton } from './print-button'

/**
 * The A6 front-desk card (mock-up 5): QR, code, "Recommended by <first name>,
 * <property>", the venues and the small print. A print-ready page sized to
 * A6 (105 × 148 mm): Print, or Save as PDF from the print dialog. The QR is
 * drawn on the server as SVG with the qrcode package, so it prints sharp.
 */
export async function ConciergeCard({ code, firstName, property, sample = false }: {
  code: string; firstName: string; property: string; sample?: boolean
}) {
  const link = shareLink(process.env.NEXT_PUBLIC_SITE_URL || '', code)
  const svg = await QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })

  return (
    <div className="cc-print-root">
      <style dangerouslySetInnerHTML={{ __html: `
        @page { size: 105mm 148mm; margin: 0; }
        .cc-print-root { min-height: 100vh; background: #2a2a2e; display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 24px 12px; }
        .cc-card { width: 105mm; height: 148mm; background: #09090b; color: #fafafa; position: relative; overflow: hidden;
          padding: 7mm 7.5mm 5.5mm; display: flex; flex-direction: column; align-items: center; text-align: center;
          font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .cc-card:before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 1mm; background: #d4a24c; }
        .cc-logo { height: 10mm; margin-top: 1mm; }
        .cc-pill { margin-top: 3.5mm; font-size: 10px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; color: #e0b877; background: rgba(212,162,76,.15); padding: 5px 12px; border-radius: 9999px; }
        .cc-h1 { font-size: 27px; line-height: 1.08; font-weight: 800; letter-spacing: -.5px; margin: 3.5mm 0 1mm; }
        .cc-s { font-size: 12px; color: #a1a1a6; }
        .cc-qr { background: #fff; border-radius: 14px; padding: 12px; width: 42mm; height: 42mm; margin: 3.5mm 0 2mm; }
        .cc-qr svg { width: 100%; height: 100%; display: block; }
        .cc-cl { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: #8a8a90; }
        .cc-code { font-size: 25px; font-weight: 800; letter-spacing: .08em; color: #d4a24c; margin: 2px 0 4px; font-family: ui-monospace, Menlo, Consolas, monospace; }
        .cc-rec { font-size: 12px; }
        .cc-v { margin-top: 2.5mm; font-size: 10.5px; color: #a1a1a6; line-height: 1.5; }
        .cc-v b { color: #fafafa; font-weight: 600; }
        .cc-fine { position: absolute; left: 7mm; right: 7mm; bottom: 3.5mm; font-size: 8px; line-height: 1.35; color: #6b6b74; }
        .cc-samp { position: absolute; right: -34px; top: 20px; transform: rotate(35deg); background: #d4a24c; color: #09090b; font-size: 8px; font-weight: 800; letter-spacing: .1em; padding: 3px 40px; }
        @media print {
          html, body { background: #09090b !important; }
          .cc-print-root { padding: 0; background: none; min-height: 0; }
          .cc-noprint { display: none !important; }
        }
      ` }} />
      <div className="cc-noprint"><PrintButton /></div>
      <div className="cc-card">
        {sample && <div className="cc-samp">SAMPLE</div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="cc-logo" src="/luna-group-white.png" alt="Luna Group" />
        <div className="cc-pill">Luna Concierge</div>
        <div className="cc-h1">Scan to book<br />Luna Group venues</div>
        <div className="cc-s">Tables · guest list · VIP booths</div>
        {/* SVG made above by the qrcode package from our own link; no user input reaches it unescaped. */}
        <div className="cc-qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="cc-cl">Concierge code</div>
        <div className="cc-code">{code}</div>
        <div className="cc-rec">Recommended by {firstName}{property ? `, ${property}` : ''}</div>
        <div className="cc-v">
          {CARD_VENUE_LINES.map((l, i) => <span key={l.region}>{i > 0 && <br />}<b>{l.region}:</b> {l.venues}</span>)}
        </div>
        <div className="cc-fine">{CARD_FINE_PRINT}</div>
      </div>
    </div>
  )
}
