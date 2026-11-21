import { site } from "@evalio/shared";

/** The site name in two colours: the board's light square, then its dark square. */
export function Wordmark() {
  const [first, second] = site.wordmark;
  return (
    <>
      <span className="text-sq-light">{first}</span>
      <span className="text-sq-dark">{second}</span>
    </>
  );
}
