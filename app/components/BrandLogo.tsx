/** The ASM Vikas logo (same artwork as the phone app). The name is part of the picture. */
export default function BrandLogo({ height = 40 }: { height?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="brand-logo" src="/asm-vikas-logo.png" alt="ASM Vikas" width={Math.round((height * 387) / 200)} height={height} />;
}
