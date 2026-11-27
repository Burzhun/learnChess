import Link from 'next/link';
export default function Home() {
  return (
    <main className="landing">
      <p className="eyebrow">A little curiosity. A better game.</p>
      <h1>
        Understand why
        <br />
        every move matters.
      </h1>
      <p className="intro">
        Turn “what if?” into understanding. Explore different lines, discover
        concrete consequences, and learn at your own pace.
      </p>
      <Link className="button" href="/analysis">
        Start analyzing — free
      </Link>
      <p className="subtle">No account. No API key. Just chess.</p>
      <section className="steps" aria-label="How it works">
        <article>
          <span>♙</span>
          <h2>Play a move</h2>
          <p>Follow your curiosity from any position.</p>
        </article>
        <article>
          <span>♘</span>
          <h2>Explore responses</h2>
          <p>Keep your alternatives side by side.</p>
        </article>
        <article>
          <span>♔</span>
          <h2>Understand consequences</h2>
          <p>Learn from grounded, local explanations.</p>
        </article>
      </section>
      <p className="subtle">
        Browser engine analysis and local coaching are free. Optional detailed
        AI explanations may be limited.
      </p>
    </main>
  );
}
