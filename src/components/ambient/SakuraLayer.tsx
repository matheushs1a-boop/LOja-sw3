export function SakuraLayer() {
  return (
    <div className="amb-layer amb-sakura" aria-hidden="true">
      <div className="amb-sakura-tl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ambient/sakura-top-left.webp"
          alt=""
          className="amb-sakura-img"
          decoding="async"
        />
      </div>
      <div className="amb-sakura-tr">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ambient/sakura-right.webp"
          alt=""
          className="amb-sakura-img"
          decoding="async"
        />
      </div>
    </div>
  );
}
