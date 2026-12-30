const COLORS = ['#FFD23F', '#FF6B9A', '#4ECDC4', '#5B8DEF', '#9B6BF5', '#6FCF5C'];

/** Falling paper pieces. Placement is fixed so it never flickers when the screen re-renders. */
export function Confetti({ pieces = 26 }: { pieces?: number }) {
  return (
    <span className="lp-confetti" aria-hidden="true">
      {Array.from({ length: pieces }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37 + 5) % 100}%`,
            background: COLORS[i % COLORS.length],
            borderRadius: i % 3 === 0 ? '50%' : '3px',
            animationDelay: `${(i % 9) * 90}ms`,
            animationDuration: `${1500 + (i % 5) * 220}ms`,
          }}
        />
      ))}
    </span>
  );
}
