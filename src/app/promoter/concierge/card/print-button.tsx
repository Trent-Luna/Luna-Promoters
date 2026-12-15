'use client'

/** Print, or Save as PDF from the browser's print dialog. Hidden on the printout. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()}
      className="rounded-xl px-5 py-3 text-[15px] font-bold" style={{ background: '#d4a24c', color: '#09090b' }}>
      Print or save as PDF
    </button>
  )
}
