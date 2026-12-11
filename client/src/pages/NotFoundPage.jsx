import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section>
      <h1>找不到這個頁面</h1>
      <p>
        <Link to="/">回到首頁</Link>
      </p>
    </section>
  );
}
