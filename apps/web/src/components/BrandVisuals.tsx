import { Heart, FileSearch, Wallet } from "lucide-react";

export function BrandMark({ className = "cm-brand-mark" }: { className?: string }) {
  return <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M32 12v40M17 54h30M10 23l22-6 22 6M12 25 4 42h16l-8-17ZM52 25l-8 17h16l-8-17Z" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4 42c0 10 16 10 16 0M44 42c0 10 16 10 16 0" fill="currentColor"/>
    <path d="M32 3v3M22 5l2 3M42 5l-2 3" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
  </svg>;
}

export function PurchaseIntro() {
  return <aside className="cm-intro" aria-label="Giới thiệu Cân Mua">
    <span className="cm-eyebrow">Một khoảng dừng trước khi mua</span>
    <h2>Thích món này.<br/>Mua lúc này<br className="cm-desktop-break"/> có hợp?</h2>
    <p>Mình cùng xem nhu cầu, thông tin sản phẩm và dòng tiền trước khi bạn quyết định.</p>
    <svg className="cm-purchase-art" viewBox="0 0 400 290" fill="none" aria-hidden="true">
      <circle cx="203" cy="145" r="128" fill="var(--cm-primary-soft)"/>
      <circle cx="305" cy="81" r="37" fill="#e5f9f2"/>
      <path d="M202 70v169M157 242h90M81 102l121-19 121 19" stroke="var(--cm-primary)" strokeWidth="7" strokeLinecap="round"/>
      <circle cx="202" cy="79" r="10" fill="var(--cm-primary)"/>
      <path d="m89 110-39 84h79l-40-84Zm224 0-40 84h80l-40-84Z" stroke="var(--cm-primary)" strokeWidth="3" strokeLinejoin="round"/>
      <path d="M49 194c0 43 80 43 80 0M273 194c0 43 80 43 80 0" fill="var(--cm-primary)"/>
      <rect x="67" y="143" width="49" height="35" rx="4" fill="white" stroke="#007f6f" strokeWidth="3"/>
      <path d="M62 181h59" stroke="#007f6f" strokeWidth="4" strokeLinecap="round"/>
      <ellipse cx="312" cy="179" rx="23" ry="6" fill="#ffe0b8" stroke="#92400e" strokeWidth="2"/>
      <path d="M289 179v-27h46v27" fill="#ffe0b8" stroke="#92400e" strokeWidth="2"/>
      <ellipse cx="312" cy="151" rx="23" ry="6" fill="#fff2e1" stroke="#92400e" strokeWidth="2"/>
      <path d="M290 161c11 6 33 6 44 0M290 170c11 6 33 6 44 0" stroke="#92400e" strokeWidth="2"/>
      <path d="M190 48v-9M171 54l-6-7M214 54l6-7" stroke="var(--cm-accent)" strokeWidth="4" strokeLinecap="round"/>
    </svg>
    <div className="cm-pillars"><span><Heart/>Nhu cầu</span><span><FileSearch/>Bằng chứng</span><span><Wallet/>Dòng tiền</span></div>
  </aside>;
}
