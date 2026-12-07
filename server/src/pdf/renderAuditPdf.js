import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'

import { AuditReport } from './AuditReport.js'
import { registerFonts } from './fonts.js'

// View model (./viewModel.js) → PDF bytes. No browser, no network: fonts and logos are local files.
export async function renderAuditPdf(view) {
  registerFonts()
  return renderToBuffer(React.createElement(AuditReport, { v: view }))
}
