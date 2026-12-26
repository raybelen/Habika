import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource-variable/dm-sans'
import './globals.css'

export const metadata = {
  title: 'Habika — Your capstone, all in one place',
  description: 'A personal workspace for college students. Try planning a capstone with tasks, notes, and research references in the Habika demo.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-scroll-behavior="smooth"><body>{children}</body></html>
}
