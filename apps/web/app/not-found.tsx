import Link from 'next/link';
export default function NotFound() {
  return <div className="login"><div className="card center"><div style={{ fontSize: 40 }}>🧭</div><h2>Không tìm thấy trang</h2><p className="muted">Đường dẫn không tồn tại.</p><Link className="btn primary" href="/">Về trang đầu</Link></div></div>;
}
