import Image from 'next/image'

import { Inventory } from '../components/inventory'

export default function Page () {
  return (
    <main className='mx-auto max-w-5xl px-4 py-8 font-sans sm:px-8 sm:py-12'>
      <header className='mb-6'>
        <h1 className='flex items-center gap-2 text-4xl font-bold'>
          <Image alt='' className='shrink-0 translate-y-[10%]' height={26} src='/logo.svg' width={40} />
          Inventie
        </h1>
      </header>
      <Inventory />
    </main>
  )
}
