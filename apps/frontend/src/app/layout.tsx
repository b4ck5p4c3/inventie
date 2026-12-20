import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import './globals.css'

export const metadata: Metadata = {
  description: 'Каталог компонентов B4CKSP4CE',
  title: 'Inventie',
}

export default function RootLayout ({ children }: { children: ReactNode }) {
  return (
    <html lang='ru'>
      <body>{children}</body>
    </html>
  )
}
