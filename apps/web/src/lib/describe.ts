// Text description of a position for screen readers, e.g.
// "Board. Black to move. White: King g1, Queen d1, Rooks a1 and f1, … Black: …"
const NAMES: Record<string, [string, string]> = {
  k: ["King", "Kings"],
  q: ["Queen", "Queens"],
  r: ["Rook", "Rooks"],
  b: ["Bishop", "Bishops"],
  n: ["Knight", "Knights"],
  p: ["Pawn", "Pawns"],
};
const ORDER = "kqrbnp";

function list(squares: string[]): string {
  return squares.length <= 1 ? (squares[0] ?? "") : `${squares.slice(0, -1).join(", ")} and ${squares.at(-1)}`;
}

export function describePosition(fen: string): string {
  const [placement = "", turn = "w"] = fen.split(" ");
  const pieces: Record<"w" | "b", Record<string, string[]>> = { w: {}, b: {} };
  placement.split("/").forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const color = ch === ch.toUpperCase() ? "w" : "b";
      const sq = `${"abcdefgh"[file]}${8 - r}`;
      (pieces[color][ch.toLowerCase()] ??= []).push(sq);
      file++;
    }
  });
  const side = (c: "w" | "b") =>
    [...ORDER]
      .filter((t) => pieces[c][t]?.length)
      .map((t) => {
        const sq = pieces[c][t]!.sort();
        return `${NAMES[t]![sq.length > 1 ? 1 : 0]} ${list(sq)}`;
      })
      .join(", ");
  return `Board. ${turn === "b" ? "Black" : "White"} to move. White: ${side("w")}. Black: ${side("b")}.`;
}
