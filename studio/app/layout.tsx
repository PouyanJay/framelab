import type { Metadata } from 'next';
export const metadata:Metadata={title:'FrameLab',description:'A creative workspace for science and engineering videos in ChatGPT.'};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body style={{margin:0}}>{children}</body></html>;
}
