// Temporary page for routes built in later stages (SPEC 10).
export default function PlaceholderPage({ title, stage }) {
  return (
    <section>
      <h1>{title}</h1>
      <p className="muted">此頁面將在{stage} 完成。</p>
    </section>
  );
}
