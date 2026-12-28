import type { Metadata } from 'next';
export const metadata:Metadata={title:'FrameLab',icons:{icon:'/media/slate.svg',apple:'/apple-touch-icon.png'},manifest:'/site.webmanifest',description:'A creative workspace for science and engineering videos in ChatGPT.'};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body style={{margin:0}}>{children}</body></html>;
}
