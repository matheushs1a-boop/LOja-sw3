export function MountainLayer() {
  return (
    <div className="amb-layer amb-mountains" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/ambient/mountains-night.webp"
        alt=""
        className="amb-mountains-img"
        decoding="async"
      />
    </div>
  );
}
