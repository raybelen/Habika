import Image from 'next/image'
import Link from 'next/link'
import '@fontsource/fraunces/latin-700.css'

export function Brand({ href = '/' }: { href?: string }) {
  return <Link className="brand" href={href} aria-label="Habika home">
    <Image src="/icon.png" alt="" width={56} height={56} />
    habika
  </Link>
}
